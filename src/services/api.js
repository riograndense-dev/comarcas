// dev: '/api' passa pelo proxy do Vite (.env). Producao: URL absoluta da API (.env.production), lida no build
const BASE = import.meta.env.VITE_API_URL || '/api'

/*
 * Sessao (contrato docs/openapi.json):
 * - POST /auth/login e POST /auth/refresh devolvem TokenResponse { access_token, expires_in (s), message }.
 * - O refresh token vive no cookie HttpOnly `refresh_token` e e ROTACIONADO a cada /auth/refresh;
 *   reutilizar um refresh token ja trocado devolve 401 ("inválido, expirado ou reutilizado").
 *   Por isso o refresh e serializado (na aba e entre abas) e o novo access token e repassado as outras abas.
 * - O access token e renovado antes de expirar (expires_in), sem esperar um 401.
 */
let accessToken = null
let expiresAt = 0 // epoch ms em que o access token expira
let lastRefreshAt = 0 // epoch ms da ultima sessao obtida (nesta aba ou recebida de outra)
let refreshTimer = null
let onUnauthorized = () => {}

const REFRESH_MARGIN_MS = 60_000 // renova 1 min antes de expirar
const LOCK_NAME = 'comarcas-auth-refresh'
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('comarcas-auth') : null

function scheduleRefresh() {
  clearTimeout(refreshTimer)
  refreshTimer = null
  if (!accessToken || !expiresAt) return
  const delay = Math.max(5_000, expiresAt - Date.now() - REFRESH_MARGIN_MS)
  refreshTimer = setTimeout(() => {
    refreshSession().catch(() => {
      /* 401 ja tratado em refreshSession; falha de rede tenta de novo no proximo 401 */
    })
  }, delay)
}

function applyToken(tok, { at = Date.now(), broadcast = true } = {}) {
  accessToken = tok?.access_token || null
  // expires_in e obrigatorio no contrato; fallback conservador de 5 min se vier ausente
  expiresAt = accessToken ? at + (Number(tok.expires_in) > 0 ? tok.expires_in * 1000 : 300_000) : 0
  lastRefreshAt = at
  scheduleRefresh()
  if (broadcast && channel && accessToken) {
    channel.postMessage({ type: 'token', access_token: accessToken, expires_in: tok.expires_in, at })
  }
}

/** Grava a TokenResponse do login (agenda a renovacao e avisa as outras abas). */
export const setSession = (tok) => applyToken(tok)

/** Limpa a sessao local; `broadcast` avisa as outras abas (logout). */
export function clearSession({ broadcast = true } = {}) {
  accessToken = null
  expiresAt = 0
  clearTimeout(refreshTimer)
  refreshTimer = null
  if (broadcast && channel) channel.postMessage({ type: 'logout' })
}

/** Compatibilidade: so define o token (sem validade conhecida). Prefira setSession/clearSession. */
export const setAccessToken = (t) => (t ? applyToken({ access_token: t }) : clearSession({ broadcast: false }))

export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn
}

channel?.addEventListener('message', ({ data }) => {
  if (data?.type === 'token') applyToken(data, { at: data.at, broadcast: false })
  else if (data?.type === 'logout') {
    clearSession({ broadcast: false })
    onUnauthorized()
  }
})

// timers ficam congelados em abas em segundo plano / celular bloqueado: ao voltar, renova se preciso
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && accessToken && Date.now() > expiresAt - REFRESH_MARGIN_MS) {
      refreshSession().catch(() => {})
    }
  })
}

export class ApiError extends Error {
  constructor(status, detail, body = null) {
    super(
      typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? detail.map((d) => d.msg).join('; ')
          : `Erro ${status}`,
    )
    this.status = status
    this.body = body // corpo JSON completo (ex.: LoteResponse no 422 dos lotes)
  }
}

function buildUrl(path, params) {
  const url = new URL(BASE + path, window.location.origin)
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v)
  }
  // URL completa: mantem host/porta quando BASE e absoluta (ex.: https://api...:8081)
  return url.toString()
}

// marca (so o horario, nunca o token) da ultima renovacao feita por qualquer aba
const MARCA = 'comarcas-auth-refreshed-at'
const lerMarca = () => {
  try {
    return Number(localStorage.getItem(MARCA)) || 0
  } catch {
    return 0
  }
}
const gravarMarca = (at) => {
  try {
    localStorage.setItem(MARCA, String(at))
  } catch {
    /* modo privado sem storage */
  }
}

/** Executa `fn` com exclusao mutua entre abas (Web Locks); sem suporte, executa direto. */
const withLock = (fn) =>
  typeof navigator !== 'undefined' && navigator.locks?.request ? navigator.locks.request(LOCK_NAME, fn) : fn()

let refreshing = null
/**
 * Renova o access token pelo cookie HttpOnly (POST /auth/refresh, corpo opcional).
 * Uma unica renovacao por vez nesta aba e entre abas: se outra aba renovou enquanto esperavamos o lock,
 * usa o token dela em vez de gastar (e invalidar por reuso) o refresh token rotacionado.
 * Rejeita com ApiError(401) se a sessao acabou (e chama o handler de nao autorizado).
 */
export function refreshSession() {
  const pedidoEm = Date.now()
  refreshing ??= withLock(async () => {
    // outra aba renovou enquanto esperavamos o lock? a marca no localStorage e sincrona,
    // o token chega pelo BroadcastChannel logo em seguida
    if (lerMarca() >= pedidoEm) {
      for (let i = 0; i < 30 && lastRefreshAt < pedidoEm; i++) await new Promise((ok) => setTimeout(ok, 50))
    }
    if (accessToken && lastRefreshAt >= pedidoEm) {
      return { access_token: accessToken, expires_in: Math.round((expiresAt - Date.now()) / 1000) }
    }
    const r = await fetch(BASE + '/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
    if (!r.ok) {
      let body = null
      try {
        body = await r.json()
      } catch {
        /* corpo vazio */
      }
      throw new ApiError(r.status, body?.detail || 'Sessão expirada', body)
    }
    const data = await r.json()
    const at = Date.now()
    applyToken(data, { at })
    gravarMarca(at)
    return data
  })
    .catch((e) => {
      // 401: refresh token invalido, expirado ou reutilizado -> sessao encerrada
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        clearSession({ broadcast: false })
        onUnauthorized()
      }
      throw e
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

// rotas de sessao que nunca disparam refresh ao receber 401 (/auth/me continua renovando normalmente)
const SEM_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout']

async function send(path, { params, method = 'GET', body, form, signal, accept = 'application/json' } = {}) {
  let tokenUsado = null
  const doFetch = () => {
    tokenUsado = accessToken
    return fetch(buildUrl(path, params), {
      method,
      signal,
      credentials: 'include',
      headers: {
        Accept: accept,
        // com FormData o navegador define o multipart/form-data (com boundary) sozinho
        ...(body && !form ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: form ?? (body ? JSON.stringify(body) : undefined),
    })
  }

  // token perto de expirar (ex.: aba acordou agora): renova antes para nao gastar um 401
  if (accessToken && expiresAt && Date.now() > expiresAt - 5_000 && !SEM_REFRESH.includes(path)) {
    await refreshSession().catch(() => {})
  }

  let res = await doFetch()
  if (res.status === 401 && !SEM_REFRESH.includes(path)) {
    // se outra requisicao ja trocou o token enquanto esta estava em voo, so repete com o novo
    if (!accessToken || accessToken === tokenUsado) {
      try {
        await refreshSession()
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) throw new ApiError(401, 'Sessão expirada')
        throw e // falha de rede no refresh: nao derruba a sessao
      }
    }
    res = await doFetch()
    if (res.status === 401) {
      clearSession({ broadcast: false })
      onUnauthorized()
      throw new ApiError(401, 'Sessão expirada')
    }
  }
  if (!res.ok) {
    let body = null
    try {
      body = await res.json()
    } catch {
      /* corpo vazio */
    }
    throw new ApiError(res.status, body?.detail, body)
  }
  return res
}

/** Requisicao JSON autenticada; tenta renovar o token uma vez em caso de 401. */
export async function request(path, opts = {}) {
  const res = await send(path, opts)
  if (res.status === 204) return null
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

/** Envia multipart/form-data (ex.: upload de arquivo) e devolve o JSON da resposta. */
export async function upload(path, form, method = 'PUT') {
  const res = await send(path, { method, form })
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

/** Busca um arquivo autenticado (path relativo a API, pode conter query) como Blob. */
export async function fetchBlob(path, accept = '*/*') {
  const res = await send(path, { accept })
  return res.blob()
}

/** Nome do arquivo informado pelo servidor (Content-Disposition), se houver. */
const nomeDoArquivo = (res) => {
  const cd = res.headers.get('Content-Disposition') || ''
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)
  return m ? decodeURIComponent(m[1]) : null
}

/** Baixa um arquivo autenticado (ex.: PDF) e dispara o download no navegador. */
export async function download(path, params, filename) {
  const res = await send(path, { params, accept: 'application/pdf' })
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = nomeDoArquivo(res) || filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Executa `fn` em cada item com no maximo `limit` chamadas simultaneas. Nunca rejeita. */
export async function pool(items, limit, fn) {
  const out = new Array(items.length)
  let i = 0
  const worker = async () => {
    while (i < items.length) {
      const idx = i++
      try {
        out[idx] = { ok: true, value: await fn(items[idx], idx) }
      } catch (error) {
        out[idx] = { ok: false, error }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

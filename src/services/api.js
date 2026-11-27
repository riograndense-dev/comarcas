const BASE = import.meta.env.VITE_API_URL || '/api'

let accessToken = null
let onUnauthorized = () => {}

export const setAccessToken = (t) => {
  accessToken = t
}
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn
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
  return url.pathname + url.search
}

let refreshing = null
export async function refreshSession() {
  refreshing ??= fetch(BASE + '/auth/refresh', { method: 'POST', credentials: 'include' })
    .then(async (r) => {
      if (!r.ok) throw new ApiError(r.status, 'Sessão expirada')
      const data = await r.json()
      accessToken = data.access_token
      return data
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

async function send(path, { params, method = 'GET', body, form, signal, accept = 'application/json' } = {}) {
  const doFetch = () =>
    fetch(buildUrl(path, params), {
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

  let res = await doFetch()
  if (res.status === 401 && !path.startsWith('/auth/')) {
    try {
      await refreshSession()
      res = await doFetch()
    } catch {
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

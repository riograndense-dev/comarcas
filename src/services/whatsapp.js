import { fetchBlob, request } from './api'
import { nomeMes } from '../utils/dates'
import { atingimento, fmtBRL, fmtInt, fmtPct, num } from '../utils/format'

/**
 * Envio dos relatorios de comissao pelo WhatsApp da COMARCA.
 *  - Sessao e envio: servico de WhatsApp (docs/wpp.jsonc) via proxy /wpp do backend.
 *  - Envio pelo servidor e historico: /comissao/envios (pedido-whatsapp.md). Sem envio automatico:
 *    todo envio e disparado na hora por um administrador.
 *    Enquanto essas rotas nao existirem (404/405), a aba usa o envio pelo navegador.
 */

const WPP = '/wpp/api/v1/comarca'

// ---------- sessao do WhatsApp da COMARCA ----------
export const sessao = {
  status: () => request(`${WPP}/session/status`),
  qr: () => request(`${WPP}/session/qr`),
  reconectar: () => request(`${WPP}/session/reconnect`, { method: 'POST' }),
  desconectar: () => request(`${WPP}/session/logout`, { method: 'POST' }),
}

export const STATUS_SESSAO = {
  connected: { label: 'Conectado', color: '#4f7d42' },
  connecting: { label: 'Conectando…', color: '#c9a516' },
  awaiting_qr: { label: 'Aguardando leitura do QR Code', color: '#c9a516' },
  disconnected: { label: 'Desconectado', color: '#ba2020' },
  logged_out: { label: 'Desvinculado', color: '#ba2020' },
}

// ---------- celular ----------
/** Apenas digitos; acrescenta o DDI 55 em numeros nacionais (10 ou 11 digitos). */
export function normalizarCelular(v) {
  const d = String(v || '').replace(/\D/g, '')
  if (!d) return ''
  return d.length === 10 || d.length === 11 ? `55${d}` : d
}
export const celularValido = (v) => {
  const d = normalizarCelular(v)
  return d.length >= 12 && d.length <= 15
}
export const fmtCelular = (v) => {
  const d = normalizarCelular(v)
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : d
}

/** Grava o telefone em /admin/vendedores (PUT; se o vendedor nao existir localmente, POST). */
export async function salvarTelefone(codusur, nome, telefone) {
  const TELEFONE = normalizarCelular(telefone) || null
  try {
    return await request(`/admin/vendedores/${codusur}`, { method: 'PUT', body: { TELEFONE } })
  } catch (e) {
    if (e.status !== 404) throw e
    return request('/admin/vendedores', { method: 'POST', body: { CODUSUR: codusur, NOME: nome || `Vendedor ${codusur}`, TELEFONE } })
  }
}

// ---------- legenda ----------
export const LEGENDA_PADRAO =
  'Olá, {nome}! Segue seu relatório de comissão de {mes}.\nFaturamento: {faturamento} ({percentual} da meta) · Comissão: {comissao} · Mapa da Mina: {mapa_da_mina}.'
export const LEGENDA_MAX = 1024

export const VARIAVEIS = [
  ['nome', 'nome do vendedor'],
  ['mes', 'mês do relatório'],
  ['faturamento', 'faturamento realizado'],
  ['meta', 'meta de faturamento'],
  ['percentual', 'atingimento do faturamento'],
  ['clientes', 'clientes positivados / meta'],
  ['comissao', 'comissão final'],
  ['mapa_da_mina', 'liberado ou bloqueado'],
]

/** Preenche as variaveis da legenda com os dados do relatorio (mesma regra pedida ao backend, E4). */
export function montarLegenda(modelo, { nome, ym, rel }) {
  const f = rel?.faturamento
  const c = rel?.clientes
  const pct = atingimento(f)
  const vals = {
    nome: nome || '',
    mes: nomeMes(ym),
    faturamento: rel ? fmtBRL(f.realizado) : '—',
    meta: rel && num(f.meta) > 0 ? fmtBRL(f.meta) : 'sem meta',
    percentual: pct == null ? '—' : fmtPct(pct, 1),
    clientes: rel ? `${fmtInt(c.realizado)}${num(c.meta) > 0 ? ` de ${fmtInt(c.meta)}` : ''}` : '—',
    comissao: rel ? fmtBRL(rel.comissao_final) : '—',
    mapa_da_mina: rel ? (rel.mina_liberada ? 'liberado' : 'bloqueado') : '—',
  }
  return String(modelo || '')
    .replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m))
    .slice(0, LEGENDA_MAX)
}

// ---------- envio pelo navegador (contrato atual) ----------
const PDF_MAX_BASE64 = 7_340_098
const LOTE = 10

const blobParaDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

/** Baixa o PDF do relatorio e devolve { nomeArquivo, pdfBase64 (data URL) }. */
export async function pdfDoRelatorio(codusur, { ano, mes, codfilial = 1 }) {
  const qs = new URLSearchParams({ ano, mes, codfilial }).toString()
  const blob = await fetchBlob(`/comissao/relatorio/${codusur}/pdf?${qs}`, 'application/pdf')
  const pdfBase64 = await blobParaDataUrl(new Blob([blob], { type: 'application/pdf' }))
  if (pdfBase64.length > PDF_MAX_BASE64) throw Object.assign(new Error('PDF maior que o limite do WhatsApp'), { codigo: 'PDF_GRANDE_DEMAIS' })
  return { nomeArquivo: `comissao_${codusur}_${ano}_${String(mes).padStart(2, '0')}.pdf`, pdfBase64 }
}

/** POST reports/send; em 413 divide o lote ao meio e tenta de novo. Devolve os results na ordem dos itens. */
async function enviarLote(itens) {
  try {
    const r = await request(`${WPP}/reports/send`, { method: 'POST', body: { relatorios: itens } })
    return r?.results || []
  } catch (e) {
    if (e.status === 413 && itens.length > 1) {
      const meio = Math.ceil(itens.length / 2)
      const a = await enviarLote(itens.slice(0, meio))
      const b = await enviarLote(itens.slice(meio))
      return [...a, ...b.map((x) => ({ ...x, index: x.index + meio }))]
    }
    throw e
  }
}

/**
 * Envio pelo navegador. destinatarios: [{ codusur, nome, celular, legenda }].
 * onProgresso({ etapa, feitos, total, codusur, resultado }) a cada vendedor.
 * Retorna [{ codusur, nome, celular, status: 'sent'|'failed', errorCode, sentAt }].
 */
export async function enviarPeloNavegador(destinatarios, competencia, onProgresso = () => {}) {
  const resultados = []
  const total = destinatarios.length
  for (let i = 0; i < destinatarios.length; i += LOTE) {
    const grupo = destinatarios.slice(i, i + LOTE)
    const prontos = []
    for (const d of grupo) {
      onProgresso({ etapa: 'pdf', feitos: resultados.length, total, codusur: d.codusur })
      try {
        const pdf = await pdfDoRelatorio(d.codusur, competencia)
        prontos.push({ d, item: { celular: normalizarCelular(d.celular), nomeArquivo: pdf.nomeArquivo, legenda: d.legenda, pdfBase64: pdf.pdfBase64 } })
      } catch (e) {
        const r = { codusur: d.codusur, nome: d.nome, celular: d.celular, status: 'failed', errorCode: e.codigo || 'PDF_FALHOU', detalhe: e.message }
        resultados.push(r)
        onProgresso({ etapa: 'pdf', feitos: resultados.length, total, codusur: d.codusur, resultado: r })
      }
    }
    if (!prontos.length) continue
    onProgresso({ etapa: 'envio', feitos: resultados.length, total })
    try {
      const res = await enviarLote(prontos.map((p) => p.item))
      prontos.forEach((p, idx) => {
        const x = res.find((y) => y.index === idx) || res[idx]
        resultados.push({
          codusur: p.d.codusur, nome: p.d.nome, celular: p.item.celular,
          status: x?.status || 'failed', errorCode: x?.errorCode || (x ? null : 'SEM_RESPOSTA'), sentAt: x?.sentAt || null,
        })
      })
    } catch (e) {
      for (const p of prontos) {
        resultados.push({ codusur: p.d.codusur, nome: p.d.nome, celular: p.item.celular, status: 'failed', errorCode: `HTTP_${e.status || 'ERRO'}`, detalhe: e.message })
      }
      // sessao caiu/lote invalido: nao adianta continuar
      if (e.status === 409 || e.status === 503 || e.status === 422) {
        for (const d of destinatarios.slice(i + LOTE)) {
          resultados.push({ codusur: d.codusur, nome: d.nome, celular: d.celular, status: 'failed', errorCode: 'NAO_ENVIADO', detalhe: e.message })
        }
        onProgresso({ etapa: 'fim', feitos: total, total })
        return resultados
      }
    }
    onProgresso({ etapa: 'envio', feitos: resultados.length, total })
  }
  onProgresso({ etapa: 'fim', feitos: total, total })
  return resultados
}

// ---------- /comissao/envios (pedido-whatsapp.md) ----------
/** null quando a rota ainda nao existe no backend (404/405). */
const opcional = (p) => p.catch((e) => {
  if (e.status === 404 || e.status === 405) return null
  throw e
})

export const envios = {
  historico: (params) => opcional(request('/comissao/envios', { params: { pagina: 1, limite: 20, ...params } })),
  /** Envio instantaneo feito pelo servidor (E1). null se a rota nao existir -> usar o envio pelo navegador. */
  enviar: (body) => opcional(request('/comissao/envios', { method: 'POST', body })),
}

export const ERROS_ENVIO = {
  SEM_CELULAR: 'Vendedor sem celular cadastrado',
  CELULAR_INVALIDO: 'Celular inválido',
  PDF_FALHOU: 'Não foi possível gerar o PDF',
  PDF_GRANDE_DEMAIS: 'PDF maior que o limite do WhatsApp',
  SESSION_NOT_CONNECTED: 'WhatsApp da COMARCA desconectado',
  NAO_ENVIADO: 'Envio interrompido',
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const int = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

export const num = (v) => (v == null || v === '' ? 0 : Number(v) || 0)
export const fmtBRL = (v) => brl.format(num(v))
export const fmtInt = (v) => int.format(num(v))
export const fmtCompact = (v) => compact.format(num(v))
export const fmtPct = (v, d = 1) => `${num(v).toFixed(d).replace('.', ',')}%`
export const pctOf = (part, total) => (total > 0 ? (num(part) / total) * 100 : 0)

/**
 * Margem de lucro (em %) = LUCRO / VLVENDA. Calculada aqui, e nao lida de MARGEM da API,
 * porque o OpenAPI nao documenta a unidade de MARGEM (fracao ou %). null sem venda.
 */
export const margemPct = (lucro, venda) => (num(venda) > 0 ? (num(lucro) / num(venda)) * 100 : null)

export const fmtDate = (iso) => {
  if (!iso) return '-'
  const [y, m, d] = String(iso).slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/** Variacao percentual atual x anterior (null se sem base). */
export const delta = (atual, anterior) =>
  num(anterior) > 0 ? ((num(atual) - num(anterior)) / num(anterior)) * 100 : null

/** Atingimento (em %) de um CumprimentoMeta { meta, realizado, percentual }; null sem meta. */
export const atingimento = (c) => {
  if (!c) return null
  if (num(c.meta) > 0) return (num(c.realizado) / num(c.meta)) * 100
  return c.percentual == null ? null : num(c.percentual)
}

export const nomeOu = (nome, cod, prefixo = 'Cód.') => (nome && String(nome).trim()) || `${prefixo} ${cod}`

export function toCSV(rows, columns) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = columns.map((c) => esc(c.label)).join(';')
  const body = rows.map((r) => columns.map((c) => esc(c.value(r))).join(';'))
  return '﻿' + [head, ...body].join('\r\n')
}

export function downloadCSV(filename, rows, columns) {
  const blob = new Blob([toCSV(rows, columns)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

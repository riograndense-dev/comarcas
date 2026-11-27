import { DateTime } from 'luxon'

/**
 * Velas de variacao: cada vela vai do valor do periodo anterior (abertura)
 * ao valor do periodo atual (fechamento). Verde = subiu, vermelho = caiu.
 * bucket: 'day' | 'week' | 'month'. Em 'day' os dias sem venda (domingos/feriados) sao ignorados.
 */
export function toOHLC(serie, bucket = 'day', field = 'VLVENDA') {
  const totals = new Map()
  for (const p of serie) {
    const k = DateTime.fromISO(p.DATA).startOf(bucket).toMillis()
    totals.set(k, (totals.get(k) || 0) + (Number(p[field]) || 0))
  }
  let pts = [...totals.entries()].sort((a, b) => a[0] - b[0])
  if (bucket === 'day') pts = pts.filter(([, v]) => v > 0)
  return pts.map(([x, c], i) => {
    const o = i === 0 ? c : pts[i - 1][1]
    return { x, o, h: Math.max(o, c), l: Math.min(o, c), c, sum: c }
  })
}

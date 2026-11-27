import { DateTime } from 'luxon'

// Datas sempre no fuso local (Luxon), nunca via toISOString() (UTC pode trocar o dia).
export const iso = (dt) => dt.toISODate()
export const today = () => DateTime.now().startOf('day')
export const hojeIso = () => iso(today())

/** 'YYYY-MM' do mes atual (local). */
export const mesAtual = () => today().toFormat('yyyy-MM')

/** { ano, mes } numericos (mes 1-12) a partir de 'YYYY-MM'. */
export const anoMes = (ym) => {
  const [ano, mes] = ym.split('-').map(Number)
  return { ano, mes }
}

/** Mes inteiro: { datai: 1o dia, dataf: ultimo dia }. */
export function periodoDoMes(ym) {
  const ini = DateTime.fromISO(`${ym}-01`)
  return { datai: iso(ini), dataf: iso(ini.endOf('month').startOf('day')) }
}

export const shiftMes = (ym, n) => DateTime.fromISO(`${ym}-01`).plus({ months: n }).toFormat('yyyy-MM')

/** Os `n` meses que terminam em `ym` (inclusive), do mais antigo ao mais recente. */
export const ultimosMeses = (ym, n) => Array.from({ length: n }, (_, i) => shiftMes(ym, i - n + 1))

/** "Novembro/2026" */
export const nomeMes = (ym) => {
  const s = DateTime.fromISO(`${ym}-01`).setLocale('pt-BR').toFormat("LLLL'/'yyyy")
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** "nov/26" */
export const mesCurto = (ym) => DateTime.fromISO(`${ym}-01`).setLocale('pt-BR').toFormat('LLL/yy')

export const eachDay = (datai, dataf) => {
  const out = []
  for (let d = DateTime.fromISO(datai); d <= DateTime.fromISO(dataf); d = d.plus({ days: 1 })) out.push(d)
  return out
}

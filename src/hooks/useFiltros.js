import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { anoMes, hojeIso, mesAtual, periodoDoMes } from '../utils/dates'

/**
 * A comissao e MENSAL: meta = soma de PCMETARCA do mes; vendas = do dia 1 ao fim do mes
 * (no mes corrente, acumulado ate agora). Metas de marca e de clientes sao mensais.
 * Mes ('YYYY-MM', padrao: mes atual), filial e supervisor vivem na URL.
 *  - `ano`/`mes`: para /comissao/relatorio
 *  - `periodo` { datai, dataf, ... }: o mes inteiro, para as rotas /comarcas (so pedidos faturados)
 *  - `ate`: ultimo dia ja decorrido do mes (hoje no mes corrente)
 */
export function useFiltros() {
  const [params, setParams] = useSearchParams()
  const ym = params.get('mes') || mesAtual()
  const { ano, mes } = anoMes(ym)
  const codfilial = Number(params.get('filial') || 1)
  const codsupervisor = params.get('sup') || ''

  const periodo = useMemo(
    () => ({ ...periodoDoMes(ym), codfilial, codsupervisor: codsupervisor || undefined }),
    [ym, codfilial, codsupervisor],
  )
  const atual = ym === mesAtual()
  const ate = atual ? hojeIso() : periodo.dataf

  const update = useCallback(
    (patch) => {
      const next = new URLSearchParams(params)
      for (const [k, v] of Object.entries(patch)) {
        if (v === '' || v == null) next.delete(k)
        else next.set(k, v)
      }
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  return { ym, ano, mes, atual, ate, codfilial, codsupervisor, periodo, update, search: params.toString() }
}

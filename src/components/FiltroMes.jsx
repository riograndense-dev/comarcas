import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useAsync } from '../hooks/useAsync'
import { useFiltros } from '../hooks/useFiltros'
import { getSupervisores } from '../services/comissao'
import { mesAtual, nomeMes, shiftMes } from '../utils/dates'
import { inputCls } from './ui'

/** Filtros globais: mes (comissao mensal), filial e supervisor — sincronizados com a URL. */
export default function FiltroMes({ showSupervisor = true, label = 'Mês', children }) {
  const { ym, atual, codfilial, codsupervisor, update } = useFiltros()
  const { data: sups } = useAsync(() => getSupervisores(), 'sups')
  const ir = (m) => update({ mes: m === mesAtual() ? '' : m })
  const btn = 'rounded-lg bg-white p-1.5 ring-1 ring-grafite/10 hover:bg-campeiro-50 disabled:opacity-40'

  return (
    <form onSubmit={(e) => e.preventDefault()}
      className="mb-6 flex flex-wrap items-end gap-3 rounded-xl2 bg-marfim-soft p-3 ring-1 ring-grafite/5">
      <div className="text-xs font-medium">
        {label}
        <div className="mt-0.5 flex items-center gap-1">
          <button type="button" aria-label="Mês anterior" className={btn} onClick={() => ir(shiftMes(ym, -1))}><ChevronLeft size={16} /></button>
          <input type="month" className={inputCls} value={ym} aria-label={label}
            onChange={(e) => e.target.value && ir(e.target.value)} />
          <button type="button" aria-label="Próximo mês" className={btn} onClick={() => ir(shiftMes(ym, 1))}><ChevronRight size={16} /></button>
          {!atual && (
            <button type="button" onClick={() => ir(mesAtual())}
              className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-grafite/10 hover:bg-campeiro-50">Mês atual</button>
          )}
        </div>
      </div>
      <label className="text-xs font-medium">
        Filial
        <input type="number" min="1" className={`${inputCls} mt-0.5 block w-20`} value={codfilial}
          onChange={(e) => update({ filial: e.target.value })} />
      </label>
      {showSupervisor && (
        <label className="text-xs font-medium">
          Supervisor
          <select className={`${inputCls} mt-0.5 block`} value={codsupervisor} onChange={(e) => update({ sup: e.target.value })}>
            <option value="">Todos</option>
            {(sups || []).map((s) => (
              <option key={s.CODSUPERVISOR} value={s.CODSUPERVISOR}>{s.NOME || `Supervisor ${s.CODSUPERVISOR}`}</option>
            ))}
          </select>
        </label>
      )}
      {children}
      <span className="ml-auto text-xs text-grafite-card/70">{nomeMes(ym)}{atual ? ' · em andamento (acumulado até hoje)' : ''}</span>
    </form>
  )
}

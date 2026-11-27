import { CATEGORIAS } from '../services/comissao'

/** Seletor P (proteína) / M (mix) / nenhuma, para a tabela produtos da comissão. */
export default function CategoriaPicker({ value, onChange, disabled }) {
  const opts = [{ v: 'P', ...CATEGORIAS.P }, { v: 'M', ...CATEGORIAS.M }, { v: '', label: '—', color: '#5c615a' }]
  return (
    <div role="group" aria-label="Categoria da comissão" className="inline-flex rounded-lg bg-marfim-soft p-0.5 text-[11px] font-semibold">
      {opts.map((o) => (
        <button key={o.v || 'none'} type="button" disabled={disabled} aria-pressed={value === o.v} onClick={() => value !== o.v && onChange(o.v)}
          className="rounded-md px-2 py-0.5 transition-colors disabled:opacity-50"
          style={value === o.v ? { background: o.color, color: '#fdfae7' } : { color: o.color }}>
          {o.v ? o.label : 'Nenhuma'}
        </button>
      ))}
    </div>
  )
}

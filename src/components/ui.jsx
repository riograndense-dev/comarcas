import { ArrowDownRight, ArrowUpRight, Loader2, Minus } from 'lucide-react'
import { useLogoMarca } from '../hooks/useLogoMarca'
import { fmtBRL, fmtPct, margemPct } from '../utils/format'

export const PALETTE = [
  '#4f7d42', '#d9ca29', '#9c1210', '#709d61', '#252823', '#b7d88e',
  '#e64343', '#304e2a', '#98bd8a', '#8a7a12', '#6e9e45', '#5c615a',
]
export const GREEN = '#4f7d42'
export const RED = '#ba2020'
export const YELLOW = '#d9ca29'

export function Card({ title, subtitle, actions, children, className = '' }) {
  return (
    <section className={`rounded-xl2 bg-white/70 p-4 shadow-card ring-1 ring-grafite/5 sm:p-5 ${className}`}>
      {(title || actions) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="font-display text-lg font-semibold text-campeiro-900">{title}</h2>}
            {subtitle && <p className="text-xs text-grafite-card/80">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-marfim-soft p-0.5 text-xs font-medium">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-2.5 py-1 transition-colors ${
            value === o.value ? 'bg-campeiro-600 text-marfim shadow-sm' : 'text-grafite-soft hover:bg-campeiro-50'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Delta({ value }) {
  if (value == null) return <span className="text-xs text-grafite-card/60">sem base anterior</span>
  const Icon = value > 0.05 ? ArrowUpRight : value < -0.05 ? ArrowDownRight : Minus
  const color = value > 0.05 ? 'text-campeiro-600' : value < -0.05 ? 'text-pampa-600' : 'text-grafite-card'
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${color}`}>
      <Icon size={14} aria-hidden /> {fmtPct(Math.abs(value))} <span className="font-normal text-grafite-card/70">vs. período anterior</span>
    </span>
  )
}

export function Kpi({ label, value, hint, delta, icon: Icon }) {
  return (
    <div className="rounded-xl2 bg-white/70 p-4 shadow-card ring-1 ring-grafite/5">
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-grafite-card/80">
        {label}
        {Icon && <Icon size={16} className="text-campeiro-500" aria-hidden />}
      </div>
      <div className="mt-1 font-display text-2xl font-semibold text-campeiro-900">{value}</div>
      {delta !== undefined ? <Delta value={delta} /> : hint && <div className="text-xs text-grafite-card/80">{hint}</div>}
    </div>
  )
}

export function Loading({ label = 'Carregando…' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-grafite-card/80" role="status">
      <Loader2 className="animate-spin" size={18} aria-hidden /> {label}
    </div>
  )
}

export function ErrorBox({ error }) {
  if (!error) return null
  return (
    <div role="alert" className="rounded-lg border border-pampa-300/40 bg-pampa-300/10 p-3 text-sm text-pampa-600">
      Não foi possível carregar os dados: {error.message}
    </div>
  )
}

/** Barra de porcentagem horizontal simples (0-100). */
export function PctBar({ value, color = GREEN }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-full min-w-16 rounded-full bg-marfim-soft">
        <div className="h-2 rounded-full" style={{ width: `${v}%`, background: color }} />
      </div>
      <span className="w-12 text-right text-xs tabular-nums">{fmtPct(value)}</span>
    </div>
  )
}

export function Th({ children, align = 'right', onClick, active, dir }) {
  return (
    <th
      scope="col"
      onClick={onClick}
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
      className={`whitespace-nowrap px-3 py-2 text-xs font-semibold uppercase tracking-wide text-grafite-card/80 ${
        align === 'left' ? 'text-left' : 'text-right'
      } ${onClick ? 'cursor-pointer select-none hover:text-campeiro-600' : ''}`}
    >
      {children}
      {active && (dir === 'asc' ? ' ▲' : ' ▼')}
    </th>
  )
}

export const Table = ({ children }) => (
  <div className="overflow-x-auto">
    <table className="w-full border-collapse text-sm tabular-nums">{children}</table>
  </div>
)
export const Tr = ({ children, onClick }) => (
  <tr
    onClick={onClick}
    className={`border-t border-grafite/5 ${onClick ? 'cursor-pointer hover:bg-campeiro-50' : ''}`}
  >
    {children}
  </tr>
)
export const Td = ({ children, align = 'right', className = '', ...rest }) => (
  <td {...rest} className={`px-3 py-2 ${align === 'left' ? 'text-left' : 'text-right'} ${className}`}>{children}</td>
)

export const inputCls =
  'rounded-lg border border-grafite/15 bg-white px-2 py-1.5 text-sm focus:border-campeiro-500 disabled:bg-marfim-soft'

export function Btn({ children, variant = 'primary', className = '', ...props }) {
  const v = {
    primary: 'bg-campeiro-600 text-marfim hover:bg-campeiro-700',
    ghost: 'bg-white text-grafite ring-1 ring-grafite/10 hover:bg-campeiro-50',
    danger: 'bg-white text-pampa-600 ring-1 ring-pampa-300/40 hover:bg-pampa-300/10',
  }[variant]
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${v} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function Badge({ children, color = '#4f7d42', title }) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ color, background: `${color}1a`, boxShadow: `inset 0 0 0 1px ${color}40` }}
    >
      {children}
    </span>
  )
}

/** Margem de lucro (LUCRO / VLVENDA) com o lucro em R$ embaixo; negativa em vermelho. */
export function Margem({ lucro, venda, inline = false }) {
  const m = margemPct(lucro, venda)
  if (m == null) return <span className="text-grafite-card/50">—</span>
  const color = m < 0 ? RED : undefined
  if (inline) return <span className="tabular-nums" style={{ color }}>{fmtPct(m)} · {fmtBRL(lucro)}</span>
  return (
    <span className="inline-flex flex-col items-end tabular-nums" title={`Lucro ${fmtBRL(lucro)} sobre ${fmtBRL(venda)} faturados`}>
      <b style={{ color }}>{fmtPct(m)}</b>
      <span className="text-[11px] font-normal text-grafite-card/60">{fmtBRL(lucro)}</span>
    </span>
  )
}

/** Barra realizado x meta. Passa de 100% marcando a linha da meta. */
export function MetaBar({ realizado, meta, pct, color, fmt = (v) => v, compact = false }) {
  const has = pct != null
  const w = has ? Math.min(100, pct) : 0
  return (
    <div className="min-w-28">
      <div className="relative h-2 w-full rounded-full bg-marfim-soft">
        <div className="h-2 rounded-full transition-[width]" style={{ width: `${w}%`, background: color }} />
      </div>
      {!compact && (
        <div className="mt-0.5 flex justify-between gap-2 text-[11px] tabular-nums text-grafite-card/80">
          <span>{fmt(realizado)}{meta ? ` / ${fmt(meta)}` : ''}</span>
          <b style={{ color }}>{has ? fmtPct(pct, 0) : 'sem meta no mês'}</b>
        </div>
      )}
    </div>
  )
}

/**
 * Logo da marca. `imagemUrl` = imagem_url de /comissao/marcas (rota autenticada, carregada como blob);
 * `src` = URL ja pronta (ex.: pre-visualizacao local). Sem imagem: iniciais da marca.
 * `ring` = cor opcional do contorno (ex.: atingimento da meta).
 */
export function MarcaLogo({ imagemUrl, src, nome, size = 40, ring, title }) {
  const blob = useLogoMarca(src ? null : imagemUrl)
  const url = src || blob
  const ini = String(nome || '?').split(/\s+/).slice(0, 2).map((p) => p[0]).join('')
  const style = { width: size, height: size, ...(ring ? { boxShadow: `0 0 0 2px ${ring}` } : {}) }
  return url ? (
    <img src={url} alt="" title={title} width={size} height={size} loading="lazy"
      className="shrink-0 rounded-lg bg-white object-contain ring-1 ring-grafite/10" style={style} />
  ) : (
    <span aria-hidden={!title} title={title}
      className="grid shrink-0 place-items-center rounded-lg bg-campeiro-50 font-display font-semibold text-campeiro-700 ring-1 ring-grafite/10"
      style={{ ...style, fontSize: Math.max(9, size * 0.32) }}>
      {ini}
    </span>
  )
}

export function Empty({ children }) {
  return <p className="py-10 text-center text-sm text-grafite-card/70">{children}</p>
}

/** Aviso de resultado de gravacao (ok/erro). */
export function Notice({ notice, onClose }) {
  if (!notice) return null
  const err = notice.type === 'error'
  return (
    <div role="status" className={`flex items-start justify-between gap-3 rounded-lg p-3 text-sm ring-1 ${
      err ? 'bg-pampa-300/10 text-pampa-600 ring-pampa-300/40' : 'bg-campeiro-50 text-campeiro-700 ring-campeiro-200'}`}>
      <span>{notice.text}</span>
      {onClose && <button type="button" className="text-xs underline" onClick={onClose}>fechar</button>}
    </div>
  )
}

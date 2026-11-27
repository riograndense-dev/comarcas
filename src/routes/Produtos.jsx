import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import CategoriaPicker from '../components/CategoriaPicker'
import { Badge, Btn, Card, Empty, ErrorBox, Loading, Notice, Table, Td, Th, Tr, inputCls } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { useSort } from '../hooks/useSort'
import { sortRows } from '../utils/sort'
import { CATEGORIAS, comissao, falhas, getCatalogo, indexBy, salvarCategorias } from '../services/comissao'
import { fmtInt } from '../utils/format'

const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b))

export default function Produtos() {
  const cat = useAsync(() => getCatalogo(), 'catalogo')
  const cls = useAsync(() => comissao.produtos.list(), 'produtos')
  const [f, setF] = useState({ q: '', dep: '', categoria: '', marca: '', classe: 'todos' })
  const [sel, setSel] = useState(() => new Set())
  const [n, setN] = useState(100)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [sort, th] = useSort('DESCRICAO', 'asc')

  const model = useMemo(() => {
    if (!cat.data || !cls.data) return null
    const idx = indexBy(cls.data, 'codprod')
    const noCatalogo = new Set(cat.data.map((p) => String(p.CODPROD)))
    const rows = cat.data.map((p) => ({ ...p, cat: idx.get(String(p.CODPROD))?.categoria_meta || '' }))
    const fora = cls.data.filter((x) => !noCatalogo.has(String(x.codprod)))
    const deps = new Map()
    for (const r of rows) {
      const d = r.DEPARTAMENTO || '—'
      const e = deps.get(d) || { dep: d, total: 0, P: 0, M: 0, '': 0 }
      e.total++
      e[r.cat]++
      deps.set(d, e)
    }
    return {
      rows,
      fora,
      deps: [...deps.values()].sort((a, b) => b.total - a.total),
      opts: { dep: uniq(rows.map((r) => r.DEPARTAMENTO)), categoria: uniq(rows.map((r) => r.CATEGORIA)), marca: uniq(rows.map((r) => r.MARCA)) },
    }
  }, [cat.data, cls.data])

  const filtrados = useMemo(() => {
    if (!model) return []
    const q = f.q.trim().toLowerCase()
    return sortRows(
      model.rows.filter(
        (r) =>
          (!q || String(r.DESCRICAO).toLowerCase().includes(q) || String(r.CODPROD) === q) &&
          (!f.dep || r.DEPARTAMENTO === f.dep) &&
          (!f.categoria || r.CATEGORIA === f.categoria) &&
          (!f.marca || r.MARCA === f.marca) &&
          (f.classe === 'todos' || r.cat === f.classe),
      ),
      sort,
    )
  }, [model, f, sort])

  const set = (patch) => {
    setF((o) => ({ ...o, ...patch }))
    setN(100)
  }

  const aplicar = async (itens, nova, label) => {
    setBusy(true)
    const res = await salvarCategorias(itens.map((p) => ({ codprod: p.CODPROD ?? p.codprod, atual: p.cat ?? p.categoria_meta, nova })))
    setBusy(false)
    const errs = falhas(res)
    setNotice(errs.length
      ? { type: 'error', text: `Nada foi gravado (${errs.length} erro(s)): ${errs.slice(0, 3).join('; ')}` }
      : { type: 'ok', text: `${itens.length} produto(s) ${label}.` })
    if (!errs.length) setSel(new Set())
    cls.reload()
  }
  const selecionados = () => model.rows.filter((r) => sel.has(r.CODPROD))
  const toggle = (id) => setSel((o) => { const s = new Set(o); if (s.has(id)) s.delete(id); else s.add(id); return s })

  const error = cat.error || cls.error
  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-semibold text-campeiro-900">Produtos da comissão</h1>
        <p className="text-sm text-grafite-card/80">
          Classifique os produtos em <b style={{ color: CATEGORIAS.P.color }}>Proteína</b> ou <b style={{ color: CATEGORIAS.M.color }}>Mix</b> (tabela produtos). Base: catálogo do WinThor/iSA. Produtos sem estoque na filial 1 não aparecem e não podem ser classificados; a classificação de quem zerou o estoque continua gravada e volta quando houver estoque.
        </p>
      </header>
      <ErrorBox error={error} />
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {!model && !error && <Loading label="Carregando catálogo completo…" />}
      {model && (
        <>
          <Card title="Classificação por departamento" subtitle="Clique num departamento para filtrar e classificar em lote">
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {model.deps.map((d) => (
                <li key={d.dep}>
                  <button type="button" onClick={() => set({ dep: d.dep === '—' ? '' : d.dep, classe: 'todos' })}
                    className={`w-full rounded-lg p-2.5 text-left ring-1 transition hover:bg-campeiro-50 ${f.dep === d.dep ? 'bg-campeiro-50 ring-campeiro-400' : 'bg-white ring-grafite/10'}`}>
                    <div className="flex justify-between text-sm font-semibold"><span className="truncate">{d.dep}</span><span className="tabular-nums text-grafite-card/70">{d.total}</span></div>
                    <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-marfim-soft" aria-hidden>
                      <div style={{ width: `${(d.P / d.total) * 100}%`, background: CATEGORIAS.P.color }} />
                      <div style={{ width: `${(d.M / d.total) * 100}%`, background: CATEGORIAS.M.color }} />
                    </div>
                    <div className="mt-1 text-[11px] tabular-nums text-grafite-card/80">P {d.P} · M {d.M} · sem {d['']}</div>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Catálogo" subtitle={`${fmtInt(filtrados.length)} de ${fmtInt(model.rows.length)} produtos no filtro`}>
            <div className="mb-3 flex flex-wrap items-end gap-2 text-xs">
              <label className="font-medium">Busca
                <span className="mt-0.5 flex items-center gap-1"><Search size={14} className="text-grafite-card/60" aria-hidden />
                  <input type="search" className={inputCls} placeholder="Descrição ou código" value={f.q} onChange={(e) => set({ q: e.target.value })} />
                </span>
              </label>
              {[['dep', 'Departamento'], ['categoria', 'Categoria'], ['marca', 'Marca']].map(([k, label]) => (
                <label key={k} className="font-medium">{label}
                  <select className={`${inputCls} mt-0.5 block max-w-48`} value={f[k]} onChange={(e) => set({ [k]: e.target.value })}>
                    <option value="">Todos</option>
                    {model.opts[k].map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>
              ))}
              <label className="font-medium">Classificação
                <select className={`${inputCls} mt-0.5 block`} value={f.classe} onChange={(e) => set({ classe: e.target.value })}>
                  <option value="todos">Todas</option>
                  <option value="P">Proteína</option>
                  <option value="M">Mix</option>
                  <option value="">Sem categoria</option>
                </select>
              </label>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-marfim-soft p-2 text-xs">
              <span className="font-semibold">{sel.size} selecionado(s)</span>
              <Btn variant="ghost" onClick={() => setSel(new Set(filtrados.map((r) => r.CODPROD)))}>Selecionar os {fmtInt(filtrados.length)} filtrados</Btn>
              {sel.size > 0 && <Btn variant="ghost" onClick={() => setSel(new Set())}>Limpar seleção</Btn>}
              <span className="mx-1 h-4 w-px bg-grafite/15" aria-hidden />
              <Btn disabled={!sel.size || busy} style={{ background: CATEGORIAS.P.color }} onClick={() => aplicar(selecionados(), 'P', 'classificados como Proteína')}>→ Proteína</Btn>
              <Btn disabled={!sel.size || busy} onClick={() => aplicar(selecionados(), 'M', 'classificados como Mix')}>→ Mix</Btn>
              <Btn variant="danger" disabled={!sel.size || busy} onClick={() => aplicar(selecionados(), '', 'sem categoria')}>Remover categoria</Btn>
              {busy && <span className="text-grafite-card/70">Gravando…</span>}
            </div>

            <div className="max-h-[60vh] overflow-y-auto">
              <Table>
                <thead className="sticky top-0 z-10 bg-white">
                  <tr>
                    <th scope="col" className="px-3 py-2"><span className="sr-only">Selecionar</span></th>
                    <Th align="left" {...th('CODPROD')}>Código</Th>
                    <Th align="left" {...th('DESCRICAO')}>Produto</Th>
                    <Th align="left" {...th('MARCA')}>Marca</Th>
                    <Th align="left" {...th('DEPARTAMENTO')}>Departamento / categoria</Th>
                    <Th align="left" {...th('cat')}>Comissão</Th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.slice(0, n).map((p) => (
                    <Tr key={p.CODPROD}>
                      <Td align="left"><input type="checkbox" className="accent-campeiro-600" aria-label={`Selecionar ${p.DESCRICAO}`} checked={sel.has(p.CODPROD)} onChange={() => toggle(p.CODPROD)} /></Td>
                      <Td align="left"><span className="font-mono tabular-nums text-grafite-card/80">{p.CODPROD}</span></Td>
                      <Td align="left">
                        <div className="flex items-center gap-2">
                          {p.IMAGEM ? <img src={p.IMAGEM} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded bg-white object-contain ring-1 ring-grafite/10" /> : <span className="h-9 w-9 shrink-0 rounded bg-marfim-soft" />}
                          <div><div className="font-medium">{p.DESCRICAO}</div><div className="text-[11px] text-grafite-card/60">{p.EMBALAGEM}</div></div>
                        </div>
                      </Td>
                      <Td align="left">{p.MARCA}</Td>
                      <Td align="left">{p.DEPARTAMENTO}<div className="text-[11px] text-grafite-card/60">{p.CATEGORIA}</div></Td>
                      <Td align="left"><CategoriaPicker value={p.cat} disabled={busy} onChange={(v) => aplicar([p], v, v ? `classificado como ${CATEGORIAS[v].label}` : 'sem categoria')} /></Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              {filtrados.length === 0 && <Empty>Nenhum produto no filtro.</Empty>}
            </div>
            {filtrados.length > n && <div className="mt-3 text-center"><Btn variant="ghost" onClick={() => setN((x) => x + 200)}>Mostrar mais ({fmtInt(filtrados.length - n)})</Btn></div>}
          </Card>

          {model.fora.length > 0 && (
            <Card title="Classificados que não estão no catálogo" subtitle="Têm estoque e estão na tabela produtos, mas o catálogo do iSA não os lista.">
              <ul className="flex flex-wrap gap-2">
                {model.fora.map((x) => (
                  <li key={x.codprod} className="inline-flex items-center gap-2 rounded-full bg-white py-1 pl-3 pr-1 text-xs ring-1 ring-grafite/10">
                    <span title={[x.departamento, x.categoria].filter(Boolean).join(' / ')}>
                      {x.descricao || `#${x.codprod}`}
                      <span className="text-grafite-card/60"> · #{x.codprod}{x.marca ? ` · ${x.marca}` : ''}</span>
                    </span>
                    <Badge color={CATEGORIAS[x.categoria_meta]?.color}>{CATEGORIAS[x.categoria_meta]?.label || x.categoria_meta}</Badge>
                    <button type="button" className="rounded-full px-1.5 text-pampa-600 hover:bg-pampa-300/10" aria-label={`Remover ${x.descricao || x.codprod}`} disabled={busy}
                      onClick={() => aplicar([x], '', 'sem categoria')}>×</button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  )
}

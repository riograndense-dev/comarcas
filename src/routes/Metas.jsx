import { Eraser, Save, Undo2, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import FiltroMes from '../components/FiltroMes'
import { Btn, Card, Empty, ErrorBox, Loading, MarcaLogo, Notice, Segmented, inputCls } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { useFiltros } from '../hooks/useFiltros'
import {
  comarcas, comissao, falhas, getMarcasWinthor, getVendedores, indexBy, salvarMetasMarca, salvarMetasRca,
} from '../services/comissao'
import { mesCurto, periodoDoMes, shiftMes, ultimosMeses } from '../utils/dates'
import { fmtBRL0, fmtCompact, fmtInt, nomeOu, num } from '../utils/format'

const k = (u, m) => `${u}|${m}`
const CAMPO = { valor: 'valor_venda', clientes: 'meta_cliente' }

/**
 * As metas sao MENSAIS (e sem mes no cadastro: valem para todos os meses).
 * Referencia: o faturado (/comarcas, so pedidos faturados) de um mes ou a media de varios meses,
 * calculada mes a mes (clientes distintos de cada mes, depois a media).
 */
const REFERENCIAS = {
  ant1: { label: 'Mês anterior', off: -1, n: 1 },
  sel: { label: 'Mês selecionado', off: 0, n: 1 },
  ant3: { label: 'Média dos 3 meses anteriores', off: -1, n: 3 },
  ant6: { label: 'Média dos 6 meses anteriores', off: -1, n: 6 },
}

async function carregar(periodo, meses) {
  const porMes = (m) => ({ ...periodo, ...periodoDoMes(m) })
  const [vendedores, marcasCom, marcasWt, metasMarca, metasRca, matrizes, rankings] = await Promise.all([
    getVendedores(periodo.codsupervisor),
    comissao.marcas.list(),
    getMarcasWinthor(),
    comissao.metasMarca.list(),
    comissao.metasRca.list(),
    Promise.all(meses.map((m) => comarcas.matriz(porMes(m), 200))),
    Promise.all(meses.map((m) => comarcas.ranking(porMes(m)))),
  ])
  const n = meses.length
  // media mensal por (vendedor, marca)
  const cel = new Map()
  for (const mz of matrizes) {
    for (const x of mz) {
      const key = `${x.CODUSUR}|${x.CODMARCA}`
      const c = cel.get(key) || { CODUSUR: x.CODUSUR, CODMARCA: x.CODMARCA, VLVENDA: 0, QTCLI: 0 }
      c.VLVENDA += num(x.VLVENDA) / n
      c.QTCLI += num(x.QTCLI) / n
      cel.set(key, c)
    }
  }
  // media mensal por vendedor (carteira: a do ultimo mes)
  const vend = new Map()
  rankings.forEach((rk, i) => {
    for (const v of rk.vendedores) {
      const e = vend.get(v.CODUSUR) || { ...v, VLVENDA: 0, QTCLIATENDIDOS: 0 }
      e.VLVENDA += num(v.VLVENDA) / n
      e.QTCLIATENDIDOS += num(v.QTCLIATENDIDOS) / n
      if (i === n - 1) e.QTCARTEIRA = v.QTCARTEIRA
      vend.set(v.CODUSUR, e)
    }
  })
  return { vendedores, marcasCom, marcasWt, metasMarca, metasRca, matriz: [...cel.values()], ranking: { vendedores: [...vend.values()] } }
}

export default function Metas() {
  const { periodo, ym } = useFiltros()
  const [refKey, setRefKey] = useState('ant3')
  const ref = REFERENCIAS[refKey]
  const meses = useMemo(() => ultimosMeses(shiftMes(ym, ref.off), ref.n), [ym, ref])
  const { data, loading, error, reload } = useAsync(() => carregar(periodo, meses), JSON.stringify([periodo, meses]))
  const [modo, setModo] = useState('valor')
  const [todos, setTodos] = useState(false)
  const [draft, setDraft] = useState(() => new Map()) // k(u,m) -> {valor_venda, meta_cliente}
  const [draftRca, setDraftRca] = useState(() => new Map()) // codusur -> valor|''
  const [notice, setNotice] = useState(null)
  const [saving, setSaving] = useState(false)

  const model = useMemo(() => {
    if (!data) return null
    const nomesMarca = indexBy(data.marcasWt, 'CODMARCA')
    const marcas = data.marcasCom
      .map((m) => ({ codmarca: m.codmarca, imagemUrl: m.imagem_url, nome: nomeOu(m.marca || nomesMarca.get(String(m.codmarca))?.MARCA, m.codmarca, 'Marca') }))
      .sort((a, b) => a.nome.localeCompare(b.nome))
    const metas = new Map(data.metasMarca.map((x) => [k(x.codusur, x.codmarca), x]))
    const rca = indexBy(data.metasRca, 'codusur')
    const refCel = new Map(data.matriz.map((x) => [k(x.CODUSUR, x.CODMARCA), x]))
    const rank = indexBy(data.ranking.vendedores, 'CODUSUR')
    const media = (rk) => rk
    const doSup = indexBy(data.vendedores, 'CODUSUR')
    const comMeta = new Set([...data.metasMarca.map((x) => String(x.codusur)), ...data.metasRca.map((x) => String(x.codusur))])
    // metas-marca e metas-rca ja trazem PCUSUARI.NOME
    const nomeMeta = new Map([...data.metasMarca, ...data.metasRca].filter((x) => x.nome).map((x) => [String(x.codusur), x.nome]))
    const vend = data.vendedores
      .filter((v) => todos || comMeta.has(String(v.CODUSUR)) || num(rank.get(String(v.CODUSUR))?.VLVENDA) > 0)
      .map((v) => ({ codusur: v.CODUSUR, nome: nomeOu(v.NOME, v.CODUSUR), rk: media(rank.get(String(v.CODUSUR))) }))
    // vendedores com meta que nao vieram em /user/ (ex.: inativos) aparecem tambem
    if (!periodo.codsupervisor) {
      for (const c of comMeta) if (!doSup.has(c)) vend.push({ codusur: Number(c), nome: nomeOu(nomeMeta.get(c), c, 'Vendedor'), rk: media(rank.get(c)) })
    }
    vend.sort((a, b) => num(b.rk?.VLVENDA) - num(a.rk?.VLVENDA) || a.nome.localeCompare(b.nome))
    return { marcas, metas, rca, ref: refCel, vend }
  }, [data, todos, periodo.codsupervisor])

  if (error) return (<><FiltroMes label="Mês" /><ErrorBox error={error} /></>)

  const campo = CAMPO[modo]
  const valorCelula = (u, m) => {
    const d = draft.get(k(u, m))
    if (d && d[campo] !== undefined) return d[campo]
    return model.metas.get(k(u, m))?.[campo] ?? ''
  }
  const refCelula = (u, m) => {
    const r = model.ref.get(k(u, m))
    return r ? (modo === 'valor' ? num(r.VLVENDA) : num(r.QTCLI)) : 0
  }
  const setCelula = (u, m, v) =>
    setDraft((old) => {
      const n = new Map(old)
      n.set(k(u, m), { ...(n.get(k(u, m)) || {}), [campo]: v })
      return n
    })
  const valorRca = (u) => (draftRca.has(u) ? draftRca.get(u) : model.rca.get(String(u))?.meta_cliente ?? '')

  // alteracoes efetivas (comparadas ao que esta gravado)
  const mudancas = () => {
    const out = []
    for (const [key, d] of draft) {
      const [u, m] = key.split('|').map(Number)
      const atual = model.metas.get(key)
      const valor_venda = d.valor_venda !== undefined ? d.valor_venda : atual?.valor_venda ?? ''
      const meta_cliente = d.meta_cliente !== undefined ? d.meta_cliente : atual?.meta_cliente ?? ''
      if (String(valor_venda) === String(atual?.valor_venda ?? '') && String(meta_cliente) === String(atual?.meta_cliente ?? '')) continue
      out.push({ id: atual?.id, codusur: u, codmarca: m, valor_venda, meta_cliente })
    }
    return out
  }
  const mudancasRca = () =>
    [...draftRca]
      .filter(([u, v]) => String(v) !== String(model.rca.get(String(u))?.meta_cliente ?? ''))
      .map(([u, v]) => ({ codusur: u, meta_cliente: v, existe: model.rca.has(String(u)) }))

  const nMud = model ? mudancas().length + mudancasRca().length : 0

  const salvar = async () => {
    setSaving(true)
    const r1 = await salvarMetasMarca(mudancas())
    const r2 = await salvarMetasRca(mudancasRca())
    setSaving(false)
    const e1 = falhas(r1)
    const e2 = falhas(r2)
    // lotes atomicos: o que falhou nao gravou nada -> mantem esse rascunho para corrigir
    if (!e1.length) setDraft(new Map())
    if (!e2.length) setDraftRca(new Map())
    const errs = [...e1, ...e2]
    const resumo = (r) => `${r.gravados} gravada(s), ${r.excluidos} excluída(s)`
    setNotice(
      errs.length
        ? { type: 'error', text: `Nada foi gravado no lote com erro (${errs.length}): ${errs.slice(0, 3).join('; ')}${errs.length > 3 ? '…' : ''}. As alterações continuam na tela.` }
        : { type: 'ok', text: `Metas por marca: ${resumo(r1)}. Metas de clientes: ${resumo(r2)}.` },
    )
    reload()
  }

  /** Ferramenta de preenchimento em lote. */
  const aplicar = ({ alvo, escopo, pct, arred, base }) => {
    setDraft((old) => {
      const n = new Map(old)
      const marcas = alvo === 'todas' ? model.marcas : model.marcas.filter((m) => String(m.codmarca) === alvo)
      for (const v of model.vend) {
        for (const m of marcas) {
          const atual = valorCelula(v.codusur, m.codmarca)
          const vazio = atual === '' || num(atual) === 0
          if (escopo === 'vazias' && !vazio && base !== 'limpar') continue
          const origem = base === 'ref' ? refCelula(v.codusur, m.codmarca) : num(atual)
          if (base === 'limpar') {
            n.set(k(v.codusur, m.codmarca), { ...(n.get(k(v.codusur, m.codmarca)) || {}), [campo]: '' })
            continue
          }
          if (!origem) continue
          const passo = modo === 'valor' ? num(arred) || 1 : 1
          const novo = Math.max(0, Math.round((origem * (1 + num(pct) / 100)) / passo) * passo)
          n.set(k(v.codusur, m.codmarca), { ...(n.get(k(v.codusur, m.codmarca)) || {}), [campo]: novo })
        }
      }
      return n
    })
  }

  return (
    <>
      <FiltroMes label="Mês">
        <label className="text-xs font-medium">
          Referência
          <select className={`${inputCls} mt-0.5 block`} value={refKey} onChange={(e) => setRefKey(e.target.value)}>
            {Object.entries(REFERENCIAS).map(([v, x]) => <option key={v} value={v}>{x.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs font-medium">
          <input type="checkbox" className="accent-campeiro-600" checked={todos} onChange={(e) => setTodos(e.target.checked)} />
          Mostrar todos os vendedores do cadastro
        </label>
      </FiltroMes>
      {loading && !data && <Loading label="Carregando metas e vendas de referência…" />}
      {model && (
        <div className="space-y-4">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-semibold text-campeiro-900">Metas mensais de comissão</h1>
              <p className="text-sm text-grafite-card/80">
                As metas são <b>mensais</b>. Abaixo de cada campo, como referência: {ref.n > 1 ? 'a média mensal' : 'o realizado'} de pedidos faturados (WinThor) em {meses.length > 1 ? `${mesCurto(meses[0])} a ${mesCurto(meses.at(-1))}` : mesCurto(meses[0])}.
              </p>
            </div>
            <Segmented label="Editar" value={modo} onChange={setModo} options={[{ value: 'valor', label: 'Meta mensal de venda (R$)' }, { value: 'clientes', label: 'Meta mensal de clientes' }]} />
          </header>
          <div role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <b>Atenção:</b> as metas não têm mês no cadastro. Editar uma meta muda o relatório de <b>todos os meses</b>, inclusive os passados.
          </div>
          <Notice notice={notice} onClose={() => setNotice(null)} />
          {model.marcas.length === 0 ? (
            <Card><Empty>Nenhuma marca na comissão. Cadastre as marcas em <Link to="/marcas" className="text-campeiro-600 underline">Marcas</Link> primeiro.</Empty></Card>
          ) : (
            <>
              <Ferramentas marcas={model.marcas} modo={modo} onApply={aplicar} />
              <Matriz
                model={model}
                modo={modo}
                valorCelula={valorCelula}
                refCelula={refCelula}
                setCelula={setCelula}
                dirty={(u, m) => draft.has(k(u, m)) && draft.get(k(u, m))[campo] !== undefined && String(draft.get(k(u, m))[campo]) !== String(model.metas.get(k(u, m))?.[campo] ?? '')}
                valorRca={valorRca}
                setRca={(u, v) => setDraftRca((o) => new Map(o).set(u, v))}
                dirtyRca={(u) => draftRca.has(u) && String(draftRca.get(u)) !== String(model.rca.get(String(u))?.meta_cliente ?? '')}
              />
            </>
          )}
          <div className={`sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl2 bg-grafite p-3 text-marfim shadow-card transition-opacity ${nMud ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!nMud}>
            <span className="text-sm">{nMud} alteração(ões) não gravada(s). Meta vazia ou zero remove o registro.</span>
            <div className="flex gap-2">
              <Btn variant="ghost" disabled={saving} onClick={() => { setDraft(new Map()); setDraftRca(new Map()) }}><Undo2 size={14} aria-hidden /> Descartar</Btn>
              <Btn disabled={saving} onClick={salvar} className="bg-erva-500 hover:bg-erva-400"><Save size={14} aria-hidden /> {saving ? 'Gravando…' : 'Gravar metas'}</Btn>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Ferramentas({ marcas, modo, onApply }) {
  const [alvo, setAlvo] = useState('todas')
  const [escopo, setEscopo] = useState('vazias')
  const [base, setBase] = useState('ref')
  const [pct, setPct] = useState(10)
  const [arred, setArred] = useState(10)
  return (
    <Card title="Preenchimento em lote" subtitle="Gera um rascunho na matriz — nada é gravado até você clicar em “Gravar metas”">
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="font-medium">Marca
          <select className={`${inputCls} mt-0.5 block`} value={alvo} onChange={(e) => setAlvo(e.target.value)}>
            <option value="todas">Todas as marcas</option>
            {marcas.map((m) => <option key={m.codmarca} value={m.codmarca}>{m.nome}</option>)}
          </select>
        </label>
        <label className="font-medium">Partir de
          <select className={`${inputCls} mt-0.5 block`} value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="ref">Referência (faturado)</option>
            <option value="atual">Meta atual (reajuste)</option>
            <option value="limpar">Limpar (remover metas)</option>
          </select>
        </label>
        <label className="font-medium">Células
          <select className={`${inputCls} mt-0.5 block`} value={escopo} onChange={(e) => setEscopo(e.target.value)}>
            <option value="vazias">Só as vazias</option>
            <option value="todas">Todas</option>
          </select>
        </label>
        {base !== 'limpar' && (
          <>
            <label className="font-medium">Ajuste (%)
              <input type="number" step="1" className={`${inputCls} mt-0.5 block w-20`} value={pct} onChange={(e) => setPct(e.target.value)} />
            </label>
            {modo === 'valor' && (
              <label className="font-medium">Arredondar a
                <select className={`${inputCls} mt-0.5 block`} value={arred} onChange={(e) => setArred(e.target.value)}>
                  {[1, 10, 50, 100, 500, 1000].map((x) => <option key={x} value={x}>R$ {fmtInt(x)}</option>)}
                </select>
              </label>
            )}
          </>
        )}
        <Btn variant={base === 'limpar' ? 'danger' : 'primary'} onClick={() => onApply({ alvo, escopo, pct, arred, base })}>
          {base === 'limpar' ? <Eraser size={14} aria-hidden /> : <Wand2 size={14} aria-hidden />} Aplicar em {modo === 'valor' ? 'venda' : 'clientes'}
        </Btn>
      </div>
    </Card>
  )
}

function Matriz({ model, modo, valorCelula, refCelula, setCelula, dirty, valorRca, setRca, dirtyRca }) {
  const fmtRef = modo === 'valor' ? (v) => `R$ ${fmtCompact(v)}` : (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  const totalCol = (m) => model.vend.reduce((s, v) => s + num(valorCelula(v.codusur, m.codmarca)), 0)
  const refCol = (m) => model.vend.reduce((s, v) => s + refCelula(v.codusur, m.codmarca), 0)
  const cell = 'w-28 rounded-md border px-1.5 py-1 text-right text-sm tabular-nums focus:border-campeiro-500'

  if (model.vend.length === 0) return <Card><Empty>Nenhum vendedor com venda ou meta neste filtro.</Empty></Card>

  return (
    <Card className="!p-0">
      <div className="max-h-[70vh] overflow-auto rounded-xl2">
        <table className="border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-30 bg-white px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-grafite-card/80 shadow-[1px_1px_0_rgba(37,40,35,.08)]">Vendedor</th>
              <th scope="col" className="sticky top-0 z-20 bg-campeiro-50 px-2 py-2 text-xs font-semibold text-campeiro-900 shadow-[0_1px_0_rgba(37,40,35,.08)]">
                Clientes RCA / mês
                <div className="text-[10px] font-normal text-grafite-card/70">tabela vendedor</div>
              </th>
              {model.marcas.map((m) => (
                <th key={m.codmarca} scope="col" className="sticky top-0 z-20 bg-white px-2 py-2 align-bottom shadow-[0_1px_0_rgba(37,40,35,.08)]">
                  <div className="flex flex-col items-center gap-1">
                    <MarcaLogo imagemUrl={m.imagemUrl} nome={m.nome} size={28} />
                    <span className="max-w-28 truncate text-xs font-semibold" title={m.nome}>{m.nome}</span>
                    <span className="text-[10px] font-normal tabular-nums text-grafite-card/70">
                      {modo === 'valor' ? fmtBRL0(totalCol(m)) : fmtInt(totalCol(m))} <span title="soma das referências (pedidos faturados)">/ ref {fmtRef(refCol(m))}</span>
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {model.vend.map((v) => (
              <tr key={v.codusur} className="hover:bg-campeiro-50/50">
                <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-medium shadow-[1px_0_0_rgba(37,40,35,.08)]">
                  <div className="max-w-48 truncate" title={v.nome}>{v.nome}</div>
                  <div className="text-[10px] font-normal text-grafite-card/60">cód. {v.codusur} · {fmtBRL0(v.rk?.VLVENDA)}/mês faturado na referência</div>
                </th>
                <td className="bg-campeiro-50/60 px-2 py-1.5 text-center">
                  <input type="number" min="0" aria-label={`Meta de clientes de ${v.nome}`} value={valorRca(v.codusur)} placeholder="—"
                    onChange={(e) => setRca(v.codusur, e.target.value)}
                    className={`${cell} w-20 ${dirtyRca(v.codusur) ? 'border-amber-400 bg-amber-50' : 'border-grafite/15 bg-white'}`} />
                  <div className="text-[10px] tabular-nums text-grafite-card/60" title="clientes atendidos por mês (pedidos faturados) / carteira">
                    {num(v.rk?.QTCLIATENDIDOS).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/mês · {fmtInt(v.rk?.QTCARTEIRA)} cart.
                  </div>
                </td>
                {model.marcas.map((m) => {
                  const val = valorCelula(v.codusur, m.codmarca)
                  const ref = refCelula(v.codusur, m.codmarca)
                  const d = dirty(v.codusur, m.codmarca)
                  return (
                    <td key={m.codmarca} className="px-2 py-1.5 text-center">
                      <input type="number" min="0" step={modo === 'valor' ? 100 : 1}
                        aria-label={`${modo === 'valor' ? 'Meta mensal de venda' : 'Meta mensal de clientes'} de ${v.nome} em ${m.nome}`}
                        value={val} placeholder="—" onChange={(e) => setCelula(v.codusur, m.codmarca, e.target.value)}
                        className={`${cell} ${d ? 'border-amber-400 bg-amber-50' : 'border-grafite/15 bg-white'}`} />
                      <div className={`text-[10px] tabular-nums ${ref && num(val) ? (ref >= num(val) ? 'text-campeiro-600' : 'text-pampa-600') : 'text-grafite-card/60'}`}
                        title="faturado no mês de referência (média, se mais de um mês)">
                        ref {ref ? fmtRef(ref) : '—'}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2 text-[11px] text-grafite-card/70">
        Campos em amarelo estão alterados. “ref” = pedidos faturados na referência; verde: a referência já bate a meta mensal; vermelho: ainda não. A comissão também conta liberados, montados e bloqueados, e na marca só conta clientes com no mínimo R$ 100,00 somados no mês.
      </p>
    </Card>
  )
}

import { ArrowLeft, BadgeDollarSign, Check, FileDown, Gem, Pencil, Plus, Receipt, Trash2, Users, X } from 'lucide-react'
import { DateTime } from 'luxon'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import CategoriaPicker from '../components/CategoriaPicker'
import ChartCanvas from '../components/ChartCanvas'
import FiltroMes from '../components/FiltroMes'
import ShareChartCard from '../components/ShareChartCard'
import {
  Badge, Btn, Card, Empty, ErrorBox, Kpi, Loading, MarcaLogo, Margem, MetaBar, Notice, Segmented, Table, Td, Th, Tr, inputCls,
} from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { useFiltros } from '../hooks/useFiltros'
import { useSort } from '../hooks/useSort'
import { sortRows } from '../utils/sort'
import {
  CATEGORIAS, comarcas, comissao, falhas, fracaoEsperada, getCurva, getMarcasWinthor, getVendedores, indexBy,
  salvarCategorias, salvarMetasMarca, salvarMetasRca,
} from '../services/comissao'
import { eachDay, nomeMes } from '../utils/dates'
import { atingimento, fmtBRL, fmtDate, fmtInt, fmtPct, margemPct, nomeOu, num, pctOf } from '../utils/format'
import { corAtingimento } from '../utils/metas'

export default function VendedorComissao() {
  const { codusur } = useParams()
  const { periodo, ym, ano, mes, atual, ate, codfilial, search } = useFiltros()
  const nav = useNavigate()
  const key = JSON.stringify([codusur, periodo, ano, mes])
  const [notice, setNotice] = useState(null)

  // relatorio + cadastros da comissao (recarregaveis apos edicao)
  const base = useAsync(
    () =>
      Promise.all([
        comissao.relatorio(codusur, { ano, mes, codfilial }),
        comissao.marcas.list(),
        comissao.metasMarca.list({ codusur }),
        comissao.metasRca.list(),
        getMarcasWinthor(),
        getVendedores(),
      ]),
    key,
  )
  // vendas do WinThor (agregadas em /comarcas)
  const vendas = useAsync(
    () =>
      Promise.all([
        comarcas.vendedorMarcas(codusur, periodo),
        comarcas.cobertura(codusur, periodo),
      ]),
    key,
  )

  const [rel, marcasCom, metasMarca, metasRca, marcasWt, vendedores] = base.data || []
  const [vendMarcas, cob] = vendas.data || []

  const nome = rel?.nome || vendedores?.find((v) => String(v.CODUSUR) === codusur)?.NOME
  const metaRca = metasRca?.find((x) => String(x.codusur) === codusur)

  const onSaved = (res, okText) => {
    const errs = falhas(res)
    setNotice(errs.length ? { type: 'error', text: `Falha ao gravar: ${errs.join('; ')}` } : { type: 'ok', text: okText })
    base.reload()
  }

  return (
    <>
      <FiltroMes showSupervisor={false} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={{ pathname: '/', search }} className="inline-flex items-center gap-1 text-sm text-campeiro-600 hover:underline">
          <ArrowLeft size={14} aria-hidden /> Painel de comissão
        </Link>
        {vendedores && (
          <label className="text-xs font-medium">
            Trocar de vendedor{' '}
            <select className={inputCls} value={codusur} onChange={(e) => nav({ pathname: `/vendedores/${e.target.value}`, search })}>
              {!vendedores.some((v) => String(v.CODUSUR) === codusur) && <option value={codusur}>{codusur}</option>}
              {[...vendedores].sort((a, b) => nomeOu(a.NOME, a.CODUSUR).localeCompare(nomeOu(b.NOME, b.CODUSUR))).map((v) => (
                <option key={v.CODUSUR} value={v.CODUSUR}>{nomeOu(v.NOME, v.CODUSUR)}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <ErrorBox error={base.error} />
      {base.loading && !base.data && <Loading label="Carregando relatório de comissão…" />}
      {rel && (
        <div className="space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-semibold text-campeiro-900">
                {nomeOu(nome, codusur)} <span className="text-base font-normal text-grafite-card/70">· cód. {codusur}</span>
              </h1>
              <p className="text-sm text-grafite-card/80">
                {nomeMes(ym)} · meta do mês (soma do PCMETARCA) contra a venda do mês{atual ? ', acumulada até hoje' : ''} · filial {rel.codfilial}
                <span className="block text-xs text-grafite-card/60">Venda da comissão: pedidos liberados, montados, faturados e bloqueados.</span>
                {vendMarcas?.length > 0 && (
                  <span className="block text-xs text-grafite-card/80">
                    Margem de lucro no mês (pedidos faturados, todas as marcas):{' '}
                    <Margem inline lucro={vendMarcas.reduce((s, x) => s + num(x.LUCRO), 0)} venda={vendMarcas.reduce((s, x) => s + num(x.VLVENDA), 0)} />
                  </span>
                )}
              </p>
            </div>
            <PdfButton codusur={codusur} ano={ano} mes={mes} codfilial={codfilial} />
          </header>
          <Notice notice={notice} onClose={() => setNotice(null)} />

          <Kpis rel={rel} />

          <CurvaMensal codusur={codusur} ano={ano} mes={mes} periodo={periodo} ate={ate} rel={rel} />

          <MarcasComissao
            codusur={Number(codusur)}
            rel={rel}
            marcasCom={marcasCom}
            marcasWt={marcasWt}
            metasMarca={metasMarca}
            vendMarcas={vendMarcas}
            onSaved={onSaved}
          />

          <ProteinaMix codusur={codusur} periodo={periodo} rel={rel} marcasWt={marcasWt} onSaved={onSaved} />

          <div className="grid gap-6 lg:grid-cols-2">
            <MetaClientesRca codusur={Number(codusur)} metaRca={metaRca} rel={rel} cob={cob} onSaved={onSaved} />
            <ClientesSemCompra codusur={codusur} periodo={periodo} cob={cob} />
          </div>

          {vendMarcas && vendMarcas.length > 0 && (
            <ShareChartCard
              title="Mix de marcas faturadas (WinThor)"
              subtitle="Pedidos faturados no mês (WinThor), inclusive marcas que não participam da comissão"
              items={vendMarcas.map((x) => ({ id: String(x.CODMARCA), label: nomeOu(x.MARCA, x.CODMARCA), value: num(x.VLVENDA) }))}
              top={15}
              height={420}
            />
          )}
        </div>
      )}
    </>
  )
}

function PdfButton({ codusur, ano, mes, codfilial }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  return (
    <div className="text-right">
      <Btn disabled={busy} onClick={async () => {
        setBusy(true)
        setErr(null)
        try {
          await comissao.pdf(codusur, { ano, mes, codfilial })
        } catch (e) {
          setErr(e.message)
        } finally {
          setBusy(false)
        }
      }}>
        <FileDown size={14} aria-hidden /> {busy ? 'Gerando…' : 'Relatório em PDF'}
      </Btn>
      {err && <p className="mt-1 text-xs text-pampa-600">{err}</p>}
    </div>
  )
}

function Kpis({ rel }) {
  const fat = atingimento(rel.faturamento)
  const cli = atingimento(rel.clientes)
  const sem = num(rel.venda_sem_categoria)
  const pm = num(rel.venda_proteina) + num(rel.venda_mix) + sem
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Kpi label="Comissão final" icon={BadgeDollarSign} value={fmtBRL(rel.comissao_final)}
        hint={`${fmtPct(rel.percentual_comissao, 2)} sobre ${fmtBRL(rel.faturamento.realizado)} = ${fmtBRL(rel.comissao_base ?? rel.comissao_final)} + ${fmtBRL(rel.bonus_aplicado)} de bônus`} />
      <div className="rounded-xl2 bg-white/70 p-4 shadow-card ring-1 ring-grafite/5">
        <div className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-grafite-card/80">
          Bônus por marca <Gem size={16} className="text-campeiro-500" aria-hidden />
        </div>
        <div className="font-display text-2xl font-semibold text-campeiro-900">{fmtBRL(rel.bonus_marcas)}</div>
        <div className="mb-1.5 text-xs text-grafite-card/80">{fmtInt(rel.marcas_batidas)} marcas batidas × {fmtBRL(rel.bonus_por_marca)}</div>
        {rel.mina_liberada
          ? <Badge title="Metas gerais batidas.">Liberado · somado à comissão</Badge>
          : <Badge color="#5c615a" title="É necessário cumprir 100% da meta de faturamento e 100% da meta geral de clientes.">Bloqueado · não somado</Badge>}
      </div>
      <div className="rounded-xl2 bg-white/70 p-4 shadow-card ring-1 ring-grafite/5">
        <div className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-grafite-card/80">
          Faturamento <Receipt size={16} className="text-campeiro-500" aria-hidden />
        </div>
        <div className="font-display text-2xl font-semibold text-campeiro-900">{fmtBRL(rel.faturamento.realizado)}</div>
        <MetaBar realizado={rel.faturamento.realizado} meta={rel.faturamento.meta} pct={fat} color={corAtingimento(fat)} fmt={fmtBRL} />
      </div>
      <div className="rounded-xl2 bg-white/70 p-4 shadow-card ring-1 ring-grafite/5">
        <div className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-grafite-card/80">
          Clientes positivados <Users size={16} className="text-campeiro-500" aria-hidden />
        </div>
        <div className="font-display text-2xl font-semibold text-campeiro-900">{fmtInt(rel.clientes.realizado)}</div>
        <MetaBar realizado={rel.clientes.realizado} meta={rel.clientes.meta} pct={cli} color={corAtingimento(cli)} fmt={fmtInt} />
      </div>
      <div className="rounded-xl2 bg-white/70 p-4 shadow-card ring-1 ring-grafite/5">
        <div className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-grafite-card/80">
          Proteína × Mix <Gem size={16} className="text-campeiro-500" aria-hidden />
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-marfim-soft" aria-hidden>
          <div style={{ width: `${pctOf(rel.venda_proteina, pm)}%`, background: CATEGORIAS.P.color }} />
          <div style={{ width: `${pctOf(rel.venda_mix, pm)}%`, background: CATEGORIAS.M.color }} />
          <div style={{ width: `${pctOf(sem, pm)}%`, background: '#c9c4a8' }} />
        </div>
        <div className="mt-1.5 flex flex-wrap justify-between gap-x-2 text-xs tabular-nums">
          <span><b style={{ color: CATEGORIAS.P.color }}>P</b> {fmtBRL(rel.venda_proteina)} <span className="text-grafite-card/60">1,5%</span></span>
          <span><b style={{ color: CATEGORIAS.M.color }}>M</b> {fmtBRL(rel.venda_mix)} <span className="text-grafite-card/60">3%</span></span>
          {sem > 0 && <span title="Fora do percentual, mas entra na base da comissão final"><b className="text-grafite-card">s/ cat.</b> {fmtBRL(sem)}</span>}
        </div>
        <div className="mt-2">
          {rel.mina_liberada
            ? <Badge>Mapa da Mina liberado</Badge>
            : <Badge color="#5c615a" title="É necessário cumprir 100% da meta de faturamento e 100% da meta geral de clientes.">Mapa da Mina bloqueado</Badge>}
        </div>
      </div>
    </div>
  )
}

/**
 * Meta x realizado acumulado no mes.
 *  - Realizado diario: /comarcas/vendas/serie (SO pedidos faturados), acumulado ate hoje.
 *  - Meta: /metas-dinamicas/curva (meta_acumulada de cada dia). Sem curva: linha da meta do mes.
 * O faturamento da comissao (liberados, montados, faturados e bloqueados) costuma ser maior que o
 * faturado do /comarcas; os dois aparecem lado a lado, com a explicacao.
 */
function CurvaMensal({ codusur, ano, mes, periodo, ate, rel }) {
  const { data, loading } = useAsync(
    () => Promise.all([comarcas.serie(periodo, { codusur, codsupervisor: undefined }), getCurva(ano, mes, codusur)]),
    JSON.stringify([codusur, periodo, ano, mes]),
  )

  const model = useMemo(() => {
    if (!data) return null
    const [serie, curvas] = data
    const curva = curvas.get(Number(codusur))
    const porDia = new Map((serie || []).map((p) => [String(p.DATA).slice(0, 10), num(p.VLVENDA)]))
    const dias = eachDay(periodo.datai, periodo.dataf).map((d) => d.toISODate())
    let acum = 0
    const real = []
    for (const d of dias) {
      if (d > ate) break
      acum += porDia.get(d) || 0
      real.push({ x: DateTime.fromISO(d).toMillis(), y: acum })
    }
    const metaMes = num(rel.faturamento.meta)
    const meta = curva?.dias?.length
      ? curva.dias.map((p) => ({ x: DateTime.fromISO(String(p.data).slice(0, 10)).toMillis(), y: num(p.meta_acumulada) }))
      : metaMes > 0
        ? dias.map((d) => ({ x: DateTime.fromISO(d).toMillis(), y: metaMes }))
        : []
    const fr = fracaoEsperada(curva, ate)
    const esperado = fr != null && metaMes > 0 ? metaMes * fr : null
    return { real, meta, faturado: acum, esperado, temCurva: !!curva?.dias?.length }
  }, [data, codusur, periodo, ate, rel])

  const cfg = useMemo(
    () =>
      model && {
        type: 'line',
        data: {
          datasets: [
            { label: 'Faturado acumulado (WinThor)', data: model.real, borderColor: '#4f7d42', backgroundColor: 'rgba(79,125,66,.15)', fill: true, tension: 0.2, pointRadius: 0, borderWidth: 2.5 },
            { label: model.temCurva ? 'Meta acumulada (metas dinâmicas)' : 'Meta do mês', data: model.meta, borderColor: '#9c1210', borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5, tension: 0.2 },
          ],
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: { type: 'time', time: { unit: 'day', tooltipFormat: 'dd/MM/yyyy', displayFormats: { day: 'dd/MM' } }, grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
            y: { beginAtZero: true, ticks: { callback: (v) => fmtBRL(v) }, grid: { color: 'rgba(37,40,35,.07)' } },
          },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } },
            tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } },
          },
        },
      },
    [model],
  )

  const realizadoComissao = num(rel.faturamento.realizado)
  const ritmo = model?.esperado > 0 ? (realizadoComissao / model.esperado) * 100 : null
  return (
    <Card
      title="Meta × realizado acumulado no mês"
      subtitle="Linha verde: só pedidos faturados (/comarcas). O faturamento da comissão também conta liberados, montados e bloqueados, por isso costuma ser maior."
      actions={
        <div className="flex flex-wrap gap-2 text-xs">
          {ritmo != null && <Badge color={corAtingimento(ritmo)} title={`Esperado até hoje: ${fmtBRL(model.esperado)}`}>Ritmo {fmtPct(ritmo, 0)}</Badge>}
          {model && <Badge color="#4f7d42" title="Pedidos faturados (WinThor)">Faturado {fmtBRL(model.faturado)}</Badge>}
          <Badge color="#252823" title="Faturamento da comissão: liberados, montados, faturados e bloqueados">Comissão {fmtBRL(realizadoComissao)}</Badge>
        </div>
      }
    >
      {loading || !model ? <Loading /> : model.meta.length || model.real.length ? (
        <ChartCanvas config={cfg} height={320} label="Meta x realizado acumulado no mês" />
      ) : (
        <Empty>Sem meta (PCMETARCA) e sem vendas faturadas no mês.</Empty>
      )}
    </Card>
  )
}

/** Cards por marca da comissao: atingimento + edicao da meta (tabela meta). */
function MarcasComissao({ codusur, rel, marcasCom, marcasWt, metasMarca, vendMarcas, onSaved }) {
  const nomes = useMemo(() => indexBy(marcasWt, 'CODMARCA'), [marcasWt])
  const metas = useMemo(() => indexBy(metasMarca.filter((x) => x.codusur === codusur), 'codmarca'), [metasMarca, codusur])
  const vend = useMemo(() => indexBy(vendMarcas, 'CODMARCA'), [vendMarcas])
  const linhas = useMemo(() => indexBy(rel.marcas, 'codmarca'), [rel])
  const [ordem, setOrdem] = useState('pct')
  const [adding, setAdding] = useState('')

  // todas as marcas da comissao, com ou sem meta para este vendedor
  const cards = useMemo(() => {
    const list = marcasCom.map((mc) => {
      const l = linhas.get(String(mc.codmarca))
      const meta = metas.get(String(mc.codmarca))
      const v = vend.get(String(mc.codmarca))
      // fonte oficial: marcas[] do relatorio (vem mesmo com a mina bloqueada); sem ela, previa pelo WinThor
      const fatC = l?.faturamento ?? { meta: meta?.valor_venda ?? null, realizado: num(v?.VLVENDA) }
      const cliC = l?.clientes ?? { meta: meta?.meta_cliente ?? null, realizado: num(v?.QTCLI) }
      return {
        codmarca: mc.codmarca,
        nome: l?.marca || mc.marca || nomes.get(String(mc.codmarca))?.MARCA || `Marca ${mc.codmarca}`,
        imagemUrl: mc.imagem_url,
        linha: l,
        meta,
        vend: v,
        fatC,
        cliC,
        previa: !l,
        fat: atingimento(fatC),
        cli: atingimento(cliC),
      }
    })
    const k = { pct: (c) => c.fat ?? -1, venda: (c) => num(c.fatC.realizado), margem: (c) => margemPct(c.vend?.LUCRO, c.vend?.VLVENDA) ?? -Infinity, nome: (c) => c.nome }[ordem]
    return list.sort((a, b) => (ordem === 'nome' ? k(a).localeCompare(k(b)) : k(b) - k(a)))
  }, [marcasCom, linhas, metas, nomes, vend, ordem])

  const comMeta = cards.filter((c) => c.meta)
  const semMeta = cards.filter((c) => !c.meta)

  return (
    <Card
      title="Metas por marca"
      subtitle={rel.mina_liberada
        ? `${comMeta.length} de ${cards.length} marcas da comissão com meta para este vendedor · edite direto no card`
        : 'Bônus bloqueado: é necessário cumprir 100% da meta de faturamento e 100% da meta geral de clientes para somar o bônus das marcas batidas à comissão.'}
      actions={<Segmented label="Ordenar" value={ordem} onChange={setOrdem}
        options={[{ value: 'pct', label: '% meta' }, { value: 'venda', label: 'Venda' }, { value: 'margem', label: 'Margem' }, { value: 'nome', label: 'A–Z' }]} />}
    >
      {cards.length === 0 ? (
        <Empty>Nenhuma marca cadastrada na comissão. Cadastre em <Link className="text-campeiro-600 underline" to="/marcas">Marcas</Link>.</Empty>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {comMeta.map((c) => <MarcaCard key={c.codmarca} c={c} rel={rel} codusur={codusur} onSaved={onSaved} />)}
          </ul>
          {semMeta.length > 0 && (
            <div className="mt-4 rounded-lg bg-marfim-soft p-3 ring-1 ring-grafite/5">
              <div className="flex flex-wrap items-end gap-2 text-xs">
                <label className="font-medium">
                  Marcas da comissão sem meta para este vendedor
                  <select className={`${inputCls} mt-0.5 block`} value={adding} onChange={(e) => setAdding(e.target.value)}>
                    <option value="">Escolha uma marca…</option>
                    {semMeta.map((c) => (
                      <option key={c.codmarca} value={c.codmarca}>
                        {c.nome}{c.vend ? ` — vendeu ${fmtBRL(c.vend.VLVENDA)} / ${c.vend.QTCLI} cli.${margemPct(c.vend.LUCRO, c.vend.VLVENDA) == null ? '' : ` / margem ${fmtPct(margemPct(c.vend.LUCRO, c.vend.VLVENDA))}`}` : ' — sem faturamento no mês'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {adding && (
                <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <MarcaCard key={adding} c={semMeta.find((c) => String(c.codmarca) === adding)} rel={rel} codusur={codusur} startEditing
                    onSaved={(r, t) => { setAdding(''); onSaved(r, t) }} onCancel={() => setAdding('')} />
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  )
}

function MarcaCard({ c, rel, codusur, onSaved, startEditing = false, onCancel }) {
  const [edit, setEdit] = useState(startEditing)
  const [vv, setVv] = useState(c.meta?.valor_venda ?? Math.round(num(c.vend?.VLVENDA)))
  const [mc, setMc] = useState(c.meta?.meta_cliente ?? num(c.vend?.QTCLI))
  const [busy, setBusy] = useState(false)
  const fat = c.fatC
  const cli = c.cliC
  const pf = c.fat
  const pc = c.cli

  const save = async (remove = false) => {
    setBusy(true)
    const res = await salvarMetasMarca([{ id: c.meta?.id, codusur, codmarca: c.codmarca, valor_venda: remove ? 0 : vv, meta_cliente: remove ? 0 : mc }])
    setBusy(false)
    setEdit(false)
    onSaved(res, remove ? `Meta de ${c.nome} removida.` : `Meta de ${c.nome} gravada.`)
  }

  return (
    <li className="rounded-xl2 bg-white p-3 ring-1 ring-grafite/10">
      <div className="mb-2 flex items-center gap-3">
        <MarcaLogo imagemUrl={c.imagemUrl} nome={c.nome} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{c.nome}</div>
          <div className="text-[11px] text-grafite-card/70">
            cód. {c.codmarca}
            {c.linha?.meta_batida && <span className="ml-1.5"><Badge title="Metas de faturamento e de clientes da marca cumpridas.">meta batida · +{fmtBRL(rel.bonus_por_marca)}{rel.mina_liberada ? '' : ' (bloqueado)'}</Badge></span>}
            {c.previa && c.meta && (
              <span className="ml-1.5" title="O relatório não trouxe esta marca. Venda e clientes vêm dos pedidos faturados do WinThor, e os clientes contam sem o mínimo de R$ 100 na marca.">
                <Badge color="#c9a516">prévia (faturados)</Badge>
              </span>
            )}
          </div>
        </div>
        {!edit && (
          <button type="button" aria-label={`Editar meta de ${c.nome}`} onClick={() => { setVv(c.meta?.valor_venda ?? Math.round(num(c.vend?.VLVENDA))); setMc(c.meta?.meta_cliente ?? num(c.vend?.QTCLI)); setEdit(true) }}
            className="rounded-lg p-1.5 text-grafite-card hover:bg-campeiro-50"><Pencil size={15} /></button>
        )}
      </div>
      {edit ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] font-medium">Meta mensal de venda (R$)
              <input type="number" min="0" step="100" className={`${inputCls} mt-0.5 w-full`} value={vv} onChange={(e) => setVv(e.target.value)} />
            </label>
            <label className="text-[11px] font-medium">Meta mensal de clientes
              <input type="number" min="0" className={`${inputCls} mt-0.5 w-full`} value={mc} onChange={(e) => setMc(e.target.value)} />
            </label>
          </div>
          {c.vend && <p className="text-[11px] text-grafite-card/70">No mês (faturados): {fmtBRL(c.vend.VLVENDA)} · {fmtInt(c.vend.QTCLI)} clientes · {fmtInt(c.vend.QTPROD)} produtos · margem <Margem inline lucro={c.vend.LUCRO} venda={c.vend.VLVENDA} /></p>}
          <div className="flex flex-wrap gap-2">
            <Btn disabled={busy} onClick={() => save(false)}><Check size={14} aria-hidden /> Salvar</Btn>
            <Btn variant="ghost" disabled={busy} onClick={() => (onCancel ? onCancel() : setEdit(false))}><X size={14} aria-hidden /> Cancelar</Btn>
            {c.meta && <Btn variant="danger" disabled={busy} onClick={() => save(true)}><Trash2 size={14} aria-hidden /> Remover</Btn>}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div><div className="text-[11px] font-medium uppercase tracking-wide text-grafite-card/70">Faturamento</div>
            <MetaBar realizado={fat.realizado} meta={fat.meta} pct={pf} color={corAtingimento(pf)} fmt={fmtBRL} /></div>
          <div><div className="text-[11px] font-medium uppercase tracking-wide text-grafite-card/70" title="Cliente positivado na marca: no mínimo R$ 100,00 em compras da marca somadas no mês (ex.: R$ 80 no dia 10 + R$ 30 no dia 20 = positivado).">Clientes positivados na marca ⓘ</div>
            <MetaBar realizado={cli.realizado} meta={cli.meta} pct={pc} color={corAtingimento(pc)} fmt={fmtInt} /></div>
          {c.vend && (
            <div className="flex justify-between text-[11px] text-grafite-card/70" title="Lucro / faturado dos pedidos faturados da marca no mês (WinThor)">
              <span className="font-medium uppercase tracking-wide">Margem (faturados)</span>
              <Margem inline lucro={c.vend.LUCRO} venda={c.vend.VLVENDA} />
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/** Produtos vendidos (WinThor) x classificacao da comissao (tabela produtos: P/M). */
/**
 * Fonte preferida: `rel.produtos` (venda efetiva por produto do proprio relatorio, ja com categoria_meta).
 * Sem ela (API antiga): top 500 de /comarcas/vendedores/{codusur}/produtos x /comissao/produtos.
 */
function ProteinaMix({ codusur, periodo, rel, marcasWt, onSaved }) {
  const doRel = Array.isArray(rel.produtos) && rel.produtos.length > 0
  const { data, error, reload } = useAsync(
    () => (doRel ? Promise.resolve(null) : Promise.all([comarcas.vendedorProdutos(codusur, periodo), comissao.produtos.list()])),
    JSON.stringify([codusur, periodo, doRel]),
  )
  const [filtro, setFiltro] = useState('todos')
  const [sort, th] = useSort('VLVENDA')
  const [busy, setBusy] = useState(null)

  const model = useMemo(() => {
    let rows
    if (doRel) {
      const nomes = indexBy(marcasWt, 'CODMARCA')
      rows = rel.produtos.map((p) => ({
        CODPROD: p.codprod,
        DESCRICAO: p.descricao,
        CODMARCA: p.codmarca,
        MARCA: nomes.get(String(p.codmarca))?.MARCA,
        VLVENDA: num(p.vlvenda),
        QTCLI: null,
        cat: p.categoria_meta || '',
      }))
    } else {
      if (!data) return null
      const cat = indexBy(data[1], 'codprod')
      rows = data[0].map((p) => ({ ...p, cat: cat.get(String(p.CODPROD))?.categoria_meta || '' }))
    }
    const tot = { P: 0, M: 0, '': 0 }
    for (const r of rows) tot[r.cat] = (tot[r.cat] || 0) + num(r.VLVENDA)
    return { rows, tot }
  }, [data, doRel, rel, marcasWt])

  if (error) return <ErrorBox error={error} />
  if (!model) return <Card title="Produtos: proteína × mix"><Loading /></Card>

  const shown = sortRows(model.rows.filter((r) => filtro === 'todos' || r.cat === filtro), sort)
  const classificar = async (p, nova) => {
    setBusy(p.CODPROD)
    const res = await salvarCategorias([{ codprod: p.CODPROD, atual: p.cat, nova }])
    setBusy(null)
    if (!doRel) reload() // com rel.produtos, onSaved recarrega o relatorio
    onSaved(res, `${p.DESCRICAO || p.CODPROD} ${nova ? `classificado como ${CATEGORIAS[nova].label}` : 'sem classificação'}. O relatório foi recalculado.`)
  }
  // totais SEMPRE do relatorio: a lista omite produtos sem estoque, cujas vendas continuam nos totais
  const totRel = { P: num(rel.venda_proteina), M: num(rel.venda_mix), '': num(rel.venda_sem_categoria) }
  const fatDia = num(rel.faturamento.realizado) || totRel.P + totRel.M + totRel['']

  return (
    <Card
      title="Produtos vendidos: proteína × mix"
      subtitle={doRel
        ? 'Venda efetiva por produto do próprio relatório. Sem categoria não entra no percentual. Classifique aqui mesmo.'
        : 'Pedidos faturados no mês (WinThor) cruzados com a classificação de produtos da comissão. Classifique os que faltam aqui mesmo.'}
      actions={<Segmented label="Filtro" value={filtro} onChange={setFiltro} options={[
        { value: 'todos', label: `Todos (${model.rows.length})` },
        { value: 'P', label: 'Proteína' },
        { value: 'M', label: 'Mix' },
        { value: '', label: `Sem categoria (${model.rows.filter((r) => !r.cat).length})` },
      ]} />}
    >
      <div className="mb-3 grid gap-2 text-xs sm:grid-cols-3">
        {[['P', CATEGORIAS.P.label, CATEGORIAS.P.color], ['M', CATEGORIAS.M.label, CATEGORIAS.M.color], ['', 'Sem categoria', '#5c615a']].map(([k, label, color]) => (
          <div key={label} className="rounded-lg bg-marfim-soft p-2 ring-1 ring-grafite/5">
            <span className="font-semibold" style={{ color }}>{label}</span>
            <div className="font-display text-lg font-semibold">{fmtBRL(totRel[k])}</div>
            <span className="text-grafite-card/70">{fmtPct(pctOf(totRel[k], fatDia))} do faturamento do mês</span>
            {totRel[k] - model.tot[k] > 0.5 && (
              <div className="mt-0.5 text-[11px] text-grafite-card/60" title="Produtos sem estoque não aparecem na lista, mas suas vendas contam">
                outros (sem estoque): {fmtBRL(totRel[k] - model.tot[k])}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="mb-2 text-[11px] text-grafite-card/70">
        Totais do relatório. A lista mostra só produtos com estoque{doRel ? '' : ' (até 500)'}; produtos sem estoque não podem ser classificados.
      </p>
      <div className="max-h-[460px] overflow-y-auto">
        <Table>
          <thead className="sticky top-0 bg-white">
            <tr>
              <Th align="left" {...th('DESCRICAO')}>Produto</Th>
              <Th align="left" {...th('MARCA')}>Marca</Th>
              <Th {...th('VLVENDA')}>Vendas</Th>
              {!doRel && <Th {...th('QTCLI')}>Clientes</Th>}
              <Th align="left">Categoria</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <Tr key={p.CODPROD}>
                <Td align="left" className="font-medium">{nomeOu(p.DESCRICAO, p.CODPROD)} <span className="text-[11px] font-normal text-grafite-card/60">#{p.CODPROD}</span></Td>
                <Td align="left">{p.MARCA}</Td>
                <Td>{fmtBRL(p.VLVENDA)}</Td>
                {!doRel && <Td>{fmtInt(p.QTCLI)}</Td>}
                <Td align="left">
                  <CategoriaPicker value={p.cat} disabled={busy === p.CODPROD} onChange={(v) => classificar(p, v)} />
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
        {shown.length === 0 && <Empty>Nenhum produto neste filtro.</Empty>}
      </div>
    </Card>
  )
}

/** Meta de clientes do RCA (tabela vendedor) + cobertura da carteira (WinThor). */
function MetaClientesRca({ codusur, metaRca, rel, cob, onSaved }) {
  const [v, setV] = useState(metaRca?.meta_cliente ?? '')
  const [busy, setBusy] = useState(false)
  const dirty = String(v) !== String(metaRca?.meta_cliente ?? '')
  const save = async () => {
    setBusy(true)
    const res = await salvarMetasRca([{ codusur, meta_cliente: v, existe: !!metaRca }])
    setBusy(false)
    onSaved(res, v === '' ? 'Meta de clientes removida.' : 'Meta de clientes gravada.')
  }
  return (
    <Card title="Meta mensal de clientes do RCA" subtitle="Tabela vendedor.meta_clientes (vale para todo mês), comparada com a carteira do WinThor. Carteira e positivados: pedidos faturados.">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-medium">Clientes positivados no mês
          <input type="number" min="0" className={`${inputCls} mt-0.5 block w-32`} value={v} onChange={(e) => setV(e.target.value)} placeholder="sem meta" />
        </label>
        <Btn disabled={!dirty || busy} onClick={save}>{metaRca ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />} {busy ? 'Gravando…' : 'Salvar'}</Btn>
      </div>
      {cob && (
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg bg-marfim-soft p-2"><dt className="text-grafite-card/70">Carteira</dt><dd className="font-display text-lg font-semibold">{fmtInt(cob.QTCARTEIRA)}</dd></div>
          <div className="rounded-lg bg-marfim-soft p-2"><dt className="text-grafite-card/70">Positivados</dt><dd className="font-display text-lg font-semibold">{fmtInt(cob.QTPOSITIVADOS)}</dd></div>
          <div className="rounded-lg bg-marfim-soft p-2"><dt className="text-grafite-card/70">Inativos</dt><dd className="font-display text-lg font-semibold">{fmtInt(cob.QTINATIVOS)}</dd></div>
        </dl>
      )}
      {cob && num(v) > 0 && (
        <p className="mt-3 text-xs text-grafite-card/80">
          A meta equivale a <b>{fmtPct(pctOf(v, cob.QTCARTEIRA))}</b> da carteira.{' '}
          {num(rel.clientes.realizado) < num(v)
            ? <>Faltam <b>{fmtInt(num(v) - num(rel.clientes.realizado))}</b> clientes para bater.</>
            : <>Meta batida. ✔</>}
        </p>
      )}
    </Card>
  )
}

function ClientesSemCompra({ codusur, periodo, cob }) {
  const { data, loading } = useAsync(() => comarcas.semCompra(codusur, periodo), JSON.stringify([codusur, periodo]))
  const falta = cob ? cob.QTCARTEIRA - cob.QTPOSITIVADOS : null
  return (
    <Card title="Carteira sem compra faturada no mês" subtitle={falta == null ? 'Oportunidades para a meta de clientes' : `${fmtInt(falta)} clientes da carteira ainda não compraram`}>
      {loading ? <Loading /> : !data?.length ? <Empty>Toda a carteira tem pedido faturado no mês.</Empty> : (
        <div className="max-h-72 overflow-y-auto">
          <Table>
            <thead><tr><Th align="left">Cliente</Th><Th align="left">Cidade</Th><Th>Última compra</Th><Th>Valor</Th></tr></thead>
            <tbody>
              {data.map((c) => (
                <Tr key={c.CODCLI}>
                  <Td align="left">{nomeOu(c.CLIENTE, c.CODCLI)}{c.TELENT && <div className="text-[11px] text-grafite-card/60">{c.TELENT}</div>}</Td>
                  <Td align="left">{c.MUNICENT}</Td>
                  <Td>{fmtDate(c.ULTIMACOMPRA)}</Td>
                  <Td>{c.VLULTIMACOMPRA == null ? '—' : fmtBRL(c.VLULTIMACOMPRA)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  )
}

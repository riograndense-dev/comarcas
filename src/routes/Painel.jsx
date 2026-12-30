import { AlertTriangle, BadgeDollarSign, Download, Gem, Receipt, Settings2, TrendingUp, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ChartCanvas from '../components/ChartCanvas'
import FiltroMes from '../components/FiltroMes'
import { Badge, Btn, Card, Empty, ErrorBox, Kpi, Loading, MarcaLogo, Margem, MetaBar, Segmented, Table, Td, Th, Tr } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { useFiltros } from '../hooks/useFiltros'
import { useSort } from '../hooks/useSort'
import { sortRows } from '../utils/sort'
import { comarcas, comissao, fracaoEsperada, getCurva, getRelatorios, getVendedores, indexBy } from '../services/comissao'
import { nomeMes } from '../utils/dates'
import { atingimento, downloadCSV, fmtBRL, fmtInt, fmtPct, margemPct, nomeOu, num, pctOf } from '../utils/format'
import { corAtingimento } from '../utils/metas'

const temMeta = (x) => num(x.faturamento.meta) > 0 || num(x.clientes.meta) > 0

/** Carrega tudo o que o painel cruza: metas (comissao) + vendas (comarcas) + cadastro (WinThor) + relatorios. */
async function carregar(periodo, ano, mes, atual) {
  const [vendedores, ranking, metasRca, metasMarca, marcasCom, curvas] = await Promise.all([
    getVendedores(periodo.codsupervisor),
    comarcas.ranking(periodo),
    comissao.metasRca.list(),
    comissao.metasMarca.list(),
    comissao.marcas.list(),
    atual ? getCurva(ano, mes) : Promise.resolve(new Map()),
  ])
  // lista usada so se a API ainda nao tiver o relatorio em lote
  const doSup = new Set(vendedores.map((v) => String(v.CODUSUR)))
  const configurados = [...new Set([...metasRca.map((x) => x.codusur), ...metasMarca.map((x) => x.codusur)])]
    .filter((c) => !periodo.codsupervisor || doSup.has(String(c)))
  const relatorios = await getRelatorios(
    { ano, mes, codfilial: periodo.codfilial, codsupervisor: periodo.codsupervisor },
    configurados,
  )
  return { vendedores, ranking, relatorios, marcasCom, curvas }
}

export default function Painel() {
  const { periodo, ym, ano, mes, atual, ate, search } = useFiltros()
  const nav = useNavigate()
  const { data: d, loading, error } = useAsync(() => carregar(periodo, ano, mes, atual), JSON.stringify([periodo, ano, mes]))

  const model = useMemo(() => {
    if (!d) return null
    const nomes = indexBy(d.vendedores, 'CODUSUR')
    const rank = indexBy(d.ranking.vendedores, 'CODUSUR')
    const rows = d.relatorios.map(({ codusur, ok, value: rel, error: err }) => {
      const rk = rank.get(String(codusur))
      const nome = rel?.nome || nomes.get(String(codusur))?.NOME || rk?.NOME
      if (!ok) return { codusur, nome: nomeOu(nome, codusur), erro: err?.message || 'falha', rk }
      const fat = atingimento(rel.faturamento)
      const cli = atingimento(rel.clientes)
      const marcasComMeta = rel.marcas.filter(temMeta)
      // ritmo (so no mes corrente): faturamento da comissao x meta esperada ate hoje pela curva de metas dinamicas
      const fr = atual ? fracaoEsperada(d.curvas.get(codusur), ate) : null
      const esperado = fr != null && num(rel.faturamento.meta) > 0 ? num(rel.faturamento.meta) * fr : null
      return {
        codusur, rel, rk,
        nome: nomeOu(nome, codusur),
        fat, cli,
        esperado,
        ritmo: esperado > 0 ? (num(rel.faturamento.realizado) / esperado) * 100 : null,
        proteinaPct: pctOf(rel.venda_proteina, num(rel.venda_proteina) + num(rel.venda_mix)),
        // regra na API: todas as metas da marca (faturamento e clientes) cumpridas
        marcasBatidas: num(rel.marcas_batidas),
        marcasComMeta: marcasComMeta.length,
      }
    })
    const okRows = rows.filter((r) => r.rel)
    const sum = (fn) => okRows.reduce((s, r) => s + num(fn(r)), 0)
    const configurados = new Set(rows.map((r) => String(r.codusur)))
    const semConfig = d.ranking.vendedores
      .filter((v) => num(v.VLVENDA) > 0 && !configurados.has(String(v.CODUSUR)))
      .sort((a, b) => b.VLVENDA - a.VLVENDA)
    return {
      rows,
      semConfig,
      tot: {
        comissao: sum((r) => r.rel.comissao_final),
        comissaoBase: sum((r) => r.rel.comissao_base ?? r.rel.comissao_final),
        batidas: sum((r) => r.marcasBatidas),
        bonus: sum((r) => r.rel.bonus_marcas),
        bonusAplicado: sum((r) => r.rel.bonus_aplicado),
        fatMeta: sum((r) => r.rel.faturamento.meta),
        fatReal: sum((r) => r.rel.faturamento.realizado),
        cliMeta: sum((r) => r.rel.clientes.meta),
        cliReal: sum((r) => r.rel.clientes.realizado),
        proteina: sum((r) => r.rel.venda_proteina),
        mix: sum((r) => r.rel.venda_mix),
        semCat: sum((r) => r.rel.venda_sem_categoria),
        mina: okRows.filter((r) => r.rel.mina_liberada).length,
        ok: okRows.length,
        esperado: okRows.some((r) => r.esperado != null) ? sum((r) => r.esperado) : null,
        // margem: pedidos faturados do WinThor (ranking), todos os vendedores do filtro
        lucro: d.ranking.vendedores.reduce((s, v) => s + num(v.LUCRO), 0),
        vendaWt: d.ranking.vendedores.reduce((s, v) => s + num(v.VLVENDA), 0),
      },
      logos: new Map(d.marcasCom.map((m) => [m.codmarca, m.imagem_url])),
    }
  }, [d, atual, ate])

  return (
    <>
      <FiltroMes />
      <ErrorBox error={error} />
      {loading && <Loading label="Calculando comissões dos vendedores…" />}
      {model && !loading && (
        <div className="space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h1 className="font-display text-2xl font-semibold text-campeiro-900">Comissão · {nomeMes(ym)}</h1>
              <p className="text-sm text-grafite-card/80">
                {model.tot.ok} vendedores com metas · meta do mês (soma do PCMETARCA) contra a venda do mês{atual ? ', acumulada até hoje' : ''}
                <span className="block text-xs text-grafite-card/60">Venda efetiva: pedidos liberados, montados, faturados e bloqueados, sem bonificação e não cancelados.</span>
              </p>
            </div>
            <Link to={{ pathname: '/metas', search }} className="inline-flex items-center gap-1 text-sm text-campeiro-600 hover:underline">
              <Settings2 size={14} aria-hidden /> Ajustar metas
            </Link>
          </header>
          <Kpis t={model.tot} atual={atual} />
          {model.rows.length === 0 ? (
            <Card><Empty>Nenhum vendedor tem metas de comissão cadastradas. Comece em <Link className="text-campeiro-600 underline" to={{ pathname: '/metas', search }}>Metas</Link>.</Empty></Card>
          ) : (
            <>
              <GraficoAtingimento atual={atual} rows={model.rows.filter((r) => r.rel)} onSelect={(c) => nav({ pathname: `/vendedores/${c}`, search })} />
              <TabelaComissao atual={atual} rows={model.rows} arquivo={`comissao_${ym}.csv`} logos={model.logos} onSelect={(c) => nav({ pathname: `/vendedores/${c}`, search })} />
            </>
          )}
          {model.semConfig.length > 0 && (
            <Card
              title="Vendedores com venda e sem meta de comissão"
              subtitle="Têm pedidos faturados no mês (WinThor), mas não têm meta na tabela vendedor nem na tabela meta. Valor = pedidos faturados."
              actions={<Link to={{ pathname: '/metas', search }} className="text-xs font-semibold text-campeiro-600 hover:underline">Configurar metas →</Link>}
            >
              <ul className="flex flex-wrap gap-2">
                {model.semConfig.map((v) => (
                  <li key={v.CODUSUR} className="rounded-full bg-marfim-soft px-3 py-1 text-xs ring-1 ring-grafite/10">
                    {nomeOu(v.NOME, v.CODUSUR)} · <b>{fmtBRL(v.VLVENDA)}</b> · margem <Margem inline lucro={v.LUCRO} venda={v.VLVENDA} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  )
}

function Kpis({ t, atual }) {
  const fat = t.fatMeta > 0 ? (t.fatReal / t.fatMeta) * 100 : null
  return (
    <div className={`grid grid-cols-2 gap-3 ${atual ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
      <Kpi label="Comissão do mês" icon={BadgeDollarSign} value={fmtBRL(t.comissao)} hint={`${fmtBRL(t.comissaoBase)} sobre vendas (taxa média ${fmtPct(pctOf(t.comissaoBase, t.fatReal), 2)}) + ${fmtBRL(t.bonusAplicado)} de bônus`} />
      <Kpi label="Bônus por marca batida" icon={Gem} value={fmtBRL(t.bonus)}
        hint={`${fmtInt(t.batidas)} metas de marca batidas · liberado ${fmtBRL(t.bonusAplicado)} · bloqueado ${fmtBRL(t.bonus - t.bonusAplicado)}`} />
      <Kpi label="Faturamento × meta do mês" icon={Receipt} value={fat == null ? 'Sem meta no mês' : fmtPct(fat)} hint={t.fatMeta > 0 ? `${fmtBRL(t.fatReal)} de ${fmtBRL(t.fatMeta)}` : `${fmtBRL(t.fatReal)} vendidos · sem PCMETARCA no mês`} />
      {atual && (
        <Kpi label="Ritmo até hoje" icon={Receipt} value={t.esperado > 0 ? fmtPct((t.fatReal / t.esperado) * 100) : '—'}
          hint={t.esperado > 0 ? `Esperado até hoje ${fmtBRL(t.esperado)} (curva de metas dinâmicas)` : 'Sem curva de metas dinâmicas no mês'} />
      )}
      <Kpi label="Clientes × meta do mês" icon={Users} value={t.cliMeta > 0 ? fmtPct((t.cliReal / t.cliMeta) * 100) : '—'} hint={`${fmtInt(t.cliReal)} de ${fmtInt(t.cliMeta)} clientes`} />
      <Kpi label="Margem de lucro" icon={TrendingUp} value={margemPct(t.lucro, t.vendaWt) == null ? '—' : fmtPct(margemPct(t.lucro, t.vendaWt))}
        hint={`Lucro ${fmtBRL(t.lucro)} sobre ${fmtBRL(t.vendaWt)} em pedidos faturados (WinThor)`} />
      <Kpi label="Mapa da Mina liberado" icon={Gem} value={`${t.mina} de ${t.ok}`}
        hint={`Exige 100% da meta de faturamento e 100% da meta geral de clientes · sem categoria P/M: ${fmtBRL(t.semCat)}`} />
    </div>
  )
}

const METRICAS = {
  fat: { label: 'Faturamento', get: (r) => r.fat, pct: true },
  cli: { label: 'Clientes', get: (r) => r.cli, pct: true },
  ritmo: { label: 'Ritmo', get: (r) => r.ritmo, pct: true, soAtual: true },
  com: { label: 'Comissão R$', get: (r) => num(r.rel.comissao_final), pct: false },
}

function GraficoAtingimento({ rows, onSelect, atual }) {
  const [m, setM] = useState('fat')
  const met = METRICAS[m]
  const sorted = useMemo(() => [...rows].sort((a, b) => num(met.get(b)) - num(met.get(a))), [rows, met])
  const config = useMemo(
    () => ({
      type: 'bar',
      data: {
        labels: sorted.map((r) => r.nome),
        datasets: [{
          data: sorted.map((r) => num(met.get(r))),
          backgroundColor: sorted.map((r) => (met.pct ? corAtingimento(met.get(r)) : '#4f7d42')),
          borderRadius: 4,
        }],
      },
      options: {
        indexAxis: 'y',
        onClick: (_, els) => els[0] && onSelect(sorted[els[0].index].codusur),
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (c) => (met.pct ? fmtPct(c.parsed.x) : fmtBRL(c.parsed.x)) } },
        },
        scales: {
          x: { beginAtZero: true, ticks: { callback: (v) => (met.pct ? `${v}%` : fmtBRL(v)) }, grid: { color: 'rgba(37,40,35,.07)' } },
          y: { grid: { display: false } },
        },
      },
      plugins: met.pct ? [linha100] : [],
    }),
    [sorted, met, onSelect],
  )
  return (
    <Card
      title={`${met.label} por vendedor`}
      subtitle={met.pct ? 'Atingimento da meta — vermelho < 70%, amarelo < 100%, verde ≥ 100%. Clique para abrir o vendedor.' : 'Comissão final (com o bônus por marca liberado). Clique para abrir o vendedor.'}
      actions={<Segmented label="Métrica" value={m} onChange={setM} options={Object.entries(METRICAS).filter(([, x]) => atual || !x.soAtual).map(([value, x]) => ({ value, label: x.label }))} />}
    >
      <ChartCanvas config={config} height={Math.max(260, sorted.length * 28 + 50)} label={`${met.label} por vendedor`} />
    </Card>
  )
}

/** Linha vertical tracejada em 100% (meta). */
const linha100 = {
  id: 'linha100',
  afterDatasetsDraw(chart) {
    const x = chart.scales.x.getPixelForValue(100)
    const { top, bottom } = chart.chartArea
    if (x < chart.chartArea.left || x > chart.chartArea.right) return
    const c = chart.ctx
    c.save()
    c.strokeStyle = '#252823'
    c.setLineDash([4, 4])
    c.beginPath()
    c.moveTo(x, top)
    c.lineTo(x, bottom)
    c.stroke()
    c.restore()
  },
}

function TabelaComissao({ rows, arquivo, logos, onSelect, atual }) {
  const [sort, th] = useSort('comissao')
  const get = (r, k) =>
    ({
      nome: r.nome,
      fat: r.fat,
      cli: r.cli,
      ritmo: r.ritmo,
      proteina: num(r.rel?.venda_proteina),
      mix: num(r.rel?.venda_mix),
      marcas: r.marcasComMeta ? r.marcasBatidas / r.marcasComMeta : null,
      margem: margemPct(r.rk?.LUCRO, r.rk?.VLVENDA),
      pct: num(r.rel?.percentual_comissao),
      bonus: r.rel ? num(r.rel.bonus_marcas) : null,
      comissao: r.rel ? num(r.rel.comissao_final) : null,
    })[k]
  const sorted = sortRows(rows, sort, get)
  const csv = () =>
    downloadCSV(arquivo, rows.filter((r) => r.rel), [
      { label: 'CODUSUR', value: (r) => r.codusur },
      { label: 'Vendedor', value: (r) => r.nome },
      { label: 'Meta faturamento', value: (r) => r.rel.faturamento.meta },
      { label: 'Faturamento', value: (r) => r.rel.faturamento.realizado },
      { label: 'Meta clientes', value: (r) => r.rel.clientes.meta },
      { label: 'Clientes', value: (r) => r.rel.clientes.realizado },
      { label: 'Venda proteína', value: (r) => r.rel.venda_proteina },
      { label: 'Venda mix', value: (r) => r.rel.venda_mix },
      { label: 'Faturado WinThor', value: (r) => num(r.rk?.VLVENDA) },
      { label: 'Lucro', value: (r) => num(r.rk?.LUCRO) },
      { label: 'Margem %', value: (r) => margemPct(r.rk?.LUCRO, r.rk?.VLVENDA)?.toFixed(2).replace('.', ',') ?? '' },
      { label: '% comissão', value: (r) => r.rel.percentual_comissao },
      { label: 'Comissão sobre vendas', value: (r) => r.rel.comissao_base },
      { label: 'Marcas batidas', value: (r) => r.marcasBatidas },
      { label: 'Bônus por marca', value: (r) => r.rel.bonus_marcas },
      { label: 'Bônus somado', value: (r) => r.rel.bonus_aplicado },
      { label: 'Comissão final', value: (r) => r.rel.comissao_final },
      { label: 'Mapa da Mina liberado', value: (r) => (r.rel.mina_liberada ? 'Sim' : 'Não') },
    ])
  return (
    <Card title="Comissão por vendedor" subtitle="Relatório de comissão cruzado com a curva de metas do mês"
      actions={<Btn variant="ghost" onClick={csv}><Download size={14} aria-hidden /> CSV</Btn>}>
      <Table>
        <thead>
          <tr>
            <Th align="left" {...th('nome')}>Vendedor</Th>
            <Th align="left" {...th('fat')}>Faturamento</Th>
            {atual && <Th align="left" {...th('ritmo')}>Ritmo</Th>}
            <Th align="left" {...th('cli')}>Clientes</Th>
            <Th {...th('proteina')}>Proteína</Th>
            <Th {...th('mix')}>Mix</Th>
            <Th {...th('marcas')}>Mapa da Mina</Th>
            <Th {...th('margem')}>Margem</Th>
            <Th {...th('pct')}>% com.</Th>
            <Th {...th('bonus')}>Bônus marcas</Th>
            <Th {...th('comissao')}>Comissão</Th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) =>
            r.rel ? (
              <Tr key={r.codusur} onClick={() => onSelect(r.codusur)}>
                <Td align="left" className="font-medium">{r.nome}<div className="text-[11px] font-normal text-grafite-card/60">cód. {r.codusur}</div></Td>
                <Td align="left"><MetaBar realizado={r.rel.faturamento.realizado} meta={r.rel.faturamento.meta} pct={r.fat} color={corAtingimento(r.fat)} fmt={fmtBRL} /></Td>
                {atual && (
                  <Td align="left">
                    {r.ritmo == null ? '—' : <Badge color={corAtingimento(r.ritmo)} title={`Esperado até hoje: ${fmtBRL(r.esperado)}`}>{fmtPct(r.ritmo, 0)} do esperado</Badge>}
                  </Td>
                )}
                <Td align="left"><MetaBar realizado={r.rel.clientes.realizado} meta={r.rel.clientes.meta} pct={r.cli} color={corAtingimento(r.cli)} fmt={fmtInt} /></Td>
                <Td>{fmtBRL(r.rel.venda_proteina)}</Td>
                <Td>{fmtBRL(r.rel.venda_mix)}</Td>
                <Td><MinaDeMarcas marcas={r.rel.marcas} logos={logos} batidas={r.marcasBatidas} total={r.marcasComMeta} /></Td>
                <Td><Margem lucro={r.rk?.LUCRO} venda={r.rk?.VLVENDA} /></Td>
                <Td>{fmtPct(r.rel.percentual_comissao, 2)}</Td>
                <Td><BonusMarcas rel={r.rel} /></Td>
                <Td className="font-semibold text-campeiro-900">{fmtBRL(r.rel.comissao_final)}</Td>
              </Tr>
            ) : (
              <Tr key={r.codusur}>
                <Td align="left" className="font-medium">{r.nome}</Td>
                <Td align="left" className="text-pampa-600" colSpan={atual ? 10 : 9}>
                  <span className="inline-flex items-center gap-1 text-xs"><AlertTriangle size={14} aria-hidden /> Relatório indisponível: {r.erro}</span>
                </Td>
              </Tr>
            ),
          )}
        </tbody>
      </Table>
    </Card>
  )
}

/** Bonus por marca batida: valor sempre visivel, com o status (so entra na comissao com as metas gerais batidas). */
function BonusMarcas({ rel }) {
  const n = num(rel.marcas_batidas)
  return (
    <div className="flex flex-col items-end gap-1 tabular-nums">
      <span className={rel.mina_liberada ? 'font-semibold' : 'text-grafite-card/70'}>{fmtBRL(rel.bonus_marcas)}</span>
      <span className="text-[11px] text-grafite-card/80">{n} × {fmtBRL(rel.bonus_por_marca)}</span>
      <StatusMina liberada={rel.mina_liberada} />
    </div>
  )
}

const StatusMina = ({ liberada }) =>
  liberada
    ? <Badge title="Metas gerais batidas: o bônus por marca está somado à comissão.">Liberado</Badge>
    : <Badge color="#5c615a" title="Bônus não somado à comissão: é necessário cumprir 100% da meta de faturamento e 100% da meta geral de clientes.">Bloqueado</Badge>

/** Logos das marcas do relatorio, com contorno pela cor do atingimento da meta da marca. Sempre visiveis, mesmo bloqueado. */
function MinaDeMarcas({ marcas, logos, batidas, total }) {
  const comMeta = marcas.filter(temMeta)
  const max = 6
  if (!comMeta.length) return '—'
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex -space-x-1">
        {comMeta.slice(0, max).map((x) => {
          // o contorno segue a meta mais atrasada da marca (faturamento ou clientes)
          const p = Math.min(...[x.faturamento, x.clientes].filter((c) => num(c.meta) > 0).map(atingimento))
          return (
            <MarcaLogo key={x.codmarca} imagemUrl={logos.get(x.codmarca)} nome={x.marca} size={22} ring={corAtingimento(p)}
              title={`${nomeOu(x.marca, x.codmarca, 'Marca')}: ${[
                num(x.faturamento.meta) > 0 && `faturamento ${fmtPct(atingimento(x.faturamento), 0)}`,
                num(x.clientes.meta) > 0 && `clientes ${fmtPct(atingimento(x.clientes), 0)}`,
              ].filter(Boolean).join(', ')} da meta${x.meta_batida ? ' · batida' : ''}`} />
          )
        })}
        {comMeta.length > max && <span className="grid h-[22px] place-items-center px-1 text-[10px] text-grafite-card/70">+{comMeta.length - max}</span>}
      </div>
      <span className="text-[11px] tabular-nums text-grafite-card/80">{batidas}/{total} batidas</span>
    </div>
  )
}

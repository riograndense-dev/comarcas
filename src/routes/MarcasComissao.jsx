import { ImagePlus, Plus, Search, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import FiltroMes from '../components/FiltroMes'
import {
  Badge, Btn, Card, Empty, ErrorBox, Loading, MarcaLogo, Margem, MetaBar, Notice, Segmented, Table, Td, Th, Tr, inputCls,
} from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { useFiltros } from '../hooks/useFiltros'
import { useSort } from '../hooks/useSort'
import { useAuth } from '../services/auth.jsx'
import { LOGO_TIPOS, comarcas, comissao, erroLogo, getMarcasWinthor, getVendedores, indexBy, validarLogo } from '../services/comissao'
import { nomeMes } from '../utils/dates'
import { fmtBRL, fmtInt, fmtPct, margemPct, nomeOu, num, pctOf } from '../utils/format'
import { corAtingimento } from '../utils/metas'
import { sortRows } from '../utils/sort'

async function carregar(periodo) {
  const [marcasCom, marcasWt, ranking, metasTodas, matriz, vendedores] = await Promise.all([
    comissao.marcas.list(),
    getMarcasWinthor(),
    comarcas.marcasRanking(periodo),
    comissao.metasMarca.list({ codsupervisor: periodo.codsupervisor }),
    comarcas.matriz(periodo, 200),
    getVendedores(periodo.codsupervisor),
  ])
  // o filtro de supervisor precisa valer para as metas tambem (nao so para as vendas)
  const daEquipe = new Set(vendedores.map((v) => v.CODUSUR))
  const metas = periodo.codsupervisor ? metasTodas.filter((x) => daEquipe.has(x.codusur)) : metasTodas
  return { marcasCom, marcasWt, ranking, metas, matriz }
}

export default function MarcasComissao() {
  const { periodo, ym } = useFiltros()
  const { user } = useAuth()
  const admin = user?.role === 'admin'
  const { data, loading, error, reload } = useAsync(
    () => carregar(periodo),
    JSON.stringify(periodo),
  )
  const [sel, setSel] = useState(null)
  const [notice, setNotice] = useState(null)
  const [ordem, setOrdem] = useState('venda')

  const model = useMemo(() => {
    if (!data) return null
    const nomes = indexBy(data.marcasWt, 'CODMARCA')
    const rank = indexBy(data.ranking, 'CODMARCA')
    const totalVenda = data.ranking.reduce((s, x) => s + num(x.VLVENDA), 0)
    const inscritas = new Set(data.marcasCom.map((m) => String(m.codmarca)))
    // venda faturada do mes por (vendedor, marca): para comparar cada meta com a venda DO MESMO vendedor
    const celula = new Map(data.matriz.map((x) => [`${x.CODUSUR}|${x.CODMARCA}`, x]))
    const cards = data.marcasCom.map((m) => {
      const metas = data.metas.filter((x) => x.codmarca === m.codmarca)
      const rk = rank.get(String(m.codmarca))
      const vendaDeQuemTemMeta = metas.reduce((s, x) => s + num(celula.get(`${x.codusur}|${x.codmarca}`)?.VLVENDA), 0)
      const cliDeQuemTemMeta = metas.reduce((s, x) => s + num(celula.get(`${x.codusur}|${x.codmarca}`)?.QTCLI), 0)
      return {
        ...m,
        nome: nomeOu(m.marca || nomes.get(String(m.codmarca))?.MARCA, m.codmarca, 'Marca'),
        rk,
        nMetas: metas.length,
        metaVenda: metas.reduce((s, x) => s + num(x.valor_venda), 0),
        metaCli: metas.reduce((s, x) => s + num(x.meta_cliente), 0),
        vendaMeta: vendaDeQuemTemMeta,
        cliMeta: cliDeQuemTemMeta,
        vendaSemMeta: Math.max(0, num(rk?.VLVENDA) - vendaDeQuemTemMeta),
        batidas: metas.filter((x) => num(x.valor_venda) > 0 && num(celula.get(`${x.codusur}|${x.codmarca}`)?.VLVENDA) >= num(x.valor_venda)).length,
        share: pctOf(rk?.VLVENDA, totalVenda),
        margem: margemPct(rk?.LUCRO, rk?.VLVENDA),
      }
    })
    const k = { venda: (c) => num(c.rk?.VLVENDA), margem: (c) => c.margem ?? -Infinity, metas: (c) => c.nMetas, nome: (c) => c.nome }[ordem]
    cards.sort((a, b) => (ordem === 'nome' ? a.nome.localeCompare(b.nome) : k(b) - k(a)))
    const candidatas = data.marcasWt
      .filter((m) => !inscritas.has(String(m.CODMARCA)))
      .map((m) => ({ ...m, rk: rank.get(String(m.CODMARCA)) }))
      .sort((a, b) => num(b.rk?.VLVENDA) - num(a.rk?.VLVENDA) || String(a.MARCA).localeCompare(String(b.MARCA)))
    const totalLucro = data.ranking.reduce((s, x) => s + num(x.LUCRO), 0)
    return { cards, candidatas, shareComissao: cards.reduce((s, c) => s + c.share, 0), totalVenda, totalLucro }
  }, [data, ordem])

  /** Executa uma gravacao, mostra o resultado e recarrega. Devolve true se deu certo. */
  const exec = async (fn, okText, fmtErro = (e) => e.message) => {
    try {
      await fn()
      setNotice({ type: 'ok', text: okText })
      reload()
      return true
    } catch (e) {
      setNotice({ type: 'error', text: fmtErro(e) })
      return false
    }
  }

  const selCard = model?.cards.find((c) => c.codmarca === sel)

  return (
    <>
      <FiltroMes />
      <ErrorBox error={error} />
      {loading && !data && <Loading />}
      {model && (
        <div className="space-y-6">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-semibold text-campeiro-900">Marcas da comissão</h1>
              <p className="text-sm text-grafite-card/80">
                {model.cards.length} marcas participam · representam <b>{model.shareComissao.toFixed(1).replace('.', ',')}%</b> do faturado em {nomeMes(ym)} ({fmtBRL(model.totalVenda)} em pedidos faturados, margem geral {margemPct(model.totalLucro, model.totalVenda) == null ? '—' : fmtPct(margemPct(model.totalLucro, model.totalVenda))}) · metas mensais
              </p>
            </div>
            <Segmented label="Ordenar" value={ordem} onChange={setOrdem}
              options={[{ value: 'venda', label: 'Faturado no mês' }, { value: 'margem', label: 'Margem' }, { value: 'metas', label: 'Nº de metas' }, { value: 'nome', label: 'A–Z' }]} />
          </header>
          <Notice notice={notice} onClose={() => setNotice(null)} />

          {model.cards.length === 0 ? (
            <Card><Empty>Nenhuma marca participa da comissão ainda.{admin ? ' Adicione abaixo.' : ''}</Empty></Card>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {model.cards.map((c) => (
                <MarcaCard key={c.codmarca} c={c} admin={admin} selected={sel === c.codmarca}
                  onSelect={() => setSel(sel === c.codmarca ? null : c.codmarca)}
                  onUpload={(file) => exec(() => comissao.marcas.enviarLogo(c.codmarca, file), `Logo de ${c.nome} atualizada.`, erroLogo)}
                  onRemoveLogo={() => exec(() => comissao.marcas.removerLogo(c.codmarca), `Logo de ${c.nome} removida.`)}
                  onRemove={async () => {
                    const ok = await exec(() => comissao.marcas.remove(c.codmarca, c.nMetas > 0),
                      `${c.nome} saiu da comissão${c.nMetas ? ` (com ${c.nMetas} meta(s))` : ''}.`)
                    if (ok) setSel(null)
                  }} />
              ))}
            </ul>
          )}

          {selCard && <DetalheMarca c={selCard} periodo={periodo} metas={data.metas.filter((x) => x.codmarca === selCard.codmarca)} />}

          {admin && (
            <AdicionarMarca candidatas={model.candidatas}
              onAdd={(m, file) =>
                // o upload da logo ja cria o registro na comissao
                file
                  ? exec(() => comissao.marcas.enviarLogo(m.CODMARCA, file), `${m.MARCA} entrou na comissão com logo.`, erroLogo)
                  : exec(() => comissao.marcas.create({ codmarca: m.CODMARCA }), `${m.MARCA} entrou na comissão.`)
              } />
          )}
        </div>
      )}
    </>
  )
}

/** Escolha de arquivo de logo com validacao (tipo/tamanho) e pre-visualizacao local. */
function useArquivoLogo() {
  const [file, setFile] = useState(null)
  const [erro, setErro] = useState(null)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])
  const escolher = (f) => {
    const e = validarLogo(f)
    setErro(e)
    setFile(e ? null : f)
  }
  const limpar = () => {
    setFile(null)
    setErro(null)
  }
  return { file, erro, preview, escolher, limpar }
}

function SeletorLogo({ onPick, label = 'Escolher arquivo', small = false }) {
  const ref = useRef(null)
  return (
    <>
      <input ref={ref} type="file" accept={LOGO_TIPOS.join(',')} className="sr-only" tabIndex={-1}
        onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = '' }} />
      <Btn variant="ghost" className={small ? '!px-2 !py-1' : ''} onClick={() => ref.current?.click()}>
        <ImagePlus size={14} aria-hidden /> {label}
      </Btn>
    </>
  )
}

function MarcaCard({ c, admin, selected, onSelect, onUpload, onRemoveLogo, onRemove }) {
  const [edit, setEdit] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const arq = useArquivoLogo()
  const pct = c.metaVenda > 0 ? pctOf(c.vendaMeta, c.metaVenda) : null
  const pctCli = c.metaCli > 0 ? pctOf(c.cliMeta, c.metaCli) : null

  const enviar = async () => {
    setBusy(true)
    const ok = await onUpload(arq.file)
    setBusy(false)
    if (ok) {
      arq.limpar()
      setEdit(false)
    }
  }

  return (
    <li className={`rounded-xl2 bg-white/80 p-4 shadow-card ring-1 transition ${selected ? 'ring-2 ring-campeiro-500' : 'ring-grafite/5'}`}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={selected}>
          <MarcaLogo imagemUrl={c.imagem_url} src={arq.preview} nome={c.nome} size={52} />
          <div className="min-w-0">
            <div className="truncate font-display text-lg font-semibold text-campeiro-900">{c.nome}</div>
            <div className="text-xs text-grafite-card/70">cód. {c.codmarca} · {c.nMetas} vendedor(es) com meta</div>
          </div>
        </button>
        {admin && (
          <button type="button" aria-label={`Logo e exclusão de ${c.nome}`} aria-expanded={edit} onClick={() => setEdit((v) => !v)}
            className="rounded-lg p-1.5 text-grafite-card hover:bg-campeiro-50"><ImagePlus size={16} /></button>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-4 gap-2 text-xs">
        <div><dt className="text-grafite-card/70" title="Pedidos faturados no mês">Faturado total</dt><dd className="font-semibold tabular-nums">{fmtBRL(c.rk?.VLVENDA)}</dd></div>
        <div><dt className="text-grafite-card/70">Clientes</dt><dd className="font-semibold tabular-nums">{fmtInt(c.rk?.QTCLI)}</dd></div>
        <div><dt className="text-grafite-card/70">Vendedores</dt><dd className="font-semibold tabular-nums">{fmtInt(c.rk?.QTVENDEDORES)}</dd></div>
        <div><dt className="text-grafite-card/70" title="Lucro / faturado dos pedidos faturados no mês">Margem</dt><dd className="font-semibold"><Margem lucro={c.rk?.LUCRO} venda={c.rk?.VLVENDA} /></dd></div>
      </dl>
      {c.nMetas > 0 ? (
        <div className="mt-2 space-y-1.5">
          <div>
            <div className="text-[11px] text-grafite-card/70" title="Pedidos faturados no mês só dos vendedores que têm meta nesta marca, contra a soma das metas mensais deles. A comissão também conta liberados, montados e bloqueados.">
              Faturado dos {c.nMetas} vendedor(es) com meta × metas mensais · {c.batidas} bateram
            </div>
            <MetaBar realizado={c.vendaMeta} meta={c.metaVenda} pct={pct} color={corAtingimento(pct)} fmt={fmtBRL} />
          </div>
          <div>
            <div className="text-[11px] text-grafite-card/70" title="Clientes do WinThor por vendedor, somados; o relatório de comissão só conta clientes com no mínimo R$ 100,00 na marca somados no mês">
              Clientes × metas mensais (faturados)
            </div>
            <MetaBar realizado={c.cliMeta} meta={c.metaCli} pct={pctCli} color={corAtingimento(pctCli)} fmt={fmtInt} />
          </div>
          {c.vendaSemMeta > 0.5 && (
            <p className="text-[11px] text-grafite-card/60">+ {fmtBRL(c.vendaSemMeta)} vendidos por vendedores sem meta nesta marca</p>
          )}
        </div>
      ) : (
        <p className="mt-2 text-[11px] text-grafite-card/60">Nenhum vendedor com meta nesta marca.</p>
      )}
      {admin && edit && (
        <div className="mt-3 space-y-2 rounded-lg bg-marfim-soft p-2.5">
          <div className="text-[11px] font-medium">Logo (PNG, JPEG ou WEBP, até 2 MB)</div>
          <div className="flex flex-wrap items-center gap-2">
            <SeletorLogo onPick={arq.escolher} label={c.imagem_url ? 'Trocar logo' : 'Enviar logo'} />
            {arq.file && (
              <>
                <Btn disabled={busy} onClick={enviar}><Upload size={14} aria-hidden /> {busy ? 'Enviando…' : 'Salvar logo'}</Btn>
                <Btn variant="ghost" disabled={busy} onClick={arq.limpar}><X size={14} aria-hidden /> Cancelar</Btn>
              </>
            )}
            {!arq.file && c.imagem_url && (
              <Btn variant="danger" onClick={onRemoveLogo}><Trash2 size={14} aria-hidden /> Remover logo</Btn>
            )}
          </div>
          {arq.erro && <p role="alert" className="text-xs text-pampa-600">{arq.erro}</p>}
          <div className="border-t border-grafite/10 pt-2">
            {!confirm ? (
              <Btn variant="danger" onClick={() => setConfirm(true)}><Trash2 size={14} aria-hidden /> Tirar da comissão</Btn>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span>{c.nMetas ? `Também apaga ${c.nMetas} meta(s) e a logo.` : 'Também apaga a logo.'}</span>
                <Btn variant="danger" onClick={onRemove}>Confirmar</Btn>
                <Btn variant="ghost" onClick={() => setConfirm(false)}>Cancelar</Btn>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

/** Vendedores que venderam a marca (WinThor) cruzados com as metas da marca (comissão). */
function DetalheMarca({ c, periodo, metas }) {
  const nav = useNavigate()
  const { search } = useFiltros()
  const { data, loading, error } = useAsync(() => comarcas.marcaVendedores(c.codmarca, periodo), JSON.stringify([c.codmarca, periodo]))
  const [sort, th] = useSort('VLVENDA')

  const rows = useMemo(() => {
    if (!data) return []
    const byU = indexBy(data, 'CODUSUR')
    const us = new Set([...data.map((x) => String(x.CODUSUR)), ...metas.map((x) => String(x.codusur))])
    return [...us].map((u) => {
      const v = byU.get(u)
      const m = metas.find((x) => String(x.codusur) === u)
      const pv = num(m?.valor_venda) > 0 ? pctOf(v?.VLVENDA, m.valor_venda) : null
      const pc = num(m?.meta_cliente) > 0 ? pctOf(v?.QTCLI, m.meta_cliente) : null
      return { u, nome: nomeOu(v?.NOME, u, 'Vendedor'), VLVENDA: num(v?.VLVENDA), QTCLI: num(v?.QTCLI), QTCARTEIRA: num(v?.QTCARTEIRA), LUCRO: num(v?.LUCRO), margem: margemPct(v?.LUCRO, v?.VLVENDA), m, pv, pc }
    })
  }, [data, metas])

  return (
    <Card title={`${c.nome}: vendedores × metas`} subtitle="Pedidos faturados no mês por vendedor (WinThor) contra a meta mensal da marca (comissão). A comissão também conta liberados, montados e bloqueados. Clique para abrir o vendedor.">
      <ErrorBox error={error} />
      {loading ? <Loading /> : rows.length === 0 ? <Empty>Sem vendas nem metas para esta marca.</Empty> : (
        <Table>
          <thead>
            <tr>
              <Th align="left" {...th('nome')}>Vendedor</Th>
              <Th align="left" {...th('pv')}>Venda × meta</Th>
              <Th align="left" {...th('pc')}>Clientes × meta</Th>
              <Th {...th('margem')}>Margem</Th>
              <Th {...th('QTCARTEIRA')}>Carteira</Th>
              <Th align="left">Situação</Th>
            </tr>
          </thead>
          <tbody>
            {sortRows(rows, sort).map((r) => (
              <Tr key={r.u} onClick={() => nav({ pathname: `/vendedores/${r.u}`, search })}>
                <Td align="left" className="font-medium">{r.nome}</Td>
                <Td align="left"><MetaBar realizado={r.VLVENDA} meta={r.m?.valor_venda} pct={r.pv} color={corAtingimento(r.pv)} fmt={fmtBRL} /></Td>
                <Td align="left"><MetaBar realizado={r.QTCLI} meta={r.m?.meta_cliente} pct={r.pc} color={corAtingimento(r.pc)} fmt={fmtInt} /></Td>
                <Td><Margem lucro={r.LUCRO} venda={r.VLVENDA} /></Td>
                <Td>{fmtInt(r.QTCARTEIRA)}</Td>
                <Td align="left">
                  {!r.m ? <Badge color="#c9a516">Vende sem meta</Badge> : !r.VLVENDA ? <Badge color="#ba2020">Meta sem venda</Badge> : r.pv >= 100 ? <Badge>Meta batida</Badge> : <Badge color="#5c615a">Em andamento</Badge>}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

function AdicionarMarca({ candidatas, onAdd }) {
  const [q, setQ] = useState('')
  const [n, setN] = useState(12)
  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase()
    return candidatas.filter((m) => !t || String(m.MARCA).toLowerCase().includes(t) || String(m.CODMARCA) === t)
  }, [candidatas, q])
  return (
    <Card title="Adicionar marca à comissão" subtitle="Marcas do WinThor (PCMARCA) fora da comissão, ordenadas pelo faturado no mês. A logo é opcional.">
      <div className="mb-3 flex items-center gap-2">
        <Search size={16} className="text-grafite-card/60" aria-hidden />
        <input type="search" className={`${inputCls} w-full max-w-sm`} placeholder="Buscar por nome ou código…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {filtradas.length === 0 ? <Empty>Nenhuma marca encontrada.</Empty> : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {filtradas.slice(0, n).map((m) => <Candidata key={m.CODMARCA} m={m} onAdd={onAdd} />)}
        </ul>
      )}
      {filtradas.length > n && (
        <div className="mt-3 text-center"><Btn variant="ghost" onClick={() => setN((x) => x + 24)}>Mostrar mais ({filtradas.length - n})</Btn></div>
      )}
    </Card>
  )
}

function Candidata({ m, onAdd }) {
  const arq = useArquivoLogo()
  const [busy, setBusy] = useState(false)
  return (
    <li className="flex flex-col gap-2 rounded-lg bg-white p-2.5 ring-1 ring-grafite/10">
      <div className="flex items-center gap-2">
        <MarcaLogo src={arq.preview} nome={m.MARCA} size={36} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{m.MARCA}</div>
          <div className="text-[11px] text-grafite-card/70">cód. {m.CODMARCA} · {m.rk ? `${fmtBRL(m.rk.VLVENDA)} · ${fmtInt(m.rk.QTCLI)} cli.${margemPct(m.rk.LUCRO, m.rk.VLVENDA) == null ? '' : ` · margem ${fmtPct(margemPct(m.rk.LUCRO, m.rk.VLVENDA))}`}` : 'sem faturamento no mês'}</div>
        </div>
        <Btn disabled={busy} onClick={async () => { setBusy(true); await onAdd(m, arq.file); setBusy(false) }}>
          <Plus size={14} aria-hidden /> {busy ? '…' : 'Adicionar'}
        </Btn>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SeletorLogo small onPick={arq.escolher} label={arq.file ? 'Trocar arquivo' : 'Logo (opcional)'} />
        {arq.file && <button type="button" className="text-[11px] text-pampa-600 hover:underline" onClick={arq.limpar}>sem logo</button>}
        {arq.erro && <span role="alert" className="text-[11px] text-pampa-600">{arq.erro}</span>}
      </div>
    </li>
  )
}

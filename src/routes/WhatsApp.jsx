import { Check, ChevronDown, History, LogOut, QrCode, RefreshCw, Send, Smartphone } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import FiltroMes from '../components/FiltroMes'
import { Badge, Btn, Card, Empty, ErrorBox, Loading, Notice, Table, Td, Th, Tr, inputCls } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { useFiltros } from '../hooks/useFiltros'
import { request } from '../services/api'
import { useAuth } from '../services/auth.jsx'
import { comissao, getRelatorios, getVendedores, indexBy } from '../services/comissao'
import {
  ERROS_ENVIO, LEGENDA_MAX, LEGENDA_PADRAO, STATUS_SESSAO, VARIAVEIS, celularValido, envios, enviarPeloNavegador,
  fmtCelular, montarLegenda, normalizarCelular, salvarTelefone, sessao,
} from '../services/whatsapp'
import { nomeMes } from '../utils/dates'
import { atingimento, fmtBRL0, fmtPct, nomeOu } from '../utils/format'
import { corAtingimento } from '../utils/metas'

// mobile first: alvos de toque >= 44px no celular, compactos a partir de sm
const TOQUE = 'min-h-11 sm:min-h-0'
const BTN_BLOCO = `${TOQUE} w-full justify-center sm:w-auto`
// 16px no celular evita o zoom automatico do iOS ao focar o campo
const inputMobile = `${inputCls.replace('text-sm', 'text-base sm:text-sm')} min-h-11 sm:min-h-0`

export default function WhatsApp() {
  const { user } = useAuth()
  const admin = user?.role === 'admin'
  // E1/E2 do pedido-whatsapp.md: historico null = rotas /comissao/envios ainda nao existem no backend
  const hist = useAsync(() => envios.historico(), 'historico-envios')
  const backendEnvios = hist.data != null

  return (
    <div className="space-y-4 sm:space-y-6">
      <header>
        <h1 className="font-display text-xl font-semibold text-campeiro-900 sm:text-2xl">Relatórios pelo WhatsApp</h1>
        <p className="text-[13px] text-grafite-card/80 sm:text-sm">
          Envia o PDF do relatório de comissão a cada vendedor pelo WhatsApp da COMARCA (número diferente do usado na cobrança).
        </p>
      </header>
      {!admin && <Notice notice={{ type: 'error', text: 'Só administradores podem conectar o WhatsApp e enviar relatórios. Você pode consultar o status.' }} />}
      <Sessao admin={admin} />
      <Envio admin={admin} backendEnvios={backendEnvios} onEnviado={hist.reload} />
      <Historico estado={hist} />
    </div>
  )
}

/* ------------------------------------------------------------------ sessao */

function Sessao({ admin }) {
  const st = useAsync(() => sessao.status(), 'wpp-status')
  const [qr, setQr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [erro, setErro] = useState(null)
  const status = st.data?.status
  const pendente = status === 'connecting' || status === 'awaiting_qr'

  // enquanto conecta ou aguarda o QR, atualiza a cada 4 s
  const { reload } = st
  useEffect(() => {
    if (!pendente) return
    const t = setInterval(reload, 4000)
    return () => clearInterval(t)
  }, [pendente, reload])

  // QR Code ativo (nunca em cache)
  useEffect(() => {
    if (status !== 'awaiting_qr' || !st.data?.qrAvailable) return
    let ativo = true
    sessao.qr().then((q) => ativo && setQr(q)).catch(() => ativo && setQr(null))
    return () => {
      ativo = false
    }
  }, [status, st.data?.qrAvailable, st.data?.qrExpiresAt])

  const acao = async (fn) => {
    setBusy(true)
    setErro(null)
    try {
      await fn()
    } catch (e) {
      setErro(e.message)
    } finally {
      setBusy(false)
      setConfirm(false)
      setQr(null)
      reload()
    }
  }

  const info = STATUS_SESSAO[status] || { label: status || '—', color: '#5c615a' }
  return (
    <Card
      title="WhatsApp da COMARCA"
      subtitle="Sessão própria para os relatórios, separada da sessão da cobrança"
      actions={
        <Btn variant="ghost" className={TOQUE} onClick={reload} disabled={st.loading} aria-label="Atualizar status da sessão">
          <RefreshCw size={16} aria-hidden /> <span className="hidden sm:inline">Atualizar</span>
        </Btn>
      }
    >
      <ErrorBox error={st.error} />
      {st.loading && !st.data && <Loading />}
      {st.data && (
        // mobile: QR primeiro (e o que o usuario precisa escanear); a partir de sm: lado a lado
        <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:gap-6">
          <div className="min-w-0 flex-1 space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Smartphone size={18} aria-hidden style={{ color: info.color }} />
              <Badge color={info.color}>{info.label}</Badge>
              {!st.data.sendingEnabled && <Badge color="#ba2020">Envio desabilitado no serviço</Badge>}
            </div>
            {st.data.connectedAt && status === 'connected' && (
              <p className="text-xs text-grafite-card/70">Conectado desde {new Date(st.data.connectedAt).toLocaleString('pt-BR')}</p>
            )}
            {st.data.nextReconnectAt && (
              <p className="text-xs text-grafite-card/70">
                Nova tentativa automática às {new Date(st.data.nextReconnectAt).toLocaleTimeString('pt-BR')} (tentativa {st.data.reconnectAttempt})
              </p>
            )}
            {st.data.lastErrorCode != null && status !== 'connected' && (
              <p className="break-words text-xs text-pampa-600">Último erro: {typeof st.data.lastErrorCode === 'object' ? JSON.stringify(st.data.lastErrorCode) : String(st.data.lastErrorCode)}</p>
            )}
            {admin && (
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                {status !== 'connected' && (
                  <Btn className={BTN_BLOCO} disabled={busy} onClick={() => acao(sessao.reconectar)}><QrCode size={16} aria-hidden /> {status === 'awaiting_qr' ? 'Gerar novo QR' : 'Conectar'}</Btn>
                )}
                {status === 'connected' && !confirm && (
                  <Btn variant="danger" className={BTN_BLOCO} disabled={busy} onClick={() => setConfirm(true)}><LogOut size={16} aria-hidden /> Desconectar número</Btn>
                )}
                {confirm && (
                  <>
                    <span className="text-xs sm:basis-full">Desvincula o aparelho e apaga as credenciais. Para voltar, será preciso ler um novo QR.</span>
                    <div className="grid grid-cols-2 gap-2 sm:flex">
                      <Btn variant="ghost" className={BTN_BLOCO} onClick={() => setConfirm(false)}>Cancelar</Btn>
                      <Btn variant="danger" className={BTN_BLOCO} disabled={busy} onClick={() => acao(sessao.desconectar)}>Confirmar</Btn>
                    </div>
                  </>
                )}
              </div>
            )}
            {erro && <p role="alert" className="text-xs text-pampa-600">{erro}</p>}
          </div>
          {status === 'awaiting_qr' && (
            <div className="mx-auto w-full max-w-72 rounded-xl2 bg-white p-3 text-center ring-1 ring-grafite/10 sm:mx-0 sm:w-auto">
              {qr?.qrDataUrl ? (
                <>
                  <img src={qr.qrDataUrl} alt="QR Code para vincular o WhatsApp da COMARCA" className="mx-auto aspect-square w-full max-w-64 sm:h-56 sm:w-56" />
                  <p className="mx-auto mt-1 max-w-64 text-xs text-grafite-card/70 sm:max-w-56 sm:text-[11px]">
                    No celular: WhatsApp › Aparelhos conectados › Conectar aparelho.
                    {qr.expiresAt && ` Expira às ${new Date(qr.expiresAt).toLocaleTimeString('pt-BR')}.`}
                  </p>
                </>
              ) : (
                <Loading label="Gerando QR…" />
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------- envio */

async function carregarDestinatarios(periodo, ano, mes) {
  const [vendedores, cadastro, metasRca, metasMarca] = await Promise.all([
    getVendedores(periodo.codsupervisor),
    request('/admin/vendedores').catch(() => []),
    comissao.metasRca.list(),
    comissao.metasMarca.list(),
  ])
  const doSup = new Set(vendedores.map((v) => String(v.CODUSUR)))
  const comMeta = [...new Set([...metasRca.map((x) => x.codusur), ...metasMarca.map((x) => x.codusur)])]
    .filter((c) => !periodo.codsupervisor || doSup.has(String(c)))
  const relatorios = await getRelatorios({ ano, mes, codfilial: periodo.codfilial, codsupervisor: periodo.codsupervisor }, comMeta)
  const nomes = indexBy(vendedores, 'CODUSUR')
  const tel = indexBy(cadastro, 'CODUSUR')
  return relatorios
    .map(({ codusur, value: rel }) => ({
      codusur,
      nome: nomeOu(rel?.nome || nomes.get(String(codusur))?.NOME || tel.get(String(codusur))?.NOME, codusur, 'Vendedor'),
      telefone: tel.get(String(codusur))?.TELEFONE || '',
      rel,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome))
}

function Envio({ admin, backendEnvios, onEnviado }) {
  const { periodo, ym, ano, mes, codfilial } = useFiltros()
  const dest = useAsync(() => carregarDestinatarios(periodo, ano, mes), JSON.stringify([periodo, ano, mes]))
  const [sel, setSel] = useState(() => new Set())
  const [tels, setTels] = useState({}) // edicoes locais de telefone
  const [legenda, setLegenda] = useState(LEGENDA_PADRAO)
  const [prog, setProg] = useState(null)
  const [resultados, setResultados] = useState(null)
  const [notice, setNotice] = useState(null)
  const txt = useRef(null)

  const linhas = useMemo(
    () => (dest.data || []).map((d) => ({ ...d, celular: tels[d.codusur] ?? d.telefone })),
    [dest.data, tels],
  )
  const selecionados = linhas.filter((l) => sel.has(l.codusur))
  const semCelular = selecionados.filter((l) => !celularValido(l.celular))
  const enviando = prog && prog.etapa !== 'fim'

  const toggle = (c) => setSel((o) => { const s = new Set(o); if (s.has(c)) s.delete(c); else s.add(c); return s })
  const inserir = (v) => {
    const el = txt.current
    const ini = el?.selectionStart ?? legenda.length
    const fim = el?.selectionEnd ?? legenda.length
    setLegenda((l) => (l.slice(0, ini) + `{${v}}` + l.slice(fim)).slice(0, LEGENDA_MAX))
    setTimeout(() => el?.focus(), 0)
  }

  const gravarTelefone = async (l) => {
    if (normalizarCelular(l.celular) === normalizarCelular(l.telefone)) return
    try {
      await salvarTelefone(l.codusur, l.nome, l.celular)
      setNotice({ type: 'ok', text: `Celular de ${l.nome} gravado.` })
      setTels((o) => { const n = { ...o }; delete n[l.codusur]; return n })
      dest.reload()
    } catch (e) {
      setNotice({ type: 'error', text: `Não foi possível gravar o celular de ${l.nome}: ${e.message}` })
    }
  }

  const enviar = async () => {
    const lista = selecionados.filter((l) => celularValido(l.celular))
    if (!lista.length) return
    setResultados(null)
    setNotice(null)
    setProg({ etapa: 'inicio', feitos: 0, total: lista.length })
    try {
      // E1: envio instantaneo feito pelo servidor, quando existir
      const srv = backendEnvios
        ? await envios.enviar({ ano, mes, codfilial, codusurs: lista.map((l) => l.codusur), legenda })
        : null
      let res
      if (srv) {
        res = srv.results.map((r) => ({ ...r, nome: r.nome || lista.find((l) => l.codusur === r.codusur)?.nome }))
      } else {
        res = await enviarPeloNavegador(
          lista.map((l) => ({ codusur: l.codusur, nome: l.nome, celular: l.celular, legenda: montarLegenda(legenda, { nome: l.nome, ym, rel: l.rel }) })),
          { ano, mes, codfilial },
          setProg,
        )
      }
      setResultados(res)
      const ok = res.filter((r) => r.status === 'sent').length
      setNotice({ type: ok === res.length ? 'ok' : 'error', text: `${ok} de ${res.length} relatório(s) enviados.` })
      if (ok) setSel(new Set(res.filter((r) => r.status !== 'sent').map((r) => r.codusur)))
      if (srv) onEnviado()
    } catch (e) {
      setNotice({ type: 'error', text: `Envio interrompido: ${e.message}` })
    } finally {
      setProg((p) => ({ ...(p || {}), etapa: 'fim' }))
    }
  }

  const ultimo = useMemo(() => new Map((resultados || []).map((r) => [r.codusur, r])), [resultados])
  const exemplo = selecionados[0] || linhas[0]
  const acaoEnviar = (
    <AcaoEnviar admin={admin} enviando={enviando} prog={prog} onEnviar={enviar}
      qtd={selecionados.filter((l) => celularValido(l.celular)).length} />
  )

  return (
    <Card title={`Enviar relatórios de ${nomeMes(ym)}`}
      subtitle={backendEnvios ? 'O servidor gera os PDFs e envia (sem baixar nada no navegador).' : 'Os PDFs são gerados pela API, baixados por este navegador e enviados em lotes de até 10.'}>
      <FiltroMes />
      <ErrorBox error={dest.error} />
      <Notice notice={notice} onClose={() => setNotice(null)} />
      {dest.loading && !dest.data && <Loading label="Carregando vendedores e relatórios do mês…" />}
      {dest.data && (
        dest.data.length === 0 ? (
          <Empty>Nenhum vendedor com metas de comissão neste filtro.</Empty>
        ) : (
          <div className="mt-3 grid gap-4 sm:gap-6 xl:grid-cols-[1fr_22rem]">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold">{sel.size} selecionado(s)</span>
                <Btn variant="ghost" className={TOQUE} onClick={() => setSel(new Set(linhas.filter((l) => celularValido(l.celular)).map((l) => l.codusur)))}>
                  <span className="sm:hidden">Todos com celular</span><span className="hidden sm:inline">Selecionar todos com celular</span>
                </Btn>
                {sel.size > 0 && <Btn variant="ghost" className={TOQUE} onClick={() => setSel(new Set())}>Limpar</Btn>}
                {semCelular.length > 0 && (
                  <span className="w-full sm:w-auto">
                    <Badge color="#ba2020">{semCelular.length} sem celular válido — serão ignorados</Badge>
                  </span>
                )}
              </div>

              {/* mobile: um cartao por vendedor */}
              <ul className="space-y-2 md:hidden">
                {linhas.map((l) => (
                  <CartaoVendedor key={l.codusur} l={l} admin={admin} enviando={enviando} marcado={sel.has(l.codusur)}
                    onToggle={() => toggle(l.codusur)} valor={tels[l.codusur] ?? fmtCelular(l.telefone)}
                    onTel={(v) => setTels((o) => ({ ...o, [l.codusur]: v }))}
                    onTelBlur={() => tels[l.codusur] != null && gravarTelefone(l)}
                    resultado={ultimo.get(l.codusur)} gerando={!!(prog && enviando && prog.codusur === l.codusur)} />
                ))}
              </ul>

              {/* md+: tabela */}
              <div className="hidden max-h-[60vh] overflow-y-auto md:block">
                <Table>
                  <thead className="sticky top-0 z-10 bg-white">
                    <tr>
                      <th scope="col" className="px-3 py-2"><span className="sr-only">Selecionar</span></th>
                      <Th align="left">Vendedor</Th>
                      <Th align="left">Celular</Th>
                      <Th align="left">Relatório</Th>
                      <Th align="left">Envio</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((l) => {
                      const pct = atingimento(l.rel?.faturamento)
                      const r = ultimo.get(l.codusur)
                      const valido = celularValido(l.celular)
                      return (
                        <Tr key={l.codusur}>
                          <Td align="left">
                            <input type="checkbox" className="accent-campeiro-600" aria-label={`Selecionar ${l.nome}`}
                              checked={sel.has(l.codusur)} onChange={() => toggle(l.codusur)} disabled={enviando} />
                          </Td>
                          <Td align="left" className="font-medium">{l.nome}<div className="text-[11px] font-normal text-grafite-card/60">cód. {l.codusur}</div></Td>
                          <Td align="left">
                            <input type="tel" inputMode="tel" placeholder="(51) 99999-0000" disabled={!admin || enviando}
                              aria-label={`Celular de ${l.nome}`} aria-invalid={!!l.celular && !valido}
                              className={`${inputCls} w-40 ${l.celular && !valido ? 'border-pampa-600' : ''}`}
                              value={tels[l.codusur] ?? fmtCelular(l.telefone)}
                              onChange={(e) => setTels((o) => ({ ...o, [l.codusur]: e.target.value }))}
                              onBlur={() => tels[l.codusur] != null && gravarTelefone(l)}
                              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                          </Td>
                          <Td align="left"><ResumoRelatorio rel={l.rel} pct={pct} /></Td>
                          <Td align="left"><StatusEnvio r={r} gerando={!!(prog && enviando && prog.codusur === l.codusur)} /></Td>
                        </Tr>
                      )
                    })}
                  </tbody>
                </Table>
              </div>
              {admin && <p className="mt-2 text-[11px] text-grafite-card/70">O celular é gravado no cadastro do vendedor ao sair do campo. Números nacionais recebem o DDI 55.</p>}
            </div>

            <div className="min-w-0 space-y-3">
              <label className="block text-xs font-medium">
                Legenda do PDF
                <textarea ref={txt} rows={5} maxLength={LEGENDA_MAX} className={`${inputMobile} mt-0.5 block w-full`}
                  value={legenda} onChange={(e) => setLegenda(e.target.value)} disabled={enviando} />
              </label>
              {/* mobile: chips roláveis na horizontal; sm+: quebram linha */}
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:gap-1 sm:overflow-visible sm:px-0" role="group" aria-label="Inserir variável">
                {VARIAVEIS.map(([v, desc]) => (
                  <button key={v} type="button" title={desc} onClick={() => inserir(v)} disabled={enviando}
                    className="shrink-0 rounded-full bg-marfim-soft px-3 py-1.5 font-mono text-xs ring-1 ring-grafite/10 hover:bg-campeiro-50 sm:px-2 sm:py-0.5 sm:text-[11px]">{`{${v}}`}</button>
                ))}
              </div>
              <p className="text-right text-[11px] text-grafite-card/60">{legenda.length}/{LEGENDA_MAX}</p>
              {exemplo && (
                <div className="rounded-xl2 bg-[#e7f6dc] p-3 text-sm shadow-sm ring-1 ring-grafite/5">
                  <div className="mb-1 text-[11px] font-semibold text-grafite-card/70">Prévia para {exemplo.nome}</div>
                  <div className="mb-1.5 rounded bg-white/70 px-2 py-1 text-[11px]">📄 comissao_{exemplo.codusur}_{ano}_{String(mes).padStart(2, '0')}.pdf</div>
                  <p className="whitespace-pre-wrap break-words">{montarLegenda(legenda, { nome: exemplo.nome, ym, rel: exemplo.rel })}</p>
                </div>
              )}
              {/* desktop (xl): acao na coluna lateral */}
              <div className="hidden xl:block">{acaoEnviar}</div>
            </div>

            {/* mobile/tablet: barra fixa no rodape enquanto o cartao estiver na tela */}
            <div className="sticky bottom-0 z-20 -mx-4 -mb-4 border-t border-grafite/10 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5 xl:hidden">
              {acaoEnviar}
            </div>
          </div>
        )
      )}
    </Card>
  )
}

function AcaoEnviar({ admin, enviando, qtd, onEnviar, prog }) {
  if (!admin && !prog) return null
  return (
    <div className="space-y-2">
      {admin && (
        <Btn className="min-h-11 w-full justify-center" disabled={enviando || !qtd} onClick={onEnviar}>
          <Send size={16} aria-hidden /> {enviando ? 'Enviando…' : `Enviar ${qtd} relatório(s)`}
        </Btn>
      )}
      {prog && (
        <div aria-live="polite">
          <div className="h-2 rounded-full bg-marfim-soft">
            <div className="h-2 rounded-full bg-campeiro-500 transition-[width]" style={{ width: `${prog.total ? (prog.feitos / prog.total) * 100 : 0}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-grafite-card/70">
            {prog.etapa === 'fim' ? 'Concluído' : prog.etapa === 'envio' ? 'Enviando lote ao WhatsApp…' : 'Gerando PDFs…'} · {prog.feitos}/{prog.total}
          </p>
        </div>
      )}
    </div>
  )
}

function ResumoRelatorio({ rel, pct }) {
  if (!rel) return <span className="text-xs text-pampa-600">relatório indisponível</span>
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <Badge color={corAtingimento(pct)}>{pct == null ? 'sem meta' : fmtPct(pct, 0)}</Badge>
      <span>{fmtBRL0(rel.comissao_final)}</span>
      {rel.mina_liberada && <Badge>Mapa da Mina</Badge>}
    </div>
  )
}

function StatusEnvio({ r, gerando }) {
  if (r) {
    return r.status === 'sent'
      ? <Badge><Check size={12} aria-hidden /> enviado</Badge>
      : <Badge color="#ba2020" title={r.detalhe || ''}>{ERROS_ENVIO[r.errorCode] || r.errorCode || 'falhou'}</Badge>
  }
  return gerando ? <Badge color="#c9a516">gerando PDF…</Badge> : null
}

function CartaoVendedor({ l, admin, enviando, marcado, onToggle, valor, onTel, onTelBlur, resultado, gerando }) {
  const valido = celularValido(l.celular)
  const idTel = `tel-${l.codusur}`
  return (
    <li className={`rounded-xl2 bg-white p-3 ring-1 transition-colors ${marcado ? 'ring-campeiro-500' : 'ring-grafite/10'}`}>
      {/* a linha inteira e alvo de toque para selecionar */}
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-campeiro-600" aria-label={`Selecionar ${l.nome}`}
          checked={marcado} onChange={onToggle} disabled={enviando} />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block truncate font-medium">{l.nome}</span>
              <span className="block text-[11px] text-grafite-card/60">cód. {l.codusur}</span>
            </span>
            <StatusEnvio r={resultado} gerando={gerando} />
          </span>
          <span className="mt-1.5 block"><ResumoRelatorio rel={l.rel} pct={atingimento(l.rel?.faturamento)} /></span>
        </span>
      </label>
      <div className="mt-2 pl-8">
        <label htmlFor={idTel} className="sr-only">Celular de {l.nome}</label>
        <input id={idTel} type="tel" inputMode="tel" autoComplete="off" placeholder="(51) 99999-0000" disabled={!admin || enviando}
          aria-invalid={!!l.celular && !valido}
          className={`${inputMobile} w-full ${l.celular && !valido ? 'border-pampa-600' : ''}`}
          value={valor} onChange={(e) => onTel(e.target.value)} onBlur={onTelBlur}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        {l.celular && !valido && <p className="mt-0.5 text-[11px] text-pampa-600">Celular inválido</p>}
      </div>
    </li>
  )
}

/* --------------------------------------------------------------- historico */

function Historico({ estado: h }) {
  const [aberto, setAberto] = useState(null)
  const disponivel = h.data != null
  return (
    <Card title="Histórico de envios" subtitle="Envios registrados pelo servidor"
      actions={disponivel && (
        <Btn variant="ghost" className={TOQUE} onClick={h.reload} aria-label="Atualizar histórico">
          <History size={16} aria-hidden /> <span className="hidden sm:inline">Atualizar</span>
        </Btn>
      )}>
      <ErrorBox error={h.error} />
      {h.loading && !h.data ? <Loading /> : !disponivel ? (
        <Empty>Disponível quando o backend publicar <code>GET /comissao/envios</code> (pedido E2 em pedido-whatsapp.md). O resultado dos envios desta sessão aparece na tabela acima.</Empty>
      ) : !h.data.length ? (
        <Empty>Nenhum envio registrado.</Empty>
      ) : (
        <>
        {/* mobile: lista expansivel */}
        <ul className="divide-y divide-grafite/5 md:hidden">
          {h.data.map((e) => {
            const ab = aberto === e.id
            return (
              <li key={e.id}>
                <button type="button" aria-expanded={ab} onClick={() => setAberto(ab ? null : e.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 py-2.5 text-left">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{nomeMes(`${e.ano}-${String(e.mes).padStart(2, '0')}`)}</span>
                    <span className="block truncate text-[11px] text-grafite-card/70">
                      {new Date(e.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{e.criado_por ? ` · ${e.criado_por}` : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Badge>{e.sent} ok</Badge>
                    {e.failed > 0 && <Badge color="#ba2020">{e.failed} falha(s)</Badge>}
                    <ChevronDown size={16} aria-hidden className={`transition-transform ${ab ? 'rotate-180' : ''}`} />
                  </span>
                </button>
                {ab && <ResultadosEnvio results={e.results} />}
              </li>
            )
          })}
        </ul>
        <div className="hidden md:block">
        <Table>
          <thead>
            <tr><Th align="left">Quando</Th><Th align="left">Relatório</Th><Th>Enviados</Th><Th>Falhas</Th><Th align="left">Por</Th></tr>
          </thead>
          <tbody>
            {h.data.map((e) => (
              <FragmentoEnvio key={e.id} e={e} aberto={aberto === e.id} onToggle={() => setAberto(aberto === e.id ? null : e.id)} />
            ))}
          </tbody>
        </Table>
        </div>
        </>
      )}
    </Card>
  )
}

function ResultadosEnvio({ results }) {
  return (
    <ul className="grid gap-1 rounded-lg bg-marfim-soft px-3 py-2 text-xs sm:grid-cols-2">
      {results.map((r) => (
        <li key={`${r.codusur}-${r.celular}`} className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate">{r.nome || r.codusur} · {r.celular ? fmtCelular(r.celular) : 'sem celular'}</span>
          {r.status === 'sent' ? <Badge>enviado</Badge> : <Badge color="#ba2020">{ERROS_ENVIO[r.errorCode] || r.errorCode || 'falhou'}</Badge>}
        </li>
      ))}
    </ul>
  )
}

function FragmentoEnvio({ e, aberto, onToggle }) {
  const ym = `${e.ano}-${String(e.mes).padStart(2, '0')}`
  return (
    <>
      <Tr onClick={onToggle}>
        <Td align="left">{new Date(e.criado_em).toLocaleString('pt-BR')}</Td>
        <Td align="left">{nomeMes(ym)}</Td>
        <Td>{e.sent}</Td>
        <Td className={e.failed ? 'text-pampa-600' : ''}>{e.failed}</Td>
        <Td align="left">{e.criado_por || '—'}</Td>
      </Tr>
      {aberto && (
        <tr>
          <td colSpan={5} className="p-0"><ResultadosEnvio results={e.results} /></td>
        </tr>
      )}
    </>
  )
}

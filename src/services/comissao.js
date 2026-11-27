import { download, fetchBlob, pool, request, upload } from './api'
import { num } from '../utils/format'

/**
 * Camada de dados da COMARCA.
 *  - WinThor (cadastros): /user/, /manager/, /marca/, /catalog
 *  - Comarcas (vendas agregadas do WinThor): /comarcas/*
 *  - Comissão (tabelas proprias: marca, produtos, vendedor, meta): /comissao/*
 * Os joins entre elas sao feitos aqui, por CODUSUR / CODMARCA / CODPROD.
 */

// ---------- cache curto para cadastros que mudam pouco ----------
const cache = new Map()
function cached(key, fn, ttl = 5 * 60_000) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.t < ttl) return hit.p
  const p = fn().catch((e) => {
    cache.delete(key)
    throw e
  })
  cache.set(key, { p, t: Date.now() })
  return p
}

// ---------- WinThor ----------
export const getVendedores = (codsupervisor) =>
  cached(`user:${codsupervisor || ''}`, () => request('/user/', { params: { codsupervisor } }))
export const getSupervisores = () => cached('manager', () => request('/manager/'))
export const getMarcasWinthor = () => cached('marca', () => request('/marca/'))

/** Catalogo completo do iSA (somente produtos com estoque): CODPROD, DESCRICAO, CATEGORIA, DEPARTAMENTO, MARCA, CODMARCA, IMAGEM. */
export const getCatalogo = () =>
  cached(
    'catalog',
    async () => {
      const size = 100
      const first = await request('/catalog', { params: { page: 1, page_size: size } })
      const pages = Math.ceil(num(first.total) / size)
      const rest = await pool(
        Array.from({ length: Math.max(0, pages - 1) }, (_, i) => i + 2),
        4,
        (page) => request('/catalog', { params: { page, page_size: size } }),
      )
      return [first, ...rest.filter((r) => r.ok).map((r) => r.value)].flatMap((p) => p.produtos || [])
    },
    15 * 60_000,
  )

// ---------- Comarcas (vendas) ----------
const per = ({ datai, dataf, codfilial = 1, codsupervisor }, extra) => ({ datai, dataf, codfilial, codsupervisor, ...extra })

export const comarcas = {
  resumo: (f, x) => request('/comarcas/resumo', { params: per(f, x) }),
  ranking: (f) => request('/comarcas/vendedores/ranking', { params: per(f) }),
  marcasRanking: (f, x) => request('/comarcas/marcas/ranking', { params: per(f, x) }),
  marcaVendedores: (codmarca, f) => request(`/comarcas/marcas/${codmarca}/vendedores`, { params: per(f) }),
  serie: (f, x) => request('/comarcas/vendas/serie', { params: per(f, x) }),
  matriz: (f, topmarcas = 200) => request('/comarcas/matriz', { params: per(f, { topmarcas }) }),
  vendedorMarcas: (codusur, f) => request(`/comarcas/vendedores/${codusur}/marcas`, { params: per(f, { codsupervisor: undefined }) }),
  vendedorProdutos: (codusur, f, x) =>
    request(`/comarcas/vendedores/${codusur}/produtos`, { params: per(f, { codsupervisor: undefined, limite: 500, ...x }) }),
  cobertura: (codusur, f) => request(`/comarcas/vendedores/${codusur}/cobertura`, { params: per(f, { codsupervisor: undefined }) }),
  semCompra: (codusur, f, pagina = 1) =>
    request(`/comarcas/vendedores/${codusur}/clientes-sem-compra`, { params: per(f, { codsupervisor: undefined, pagina, limite: 100 }) }),
}

// ---------- Comissão (CRUD) ----------
const crud = (base, idKey) => ({
  list: (params) => request(base, { params }),
  create: (body) => request(base, { method: 'POST', body }),
  update: (id, body) => request(`${base}/${id}`, { method: 'PUT', body }),
  remove: (id) => request(`${base}/${id}`, { method: 'DELETE' }),
  idKey,
})

export const comissao = {
  marcas: {
    ...crud('/comissao/marcas', 'codmarca'),
    /** cascade=true apaga tambem as metas da marca (e o arquivo da logo). */
    remove: (codmarca, cascade = false) =>
      request(`/comissao/marcas/${codmarca}`, { method: 'DELETE', params: { cascade: cascade || undefined } }),
    /** Envia/substitui a logo (PNG, JPEG ou WEBP ate 2 MB). Cria o registro se a marca ainda nao estiver na comissao. */
    enviarLogo: (codmarca, file) => {
      const form = new FormData()
      form.append('arquivo', file)
      return upload(`/comissao/marcas/${codmarca}/imagem`, form, 'PUT')
    },
    removerLogo: (codmarca) => request(`/comissao/marcas/${codmarca}/imagem`, { method: 'DELETE' }),
  },
  produtos: crud('/comissao/produtos', 'codprod'),
  metasRca: crud('/comissao/metas-rca', 'codusur'),
  metasMarca: crud('/comissao/metas-marca', 'id'),
  /**
   * Relatorio MENSAL: meta = soma de PCMETARCA do mes; vendas = pedidos do mes (POSICAO L, M, F ou B),
   * no mes corrente o acumulado ate agora. Metas de clientes e de marca sao mensais.
   * Sem PCMETARCA no mes: faturamento.meta = null.
   */
  relatorio: (codusur, { ano, mes, codfilial = 1 }) =>
    request(`/comissao/relatorio/${codusur}`, { params: { ano, mes, codfilial } }),
  pdf: (codusur, { ano, mes, codfilial = 1 }) =>
    download(
      `/comissao/relatorio/${codusur}/pdf`,
      { ano, mes, codfilial },
      `comissao_${codusur}_${ano}_${String(mes).padStart(2, '0')}.pdf`,
    ),
}

/**
 * Relatorios do mes de todos os RCAs com meta, numa chamada: GET /comissao/relatorio?ano&mes (lote).
 * Enquanto a API publicada nao tiver a rota de lote (404/405), cai para uma chamada
 * por vendedor em `codusursFallback` (6 em paralelo).
 * Retorna [{ codusur, ok, value | error }].
 */
export async function getRelatorios({ ano, mes, codfilial = 1, codsupervisor, codusur, incluirProdutos }, codusursFallback = []) {
  try {
    const lista = await request('/comissao/relatorio', {
      params: { ano, mes, codfilial, codsupervisor, codusur, incluir_produtos: incluirProdutos || undefined },
    })
    return (lista || []).map((rel) => ({ codusur: rel.codusur, ok: true, value: rel }))
  } catch (e) {
    if (e.status !== 404 && e.status !== 405) throw e
  }
  const res = await pool(codusursFallback, 6, (c) => comissao.relatorio(c, { ano, mes, codfilial }))
  return codusursFallback.map((c, i) => ({ codusur: c, ...res[i] }))
}

// ---------- logos das marcas (rota autenticada -> blob URL) ----------
const logos = new Map() // imagem_url -> Promise<blobUrl|null>

/** Blob URL da logo; cacheado por imagem_url (o ?v= muda a cada upload, invalidando sozinho). */
export function carregarLogo(imagemUrl) {
  if (!imagemUrl) return Promise.resolve(null)
  if (!logos.has(imagemUrl)) {
    logos.set(
      imagemUrl,
      fetchBlob(imagemUrl, 'image/*')
        .then((b) => URL.createObjectURL(b))
        .catch(() => {
          logos.delete(imagemUrl)
          return null
        }),
    )
  }
  return logos.get(imagemUrl)
}

export const LOGO_TIPOS = ['image/png', 'image/jpeg', 'image/webp']
export const LOGO_MAX = 2 * 1024 * 1024

/** Validacao no cliente antes do upload; devolve a mensagem de erro ou null. */
export function validarLogo(file) {
  if (!file) return 'Escolha um arquivo.'
  if (!LOGO_TIPOS.includes(file.type)) return 'Use PNG, JPEG ou WEBP.'
  if (file.size > LOGO_MAX) return 'O arquivo passa de 2 MB.'
  return null
}

/** Mensagem amigavel para os erros do upload de logo. */
export function erroLogo(e) {
  if (e.status === 413) return 'Arquivo maior que 2 MB.'
  if (e.status === 422) return `Arquivo inválido: ${e.message}`
  if (e.status === 403) return 'Só administradores podem alterar logos.'
  if (e.status === 404) return 'Marca não encontrada no WinThor.'
  return e.message
}

// ---------- gravacao em lote (PUT .../lote, atomica) ----------
const vazio = (v) => v === '' || v == null
const fmtLoteErro = (e) =>
  [e.codusur && `RCA ${e.codusur}`, e.codmarca && `marca ${e.codmarca}`, e.codprod && `produto ${e.codprod}`]
    .filter(Boolean)
    .join(' · ')
    .concat(`${e.codusur || e.codmarca || e.codprod ? ': ' : ''}${e.detail}`)

/**
 * PUT `path` com a lista inteira. Resultado: { gravados, excluidos, erros: string[] }.
 * O lote e atomico: com erro, nada e gravado (422 + LoteResponse.erros).
 * Se a API publicada ainda nao tiver a rota de lote (404/405, ou 422 de validacao do
 * parametro de caminho, pois ".../lote" cai em ".../{id}"), grava item a item em `porItem`.
 */
async function lote(path, itens, porItem) {
  if (!itens.length) return { gravados: 0, excluidos: 0, erros: [] }
  try {
    const r = await request(path, { method: 'PUT', body: itens })
    return { gravados: num(r?.gravados), excluidos: num(r?.excluidos), erros: (r?.erros || []).map(fmtLoteErro) }
  } catch (e) {
    if (e.status === 422 && Array.isArray(e.body?.erros)) {
      return { gravados: 0, excluidos: 0, erros: e.body.erros.map(fmtLoteErro), atomico: true }
    }
    if (e.status === 404 || e.status === 405 || e.status === 422) {
      const res = await pool(itens, 4, porItem)
      return { gravados: res.filter((r) => r.ok).length, excluidos: 0, erros: falhas(res) }
    }
    return { gravados: 0, excluidos: 0, erros: [e.message] }
  }
}

/**
 * Metas por marca. changes: [{ id?, codusur, codmarca, valor_venda, meta_cliente }] ('' = vazio).
 * Os dois vazios/zero -> exclui (null, null). Um so vazio -> grava 0 nele
 * (no lote, null em um so campo manteria o valor antigo, o que nao e o que o usuario pediu).
 */
export function salvarMetasMarca(changes) {
  const itens = changes
    .map((c) => {
      const exclui = !num(c.valor_venda) && !num(c.meta_cliente)
      if (exclui && !c.id) return null // nada a excluir
      return exclui
        ? { codusur: c.codusur, codmarca: c.codmarca, valor_venda: null, meta_cliente: null, id: c.id }
        : {
            codusur: c.codusur,
            codmarca: c.codmarca,
            valor_venda: vazio(c.valor_venda) ? 0 : Math.round(num(c.valor_venda) * 100) / 100,
            meta_cliente: vazio(c.meta_cliente) ? 0 : Math.round(num(c.meta_cliente)),
            id: c.id,
          }
    })
    .filter(Boolean)
  return lote(
    '/comissao/metas-marca/lote',
    itens.map(({ id: _id, ...x }) => x),
    (_, i) => {
      const { id, codusur, codmarca, valor_venda, meta_cliente } = itens[i]
      if (valor_venda == null) return comissao.metasMarca.remove(id)
      const body = { valor_venda, meta_cliente }
      return id ? comissao.metasMarca.update(id, body) : comissao.metasMarca.create({ codusur, codmarca, ...body })
    },
  )
}

/** Metas de clientes por RCA. changes: [{ codusur, meta_cliente ('' = excluir), existe }] */
export function salvarMetasRca(changes) {
  const itens = changes
    .filter((c) => c.existe || !vazio(c.meta_cliente))
    .map((c) => ({ codusur: c.codusur, meta_cliente: vazio(c.meta_cliente) ? null : Math.round(num(c.meta_cliente)), existe: c.existe }))
  return lote(
    '/comissao/metas-rca/lote',
    itens.map(({ existe: _e, ...x }) => x),
    (_, i) => {
      const { codusur, meta_cliente, existe } = itens[i]
      if (meta_cliente == null) return comissao.metasRca.remove(codusur)
      return existe ? comissao.metasRca.update(codusur, { meta_cliente }) : comissao.metasRca.create({ codusur, meta_cliente })
    },
  )
}

/** Classifica (P/M) ou desclassifica ('') produtos. itens: [{ codprod, atual, nova }] */
export function salvarCategorias(lista) {
  const itens = lista.filter((x) => (x.atual || '') !== (x.nova || ''))
  return lote(
    '/comissao/produtos/lote',
    itens.map((x) => ({ codprod: x.codprod, categoria_meta: x.nova || null })),
    (_, i) => {
      const { codprod, atual, nova } = itens[i]
      if (!nova) return comissao.produtos.remove(codprod)
      return atual
        ? comissao.produtos.update(codprod, { categoria_meta: nova })
        : comissao.produtos.create({ codprod, categoria_meta: nova })
    },
  )
}

// ---------- curva da meta no mes (metas dinamicas) ----------
/**
 * GET /metas-dinamicas/curva?ano&mes[&codusur]: meta de cada dia do mes e acumulada, por vendedor.
 * Retorna Map codusur -> { meta_mensal, dias: [{ data, meta_dia, meta_acumulada }] }. Falha -> Map vazio.
 */
export async function getCurva(ano, mes, codusur) {
  const lista = await request('/metas-dinamicas/curva', { params: { ano, mes, codusur } }).catch(() => [])
  return new Map((lista || []).map((v) => [v.codusur, v]))
}

/** Fracao (0..1) da meta do mes esperada ate `ateIso` pela curva do vendedor; null sem curva. */
export function fracaoEsperada(curva, ateIso) {
  const total = num(curva?.meta_mensal) || num(curva?.dias?.at(-1)?.meta_acumulada)
  if (!curva || total <= 0) return null
  let acum = 0
  for (const d of curva.dias || []) if (String(d.data).slice(0, 10) <= ateIso) acum = num(d.meta_acumulada)
  return acum / total
}

// ---------- joins utilitarios ----------
export const indexBy = (list, key) => new Map((list || []).map((x) => [String(x[key]), x]))

export const CATEGORIAS = {
  P: { label: 'Proteína', short: 'P', color: '#9c1210' },
  M: { label: 'Mix', short: 'M', color: '#4f7d42' },
}

/** Mensagens de erro de um pool() ([{ok, error}]) ou de um lote ({ erros }). */
export const falhas = (res) =>
  Array.isArray(res) ? res.filter((r) => r && !r.ok).map((r) => r.error?.message || 'erro') : res?.erros || []

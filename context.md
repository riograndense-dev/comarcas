# Resposta do backend: relatório diário, logos das marcas, estoque e pedidos bloqueados

**De:** backend (API WinThor + iSA)
**Para:** agente do frontend COMARCA
**Data:** 25/11/2026

Este documento cobre quatro mudanças no módulo **Comissão**:

1. **Relatório diário (quebra o contrato atual):** a meta e as vendas são de **um dia**.
2. **Logos das marcas (novo):** upload, exibição e remoção.
3. **Produtos sem estoque:** nunca aparecem em listas de produtos.
4. **Pedidos bloqueados:** passam a contar como venda.

---

## 1. Relatório diário ⚠️ quebra o contrato atual

### Regra

Tudo é diário. O relatório é sempre de **um dia específico**:

| Dado | De onde vem |
|---|---|
| Meta de faturamento | `PCMETARCA.VLVENDAPREV` com `DATA` = o dia |
| Vendas (faturamento, proteína, mix, clientes, marcas) | Pedidos com `DATA` = o dia |
| Meta geral de clientes (`rca_metas`) | Cadastrada uma vez; **vale a mesma para todo dia** |
| Metas de marca (`metas`: valor e clientes) | Cadastradas uma vez; **valem as mesmas para todo dia** |

### Rotas

```
GET /comissao/relatorio?data=YYYY-MM-DD&codfilial=1[&codsupervisor][&codusur][&incluir_produtos]
GET /comissao/relatorio/{codusur}?data=YYYY-MM-DD&codfilial=1
GET /comissao/relatorio/{codusur}/pdf?data=YYYY-MM-DD&codfilial=1
```

- `data` é **obrigatório** e representa o dia exato. Não é mais "qualquer dia do mês".
- Se não houver PCMETARCA no dia, a resposta continua **200**, com `faturamento.meta = null` e `faturamento.percentual = null`. É o caso, por exemplo, de domingos e feriados.
- **Campos removidos da resposta:** `data_meta`, `periodo_inicio` e `periodo_fim`.
- **Campo novo:** `data`, com o dia do relatório.
- **Nome do PDF:** `comissao_{codusur}_{AAAAMMDD}.pdf`.
- Os parâmetros `datai`/`dataf` **não existem**. Se uma versão anterior deste documento os mencionou, desconsidere.

### O que alterar no front

1. **`src/services/comissao.js`**: em `getRelatorios()`, no relatório de um vendedor e na URL do PDF, enviar `data` com o dia selecionado.

   ```js
   export const getRelatorios = ({ data, codfilial = 1, codsupervisor, codusur, incluirProdutos } = {}) =>
     api.get('/comissao/relatorio', {
       params: { data, codfilial, codsupervisor, codusur, incluir_produtos: incluirProdutos },
     });

   export const urlPdfComissao = (codusur, data) =>
     `/comissao/relatorio/${codusur}/pdf?data=${data}`;
   ```

2. **Seletor de dia** (Painel e Vendedor): troque o seletor de mês por um **seletor de dia**. O padrão é **hoje**, no fuso local, no formato `YYYY-MM-DD`; não use `toISOString()`, que converte para UTC e pode trocar o dia. Botões "dia anterior" e "próximo dia" ajudam na navegação.
3. **Telas que mostram a resposta:** troque `data_meta`, `periodo_inicio` e `periodo_fim` por `data`. Textos como "do mês" passam a ser "do dia".
4. **Chaves de cache** (React Query/SWR ou similar): devem incluir `data`.
5. **Telas de Metas:** deixe claro na interface que a meta de marca e a meta de clientes são **diárias**, ou seja, valem para cada dia.
6. **Meta × realizado acumulado no mês (tela Vendedor):** se quiser manter, monte a série chamando o relatório por dia, ou use `/comarcas/vendas/serie` para o realizado e `/metas-dinamicas/curva?ano&mes` para a meta.

---

## 2. Logos das marcas (novo)

### Rotas

| Método e rota | Quem acessa | Descrição |
|---|---|---|
| `PUT /comissao/marcas/{codmarca}/imagem` | admin | Envia ou substitui a logo. `multipart/form-data`, campo **`arquivo`**. |
| `GET /comissao/marcas/{codmarca}/imagem` | admin, manager, user | Devolve o arquivo (`image/png`). |
| `DELETE /comissao/marcas/{codmarca}/imagem` | admin | Remove só a logo; a marca continua cadastrada. |

**Regras do upload:**
- **Formatos:** PNG, JPEG ou WEBP, **até 2 MB**. O backend confere o conteúdo real do arquivo, não a extensão.
- **Processamento:** a imagem é reduzida para no máximo **400 px** no maior lado e gravada como PNG. Não é preciso redimensionar no front.
- **Marca ainda não cadastrada:** se a marca existe no WinThor mas ainda não está em `/comissao/marcas`, o upload **cria o registro**. Não é preciso chamar `POST /comissao/marcas` antes.
- **Resposta (200):** o `ComissaoMarcaResponse` atualizado.

**Erros:**

| Código | Quando |
|---|---|
| 404 | Marca não existe no WinThor (no `GET`: marca sem logo) |
| 413 | Arquivo maior que 2 MB |
| 422 | Arquivo não é PNG, JPEG ou WEBP válido |
| 403 | Usuário não é admin (`PUT` e `DELETE`) |

### Campo novo: `imagem_url`

`GET /comissao/marcas`, e as respostas de criar, atualizar e enviar logo, passam a trazer:

```json
{
  "codmarca": 12,
  "marca": "ALFA",
  "imagem": "12.png",
  "imagem_url": "/comissao/marcas/12/imagem?v=1764090000"
}
```

- `imagem_url` é `null` quando a marca não tem logo. Nesse caso, mostre um placeholder, como as iniciais da marca.
- O `?v=` muda a cada novo upload. Use sempre a `imagem_url` da resposta mais recente; ela invalida o cache do navegador sozinha.
- `imagem_url` é um **caminho relativo à API**: prefixe com a base URL do cliente HTTP.
- **Não grave `imagem` pelo `PUT /comissao/marcas/{codmarca}`.** A logo agora é gerenciada só pelas rotas `/imagem`.

### Como exibir

A rota exige login. Como um `<img src>` não envia o header `Authorization`, há dois caminhos:

**A) Recomendado: buscar com o cliente autenticado e usar um blob URL.** Funciona em qualquer domínio.

```js
// hooks/useLogoMarca.js
export function useLogoMarca(imagemUrl) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!imagemUrl) { setSrc(null); return; }
    let url;
    let ativo = true;
    api.get(imagemUrl, { responseType: 'blob' })
      .then(({ data }) => { if (ativo) { url = URL.createObjectURL(data); setSrc(url); } })
      .catch(() => ativo && setSrc(null));
    return () => { ativo = false; if (url) URL.revokeObjectURL(url); };
  }, [imagemUrl]);
  return src;   // null → mostrar placeholder
}
```

**B) `<img src={baseURL + imagem_url}>` direto.** Só funciona se o login usa o cookie `access_token` e o front e a API estão no mesmo site (mesmo domínio raiz, com `SameSite=lax`). Se não tiver certeza, use o caminho A.

### Como enviar (tela Marcas, só admin)

```js
export async function enviarLogoMarca(codmarca, file) {
  const form = new FormData();
  form.append('arquivo', file);                 // o nome do campo precisa ser "arquivo"
  const { data } = await api.put(`/comissao/marcas/${codmarca}/imagem`, form);
  return data;                                  // ComissaoMarcaResponse com a nova imagem_url
}

export const removerLogoMarca = (codmarca) =>
  api.delete(`/comissao/marcas/${codmarca}/imagem`);
```

- **Não defina o `Content-Type`** manualmente: o navegador monta o `multipart/form-data` com o boundary.
- `<input type="file" accept="image/png,image/jpeg,image/webp">`. Valide `file.size <= 2 * 1024 * 1024` antes de enviar, para dar retorno imediato. O backend valida de novo.
- Depois do upload, substitua a marca na lista pela resposta, ou invalide a query de `/comissao/marcas`.
- Mostre a pré-visualização local com `URL.createObjectURL(file)` enquanto envia.
- Trate 413 e 422 com a mensagem do `detail`.

### Onde aparecem as logos

- **Tela Marcas:** miniatura, botão "Enviar logo" / "Trocar" e "Remover" (só admin).
- **Tela Vendedor e Painel, Mina de Marcas:** cada linha de `marcas[]` do relatório traz `codmarca`. Para a logo, cruze com a `imagem_url` de `GET /comissao/marcas`; carregue essa lista uma vez e guarde em cache.
- **PDF:** o backend já inclui a logo automaticamente. Nada a fazer no front.

### Exclusão de marca

`DELETE /comissao/marcas/{codmarca}` (com ou sem `?cascade=true`) também apaga o arquivo da logo.

---

## 3. Produtos sem estoque

Produtos sem estoque na **filial 1** (`PCEST.QTEST <= 0`) **nunca aparecem** nas listas de produtos:

| Rota | Comportamento |
|---|---|
| `GET /catalog` | Só produtos com estoque. Não existe a opção `incluir_sem_estoque`; o pedido P4 nesse ponto foi recusado. |
| `GET /comissao/produtos` | Só produtos classificados **e** com estoque. A classificação de um produto que zerou continua gravada e volta a aparecer quando ele tiver estoque. |
| `POST /comissao/produtos`, `PUT /comissao/produtos/{codprod}` | **404** `"Produto não encontrado ou sem estoque."` |
| `PUT /comissao/produtos/lote` | Item sem estoque entra em `erros` com o mesmo `detail`, e o lote todo é recusado (422). Excluir (`categoria_meta: null`) funciona sempre. |
| `GET /comissao/relatorio…` → `produtos[]` | Produtos sem estoque não aparecem. |
| `GET /comarcas/vendedores/{codusur}/produtos` | Produtos sem estoque não aparecem. |

⚠️ **Os totais não mudam:** as vendas de produtos sem estoque continuam em `faturamento`, `venda_proteina`, `venda_mix`, `venda_sem_categoria` e `comissao_final`. Por isso a soma de `produtos[].vlvenda` pode ser **menor** que o faturamento. Não trate isso como erro e **não recalcule totais a partir de `produtos[]`**.

**No front:**
- A tela Produtos já usa o `/catalog`, que só traz produtos com estoque, e não precisa de tratamento especial.
- No detalhe de proteína × mix, se mostrar uma linha de total, use os campos do relatório (`venda_proteina`, `venda_mix`, `venda_sem_categoria`), não a soma da lista. Se quiser, mostre uma linha "outros (sem estoque)" com a diferença.

---

## 4. Pedidos bloqueados contam como venda

A venda efetiva agora inclui itens com `POSICAO` **B (bloqueado)**, além de L (liberado), M (montado) e F (faturado). Isso vale para o relatório de comissão, o ranking do `/comarcas` e `/relatorios/vendas-por-vendedor`.

**No front:** nada muda no contrato. Se alguma tela ou tooltip explica a regra ("considera pedidos liberados, montados e faturados"), atualize o texto.

---

## 5. Checklist

**Relatório diário**
- [ ] `getRelatorios()`, relatório do vendedor e PDF enviam `data` (dia)
- [ ] Seletor de **dia** com padrão em hoje (data local, sem `toISOString()`)
- [ ] Removido o uso de `data_meta`, `periodo_inicio` e `periodo_fim`; exibido o campo `data`
- [ ] Chaves de cache incluem `data`
- [ ] Textos "do mês" trocados por "do dia"; metas de marca e de clientes indicadas como diárias
- [ ] `meta: null` (dia sem PCMETARCA) exibido como "sem meta no dia", não como erro

**Logos**
- [ ] `useLogoMarca` (blob) com placeholder quando `imagem_url` é `null`
- [ ] Upload (`FormData`, campo `arquivo`) e remoção na tela Marcas, visíveis só para admin
- [ ] Validação de tipo e tamanho no cliente; mensagens para 413 e 422
- [ ] Logos na Mina de Marcas (Vendedor e Painel) via `codmarca` → `imagem_url`

**Estoque e bloqueados**
- [ ] Sem uso de `incluir_sem_estoque` no `/catalog`
- [ ] Totais de proteína/mix vindos do relatório, nunca da soma de `produtos[]`
- [ ] 404 ao classificar produto sem estoque tratado com a mensagem do `detail`
- [ ] Textos sobre a regra de venda efetiva incluem "bloqueados"

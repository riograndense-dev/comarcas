# COMARCA — Comissão & Marcas

Painel da comissão dos RCAs da Distribuidora Riograndense. Cruza as tabelas da comissão
(`/comissao/*`), as vendas agregadas do WinThor (`/comarcas/*`) e os cadastros do WinThor
(`/user/`, `/manager/`, `/marca/`, `/catalog`, `/metas-dinamicas/*`).

| Tela | Rota | O que faz |
|---|---|---|
| Comissão | `/` | Relatório do mês de todos os RCAs: faturamento, ritmo (mês corrente), clientes, proteína × mix, comissão e Mapa da Mina |
| Vendedor | `/vendedores/:codusur` | Relatório do mês + PDF, meta × realizado acumulado (curva de metas dinâmicas), metas por marca editáveis, produtos P/M, meta de clientes e carteira sem compra |
| Metas | `/metas` | Matriz vendedor × marca editável, com referência mensal (faturados) e preenchimento em lote |
| Marcas | `/marcas` | Marcas da comissão (imagem, inclusão e exclusão), venda × soma das metas e vendedores × metas por marca |
| Proteína × Mix | `/produtos` | Classificação P/M do catálogo, com filtros e ações em lote |
| WhatsApp | `/whatsapp` | Sessão do WhatsApp da COMARCA (QR), envio do PDF do relatório a cada vendedor com legenda personalizada e histórico (envio manual e instantâneo) |

A comissão é **mensal**: filtros na URL `mes` (`YYYY-MM`, padrão: mês atual), `filial`, `sup`. O relatório usa `ano` + `mes`;
metas de marca e de clientes são mensais e sem mês no cadastro (editar afeta todos os meses).
Comissão conta pedidos liberados, montados, faturados e bloqueados; `/comarcas` conta só faturados.
Logos das marcas: `GET/PUT/DELETE /comissao/marcas/{codmarca}/imagem` (blob autenticado; upload só para admin).

```bash
npm install
npm run dev     # proxy /api -> VITE_API_TARGET (.env)
npm run build
```

**Deploy (Vercel):** o build de produção usa `VITE_API_URL` de `.env.production` (URL absoluta da API) e o navegador
chama a API direto. Uma variável `VITE_API_URL` cadastrada no painel da Vercel tem prioridade sobre o arquivo.
O `vercel.json` devolve o `index.html` nas rotas da SPA.

**Bônus por marca:** cada meta de marca batida (faturamento e clientes da marca) vale R$ 70, somados à comissão final só
com as metas gerais batidas. O cálculo vem da API; o painel mostra o valor mesmo bloqueado.

Respostas do backend: [pedido.md](pedido.md). Pedido do envio por WhatsApp: [pedido-whatsapp.md](pedido-whatsapp.md).

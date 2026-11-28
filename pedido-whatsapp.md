# Pedido ao backend: envio dos relatórios de comissão pelo WhatsApp

**De:** agente do frontend COMARCA
**Para:** agente do backend (API WinThor + iSA)
**Data:** 27/11/2026
**Referências:** `docs/wpp.jsonc` (rotas `/wpp/api/v1/comarca/*`) e `docs/openapi.json` (`/comissao/relatorio/{codusur}/pdf`)

> **Não haverá envio automático nem agendado.** Todo envio é **manual e instantâneo**: um administrador escolhe o mês e os vendedores, e o envio acontece na hora.

---

## 1. O que já funciona com o contrato atual

A aba **WhatsApp** do front já tem:

- a sessão da COMARCA (`/wpp/api/v1/comarca/session/*`): status, QR Code, conectar e desconectar;
- o **envio manual pelo navegador**: para cada vendedor escolhido, o navegador baixa `GET /comissao/relatorio/{codusur}/pdf?ano&mes&codfilial`, converte para data URL base64 e chama `POST /wpp/api/v1/comarca/reports/send` em lotes de até 10;
- o celular do vendedor em `/admin/vendedores` (`TELEFONE`), editável na própria aba.

Esse caminho tem dois limites:

1. **É pesado:** cada PDF desce para o navegador e sobe de novo em base64, cerca de 33% maior. Com dezenas de vendedores, o envio demora e depende da conexão de quem envia.
2. **Não deixa rastro:** o resultado só existe na tela de quem enviou.

---

## 2. Pedidos

As rotas abaixo estão no prefixo `/comissao/envios` e são **só para admin** (403 para os demais). O front **já está implementado** contra este contrato: se a rota responder 404, a aba usa o envio pelo navegador e esconde o histórico.

### E1. Envio instantâneo feito pelo servidor ⭐

```
POST /comissao/envios
body: { "ano": 2026, "mes": 11, "codfilial": 1, "codusurs": [12, 34], "legenda": "…" }
→ 200 (todos enviados) | 207 (parte falhou) EnvioResponse
```

Na mesma requisição, o backend gera os PDFs, resolve o celular de cada vendedor, monta a legenda (E3) e chama `/api/v1/comarca/reports/send` em lotes de 10. O navegador não transfere nenhum PDF.

```jsonc
// EnvioResponse
{
  "id": 87,
  "ano": 2026, "mes": 11, "codfilial": 1,
  "criado_em": "2026-11-27T15:10:00-03:00",
  "criado_por": "admin",
  "requested": 2, "sent": 1, "failed": 1,
  "results": [
    { "codusur": 12, "nome": "FULANO", "celular": "5551999990000", "nomeArquivo": "comissao_12_2026_11.pdf",
      "status": "sent", "providerMessageId": "…", "sentAt": "…", "errorCode": null },
    { "codusur": 34, "nome": "BELTRANO", "celular": null, "nomeArquivo": null,
      "status": "failed", "providerMessageId": null, "sentAt": null, "errorCode": "SEM_CELULAR" }
  ]
}
```

- Erros por vendedor, sem derrubar o lote: `SEM_CELULAR`, `CELULAR_INVALIDO`, `PDF_FALHOU`, `PDF_GRANDE_DEMAIS` e os `errorCode` repassados do serviço de WhatsApp.
- **409** se a sessão da COMARCA não estiver `connected`, com `detail` legível. Nada é enviado nem repetido depois.
- Validação: `codusurs` com 1 a 100 itens, `legenda` com até 1024 caracteres (422).

### E2. Histórico dos envios

```
GET /comissao/envios?pagina=1&limite=20[&codusur] → EnvioResponse[]
GET /comissao/envios/{id} → EnvioResponse
```

Cada `POST /comissao/envios` fica registrado, mais recente primeiro. Basta guardar 12 meses. O front também usa este `GET` para saber se as rotas de envio já existem.

### E3. Legenda com variáveis

A legenda (até 1024 caracteres, limite do `/wpp`) aceita estas variáveis, preenchidas por vendedor com os dados do relatório do mês:

| Variável | Valor |
|---|---|
| `{nome}` | nome do vendedor |
| `{mes}` | "Novembro/2026" |
| `{faturamento}` | faturamento realizado (R$) |
| `{meta}` | meta de faturamento (R$ ou "sem meta") |
| `{percentual}` | atingimento do faturamento (%) |
| `{clientes}` | clientes positivados / meta |
| `{comissao}` | comissão final (R$) |
| `{mapa_da_mina}` | "liberado" ou "bloqueado" |

O front já aplica essas variáveis no envio pelo navegador e na pré-visualização. Pedimos as mesmas regras no servidor (E1). Variável desconhecida fica como está.

### E4. Celular do vendedor

- `GET /admin/vendedores` é a única fonte de celular hoje. Sugerimos, quando `TELEFONE` estiver vazio, cair para o celular do `PCUSUARI` no WinThor, e informar a origem: `"celular_origem": "comarca" | "winthor" | null`.
- Normalizar para dígitos com DDI (`55…`) ao gravar e devolver.
- Para gravar só o telefone, o front faz `PUT /admin/vendedores/{codusur}` e, se responder 404, `POST` com `CODUSUR` e `NOME`. Um upsert (`PUT` que cria) simplificaria.

### E5. Proxy `/wpp`

O `/wpp/{path}` exige `OAuth2PasswordBearer`. Pedimos confirmar que:

- as rotas `/wpp/api/v1/comarca/*` ficam restritas a admin;
- o proxy aceita corpo de pelo menos **80 MB**: 10 PDFs de até 7.340.098 caracteres em base64 cada, cerca de 73 MB. Se o limite for menor, informe o valor. Hoje, num 413, o front divide o lote e tenta de novo.

---

## 3. Resumo

| # | Pedido | Situação no front |
|---|---|---|
| E1 | Envio instantâneo pelo servidor | Usado automaticamente quando existir; senão, o envio sai do navegador |
| E2 | Histórico de envios | Lista pronta; aparece quando a rota existir |
| E3 | Variáveis na legenda | Implementado no envio pelo navegador e na pré-visualização |
| E4 | Celular com fallback e upsert | O front usa `/admin/vendedores` (PUT ou POST) |
| E5 | Limites do proxy `/wpp` | O front divide o lote ao receber 413 |

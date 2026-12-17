# API de Integração do Fideliz (PDV, maquininha, e-commerce, ERP)

Com esta API o **sistema de vendas da empresa** dá selos automaticamente a cada pagamento, consulta o saldo do cliente e estorna compras canceladas. No sentido contrário, o Fideliz **avisa o sistema da empresa** por webhook quando algo acontece.

```
 Sistema da empresa ── POST /v1/integrations/purchases ──▶ Fideliz  (selos pelo pagamento)
 Sistema da empresa ── POST /v1/integrations/customers/balance ──▶ Fideliz  (consulta de fidelidade)
 Fideliz ── webhook "stamps.earned" / "reward.unlocked" ──▶ Sistema da empresa
```

## 1. Criar a chave

No app, entre como **dono(a)** → **Ajustes** → **Integrações** → **Criar**. Você recebe:

- `keyId` (público), ex.: `fdz_key_Q2x...`
- `signingSecret` (secreto), ex.: `fdz_sk_...` — **aparece uma única vez**. Guarde num cofre de segredos.

O segredo **nunca trafega** nas requisições: ele só é usado para assinar.

## 2. Assinar cada requisição (HMAC-SHA256)

Cabeçalhos obrigatórios:

| Cabeçalho | Valor |
|---|---|
| `x-fideliz-key-id` | o `keyId` |
| `x-fideliz-timestamp` | horário Unix em segundos (aceitamos ±5 min) |
| `x-fideliz-signature` | `hex(HMAC_SHA256(signingSecret, "<timestamp>.<MÉTODO>.<caminho>.<corpo>"))` |
| `content-type` | `application/json` |

- `<caminho>` inclui a query string, se houver (ex.: `/v1/integrations/purchases`).
- `<corpo>` é o JSON **exatamente** como enviado (string vazia em `GET`).

Exemplo em Node.js:

```js
import { createHmac } from 'node:crypto';

const keyId = process.env.FIDELIZ_KEY_ID;
const signingSecret = process.env.FIDELIZ_SIGNING_SECRET;
const baseUrl = 'https://api.fideliz.com.br';

async function callFideliz(method, path, payload) {
  const body = payload ? JSON.stringify(payload) : '';
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac('sha256', signingSecret).update(`${timestamp}.${method}.${path}.${body}`).digest('hex');

  const response = await fetch(baseUrl + path, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-fideliz-key-id': keyId,
      'x-fideliz-timestamp': timestamp,
      'x-fideliz-signature': signature,
    },
    body: body || undefined,
  });
  return response.json();
}
```

Teste a conexão: `GET /v1/integrations/ping` → `{ "status": "ok" }`.

## 3. Dar selos pelo pagamento

`POST /v1/integrations/purchases` (escopo `purchases:write`)

```json
{
  "externalPurchaseId": "venda-000123",
  "customer": { "document": "529.982.247-25" },
  "purchaseAmountCents": 4590,
  "items": [{ "sku": "CAFE-ESPRESSO", "quantity": 2 }]
}
```

- `customer`: envie **um** de `document` (CPF), `customerCode` (código no app do cliente, ex.: `FDZ7K3Q9P`) ou `email`.
- `purchaseAmountCents`: valor em **centavos** (R$ 45,90 = `4590`).
- `items`: só é necessário se algum programa usa a regra "por produto".
- **Idempotência:** o mesmo `externalPurchaseId` nunca gera selo duas vezes. Se a rede cair, pode reenviar com segurança — a resposta vem com `"alreadyProcessed": true`.

Resposta `200`:

```json
{
  "customerCode": "FDZ7K3Q9P",
  "alreadyProcessed": false,
  "totalStampsEarned": 1,
  "programs": [
    {
      "programId": "…", "programName": "Cartão Café", "cardId": "…",
      "stampsEarned": 1, "stampsBalance": 10, "stampsRequired": 10,
      "rewardsUnlocked": [{ "rewardId": "…", "title": "Café grátis" }]
    }
  ]
}
```

As regras (mínimo de compra, selo em dobro, bônus de campanha, limite por compra) são aplicadas pelo Fideliz — o PDV só informa a venda.

## 4. Consultar a fidelidade de um cliente

`POST /v1/integrations/customers/balance` (escopo `balances:read`) — é `POST` de propósito, para o CPF nunca aparecer em URL ou log.

```json
{ "customer": { "customerCode": "FDZ7K3Q9P" } }
```

Resposta:

```json
{
  "customerCode": "FDZ7K3Q9P",
  "programs": [
    { "programId": "…", "programName": "Cartão Café", "stampsBalance": 7, "stampsRequired": 10,
      "nextReward": { "title": "Café grátis", "stampsCost": 10, "stampsMissing": 3 } }
  ]
}
```

## 5. Estornar uma compra

`POST /v1/integrations/purchases/{externalPurchaseId}/reversal` — retira os selos que aquela venda gerou (sem deixar saldo negativo). Também é idempotente.

## 6. Webhooks (o Fideliz avisa o seu sistema)

Configure em **Ajustes → Integrações → Webhook** (HTTPS público). Você recebe um `webhookSecret` uma única vez.

Eventos: `stamps.earned`, `reward.unlocked`, `redemption.confirmed`, `purchase.reversed`, `ping`.

```json
{ "eventId": "uuid", "eventType": "reward.unlocked", "occurredAt": "2026-12-17T14:00:00.000Z", "data": { "customerCode": "FDZ7K3Q9P", "programs": [ … ] } }
```

Valide **sempre** a assinatura antes de confiar no conteúdo:

```js
const expected = createHmac('sha256', webhookSecret).update(`${req.headers['x-fideliz-timestamp']}.${rawBody}`).digest('hex');
const isValid = timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers['x-fideliz-signature']));
```

Responda `2xx` em até 5 s. Fazemos até 3 tentativas. Use `eventId` para ignorar duplicados.

## 7. Erros

| HTTP | `errorCode` | O que fazer |
|---|---|---|
| 400 | `validationError` | Corrija os campos listados em `issues` |
| 400 | `noActiveProgram` | A empresa precisa ativar um programa no app |
| 401 | `unauthorized` | Assinatura, chave ou horário inválido |
| 403 | `forbidden` | Chave sem o escopo necessário |
| 404 | `notFound` | Cliente não tem conta no Fideliz |
| 429 | `tooManyRequests` | Limite: 600 requisições/min por chave |

## 8. Boas práticas

- Uma chave por loja/caixa (fica fácil revogar só uma).
- Guarde o segredo em variável de ambiente ou cofre, nunca no código ou no front-end.
- Sincronize o relógio do servidor (NTP) — a assinatura expira em 5 minutos.

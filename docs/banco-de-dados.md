# Banco de dados do Fideliz — MongoDB

## Por que MongoDB (NoSQL)

| Critério | MongoDB |
|---|---|
| Formato | Documentos JSON, iguais ao que a API e o PWA usam |
| Leitura do cartão | 1 consulta (programa com recompensas embutidas), sem JOIN |
| Segurança do saldo | Transações ACID multi-documento |
| Custo para começar | Plano **gratuito** no MongoDB Atlas (512 MB) |
| Crescimento | Escala horizontal (sharding por `companyId`) |
| Ferramentas | MongoDB Compass (visual), mongosh (terminal), driver oficial Node.js |

Alternativas avaliadas: Firestore (prende ao Google e cobra por leitura, caro com uso intenso), DynamoDB (modelagem difícil para relatórios), Redis (não é banco principal). MongoDB é o melhor equilíbrio para o Fideliz.

> **Importante:** o Fideliz usa **transações** (para o saldo de selos nunca ficar errado). Transações exigem MongoDB em **replica set**. O Atlas já vem assim; na instalação local mostramos como ativar (1 comando).

---

## Passo a passo — escolha UM caminho

### Caminho A (recomendado para começar): MongoDB Atlas, na nuvem e grátis

1. Acesse **https://www.mongodb.com/cloud/atlas/register** e crie a conta.
2. Clique em **Create** → escolha **M0 (Free)** → provedor **AWS**, região **São Paulo (sa-east-1)** → nome `fideliz-dev` → **Create Deployment**.
3. Na tela de segurança:
   - **Username:** `fidelizApp` · **Password:** clique em *Autogenerate* e guarde num gerenciador de senhas.
   - Em **Network Access**, adicione **seu IP atual** (*Add My Current IP Address*). Evite `0.0.0.0/0`.
4. Clique em **Connect** → **Drivers** → **Node.js** e copie a URI, parecida com:
   ```
   mongodb+srv://fidelizApp:<senha>@fideliz-dev.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```
5. No arquivo `backend/.env`:
   ```
   MONGO_URI=mongodb+srv://fidelizApp:<senha>@fideliz-dev.xxxxx.mongodb.net/?retryWrites=true&w=majority
   MONGO_DB_NAME=fideliz
   ```
6. Pronto. Pule para **"Conectar no projeto"**.

### Caminho B: MongoDB instalado no Windows

1. Baixe o **MongoDB Community Server** (versão 8.x, *msi*): https://www.mongodb.com/try/download/community
2. Instale com **Complete** e deixe marcado **Install MongoDB as a Service** e **Install MongoDB Compass**.
3. Instale o **mongosh** (terminal do Mongo): https://www.mongodb.com/try/download/shell
4. Ative o replica set. Abra o Bloco de Notas **como administrador** e edite
   `C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg`. Troque a linha `#replication:` por:
   ```yaml
   replication:
     replSetName: rs0
   ```
5. Reinicie o serviço (PowerShell **como administrador**):
   ```powershell
   Restart-Service MongoDB
   ```
6. Inicie o replica set (só na primeira vez):
   ```powershell
   mongosh --eval "rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] })"
   ```
7. No `backend/.env`:
   ```
   MONGO_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true
   ```

### Caminho C: Docker

1. Instale o Docker Desktop.
2. Na raiz do projeto: `docker compose up -d` (o arquivo `docker-compose.yml` já inicia o replica set).
3. `MONGO_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true`

---

## Conectar no projeto

```powershell
cd backend
copy .env.example .env      # depois preencha MONGO_URI
npm install
npm run secrets             # copie a saída para dentro do .env
npm run dev                 # cria coleções, índices e validações sozinho
npm run seed                # (opcional) cria empresa e cliente de demonstração
```

Para ver os dados: abra o **MongoDB Compass** e cole a mesma `MONGO_URI`.

---

## Convenções de nomes

- Coleções: plural em camelCase (`loyaltyCards`).
- Campos: camelCase autoexplicativo (`stampsBalance`).
- Referências: terminam com `Id` (`companyId`) e são `ObjectId`.
- Datas: terminam com `At` (`createdAt`) e ficam em UTC.
- Dinheiro: termina com `Cents`, sempre inteiro (`purchaseAmountCents: 2590` = R$ 25,90).
- Criptografado: termina com `Encrypted`. Índice cego (busca sem expor o dado): termina com `Hash`.

## Mapa das coleções

```
companies ──< users (business)          users (customer) ──< loyaltyCards >── loyaltyPrograms (rewards[] embutido)
    │                                                          │
    ├──< loyaltyPrograms                                       └──< stampTransactions (extrato imutável)
    ├──< campaigns (eventos)                                   └──< redemptions (resgates)
    └──< apiKeys (integrações)
users ──< refreshSessions (TTL)   users ──< notifications (TTL 180d)   auditLogs (TTL 1 ano)   usedQrTokens (TTL)
```

## Dicionário de dados

### `users` — clientes e equipe das empresas
| Campo | Tipo | Descrição |
|---|---|---|
| `accountType` | `customer` \| `business` | Cliente final ou usuário de empresa |
| `name`, `email` | string | E-mail sempre minúsculo |
| `passwordHash` | string | Argon2id (nunca a senha) |
| `customerCode` | string | Código público curto (ex.: `FDZ7K3Q9P`) para o caixa |
| `documentHash` / `documentEncrypted` | string | CPF: índice cego HMAC + valor criptografado AES-256-GCM |
| `phoneEncrypted`, `birthDateEncrypted` | string | Criptografados |
| `birthMonthDay` | `"MM-DD"` | Só para achar aniversariantes |
| `companyId`, `businessRole` | ObjectId, `owner`\|`manager`\|`cashier` | Só para `business` |
| `marketingOptIn` | bool | Consentimento de marketing (LGPD) |
| `failedLoginCount`, `lockedUntil` | int, Date | Proteção contra força bruta |
| `deletedAt` | Date | Conta excluída e anonimizada |

Índices: `{email, accountType}` único · `{documentHash}` único (clientes) · `{customerCode}` único · `{birthMonthDay}`.

### `companies`
`name`, `slug` (único), `documentHash`/`documentEncrypted` (CNPJ), `category`, `city`, `brandColor`, `webhookUrl`, `webhookSecretEncrypted`, `status`.

### `loyaltyPrograms` — regras do cartão + modelos de recompensa
```json
{
  "companyId": "…", "name": "Cartão Café", "ruleType": "perPurchase",
  "stampsRequired": 10, "minPurchaseAmountCents": 1000, "maxStampsPerPurchase": 5,
  "eligibleSkus": [], "stampsExpireInDays": 180, "status": "active",
  "rewards": [
    { "rewardId": "r1", "title": "Café grátis", "stampsCost": 10, "rewardType": "freeProduct" },
    { "rewardId": "r2", "title": "10% de desconto", "stampsCost": 5, "rewardType": "discountPercent", "rewardValue": 10 }
  ]
}
```
`ruleType`: `perPurchase` (1 selo por compra acima do mínimo) · `perAmount` (1 selo a cada `amountPerStampCents`) · `perProduct` (1 selo por unidade dos `eligibleSkus`).

### `loyaltyCards` — o cartão do cliente em cada programa
`companyId`, `programId`, `customerId`, `stampsBalance` (≥ 0, validado no servidor), `lifetimeStamps`, `lifetimeRedemptions`, `lastStampAt`. Único por `{customerId, programId}`.

### `stampTransactions` — extrato imutável (fonte da verdade)
`transactionType` (`earn`, `bonus`, `redeem`, `reversal`, `expire`), `quantity` (+/-), `source` (`integration`, `qrCode`, `customerCode`, `campaign`, `redemption`, `system`), `idempotencyKey` (único por empresa), `externalPurchaseId`, `purchaseAmountCents`, `campaignIds`, `performedBy`, `apiKeyId`.

### `redemptions` — resgates de prêmio
Cliente gera um código de 6 caracteres válido por 15 min; o caixa confirma e só então os selos saem do saldo. `status`: `pending` → `confirmed` | `expired`.

### `campaigns` — eventos da empresa
`campaignType`: `welcome` (bônus ao entrar), `birthday` (bônus no aniversário, 1x por ano), `doubleStamps` (multiplicador), `bonusStamps` (+N por compra), `marketing` (mensagem no feed). Campos: `title`, `message`, `bonusStamps`, `stampMultiplier`, `startsAt`, `endsAt`, `status`, `programId` opcional.

### `apiKeys` — integrações com PDV/pagamento
`keyId` público, `secretEncrypted` (para validar a assinatura HMAC), `scopes`, `lastUsedAt`, `revokedAt`.

### Coleções técnicas
- `refreshSessions`: sessões com hash do token, rotação e detecção de reuso (TTL automático).
- `usedQrTokens`: impede reutilizar o mesmo QR (TTL).
- `notifications`: avisos do cliente (TTL 180 dias).
- `auditLogs`: quem fez o quê (TTL 1 ano).

## Boas práticas para o time
- Toda consulta nova precisa de índice; confira com `.explain("executionStats")` no Compass.
- Índices compostos na ordem **Igualdade → Ordenação → Faixa**.
- Nunca guarde CPF, telefone ou nascimento em texto aberto.
- Em produção: usuário do banco com permissão só de `readWrite` no banco `fideliz`, backups automáticos do Atlas ligados e IP liberado só para o servidor da API.

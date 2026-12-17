# Segurança e privacidade do Fideliz

> Nenhum sistema é "inquebrável". O que fazemos é **defesa em camadas**: cada camada assume que a anterior pode falhar, e um vazamento de uma parte não expõe o resto. Abaixo, o que já está implementado e o que falta para produção.

## Já implementado

### Contas e sessões
- Senhas com **argon2id** (parâmetros OWASP). Nunca guardamos a senha.
- Login com **tempo constante** (não dá para descobrir e-mails pelo tempo de resposta) e **bloqueio de 15 min após 5 erros**.
- **Access token** JWT de 15 min, guardado **só em memória** no PWA (fora do alcance de `localStorage`).
- **Refresh token** opaco em cookie `httpOnly` + `Secure` + `SameSite=Strict`, salvo **com hash** no banco, com **rotação a cada uso e detecção de reuso**: se um token roubado for usado, todas as sessões daquela família caem.
- Proteção **CSRF**: `SameSite=Strict` + cabeçalho obrigatório `x-fideliz-client`.
- Rate limit global (300/min por IP) e mais rígido em login/cadastro (10/min).

### Dados
- CPF, CNPJ, telefone e data de nascimento criptografados com **AES-256-GCM** (com verificação de integridade).
- Busca por CPF com **blind index** (HMAC): o banco nunca vê o CPF aberto, nem no índice.
- **Isolamento entre empresas**: o `companyId` vem sempre do token/chave, nunca do corpo da requisição.
- Empresas veem só **primeiro nome + e-mail mascarado** do cliente (minimização — LGPD).
- **LGPD**: o cliente baixa os próprios dados e exclui a conta (anonimização) pelo app; consentimento de marketing separado e revogável.
- Logs com **redação automática** de senha, tokens, CPF, cookies e assinaturas.
- Respostas da API com `Cache-Control: no-store`; o service worker **não** guarda dados da API no aparelho.

### Entrada e API
- Toda entrada validada com **zod** em modo estrito (campo desconhecido = erro).
- Parser JSON bloqueia chaves `$...` (**injeção NoSQL**) e `__proto__` (**prototype pollution**).
- Buscas por texto com regex escapada (sem ReDoS/injeção).
- Cabeçalhos de segurança com **helmet** (HSTS, nosniff, frame-ancestors…), CORS restrito às origens configuradas, limite de 100 KB por requisição.

### Selos e integrações
- Saldo alterado só dentro de **transações** do MongoDB + validação no servidor (`stampsBalance >= 0`).
- **Idempotência** em toda operação de selo (pagamento repetido não duplica selo).
- **QR code do cliente de uso único e válido por 90 s** (print não funciona).
- Anti-fraude no caixa: mesmo cliente não recebe selo duas vezes em 60 s; limite de selos por compra.
- Integrações com **HMAC-SHA256 + timestamp** (anti-replay) e escopos por chave; chaves revogáveis; segredo exibido uma única vez.
- Webhooks assinados e com proteção **SSRF** (só HTTPS público em produção).
- **Auditoria** de ações sensíveis (criar chave, bloquear conta, resgatar prêmio…).

## Checklist antes de ir para produção

- [ ] Hospedar atrás de HTTPS (TLS 1.2+), com `TRUST_PROXY=true` só se houver proxy confiável.
- [ ] Segredos em um cofre (AWS Secrets Manager, Doppler, Vault) — nunca em arquivo no servidor.
- [ ] MongoDB Atlas: IP liberado só para a API, usuário com `readWrite` apenas no banco `fideliz`, criptografia em repouso e **backup contínuo** ativados.
- [ ] Plano de **rotação de chaves** (`FIELD_ENCRYPTION_KEY` tem versão `v1:` no formato para permitir migração).
- [ ] WAF/CDN na frente (Cloudflare) para DDoS e bots.
- [ ] Monitoramento e alerta (Sentry + logs centralizados) para `auth.refreshReuseDetected` e `auth.accountLocked`.
- [ ] `npm audit` e Dependabot no CI.
- [ ] **Pentest externo** antes do lançamento e a cada grande versão.
- [ ] Termos de Uso, Política de Privacidade e DPA revisados por advogado (LGPD) e encarregado (DPO) nomeado.
- [ ] Verificação de e-mail e 2FA para contas de empresa (próxima etapa).

# Ideias para o Fideliz (padrões de mercado)

## ✅ Já entrou nesta versão
- Login separado **cliente / empresa** com equipe (dono, gerente, caixa).
- Cliente escolhe a empresa e vê o **progresso por selos** e "faltam X para o prêmio".
- **Modelos de recompensa** prontos (10 compras = 1 grátis, gastou-ganhou, produto campeão) e editor livre.
- **Eventos**: aniversário, boas-vindas, selo em dobro, selo bônus e ação de marketing.
- **QR dinâmico** do cliente + leitor de QR pela câmera do caixa (sem app extra) + código manual.
- **Resgate com código** de 6 dígitos confirmado no caixa.
- **API de integração** com PDV/pagamento + **webhooks** + estorno.
- **Validade dos selos** configurável e extrato completo.
- **LGPD** no app: baixar dados, excluir conta, consentimento de marketing.

## 🚀 Próximos passos sugeridos (ordem de impacto)
1. **Notificações push (Web Push)** — "Faltam 2 selos!", "Seu selo expira em 7 dias". Funciona no Android e no iOS 16.4+ com o PWA instalado.
2. **Selos pendentes para quem ainda não tem conta** — o PDV manda o CPF, o selo fica guardado e é creditado quando a pessoa se cadastrar (aumenta muito a adesão).
3. **Indique e ganhe** — cliente compartilha link; ganha selo quando o amigo fizer a 1ª compra.
4. **Níveis / tiers** (Bronze, Prata, Ouro) por selos acumulados, com benefícios maiores.
5. **Cartão no Apple Wallet / Google Wallet** — o cliente mostra o QR sem abrir o app.
6. **Reativação automática** — campanha para quem não aparece há 30 dias ("Sentimos sua falta: selo em dobro esta semana").
7. **Relatórios de retorno** para a empresa: frequência média, ticket médio de quem participa vs. quem não participa, taxa de resgate e clientes em risco.
8. **Multi-loja / franquias** — várias unidades no mesmo programa, relatório por unidade.
9. **Coalizão de parceiros** — selo da padaria vale desconto na farmácia vizinha.
10. **Gamificação** — raspadinha/roleta ao completar o cartão, conquistas ("5 cafés no mês").
11. **Página pública da loja** (`fideliz.app/cafe-demo`) com QR para colar no balcão: o cliente escaneia e já entra no programa.
12. **Integrações prontas** com maquininhas e PDVs populares (Stone, PagSeguro, Cielo, Mercado Pago, iFood, Bling, Tiny) via webhooks deles.
13. **Avaliação pós-compra** (NPS) com selo de recompensa por responder.
14. **Plano de assinatura** para empresas (grátis até X clientes, Pro com campanhas e integrações) — modelo de receita do Fideliz.
15. **Antifraude avançado** — alerta de caixa que dá selos demais, geolocalização opcional no resgate.

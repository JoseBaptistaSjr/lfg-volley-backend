# Piloto com usuários reais

Objetivo: colocar o app nas mãos de um grupo real, numa pelada de verdade, e registrar o que aconteceu. Dez pessoas bastam. O resultado esperado são bugs reais, feedback e números para contar em entrevista.

## 1. Preparação

- [ ] API no ar (`docs/deploy.md`), com a nova migration de índices aplicada
- [ ] **Sem** `AUTH_MODE` e **sem** o seed de demo em produção
- [ ] `SENTRY_DSN` configurado (conta gratuita em sentry.io) e um erro de teste recebido
- [ ] APK com `EXPO_PUBLIC_DEMO_MODE` ausente, Firebase e variáveis do EAS (`docs/build-and-push.md` no mobile)
- [ ] Testar sozinho, em dois aparelhos, o ciclo completo: cadastro por e-mail, criar, entrar, push, jogar, avaliar
- [ ] Render sem hibernar durante o piloto: um monitor externo chamando `/api/v1/health` a cada 10 minutos

> O login real com Supabase e o push nunca foram testados de ponta a ponta com o APK. Este passo é onde problemas devem aparecer: faça-o antes de convidar alguém.

**Dados pessoais:** o piloto coleta e-mail e nome de pessoas reais. Avise os participantes para que serve, e apague as contas de quem pedir.

## 2. Roteiro

1. Escolha uma pelada que já vai acontecer e um organizador real.
2. Peça para ele criar a partida no app e chamar o grupo.
3. Observe sem ajudar. Anote onde as pessoas travam.
4. Após o jogo, peça que todos avaliem nas 24 horas seguintes.
5. Repita pelo menos uma vez, para ver se alguém volta sem ser chamado.

## 3. O que acompanhar

- **Logs do Render:** filtre por `"level":50` para erros. O `req.id` liga um erro à requisição, e o usuário pode informar o header `x-request-id`.
- **Sentry:** erros inesperados, com stack trace.
- **Números:** `psql "$DATABASE_URL" -f scripts/pilot-metrics.sql`, somente leitura.
- **Conversa:** pergunte o que foi confuso e se usariam de novo no lugar do grupo de WhatsApp.

## 4. Registro

Preencha ao final. É isso que vira história de entrevista e seção do README.

| Pergunta | Resposta |
|---|---|
| Quantas pessoas se cadastraram e quantas completaram o perfil? | |
| Quantas partidas aconteceram pelo app? | |
| Quantos avaliaram depois do jogo? | |
| Quais bugs só apareceram com uso real? | |
| O que os usuários pediram que não estava no plano? | |
| O que você mudou por causa disso? | |
| Alguém voltou a usar sem ser chamado? | |

# Painel Administrativo de Redes Sociais (`/admin/redes`) — AIGamePortal

Este documento detalha o funcionamento, arquitetura e instruções operacionais do **Painel Administrativo de Redes Sociais** ([app/admin/redes/page.tsx](file:///d:/IAProjects/AIGamePortal/app/admin/redes/page.tsx)), módulo responsável pelo controle centralizado de publicações no **X (Twitter)**, **Telegram**, **Facebook (Página)**, **Instagram Business** e **Reddit**.

---

## 1. Visão Geral e Princípio de Segurança

Para garantir que o portal opere com 100% de confiabilidade e sem desperdício de requisições ou erros em cascata:

1. **Padrão Inicial Desabilitado para o X**: O X (Twitter) opera no modelo pré-pago por uso (*pay-per-use*). O portal é configurado com a chave mestre do X desabilitada (`is_twitter_enabled: false`) por padrão. Caso `SUPABASE_SERVICE_ROLE_KEY` esteja ausente em um ambiente conectado ao Supabase ou a leitura de `social_settings` falhe por RLS, o sistema aplica **fail-closed** (`is_telegram_enabled: false` e `is_twitter_enabled: false`) até o acesso administrativo ser restabelecido.
2. **Degradação Elegante no Pipeline**: Se o envio para o X estiver desabilitado, o pipeline jornalístico ([scripts/sync-news.ts](file:///d:/IAProjects/AIGamePortal/scripts/sync-news.ts)) pula a requisição do Twitter de forma não-bloqueante (`skipped: true`), mantendo o Telegram, o Discord e a publicação no site totalmente ativos.
3. **Ativação Imediata via Interface**: Assim que o administrador recarregar créditos no [X Developer Portal](https://developer.x.com/), basta entrar em `/admin/redes`, ligar o switch e salvar. Nenhum deploy ou reinicialização de servidor é necessário.

---

## 2. Acesso e Autenticação

- **URL Local**: `http://localhost:3000/admin/redes`
- **URL Produção**: `https://madebyai.work/admin/redes`
- **Mecanismo de Segurança**: Protegido por sessão autenticada (`admin_session`) validada pela chave mestra `ADMIN_SECRET_KEY` configurada no `.env.local` e nos secrets da Vercel/GitHub Actions.

---

## 3. Funcionalidades do Painel

### 3.1 Chaves Mestras de Ativação & Política do X
- **X (Twitter)**: Switch Liga/Desliga para envios no perfil oficial `@MadeByAiGames`.
  - Permite definir a justificativa da pausa (ex: *"Aguardando recarga de créditos no X Developer Portal"*).
  - **Filtro de Prioridade Editorial**: Escolha entre `high_impact` (apenas breaking news / anúncios de alto impacto com confiabilidade `>= 4` e sem rumores), `official_only` (sem rumores, respeitando a nota mínima) ou `all` (todas as notícias elegíveis, com opção dedicada para liberar/bloquear rumores).
  - **Confiabilidade Mínima (1–5) e Categorias Permitidas**: Permite restringir os disparos apenas a categorias específicas (PlayStation, Xbox, Nintendo, PC Gaming, Hardware, Indústria, Geral) ou deixar todas habilitadas.
  - **Limite Diário de Tweets & Estimativa de Gastos**: Teto configurável de `0` (ilimitado) a `200` tweets por dia no fuso `America/Sao_Paulo` (BRT), exibindo a contagem do dia e o custo máximo mensal estimado.
  - **Auto-pausa Inteligente (`twitter_auto_pause_enabled`)**: Desativa `is_twitter_enabled` automaticamente em `social_settings` e ativa circuit breaker no run caso a API do X retorne falha fatal (`HTTP 402 credits depleted`, `HTTP 401 Unauthorized` ou `HTTP 403 Forbidden`), evitando erros repetidos e desperdício de tentativas.
  - **Formato com ou sem URL (`twitter_include_url`)**: Permite escolher entre **Sem URL** (CTA *"Leia a matéria completa no link da bio!"*, sem links nem domínios, ~US$ 0,015/post) ou **Com URL** (link canônico da notícia + Twitter Card, ~US$ 0,20/post), com prévia ao vivo e contador `chars/280`.
- **Telegram**: Switch Liga/Desliga para envios no canal configurado via `TELEGRAM_CHAT_ID` (ou fallback `TELEGRAM_CHANNEL_ID`), aceitando username público (ex.: `@madebyaigames`) ou ID numérico (`-100...`) e rejeitando automaticamente valores legados/placeholders (`@aigameportal_noticias`, `@aigameportalbot`, `_example`) via `resolveTelegramCredentials()`.
- **Instagram Business**: Switch Liga/Desliga (`is_instagram_enabled`, padrão `false`) para publicações via Meta Graph API (`v25.0`, `INSTAGRAM_ACCESS_TOKEN` + `INSTAGRAM_BUSINESS_ACCOUNT_ID`), utilizando Card Editorial 4:5 (`1080x1350` JPEG) gerado em `/api/social/instagram-card/[slug]` e polling automático até `status_code === "FINISHED"`.
- **Facebook (Página Oficial)**: Switch Liga/Desliga (`is_facebook_enabled`, padrão `false`) para publicações com Link Card Open Graph na Página `facebook.com/madebyaigames` (`FACEBOOK_PAGE_ID` + `FACEBOOK_PAGE_ACCESS_TOKEN`). Requer App em **Live Mode** no Meta for Developers para visibilidade pública.
- **Reddit (Preparado / Pausado)**: Switch Liga/Desliga (`is_reddit_enabled`, padrão `false`) + campo `Subreddit Oficial` (`reddit_target_subreddit`, padrão `MadeByAiGames`). Mantido pausado até aprovação na *Responsible Builder Policy*.

### 3.2 Disparos de Teste Controlados
O painel inclui botões dedicados de teste:
- **Testar Tweet**: Executa uma chamada direta à API do X publicando uma mensagem de validação com data e hora, validando credenciais via `resolveTwitterCredentials()`, respeitando a opção **Com URL** ou **Sem URL** selecionada na tela e acionando `autoPauseTwitterChannel()` se a API retornar `HTTP 402`, `401` ou `403` com a auto-pausa habilitada. Ideal para confirmar se os créditos recarregados estão ativos sem esperar um cron.
- **Testar Mensagem no Telegram**: Envia um card de teste para o canal do Telegram validando o bot (com timeout de 10s, gravação de telemetria `last_telegram_*` e registro de auditoria em `ai_system_logs` para sucessos e falhas).
- **Testar Facebook**: Publica um Link Card de validação na Página oficial configurada.
- **Testar Instagram**: Gera o container usando `/api/social/instagram-card/__test__` (requer `NEXT_PUBLIC_SITE_URL` público em HTTPS) e publica no feed após atingir `FINISHED`.
- **Testar Reddit**: Valida troca OAuth2 `refresh_token` e publica post de teste (`kind=self`) no subreddit oficial configurado.

### 3.3 Telemetria, Validação de Credenciais & Diagnóstico
- Exibe o status da última tentativa de envio de cada canal (`OK`, `Pulado`, `Falhou`).
- Registra no banco o log detalhado do último disparo e a data/hora exata da execução.
- Valida credenciais do X via `resolveTwitterCredentials()`, rejeitando valores vazios ou placeholders (`your-twitter-*`, `_example`, etc.) antes de tentar publicar ou testar.
- Exibe dinamicamente a cota diária do X (`Enviados hoje: X / Y`), o destino resolvido do Telegram (`telegramChatId` válido via `resolveTelegramCredentials()` e a origem `TELEGRAM_CHAT_ID` / `TELEGRAM_CHANNEL_ID`, filtrando placeholders e handles legados) e o mascaramento de segurança das credenciais ativas (`TWITTER_API_KEY`, `TWITTER_ACCESS_TOKEN`, `TELEGRAM_BOT_TOKEN`).

---

## 4. Como Reativar o X Quando Tiver Créditos

Antes de configurar e salvar as novas políticas avançadas em produção, certifique-se de aplicar a migration `supabase/migrations/20261215000002_twitter_controls_and_autopause.sql` no Supabase.

Quando você optar por adicionar saldo à conta de desenvolvedor do X:

1. Acesse o **[X Developer Portal](https://developer.x.com/)** e faça uma recarga de créditos (mínimo de $5 USD) na aba **Billing / Credits**.
2. Abra o painel administrativo:
   ```text
   http://localhost:3000/admin/redes
   ```
3. Digite sua senha de administrador (`ADMIN_SECRET_KEY`).
4. Ajuste o filtro de prioridade, o teto diário, a auto-pausa e o formato (**Sem URL** ou **Com URL**).
5. Clique no botão **Testar Tweet** para confirmar que a API do X aceitou o crédito.
6. Ligue o switch **"Envios Automáticos para o X"**.
7. Clique no botão azul **"Salvar Configurações de Redes"**.

Pronto! A partir desse momento, as notícias elegíveis pelo filtro de prioridade serão publicadas no feed do `@MadeByAiGames` até o teto diário configurado.

# Gemini API Key Pool: Arquitetura, Rotação, Supabase e Painel Administrativo (Fases 1, 2 e 3)

## 1. Visão Geral e Motivação

O portal **Made By AI Games** utiliza modelos da família Google Gemini para três etapas críticas da esteira editorial autônoma:
1. **Deduplicação Semântica**: Geração de embeddings vetoriais de 768 dimensões com `gemini-embedding-001`, `text-embedding-004` e `gemini-embedding-2`.
2. **Redação Jornalística e SEO**: Reescrita e estruturação de matérias com `gemini-3.8-flash`, `gemini-3.6-flash` e `gemini-flash-latest` (modelos descontinuados como `gemini-2.0-flash` e `gemini-1.5-flash` foram removidos).
3. **Clustering de Game Hubs**: Avaliação e sugestão de centrais temáticas de jogos com `gemini-3.8-flash`, `gemini-3.6-flash` e `gemini-flash-latest`.

No plano gratuito (*Free Tier*) do Google AI Studio, cada projeto/conta possui limites rigorosos:
- **15 RPM** (*Requests Per Minute*): Picos de tráfego ou processamento em lote rápido resultam em erro `HTTP 429 Too Many Requests`.
- **1.500 RPD** (*Requests Per Day*): Cota diária máxima por projeto no plano gratuito.

Quando o sistema utilizava uma chave única estática (`GEMINI_API_KEY`), o esgotamento dessa cota causava o erro `GEMINI_QUOTA_EXCEEDED` e abortava a ingestão das notícias pendentes.

Com o **Gemini API Key Pool**, o portal passou por uma evolução em 3 fases complementares:
- **Fase 1 (Core)**: Pool com balanceamento circular Round-Robin, failover de cota instantâneo sem perda de matéria, isolamento de chave com cooldown curto (65s) vs diário (até 00:00 UTC) e mascaramento de credenciais.
- **Fase 2 (Banco de Dados)**: Migração no Supabase (`gemini_api_keys`) com proteção DevSecOps via Row Level Security (RLS), telemetria em tempo real para erros 429 e sincronização de estatísticas acumuladas ao final de cada rodada do cron.
- **Fase 3 (Painel Administrativo)**: Interface web em `/admin/chaves-ia` com login seguro, KPIs em tempo real, cadastro de novas contas sem tocar em código, teste de conectividade com medição de latência (*Ping*), reativação manual de chaves em cooldown e navegação integrada em todo o portal administrativo.

---

## 2. Diagrama de Arquitetura Completo (Fases 1, 2 e 3)

```mermaid
flowchart TD
    subgraph AdminPortal["Área Administrativa (/admin/chaves-ia)"]
        UI[Interface Visual Gamer/Dark Mode]
        KPIs[KPI Cards: Total, Ativas, Cooldown, Sucesso %]
        Ping[Teste de Ping: Latência e Modelo]
        Reset[Reset Cooldown: Individual ou Global]
        AddKey[Adicionar Nova Chave Google]
        ApiAdmin[Rota API: /api/admin/gemini-keys]
        
        UI --> KPIs
        UI --> Ping
        UI --> Reset
        UI --> AddKey
        Ping --> ApiAdmin
        Reset --> ApiAdmin
        AddKey --> ApiAdmin
    end

    subgraph Database["Supabase PostgreSQL 15+"]
        DBTable[(Tabela: gemini_api_keys)]
        RLS[RLS: Acesso Restrito a service_role]
        DBTable --- RLS
    end

    subgraph Pipeline["Pipeline de Ingestão Autônomo (scripts/sync-news.ts)"]
        InitCron[GitHub Actions Cron / Manual]
        Pool[GeminiPool: fromSupabaseOrEnv]
        RR[Seleção Round-Robin entre Chaves Sadias]
        CallAI[Google GenAI API: generateContent / embedContent]
        Check429{Erro de Quota 429?}
        CooldownRPM[Cooldown RPM: 65s]
        CooldownRPD[Cooldown RPD: até 00:00 UTC]
        RealtimeSync[Sincronização Status 429 em Tempo Real]
        EndTelemetry[persistTelemetryToSupabase: Consolida Estatísticas]
        
        InitCron --> Pool
        Pool --> RR
        RR --> CallAI
        CallAI -->|Erro 429| Check429
        Check429 -->|Minuto| CooldownRPM
        Check429 -->|Diário| CooldownRPD
        CooldownRPM --> RealtimeSync
        CooldownRPD --> RealtimeSync
        RealtimeSync --> RR
        CallAI -->|200 OK| NextArticle[Próxima Matéria]
        NextArticle --> EndTelemetry
    end

    ApiAdmin <-->|service_role| DBTable
    Pool <-->|Carrega chaves & atualiza status| DBTable
```

---

## 3. Principais Recursos Implementados

1. **Gestão Híbrida Inteligente (Supabase + ENV Fallback)**:
   - O pool tenta carregar as chaves ativas cadastradas no Supabase (`gemini_api_keys`).
   - Se a tabela estiver vazia ou o banco indisponível, faz fallback automático para `GEMINI_API_KEYS` ou `GEMINI_API_KEY`.
2. **Priority-Tiered Round-Robin cobrindo Todo o Pool**: O pool consome primeiro todas as chaves saudáveis do menor número de `priority` (ex: `priority: 1`) alternando em Round-Robin entre elas, e só recorre às prioridades secundárias (`priority: 2+`) quando o tier superior estiver esgotado ou em cooldown. O limite padrão de tentativas escala automaticamente com o tamanho do pool (`Math.max(maxRetriesPerOperation, poolSize)`).
3. **Diferenciação Inteligente de Cotas, Chaves Inválidas vs Erros Transitórios (503)**:
   - **Limite de Minuto (RPM / 429)**: Chave suspensa por 65 segundos e reativada automaticamente na mesma rodada.
   - **Limite Diário (RPD / 429)**: Chave suspensa até o próximo reset de cota do Google AI Studio (00:00 UTC).
   - **Chave Inválida ou Revogada (`401` / `403` / `API_KEY_INVALID` / `PERMISSION_DENIED`)**: Classificada como `isAuthInvalid`, a chave é imediatamente marcada como `invalid` no pool e no Supabase e **isolada permanentemente** (não retorna por expiração de cooldown nem via `resetAllCooldownsAdmin`, exigindo correção ou novo Ping válido). Erros `400` genéricos de parâmetro não acionam esse bloqueio.
   - **Alta Demanda / Sobrecarga (HTTP 503 UNAVAILABLE)**: Classificado como erro transitório (`isTransient`), aplica backoff curto (`maxTransientRetries: 2`, base `1500ms`) e alterna para outra chave **sem colocar a chave em cooldown de cota**.
4. **Failover Imediato & Contador Diário UTC**: Se a requisição falhar por cota ou chave inválida, o gerenciador rotaciona sem descartar o artigo e mantém `daily_requests_count` com rollover automático na virada do dia UTC.
5. **Sincronização em Tempo Real, Guarda de Tempo & Persistência**:
   - Quando uma chave atinge cota 429 ou retorna `invalid`, seu status no Supabase é atualizado de forma assíncrona não-bloqueante.
   - O pipeline `scripts/sync-news.ts` possui guarda de tempo suave (`MAX_RUN_DURATION_MS`, padrão 18 min; 20 min no cron com `timeout-minutes: 25` e `MAX_ITEMS_PER_FEED: 2`), encerrando os loops graciosamente antes do timeout do GitHub Actions para que `persistTelemetryToSupabase` sempre grave o histórico acumulado.
6. **Mascaramento Seguro e Criptografia Opt-in em Repouso**:
   - Chaves nunca são expostas integralmente no terminal, logs ou no frontend (`AIzaSyDu...1AAA`), e o sanitizador `lib/services/logger.ts` redige tokens `AIza...` e `AQ....`.
   - Com `GEMINI_KEYS_ENCRYPTION_SECRET` definida (Vercel + GitHub Actions), [lib/utils/key-crypto.ts](file:///h:/IAProjects/AIGamePortal/lib/utils/key-crypto.ts) cifra novas chaves com AES-256-GCM (`enc:v1:...`) preservando leitura zero-downtime de chaves legadas em texto plano.
7. **Catálogo Centralizado de Modelos Ativos ([lib/config/gemini-models.ts](../lib/config/gemini-models.ts))**:
   - Fonte única para geração de texto (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-flash-latest`), embeddings (`gemini-embedding-001`, `gemini-embedding-2`), TTS (`gemini-3.8-flash-tts`), Ping (`gemini-3.5-flash-lite` primeiro) e **geração de capas editoriais Nano Banana** (`GEMINI_IMAGE_MODELS = ["gemini-nano-banana-2.1", "gemini-3.1-flash-lite-image"]`, `PRIMARY_IMAGE_MODEL`).
   - Parâmetros de amostragem legados (`temperature`, `topP`, `topK`), depreciados pela API oficial na família Gemini 3.6+, foram removidos das chamadas em `sync-news.ts` e `hub-matcher.ts`.
8. **Isolamento Estrito de Chaves Paid Tier para Imagens (Nano Banana)**:
   - Os modelos Nano Banana não possuem Free Tier na API Gemini. Para evitar que chamadas de imagem gerem erros `403`/`429` nas chaves gratuitas de texto, o pool oferece `GeminiPool.fromImageKeysOrEnv(supabase)`, que carrega **exclusivamente** chaves de `GEMINI_IMAGE_API_KEY` / `GEMINI_IMAGE_API_KEYS` e/ou linhas ativas em `gemini_api_keys` marcadas com `supports_image_generation = true` (migration `20261223000001`).
   - Retorna `null` (sem lançar erro) quando nenhuma chave Paid Tier está disponível, degradando graciosamente para o banco curado de capas gamer.
   - Nas chamadas de imagem, `execute(..., { isolateAuthErrorsFromDb: true })` impede que uma recusa de billing/permissão marque uma chave compartilhada como `invalid` no Supabase para chamadas de texto.

---

## 4. Estrutura do Banco de Dados (Supabase - Fase 2)

A migration [supabase/migrations/20260926000001_gemini_api_keys.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260926000001_gemini_api_keys.sql) cria a tabela com DevSecOps Row Level Security:

```sql
CREATE TABLE IF NOT EXISTS public.gemini_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label TEXT NOT NULL,                                     -- Nome amigável da conta (ex: "Conta Google 01 - AI Studio")
    api_key TEXT NOT NULL,                                   -- Chave de API completa (AIzaSy...)
    is_active BOOLEAN NOT NULL DEFAULT true,                 -- Liga/desliga manual
    priority INTEGER NOT NULL DEFAULT 1,                     -- Ordem de prioridade (1 = maior)
    supports_image_generation BOOLEAN NOT NULL DEFAULT false,-- Paid Tier habilitada para Nano Banana (migration 20261223000001)
    status TEXT NOT NULL DEFAULT 'healthy' CHECK (
        status IN ('healthy', 'cooling_down', 'exhausted_daily', 'disabled', 'invalid')
    ),
    cooldown_until TIMESTAMPTZ,                              -- Término do cooldown
    daily_requests_count INTEGER NOT NULL DEFAULT 0,
    total_requests INTEGER NOT NULL DEFAULT 0,
    total_successes INTEGER NOT NULL DEFAULT 0,
    total_errors INTEGER NOT NULL DEFAULT 0,
    last_used_at TIMESTAMPTZ,
    last_error_message TEXT,
    last_error_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### 4.1 Blindagem de Segurança (DevSecOps / RLS)
- Row Level Security (RLS) estritamente ativado.
- Permissões de `anon` e `authenticated` foram totalmente revogadas.
- Acesso exclusivo concedido à role `service_role` (utilizada pelo GitHub Actions e APIs internas autenticadas do portal).

---

## 5. Painel Administrativo de Chaves (`/admin/chaves-ia` - Fase 3)

O painel visual administrativo fornece controle total sobre o pool de inteligência artificial sem necessidade de alterar arquivos de ambiente ou executar scripts SQL manuais.

### 5.1 Acesso e Autenticação
- **URL**: `/admin/chaves-ia`
- **Autenticação**: Protegido por sessão com cookie HttpOnly `admin_session` e validação com `ADMIN_SECRET_KEY`.
- Se o usuário não estiver autenticado, é apresentado o formulário de login integrado com proteção contra força bruta.

### 5.2 Indicadores e Métricas Executivas (KPIs)
O topo da página exibe cards estilizados com o padrão Cyberpunk/Gamer do portal:
- **Total de Chaves**: Quantidade total de chaves registradas (identificando quantas vêm do Supabase e quantas de variáveis de ambiente).
- **Chaves Saudáveis (Healthy)**: Indicador de prontidão para receber tráfego.
- **Em Cooldown**: Contagem de chaves com pausa temporária por limite de RPM (15 req/min) ou RPD (1.500 req/dia), exibindo contagem regressiva em segundos.
- **Taxa de Sucesso (%)**: Percentual consolidado de requisições concluídas com sucesso versus erros de quota.

### 5.3 Ações Administrativas na Interface
1. **Adicionar Nova Chave**:
   - Modal de cadastro com label amigável, chave de API (validada contra prefixos comuns e comprimento mínimo), prioridade (1 a 5) e checkbox opcional **"Habilitada para geração de capas com Nano Banana (Paid Tier)"** (`supports_image_generation`).
2. **Banner de Status & Toggle Nano Banana (Paid Tier)**:
   - Banner dedicado no topo informa se há chave Paid Tier ativa (Supabase DB ou `GEMINI_IMAGE_API_KEY`), e cada card de chave do banco exibe badge **"Imagens IA (Paid)"** com botão de alternância direta.
2. **Teste de Conectividade (Ping)**:
   - Botão de raio (*Zap*) que realiza uma chamada rápida com timeout de 8 segundos no Google AI Studio.
   - Retorna a **latência em milissegundos**, o **modelo utilizado** (`gemini-3.8-flash`) e confirma se a chave está válida e funcional.
3. **Reset de Cooldown (Individual ou Global)**:
   - Permite desbloquear imediatamente uma chave em cooldown ou todas as chaves de uma só vez ("Resetar Todos os Cooldowns").
4. **Ativação / Desativação Manual**:
   - Interruptor instantâneo para desativar temporariamente uma conta sem excluí-la do banco.
5. **Edição e Exclusão**:
   - Ajuste de prioridade e rótulo, ou remoção permanente da tabela com confirmação de segurança.

### 5.4 Endpoints da Rota `/api/admin/gemini-keys`

| Método | Ação / Parâmetros | Descrição |
| :--- | :--- | :--- |
| `GET` | — | Retorna lista de chaves com chaves mascaradas (`masked_key`), tempos restantes de cooldown e KPIs consolidados. |
| `POST` | `action: "ping"`, `id` ou `api_key` | Testa a conectividade no Google AI Studio, medindo latência e identificando modelo. |
| `POST` | `action: "reset_all"` | Reseta o cooldown de todas as chaves do pool de volta para `healthy`. |
| `POST` | `label`, `api_key`, `priority`, `supports_image_generation?` | Cadastra uma nova chave no Supabase com status inicial `healthy`. |
| `PATCH` | `id`, `action: "reset_cooldown"` | Desbloqueia manualmente uma chave específica em cooldown. |
| `PATCH` | `id`, `is_active`, `priority`, `label`, `supports_image_generation?` | Atualiza parâmetros operacionais da chave no banco. |
| `DELETE`| `id` | Remove a chave permanentemente do banco de dados. |

---

## 6. Como Configurar no GitHub Actions e Vercel

### 6.1 No GitHub Actions
1. No repositório GitHub, acesse: **Settings > Secrets and variables > Actions > Repository secrets**.
2. Defina `GEMINI_API_KEYS` (separadas por vírgula) como contingência caso o banco esteja indisponível:
   ```text
   AIzaSyA_ChaveConta1...,AIzaSyB_ChaveConta2...,AIzaSyC_ChaveConta3...
   ```
3. O workflow [.github/workflows/cron-sync-news.yml](file:///d:/IAProjects/AIGamePortal/.github/workflows/cron-sync-news.yml) já injeta automaticamente as variáveis e o Supabase client:
   ```yaml
   env:
     GEMINI_API_KEYS: ${{ secrets.GEMINI_API_KEYS }}
     GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
     SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
     SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
   ```

### 6.2 Na Vercel
1. No painel do projeto na Vercel, acesse: **Settings > Environment Variables**.
2. Adicione `GEMINI_API_KEYS` e `ADMIN_SECRET_KEY` para ambientes de Produção e Preview.

---

## 7. Telemetria e Validação Operacional

Durante a execução do pipeline ([scripts/sync-news.ts](file:///d:/IAProjects/AIGamePortal/scripts/sync-news.ts)), a origem e status de cada chave são exibidos no console e salvos no banco:

```text
📦 [GeminiPool] Carregadas 10 chave(s) ativa(s) do Supabase (tabela gemini_api_keys).

🤖 [GeminiPool] Inicializado com sucesso (10 chave(s) de API ativa(s)):
   - Conta Google 01 - Principal [Status: healthy] [Fonte: Supabase DB]
   - Conta Google 02 - Secundária [Status: healthy] [Fonte: Supabase DB]
   ...
🤖 Telemetria do Pool de Chaves Gemini:
   Total de chaves: 10 | Saudáveis: 10 | Em Cooldown: 0 | Esgotadas Diárias: 0
   - Conta Google 01 - Principal: 8 sucesso(s), 0 erro(s) [healthy]
   - Conta Google 02 - Secundária: 7 sucesso(s), 0 erro(s) [healthy]
💾 [GeminiPool] Telemetria de 10 chave(s) sincronizada com sucesso no Supabase.
```

### 7.1 Testes Automatizados (Vitest + Script Standalone)

Além dos testes unitários em [tests/gemini-pool.test.ts](file:///h:/IAProjects/AIGamePortal/tests/gemini-pool.test.ts) (`npm test`), o script [scripts/test-gemini-pool.ts](file:///h:/IAProjects/AIGamePortal/scripts/test-gemini-pool.ts) valida:
1. Mascaramento e segurança de chaves (`maskApiKey`).
2. Classificação de erros 429 de minuto (RPM) vs diários (RPD).
3. Diferenciação de erros de cota vs políticas de segurança (SAFETY).
4. Deduplicação e limpeza de chaves redundantes.
5. Failover imediato e quarentena de chaves em 429.
6. Auto-recuperação pós-expiração de cooldown.
7. Lançamento de `GeminiAllKeysExhaustedError`.
8. Carregamento direto de chaves ativas do Supabase (`fromSupabaseOrEnv`).
9. Preservação de IDs, métricas e prioridades do banco de dados.
10. Persistência de telemetria acumulada no Supabase (`persistTelemetryToSupabase`).
11. Fallback gracioso para variáveis de ambiente quando a tabela do banco está vazia.

Para rodar a suíte de testes:
```bash
node -r tsx scripts/test-gemini-pool.ts
```

---

## 8. Guia de Resolução de Problemas (Troubleshooting)

### 8.1 Modelos Gemini Descontinuados (`HTTP 404 NOT_FOUND`) ou Sobrecarga (`HTTP 503`)
- **Causa**: Modelos antigos (`gemini-2.0-flash`, `gemini-1.5-flash`, etc.) retornam `404` após descontinuação pelo Google AI Studio, e modelos recentes podem retornar `503 UNAVAILABLE` em picos de demanda.
- **Solução**: Os modelos agora são centralizados em [lib/config/gemini-models.ts](file:///h:/IAProjects/AIGamePortal/lib/config/gemini-models.ts) (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-flash-latest`, além de `gemini-embedding-001` e `gemini-embedding-2` para vetores) e consumidos por [scripts/sync-news.ts](file:///h:/IAProjects/AIGamePortal/scripts/sync-news.ts), [lib/services/hub-matcher.ts](file:///h:/IAProjects/AIGamePortal/lib/services/hub-matcher.ts) e [lib/data/gemini-keys-admin.ts](file:///h:/IAProjects/AIGamePortal/lib/data/gemini-keys-admin.ts), enquanto o [lib/services/gemini-pool.ts](file:///h:/IAProjects/AIGamePortal/lib/services/gemini-pool.ts) realiza retry automático com backoff curto em `503` antes de alternar de modelo.

### 8.2 Todas as Chaves Entraram em Cooldown Simultaneamente
- **Sintoma**: Erro `GeminiAllKeysExhaustedError: Todas as 10 chave(s) do pool do Gemini estão temporariamente indisponíveis`.
- **Ação Rápida**: Acesse `/admin/chaves-ia` e clique em **Resetar Todos os Cooldowns** ou aguarde 65 segundos caso tenha sido um pico de RPM. Se forem chaves com cota diária esgotada (RPD), o painel indicará claramente `exhausted_daily` com o reset programado para 00:00 UTC.

### 8.3 Chave Adicionada via Painel Não Aparece no Script Local
- **Causa**: O script local `sync:news` precisa de `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_URL` no `.env.local` para consultar o banco de dados.
- **Solução**: Certifique-se de que o `.env.local` contém as credenciais de serviço válidas. Caso contrário, o script recorrerá ao fallback de variáveis de ambiente (`GEMINI_API_KEYS`).

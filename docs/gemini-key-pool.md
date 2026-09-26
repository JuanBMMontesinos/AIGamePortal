# Gemini API Key Pool: Arquitetura, Rotação e Failover de Cotas (Fases 1 e 2)

## 1. Visão Geral e Motivação

O portal **Made By AI Games** utiliza modelos da família Gemini para três etapas críticas da esteira editorial:
1. **Deduplicação Semântica**: Geração de embeddings vetoriais de 768 dimensões com `gemini-embedding-001` e `text-embedding-004`.
2. **Redação Jornalística e SEO**: Reescrita e estruturação de matérias com `gemini-3.6-flash`, `gemini-flash-latest` e `gemini-1.5-flash`.
3. **Clustering de Game Hubs**: Avaliação e sugestão de centrais temáticas de jogos com `gemini-2.5-flash` e `gemini-1.5-flash`.

No plano gratuito (*Free Tier*) do Google AI Studio, cada projeto/conta possui limites rigorosos:
- **15 RPM** (*Requests Per Minute*): Picos de tráfego ou processamento em lote rápido resultam em erro `HTTP 429 Too Many Requests`.
- **1.500 RPD** (*Requests Per Day*): Cota diária máxima por projeto no plano gratuito.

Quando o sistema utilizava uma chave única estática (`GEMINI_API_KEY`), o esgotamento dessa cota causava o erro `GEMINI_QUOTA_EXCEEDED` e abortava a ingestão das notícias pendentes.

Com o **Gemini API Key Pool (`lib/services/gemini-pool.ts`)**, o portal passa a suportar **múltiplas contas/chaves gerenciadas tanto pelo Supabase quanto por variáveis de ambiente**, distribuindo a carga de forma equilibrada via Round-Robin e aplicando **failover automático instantâneo** quando qualquer cota é atingida.

---

## 2. Diagrama de Funcionamento e Resiliência

```mermaid
flowchart TD
    Init[Inicialização do Pipeline] --> SourceCheck{Supabase Disponível?}
    SourceCheck -->|Sim| LoadDB[fromSupabaseOrEnv: Busca chaves ativas em gemini_api_keys]
    SourceCheck -->|Não ou Tabela Vazia| LoadENV[fromEnv: Fallback para GEMINI_API_KEYS / GEMINI_API_KEY]
    LoadDB --> PoolReady[Pool Inicializado com Estado e Prioridades]
    LoadENV --> PoolReady

    PoolReady --> Req[Requisição: Redação, Embedding ou Game Hub]
    Req --> Manager[GeminiPool: executeWithRetry]
    Manager --> Refresh[Atualiza status de chaves expiradas em cooldown]
    Refresh --> Select[Seleciona próxima chave saudável via Round-Robin]
    Select --> Call[Dispara chamada na API Google GenAI]
    
    Call -->|Sucesso 200 OK| OK[Incrementa totalSuccesses e retorna resultado]
    Call -->|Erro de Quota 429| QuotaCheck{Tipo de Erro 429?}
    
    QuotaCheck -->|RPM: Limite por Minuto| CooldownRPM[Cooldown curto: 65s]
    QuotaCheck -->|RPD: Cota Diária 1500| CooldownRPD[Cooldown longo: até 00:00 UTC]
    
    CooldownRPM --> SyncRealtime[Atualiza status da chave no Supabase em tempo real]
    CooldownRPD --> SyncRealtime
    SyncRealtime --> Switch[Isola chave e seleciona próxima chave disponível do pool]
    Switch --> Call
    
    OK --> EndJob[Fim da Rodada do Pipeline]
    EndJob --> Persist[persistTelemetryToSupabase: Grava estatísticas consolidadas no DB]
```

---

## 3. Principais Recursos Implementados

1. **Gestão Híbrida Inteligente (Supabase + ENV Fallback)**:
   - O pool tenta carregar as chaves ativas cadastradas no Supabase (`gemini_api_keys`).
   - Se a tabela estiver vazia ou o banco indisponível, faz fallback automático para `GEMINI_API_KEYS` ou `GEMINI_API_KEY`.
2. **Round-Robin Ativo**: Em vez de esgotar a primeira chave até quebrar, as requisições alternam circularmente entre todas as chaves sadias. Isso reduz drasticamente a chance de qualquer chave atingir o limite de 15 RPM.
3. **Diferenciação Inteligente de Cotas**:
   - **Limite de Minuto (RPM)**: Chave suspensa por 65 segundos e reativada automaticamente na mesma rodada.
   - **Limite Diário (RPD)**: Chave suspensa até o próximo reset de cota do Google AI Studio (00:00 UTC).
4. **Failover Imediato sem Perda de Matéria**: Se a requisição de redação falhar por cota, o gerenciador repete a chamada na próxima chave **sem descartar o artigo**.
5. **Sincronização em Tempo Real**:
   - Quando uma chave atinge cota 429, seu status no Supabase é atualizado de forma assíncrona não-bloqueante.
   - Ao final da sincronização, `persistTelemetryToSupabase` grava o histórico completo de sucessos e erros acumulados.
6. **Mascaramento Seguro de Chaves (`maskApiKey`)**:
   - Chaves nunca são expostas integralmente no terminal ou nos logs (`AIzaSyDu...1AAA`).

---

## 4. Estrutura do Banco de Dados (Supabase - Fase 2)

A migration [supabase/migrations/20260926000001_gemini_api_keys.sql](file:///d:/IAProjects/AIGamePortal/supabase/migrations/20260926000001_gemini_api_keys.sql) cria a tabela com DevSecOps Row Level Security:

```sql
CREATE TABLE IF NOT EXISTS public.gemini_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label TEXT NOT NULL,                                     -- Nome amigável da conta
    api_key TEXT NOT NULL,                                   -- Chave de API completa (AIzaSy...)
    is_active BOOLEAN NOT NULL DEFAULT true,                 -- Liga/desliga manual
    priority INTEGER NOT NULL DEFAULT 1,                     -- Ordem de prioridade (1 = maior)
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
- RLS habilitado.
- Permissões de `anon` e `authenticated` foram totalmente revogadas.
- Acesso exclusivo concedido à role `service_role` (utilizada pelo GitHub Actions e APIs do portal).

### 4.2 Cadastrando Novas Chaves via SQL (Supabase SQL Editor)
Para adicionar novas contas diretamente no Supabase:

```sql
INSERT INTO public.gemini_api_keys (label, api_key, priority, is_active)
VALUES
    ('Conta Google 01 - Principal', 'AIzaSyA_ChaveRealConta1...', 1, true),
    ('Conta Google 02 - Backup Dev', 'AIzaSyB_ChaveRealConta2...', 2, true),
    ('Conta Google 03 - Pessoal', 'AIzaSyC_ChaveRealConta3...', 3, true)
ON CONFLICT DO NOTHING;
```

---

## 5. Como Configurar no GitHub Actions e Vercel

### 5.1 No GitHub Actions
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

### 5.2 Na Vercel
1. No painel do projeto na Vercel, acesse: **Settings > Environment Variables**.
2. Adicione `GEMINI_API_KEYS` para ambientes de Produção e Preview.

---

## 6. Telemetria e Validação

Durante a execução do pipeline ([scripts/sync-news.ts](file:///d:/IAProjects/AIGamePortal/scripts/sync-news.ts)), a origem e status de cada chave são exibidos no console e salvos no banco:

```text
📦 [GeminiPool] Carregadas 3 chave(s) ativa(s) do Supabase (tabela gemini_api_keys).

🤖 [GeminiPool] Inicializado com sucesso (3 chave(s) de API ativa(s)):
   - Conta Google 01 - Principal [Status: healthy] [Fonte: Supabase DB]
   - Conta Google 02 - Backup Dev [Status: healthy] [Fonte: Supabase DB]
   - Conta Google 03 - Pessoal [Status: healthy] [Fonte: Supabase DB]
...
🤖 Telemetria do Pool de Chaves Gemini:
   Total de chaves: 3 | Saudáveis: 3 | Em Cooldown: 0 | Esgotadas Diárias: 0
   - Conta Google 01 - Principal: 15 sucesso(s), 0 erro(s) [healthy]
   - Conta Google 02 - Backup Dev: 14 sucesso(s), 0 erro(s) [healthy]
   - Conta Google 03 - Pessoal: 14 sucesso(s), 0 erro(s) [healthy]
💾 [GeminiPool] Telemetria de 3 chave(s) sincronizada com sucesso no Supabase.
```

### 6.1 Testes Automatizados (29 Testes Unitários e de Integração)

O script [scripts/test-gemini-pool.ts](file:///d:/IAProjects/AIGamePortal/scripts/test-gemini-pool.ts) valida:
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

## 7. Próxima Etapa: Painel Administrativo (Fase 3)

Com a tabela `gemini_api_keys` estruturada e o pool conectado ao Supabase, a **Fase 3** criará o painel visual no Admin (`/admin/chaves-ia` ou integrado em `/admin/logs`):
- Interface para adicionar e revogar chaves sem precisar de SQL.
- Badges visuais em tempo real: 🟢 Saudável, 🟡 Cooldown, 🔴 Esgotada, ⚪ Desativada.
- Botão "Testar Chave (Ping)" para testar a conectividade no Google AI Studio.
- Botão "Resetar Cooldown" para desbloqueio manual imediato.

-- =============================================================================
-- BIZCONTROLLER 360 — SUPABASE SCHEMA MOBILE (SYNC OPERACIONAL)
-- =============================================================================
--
-- PROPÓSITO (v1.1.2 — sync mobile activo)
-- ---------------------------------------------------------------------
-- Este ficheiro define a base de dados na nuvem para sincronizar dados
-- operacionais criados no telemóvel (IndexedDB offline) quando o utilizador
-- liga internet. Implementado em js/supabase-sync.js
--
-- O que ENTRA neste schema (sync automático mobile → nuvem):
--   • Dados da empresa (perfil, contactos, imagem — não licença)
--   • Categorias, produtos, stock
--   • Funcionários da loja (vendedores / gestores locais da empresa)
--   • Vendas, itens de venda, movimentações de stock
--   • Reservas, caixas, lançamentos financeiros
--   • Metadados de sync (dispositivo, fila, mapeamento de IDs offline)
--
-- O que NÃO ENTRA (continua em public.licenses — SUPABASE_SCHEMA.sql):
--   • Autenticação do gestor titular (login_email, login_password)
--   • Controlo de licença (status, device_id, validação, plano, expiração)
--   • Super admin / portal de administração ElvaTech
--
-- ISOLAMENTO MULTI-TENANT:
--   Todos os registos operacionais ligam-se a license_key (FK → licenses).
--   Cada dispositivo mobile identifica-se com device_id (já usado na licença).
--
-- COMPATIBILIDADE FUTURA COM DESKTOP OFFLINE:
--   Campos local_id (INTEGER) espelham IDs SQLite do Electron/desktop.
--   Campos client_offline_id (TEXT) espelham IDs "offline_*" do IndexedDB.
--   cloud_id (UUID) é a chave canónica na nuvem para merge entre dispositivos.
--
-- ORDEM DE APLICAÇÃO NO SUPABASE:
--   1. SUPABASE_SCHEMA.sql        (tabela licenses — já existente)
--   2. SUPABASE_SCHEMA_MOBILE.sql (este ficheiro)
--
-- =============================================================================

-- Extensão UUID (já disponível no Supabase por defeito)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Schema dedicado para não misturar com licenciamento
CREATE SCHEMA IF NOT EXISTS mobile_sync;

-- =============================================================================
-- 1. DISPOSITIVOS E SESSÃO DE SYNC
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.devices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  device_id           TEXT NOT NULL,
  device_label        TEXT,
  app_version         TEXT,
  platform            TEXT,                    -- android | ios | pwa
  last_sync_at        TIMESTAMPTZ,
  last_push_at        TIMESTAMPTZ,             -- último upload mobile → nuvem
  last_pull_at        TIMESTAMPTZ,             -- último download nuvem → mobile
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, device_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_devices_license
  ON mobile_sync.devices(license_key);

-- Mapeamento ID offline/local ↔ UUID na nuvem (essencial para merge)
CREATE TABLE IF NOT EXISTS mobile_sync.id_map (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  entity_type         TEXT NOT NULL,             -- produto | funcionario | venda | ...
  client_offline_id   TEXT,                      -- ex: offline_1700000001
  local_id            BIGINT,                    -- ID SQLite desktop (futuro)
  cloud_id            UUID NOT NULL,             -- UUID na tabela mobile_sync.*
  device_id           TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, entity_type, client_offline_id),
  UNIQUE (license_key, entity_type, local_id),
  UNIQUE (license_key, entity_type, cloud_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_id_map_license_type
  ON mobile_sync.id_map(license_key, entity_type);

-- Log de operações sincronizadas (auditoria / debug)
CREATE TABLE IF NOT EXISTS mobile_sync.sync_log (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  device_id           TEXT,
  direction           TEXT NOT NULL CHECK (direction IN ('push', 'pull')),
  entity_type         TEXT NOT NULL,
  entity_cloud_id     UUID,
  operation           TEXT NOT NULL CHECK (operation IN ('insert', 'update', 'delete')),
  payload_hash        TEXT,
  status              TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'error', 'conflict')),
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mobile_sync_log_license_created
  ON mobile_sync.sync_log(license_key, created_at DESC);

-- Estado global de sync por licença
CREATE TABLE IF NOT EXISTS mobile_sync.sync_state (
  license_key         TEXT PRIMARY KEY REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  last_full_push_at   TIMESTAMPTZ,
  last_full_pull_at   TIMESTAMPTZ,
  schema_version      INTEGER NOT NULL DEFAULT 1,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 2. EMPRESA (perfil operacional — NÃO é autenticação de licença)
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.empresas (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL UNIQUE REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  local_id            BIGINT,
  nome                TEXT NOT NULL,
  cnpj                TEXT,
  endereco            TEXT,
  telefone            TEXT,
  email               TEXT,
  background_image    TEXT,
  bi                  TEXT,
  empresario_nome     TEXT,
  ativo               BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 3. CATEGORIAS
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.categorias (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  local_id            BIGINT,
  client_offline_id   TEXT,
  nome                TEXT NOT NULL,
  ativo               BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_categorias_license
  ON mobile_sync.categorias(license_key);

-- =============================================================================
-- 4. PRODUTOS
-- Alinhado com IndexedDB (offline-db.js) + SQLite desktop (electron/server.js)
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.produtos (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  categoria_id        UUID REFERENCES mobile_sync.categorias(id) ON DELETE SET NULL,
  local_id            BIGINT,
  client_offline_id   TEXT,
  nome                TEXT NOT NULL,
  tipo_produto        TEXT DEFAULT 'Unidade',
  unidade_medida      TEXT DEFAULT 'Unidade',
  qtd_por_caixa       INTEGER DEFAULT 1,
  preco_venda         NUMERIC(14,2) NOT NULL DEFAULT 0,
  preco_custo         NUMERIC(14,2) NOT NULL DEFAULT 0,
  preco_compra_caixa  NUMERIC(14,2) DEFAULT 0,
  preco_venda_caixa   NUMERIC(14,2) DEFAULT 0,
  stock               NUMERIC(14,3) NOT NULL DEFAULT 0,
  stock_minimo        NUMERIC(14,3) NOT NULL DEFAULT 10,
  tamanho             TEXT,
  marca               TEXT,
  descricao           TEXT,
  codigo_barras       TEXT,
  lote                TEXT,
  data_fabricacao     DATE,
  data_validade       DATE,
  ativo               BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_produtos_license
  ON mobile_sync.produtos(license_key);
CREATE INDEX IF NOT EXISTS idx_mobile_produtos_categoria
  ON mobile_sync.produtos(categoria_id);

-- =============================================================================
-- 5. FUNCIONÁRIOS (operacionais da empresa)
-- EXCLUI: credenciais do gestor titular em public.licenses (login_email/senha)
-- INCLUI: vendedores e gestores criados na app pelo gestor da loja
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.funcionarios (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  local_id            BIGINT,
  client_offline_id   TEXT,
  nome                TEXT NOT NULL,
  email               TEXT NOT NULL,
  role                TEXT NOT NULL DEFAULT 'vendedor'
                        CHECK (role IN ('vendedor', 'gestor')),
  -- Hash bcrypt apenas para login do funcionário na app (NÃO é licença Supabase)
  senha_hash          TEXT,
  permissoes          JSONB NOT NULL DEFAULT '[]'::jsonb,
  ativo               BOOLEAN NOT NULL DEFAULT TRUE,
  is_license_owner    BOOLEAN NOT NULL DEFAULT FALSE,  -- TRUE = espelho read-only do gestor licença
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, email),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id),
  -- Impede duplicar o email do gestor titular da licença como funcionário sync
  CONSTRAINT funcionarios_not_license_login CHECK (
    is_license_owner = FALSE
    OR (is_license_owner = TRUE AND role = 'gestor')
  )
);

CREATE INDEX IF NOT EXISTS idx_mobile_funcionarios_license
  ON mobile_sync.funcionarios(license_key);
CREATE INDEX IF NOT EXISTS idx_mobile_funcionarios_email
  ON mobile_sync.funcionarios(license_key, email);

-- =============================================================================
-- 6. VENDAS E ITENS
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.vendas (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  funcionario_id      UUID REFERENCES mobile_sync.funcionarios(id) ON DELETE SET NULL,
  caixa_id            UUID,                              -- FK adicionada após caixas
  local_id            BIGINT,
  client_offline_id   TEXT,
  total               NUMERIC(14,2) NOT NULL DEFAULT 0,
  lucro               NUMERIC(14,2) DEFAULT 0,
  status              TEXT DEFAULT 'concluida',
  metodo_pagamento    TEXT DEFAULT 'dinheiro',
  status_pagamento    TEXT DEFAULT 'pago',
  cliente_nome        TEXT DEFAULT 'Cliente balcão',
  cliente_contacto    TEXT,
  valor_recebido      NUMERIC(14,2) DEFAULT 0,
  troco               NUMERIC(14,2) DEFAULT 0,
  produtos_json       JSONB,                             -- snapshot usado no mobile (legado)
  deleted_at          TIMESTAMPTZ,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_vendas_license_data
  ON mobile_sync.vendas(license_key, criado_em DESC);

CREATE TABLE IF NOT EXISTS mobile_sync.itens_venda (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  venda_id            UUID NOT NULL REFERENCES mobile_sync.vendas(id) ON DELETE CASCADE,
  produto_id          UUID REFERENCES mobile_sync.produtos(id) ON DELETE SET NULL,
  local_id            BIGINT,
  client_offline_id   TEXT,
  produto_nome        TEXT,
  quantidade          NUMERIC(14,3) NOT NULL DEFAULT 0,
  preco_unitario      NUMERIC(14,2) NOT NULL DEFAULT 0,
  custo_unitario      NUMERIC(14,2) DEFAULT 0,
  total               NUMERIC(14,2) NOT NULL DEFAULT 0,
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mobile_itens_venda_venda
  ON mobile_sync.itens_venda(venda_id);

-- =============================================================================
-- 7. MOVIMENTAÇÕES DE STOCK
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.movimentacoes_stock (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  produto_id          UUID REFERENCES mobile_sync.produtos(id) ON DELETE SET NULL,
  funcionario_id      UUID REFERENCES mobile_sync.funcionarios(id) ON DELETE SET NULL,
  local_id            BIGINT,
  client_offline_id   TEXT,
  tipo                TEXT NOT NULL CHECK (tipo IN ('entrada', 'saida', 'venda', 'ajuste')),
  quantidade          NUMERIC(14,3) NOT NULL DEFAULT 0,
  preco_unitario      NUMERIC(14,2),
  total               NUMERIC(14,2),
  descricao           TEXT,
  deleted_at          TIMESTAMPTZ,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_movimentos_license
  ON mobile_sync.movimentacoes_stock(license_key, criado_em DESC);

-- =============================================================================
-- 8. RESERVAS
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.reservas (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  funcionario_id      UUID REFERENCES mobile_sync.funcionarios(id) ON DELETE SET NULL,
  produto_id          UUID REFERENCES mobile_sync.produtos(id) ON DELETE SET NULL,
  local_id            BIGINT,
  client_offline_id   TEXT,
  quantidade          NUMERIC(14,3) NOT NULL DEFAULT 0,
  titular             TEXT,
  bi                  TEXT,
  status              TEXT NOT NULL DEFAULT 'Activa'
                        CHECK (status IN ('Activa', 'Levantada', 'Cancelada')),
  deleted_at          TIMESTAMPTZ,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em       TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_reservas_license
  ON mobile_sync.reservas(license_key, status);

-- =============================================================================
-- 9. CAIXAS (PDV)
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.caixas (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  abertura_funcionario_id   UUID REFERENCES mobile_sync.funcionarios(id) ON DELETE SET NULL,
  fechamento_funcionario_id UUID REFERENCES mobile_sync.funcionarios(id) ON DELETE SET NULL,
  local_id            BIGINT,
  client_offline_id   TEXT,
  valor_inicial       NUMERIC(14,2) NOT NULL DEFAULT 0,
  valor_fechamento    NUMERIC(14,2) DEFAULT 0,
  valor_esperado      NUMERIC(14,2) DEFAULT 0,
  diferenca           NUMERIC(14,2) DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'aberto'
                        CHECK (status IN ('aberto', 'fechado')),
  observacoes         TEXT,
  aberto_em           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fechado_em          TIMESTAMPTZ,
  deleted_at          TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_caixas_license
  ON mobile_sync.caixas(license_key, aberto_em DESC);

-- FK tardia vendas → caixas
ALTER TABLE mobile_sync.vendas
  DROP CONSTRAINT IF EXISTS vendas_caixa_id_fkey;
ALTER TABLE mobile_sync.vendas
  ADD CONSTRAINT vendas_caixa_id_fkey
  FOREIGN KEY (caixa_id) REFERENCES mobile_sync.caixas(id) ON DELETE SET NULL;

-- =============================================================================
-- 10. FINANCEIRO (transacoes_financeiras)
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.financeiro (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  funcionario_id      UUID REFERENCES mobile_sync.funcionarios(id) ON DELETE SET NULL,
  local_id            BIGINT,
  client_offline_id   TEXT,
  tipo                TEXT NOT NULL CHECK (tipo IN ('entrada', 'saida')),
  categoria           TEXT NOT NULL,
  valor               NUMERIC(14,2) NOT NULL DEFAULT 0,
  metodo_pagamento    TEXT,
  entidade_nome       TEXT,
  observacao          TEXT,
  data                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_financeiro_license
  ON mobile_sync.financeiro(license_key, data DESC);

-- =============================================================================
-- 11. FILA DE SYNC (espelho server-side da sync_queue do IndexedDB)
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.sync_queue (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES public.licenses(license_key) ON DELETE CASCADE,
  device_id           TEXT NOT NULL,
  method              TEXT NOT NULL CHECK (method IN ('GET', 'POST', 'PUT', 'DELETE')),
  endpoint            TEXT NOT NULL,
  payload             JSONB NOT NULL DEFAULT '{}'::jsonb,
  description         TEXT,
  client_offline_id   TEXT,
  entity_type         TEXT,
  status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'syncing', 'done', 'error', 'conflict')),
  attempts            INTEGER NOT NULL DEFAULT 0,
  last_error          TEXT,
  timestamp           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mobile_sync_queue_pending
  ON mobile_sync.sync_queue(license_key, status, timestamp)
  WHERE status IN ('pending', 'error');

-- =============================================================================
-- 12. TRIGGERS updated_at
-- =============================================================================

CREATE OR REPLACE FUNCTION mobile_sync.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'devices', 'id_map', 'empresas', 'categorias', 'produtos', 'funcionarios',
    'vendas', 'itens_venda', 'movimentacoes_stock', 'reservas', 'caixas',
    'financeiro'
  ]
  LOOP
    EXECUTE format('
      DROP TRIGGER IF EXISTS trg_touch_%1$s ON mobile_sync.%1$s;
      CREATE TRIGGER trg_touch_%1$s
      BEFORE UPDATE ON mobile_sync.%1$s
      FOR EACH ROW EXECUTE FUNCTION mobile_sync.touch_updated_at();
    ', t);
  END LOOP;
END $$;

-- =============================================================================
-- 13. ROW LEVEL SECURITY (RLS) — esboço para implementação futura
-- =============================================================================
-- Política sugerida: cada dispositivo autenticado com license_key + device_id
-- só acede a linhas da sua licença. O gestor titular NÃO autentica aqui;
-- usa public.licenses. A API mobile-sync validará JWT derivado da licença ativa.

ALTER TABLE mobile_sync.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.funcionarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.vendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.itens_venda ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.movimentacoes_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.reservas ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.caixas ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.financeiro ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.sync_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.id_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.sync_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.sync_state ENABLE ROW LEVEL SECURITY;

-- Placeholder: substituir por políticas reais quando a API mobile-sync existir
-- Exemplo (service role apenas na fase 1):
-- CREATE POLICY "service_role_all" ON mobile_sync.produtos FOR ALL TO service_role USING (true);

-- =============================================================================
-- 14. MAPEAMENTO IndexedDB → tabelas mobile_sync (referência para dev futuro)
-- =============================================================================
--
-- IndexedDB store          →  Tabela Supabase
-- -----------------------     ---------------------------
-- produtos                 →  mobile_sync.produtos
-- categorias               →  mobile_sync.categorias
-- vendas                   →  mobile_sync.vendas (+ itens_venda)
-- movimentacoes            →  mobile_sync.movimentacoes_stock
-- reservas                 →  mobile_sync.reservas
-- usuarios (vendedor/gestor)→ mobile_sync.funcionarios  (NÃO licenses)
-- empresa                  →  mobile_sync.empresas
-- caixas                   →  mobile_sync.caixas
-- financeiro               →  mobile_sync.financeiro
-- sync_queue               →  mobile_sync.sync_queue
-- meta                     →  mobile_sync.sync_state
--
-- FLUXO SYNC FUTURO (resumo):
--   1. Mobile offline grava em IndexedDB
--   2. Com internet: POST /mobile-sync/push { license_key, device_id, changes[] }
--   3. API grava em mobile_sync.* + id_map
--   4. GET /mobile-sync/pull?since=... devolve alterações para merge no telemóvel
--   5. Desktop offline (futuro) usa mesmas tabelas via local_id
--
-- =============================================================================

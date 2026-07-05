-- =============================================================================
-- BIZCONTROLLER 360 — SUPABASE SCHEMA MOBILE (SYNC OPERACIONAL)
-- VERSÃO STANDALONE - Sem dependência de public.licenses
-- =============================================================================

-- Extensão UUID (já disponível no Supabase por defeito)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Schema dedicado para não misturar com licenciamento
CREATE SCHEMA IF NOT EXISTS mobile_sync;

-- =============================================================================
-- TABELA DE LICENÇAS LOCAL (simplificada para sync mobile)
-- =============================================================================
CREATE TABLE IF NOT EXISTS mobile_sync.licenses (
  license_key         TEXT PRIMARY KEY,
  company_name        TEXT NOT NULL,
  owner_name          TEXT,
  login_email         TEXT UNIQUE,
  login_password     TEXT,
  device_id           TEXT,
  status              TEXT DEFAULT 'active' CHECK (status IN ('active', 'blocked', 'expired')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 1. DISPOSITIVOS E SESSÃO DE SYNC
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.devices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
  device_id           TEXT NOT NULL,
  device_label        TEXT,
  app_version         TEXT,
  platform            TEXT,
  last_sync_at        TIMESTAMPTZ,
  last_push_at        TIMESTAMPTZ,
  last_pull_at        TIMESTAMPTZ,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, device_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_devices_license
  ON mobile_sync.devices(license_key);

-- Mapeamento ID offline/local ↔ UUID na nuvem
CREATE TABLE IF NOT EXISTS mobile_sync.id_map (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
  entity_type         TEXT NOT NULL,
  client_offline_id   TEXT,
  local_id            BIGINT,
  cloud_id            UUID NOT NULL,
  device_id           TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, entity_type, client_offline_id),
  UNIQUE (license_key, entity_type, local_id),
  UNIQUE (license_key, entity_type, cloud_id)
);

CREATE INDEX IF NOT EXISTS idx_mobile_id_map_license_type
  ON mobile_sync.id_map(license_key, entity_type);

-- Log de operações sincronizadas
CREATE TABLE IF NOT EXISTS mobile_sync.sync_log (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
  license_key         TEXT PRIMARY KEY REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
  last_full_push_at   TIMESTAMPTZ,
  last_full_pull_at   TIMESTAMPTZ,
  schema_version      INTEGER NOT NULL DEFAULT 1,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 2. EMPRESA
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.empresas (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.produtos (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
-- 5. FUNCIONÁRIOS
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.funcionarios (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
  local_id            BIGINT,
  client_offline_id   TEXT,
  nome                TEXT NOT NULL,
  email               TEXT NOT NULL,
  role                TEXT NOT NULL DEFAULT 'vendedor'
                        CHECK (role IN ('vendedor', 'gestor')),
  senha_hash          TEXT,
  permissoes          JSONB NOT NULL DEFAULT '[]'::jsonb,
  ativo               BOOLEAN NOT NULL DEFAULT TRUE,
  is_license_owner    BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (license_key, email),
  UNIQUE (license_key, local_id),
  UNIQUE (license_key, client_offline_id)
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
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
  funcionario_id      UUID REFERENCES mobile_sync.funcionarios(id) ON DELETE SET NULL,
  caixa_id            UUID,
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
  produtos_json       JSONB,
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
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
-- 9. CAIXAS
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.caixas (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
-- 10. FINANCEIRO
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.financeiro (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
-- 11. FILA DE SYNC
-- =============================================================================

CREATE TABLE IF NOT EXISTS mobile_sync.sync_queue (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_key         TEXT NOT NULL REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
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
    'licenses', 'devices', 'id_map', 'empresas', 'categorias', 'produtos', 'funcionarios',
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
-- 13. ROW LEVEL SECURITY (RLS)
-- =============================================================================

ALTER TABLE mobile_sync.licenses ENABLE ROW LEVEL SECURITY;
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

-- Políticas básicas para acesso anon (ajustar conforme necessário)
-- DROP POLICY IF EXISTS antes de CREATE para evitar erro de duplicação
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.licenses;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.empresas;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.categorias;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.produtos;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.funcionarios;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.vendas;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.itens_venda;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.movimentacoes_stock;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.reservas;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.caixas;
DROP POLICY IF EXISTS "Allow anon read" ON mobile_sync.financeiro;

CREATE POLICY "Allow anon read" ON mobile_sync.licenses FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.empresas FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.categorias FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.produtos FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.funcionarios FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.vendas FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.itens_venda FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.movimentacoes_stock FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.reservas FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.caixas FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon read" ON mobile_sync.financeiro FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.licenses;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.empresas;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.categorias;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.produtos;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.funcionarios;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.vendas;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.itens_venda;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.movimentacoes_stock;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.reservas;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.caixas;
DROP POLICY IF EXISTS "Allow anon insert" ON mobile_sync.financeiro;

CREATE POLICY "Allow anon insert" ON mobile_sync.licenses FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.empresas FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.categorias FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.produtos FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.funcionarios FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.vendas FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.itens_venda FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.movimentacoes_stock FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.reservas FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.caixas FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon insert" ON mobile_sync.financeiro FOR INSERT TO anon WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.licenses;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.empresas;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.categorias;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.produtos;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.funcionarios;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.vendas;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.itens_venda;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.movimentacoes_stock;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.reservas;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.caixas;
DROP POLICY IF EXISTS "Allow anon update" ON mobile_sync.financeiro;

CREATE POLICY "Allow anon update" ON mobile_sync.licenses FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.empresas FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.categorias FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.produtos FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.funcionarios FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.vendas FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.itens_venda FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.movimentacoes_stock FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.reservas FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.caixas FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon update" ON mobile_sync.financeiro FOR UPDATE TO anon USING (true) WITH CHECK (true);

-- =============================================================================

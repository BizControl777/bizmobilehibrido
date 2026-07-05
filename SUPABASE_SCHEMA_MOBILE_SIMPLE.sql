-- =============================================================================
-- BIZCONTROLLER 360 — SUPABASE SCHEMA MOBILE (VERSÃO SIMPLIFICADA)
-- Execute em partes se tiver erro no Supabase Dashboard
-- =============================================================================

-- Parte 1: Schema e tabelas básicas
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE SCHEMA IF NOT EXISTS mobile_sync;

-- Tabela de licenças local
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

-- Dispositivos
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

-- ID Map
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

-- Sync Log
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

-- Sync State
CREATE TABLE IF NOT EXISTS mobile_sync.sync_state (
  license_key         TEXT PRIMARY KEY REFERENCES mobile_sync.licenses(license_key) ON DELETE CASCADE,
  last_full_push_at   TIMESTAMPTZ,
  last_full_pull_at   TIMESTAMPTZ,
  schema_version      INTEGER NOT NULL DEFAULT 1,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Empresas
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

-- Categorias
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

-- Produtos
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

-- Funcionarios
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

-- Vendas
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

-- Caixas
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

-- Financeiro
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

-- =============================================================================
-- Habilitar RLS (sem políticas por enquanto - faremos depois)
-- =============================================================================
ALTER TABLE mobile_sync.licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.funcionarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.vendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.caixas ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.financeiro ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.id_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.sync_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_sync.sync_state ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- Políticas simples para permitir acesso
-- =============================================================================
DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.licenses;
CREATE POLICY "Enable all access" ON mobile_sync.licenses FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.devices;
CREATE POLICY "Enable all access" ON mobile_sync.devices FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.empresas;
CREATE POLICY "Enable all access" ON mobile_sync.empresas FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.categorias;
CREATE POLICY "Enable all access" ON mobile_sync.categorias FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.produtos;
CREATE POLICY "Enable all access" ON mobile_sync.produtos FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.funcionarios;
CREATE POLICY "Enable all access" ON mobile_sync.funcionarios FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.vendas;
CREATE POLICY "Enable all access" ON mobile_sync.vendas FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.caixas;
CREATE POLICY "Enable all access" ON mobile_sync.caixas FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.financeiro;
CREATE POLICY "Enable all access" ON mobile_sync.financeiro FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.id_map;
CREATE POLICY "Enable all access" ON mobile_sync.id_map FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.sync_log;
CREATE POLICY "Enable all access" ON mobile_sync.sync_log FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Enable all access" ON mobile_sync.sync_state;
CREATE POLICY "Enable all access" ON mobile_sync.sync_state FOR ALL USING (true) WITH CHECK (true);

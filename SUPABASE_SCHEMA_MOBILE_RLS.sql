-- =============================================================================
-- BIZCONTROLLER 360 — RLS + REALTIME para SUPABASE_SCHEMA_MOBILE
-- =============================================================================
-- Aplicar APÓS SUPABASE_SCHEMA.sql e SUPABASE_SCHEMA_MOBILE.sql
-- no projecto: https://chraknilhnoknuevukng.supabase.co
-- =============================================================================

-- ── Políticas RLS para acesso anon (app mobile) ─────────────────────────────
-- O cliente filtra sempre por license_key nas queries.
-- Fase 1: acesso permissivo para anon (chave pública no cliente).

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'devices', 'id_map', 'sync_log', 'sync_state',
    'empresas', 'categorias', 'produtos', 'funcionarios',
    'vendas', 'itens_venda', 'movimentacoes_stock', 'reservas',
    'caixas', 'financeiro', 'sync_queue'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "anon_all_%1$s" ON mobile_sync.%1$s;', t);
    EXECUTE format('
      CREATE POLICY "anon_all_%1$s" ON mobile_sync.%1$s
      FOR ALL TO anon USING (true) WITH CHECK (true);
    ', t);
  END LOOP;
END $$;

-- Licenças (public) — leitura e update para login/heartbeat mobile
DROP POLICY IF EXISTS "anon_select_licenses" ON public.licenses;
CREATE POLICY "anon_select_licenses" ON public.licenses
  FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "anon_update_licenses" ON public.licenses;
CREATE POLICY "anon_update_licenses" ON public.licenses
  FOR UPDATE TO anon USING (true) WITH CHECK (true);

-- ── Realtime: activar replicação nas tabelas operacionais ────────────────────
-- Dashboard → Database → Replication → supabase_realtime (ou via SQL):

ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.empresas;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.categorias;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.produtos;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.funcionarios;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.vendas;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.movimentacoes_stock;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.reservas;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.caixas;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.financeiro;

-- ── Expor schema mobile_sync via PostgREST ───────────────────────────────────
-- Dashboard → Settings → API → Exposed schemas: public, mobile_sync

-- =============================================================================
-- NOTAS DE CONFIGURAÇÃO
-- =============================================================================
-- 1. Copiar a chave anon em Settings → API
-- 2. Na app mobile: localStorage.setItem('biz_supabase_anon_key', 'SUA_CHAVE')
-- 3. Garantir que public.licenses tem registos com login_email e login_password
-- =============================================================================

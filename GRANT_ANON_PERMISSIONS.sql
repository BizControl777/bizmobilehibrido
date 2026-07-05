-- Conceder permissões anon para tabelas no schema public
-- Execute no SQL Editor do projeto chraknilhnoknuevukng

-- Habilitar RLS nas tabelas (se ainda não estiver)
ALTER TABLE public.licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funcionarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caixas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.id_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_state ENABLE ROW LEVEL SECURITY;

-- Remover políticas antigas se existirem
DROP POLICY IF EXISTS "Enable all access" ON public.licenses;
DROP POLICY IF EXISTS "Enable all access" ON public.devices;
DROP POLICY IF EXISTS "Enable all access" ON public.empresas;
DROP POLICY IF EXISTS "Enable all access" ON public.categorias;
DROP POLICY IF EXISTS "Enable all access" ON public.produtos;
DROP POLICY IF EXISTS "Enable all access" ON public.funcionarios;
DROP POLICY IF EXISTS "Enable all access" ON public.vendas;
DROP POLICY IF EXISTS "Enable all access" ON public.caixas;
DROP POLICY IF EXISTS "Enable all access" ON public.financeiro;
DROP POLICY IF EXISTS "Enable all access" ON public.id_map;
DROP POLICY IF EXISTS "Enable all access" ON public.sync_log;
DROP POLICY IF EXISTS "Enable all access" ON public.sync_state;

-- Criar políticas para permitir acesso anon
CREATE POLICY "Enable all access" ON public.licenses FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.devices FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.empresas FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.categorias FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.produtos FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.funcionarios FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.vendas FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.caixas FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.financeiro FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.id_map FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.sync_log FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Enable all access" ON public.sync_state FOR ALL USING (true) WITH CHECK (true);

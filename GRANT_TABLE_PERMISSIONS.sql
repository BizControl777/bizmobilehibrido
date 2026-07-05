-- Conceder permissões diretas ao role anon
-- Execute no SQL Editor do projeto chraknilhnoknuevukng

-- Conceder USAGE no schema public
GRANT USAGE ON SCHEMA public TO anon;

-- Conceder permissões em todas as tabelas
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon;

-- Conceder permissões em sequências (para IDs auto-increment)
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon;

-- Conceder permissões específicas para cada tabela
GRANT SELECT, INSERT, UPDATE, DELETE ON public.licenses TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.devices TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.empresas TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categorias TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.produtos TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.funcionarios TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendas TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.caixas TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financeiro TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.id_map TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_log TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_state TO anon;

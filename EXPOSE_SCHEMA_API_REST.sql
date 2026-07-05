-- Solução: Mover tabelas para schema public (já exposto na API REST)
-- Execute no SQL Editor do projeto chraknilhnoknuevukng

-- Mover tabelas do mobile_sync para public
ALTER TABLE mobile_sync.licenses SET SCHEMA public;
ALTER TABLE mobile_sync.devices SET SCHEMA public;
ALTER TABLE mobile_sync.id_map SET SCHEMA public;
ALTER TABLE mobile_sync.sync_log SET SCHEMA public;
ALTER TABLE mobile_sync.sync_state SET SCHEMA public;
ALTER TABLE mobile_sync.empresas SET SCHEMA public;
ALTER TABLE mobile_sync.categorias SET SCHEMA public;
ALTER TABLE mobile_sync.produtos SET SCHEMA public;
ALTER TABLE mobile_sync.funcionarios SET SCHEMA public;
ALTER TABLE mobile_sync.vendas SET SCHEMA public;
ALTER TABLE mobile_sync.caixas SET SCHEMA public;
ALTER TABLE mobile_sync.financeiro SET SCHEMA public;

-- Verificar tabelas no schema public
SELECT table_schema, table_name 
FROM information_schema.tables 
WHERE table_schema = 'public'
ORDER BY table_name;

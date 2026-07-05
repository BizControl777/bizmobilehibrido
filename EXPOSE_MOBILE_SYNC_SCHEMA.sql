-- Expor schema mobile_sync na API REST do Supabase
-- Execute este comando no SQL Editor do projeto chraknilhnoknuevukng

-- Adicionar cada tabela individualmente (wildcard não é suportado)
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.devices;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.produtos;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.funcionarios;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.categorias;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.empresas;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.vendas;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.caixas;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.financeiro;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.licenses;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.id_map;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.sync_log;
ALTER PUBLICATION supabase_realtime ADD TABLE mobile_sync.sync_state;

# PROMPT - Implementação Desktop BizController 360

## Contexto
Foi implementada sincronização completa bidirecional com Supabase na versão mobile. A conexão com o banco de licenças (SUPABASE_SCHEMA) já está implementada no desktop. Agora precisa implementar a sincronização com o banco mobile e ajustar algumas funcionalidades.

## Tarefas Principais

### 1. Implementar Sincronização Supabase Mobile no Desktop

**Arquivos já criados no mobile (copiar/adaptar para desktop):**
- `js/supabase-config.js` - Configuração Supabase mobile
- `js/supabase-sync.js` - Lógica de sincronização completa

**Configuração Supabase Mobile:**
- URL: `https://chraknilhnoknuevukng.supabase.co`
- Chave anon: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNocmFrbmlsaG5va251ZXZ1a25nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMxMDU3NTUsImV4cCI6MjA5ODY4MTc1NX0.DJVxu3Ja2wM5M9TiDnJcyQHw2WTyItuicCVLqt-8e64`

**Integração no desktop:**
1. Copiar `js/supabase-config.js` e `js/supabase-sync.js` para a pasta do desktop
2. Integrar autenticação Supabase mobile no fluxo de login do desktop (similar ao que foi feito em `js/app.js` do mobile)
3. Após login bem-sucedido, executar `onLoginSync()` para sincronização completa com o banco mobile
4. Iniciar `startRealtimeSync()` para receber atualizações automáticas
5. Integrar `notifySupabasePush()` em todas as operações de dados (produtos, vendas, etc.)

**Schema Supabase Mobile:**
- Executar `SUPABASE_SCHEMA_MOBILE_STANDALONE.sql` no projeto Supabase mobile
- Schema: `mobile_sync`
- Tabela de licenças: `mobile_sync.licenses` (simplificada, independente do banco principal de licenças)

### 2. Implementar Fechamento de Caixa pelo Gestor

**Requisito:**
- Apenas usuários com role "gestor" podem fechar caixa
- Vendedores podem abrir caixa, mas não fechar
- Validar permissão antes de permitir fechamento

**Implementação:**
1. No formulário de fechamento de caixa, verificar `STATE.role === 'gestor'`
2. Se usuário for vendedor, mostrar mensagem: "Apenas gestores podem fechar caixa"
3. Se for gestor, permitir fechamento normal

### 3. Remover Obrigatoriedade de Lote e Validade em Produtos

**Situação atual:**
- Desktop: Lote e validade são obrigatórios ao cadastrar produtos
- Mobile: Não são obrigatórios

**Alteração necessária:**
1. No formulário de cadastro de produtos do desktop
2. Remover validação que torna lote e validade obrigatórios
3. Tornar campos opcionais (como no mobile)
4. Permitir cadastro de produto sem lote/validade

### 4. Adicionar Menu "Ajuda e Sobre Elvatech"

**Requisito:**
- Menu deve aparecer após "Definições"
- Deve ter as mesmas informações que existem no mobile

**Conteúdo do menu (do mobile):**
- Informações sobre a empresa Elvatech
- Versão da aplicação
- Links de suporte
- Informações de contato

**Implementação:**
1. Adicionar item de menu "Ajuda e Sobre" após "Definições"
2. Criar página/modal com informações da Elvatech
3. Incluir versão da aplicação
4. Incluir informações de contato e suporte

## Arquivos Principais para Modificar

**Desktop:**
- `electron/server.js` - Backend e autenticação
- `js/app.js` - Login e integração Supabase
- `js/data.js` - Operações de dados
- Páginas de gestão (produtos, caixas, etc.)
- Menu lateral (adicionar "Ajuda e Sobre")

**Mobile (referência):**
- `js/supabase-config.js`
- `js/supabase-sync.js`
- `js/app.js` (integração login)
- `js/web-api-bridge.js` (notifySupabasePush)

## Fluxo de Sincronização

1. **Login:**
   - Usuário faz login → app tenta Supabase primeiro
   - Se sucesso, sincroniza dados completos
   - Inicia realtime sync

2. **Push (Local → Nuvem):**
   - Quando usuário altera dados localmente
   - Alteração é enviada imediatamente para Supabase
   - Usa `schedulePush()` e `flushPushQueue()`

3. **Pull (Nuvem → Local):**
   - Após login, busca todos os dados do Supabase
   - Usa `pullAllChanges()` e `onLoginSync()`

4. **Realtime:**
   - App escuta mudanças no Supabase
   - Quando outro dispositivo altera dados, app recebe e atualiza
   - Usa `startRealtimeSync()`

## Prioridades

1. **Alta:** Implementar sincronização Supabase no desktop
2. **Alta:** Remover obrigatoriedade de lote/validade em produtos
3. **Média:** Implementar fechamento de caixa apenas por gestor
4. **Média:** Adicionar menu "Ajuda e Sobre Elvatech"

## Notas Importantes

- A sincronização deve funcionar offline-first (SQLite local + Supabase na nuvem)
- O schema Supabase mobile é independente do banco de licenças principal
- Multi-dispositivo: mesma license_key em dispositivos diferentes compartilha dados
- Testar sincronização entre desktop e mobile após implementação

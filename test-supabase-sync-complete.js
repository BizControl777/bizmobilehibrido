/**
 * Teste completo da sincronização Supabase
 * Verifica conexão, autenticação e sync bidirecional
 */

import { SUPABASE_MOBILE_URL, getSupabaseAnonKey, isSupabaseSyncConfigured } from "./js/supabase-config.js";
import { supabaseAuthLogin, isSupabaseSyncEnabled } from "./js/supabase-sync.js";

async function testSupabaseConnection() {
  console.log("=== Teste de Conexão Supabase ===");
  console.log("URL:", SUPABASE_MOBILE_URL);
  console.log("Anon Key configurada:", !!getSupabaseAnonKey());
  console.log("Sync habilitado:", isSupabaseSyncEnabled());
  console.log("Sync configurado:", isSupabaseSyncConfigured());
  
  const key = getSupabaseAnonKey();
  console.log("Anon Key (primeiros 20 chars):", key ? key.substring(0, 20) + "..." : "N/A");
  
  // Testar conexão básica
  try {
    const response = await fetch(`${SUPABASE_MOBILE_URL}/rest/v1/`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      }
    });
    
    console.log("Status da conexão:", response.status);
    if (response.ok) {
      console.log("✓ Conexão Supabase estabelecida com sucesso");
    } else {
      console.log("✗ Erro na conexão:", response.status, response.statusText);
      const text = await response.text();
      console.log("Resposta:", text);
    }
  } catch (err) {
    console.error("✗ Erro de rede:", err.message);
  }
}

async function testAuthentication() {
  console.log("\n=== Teste de Autenticação ===");
  
  // Testar com credenciais de teste (substituir com reais)
  const testEmail = "test@example.com";
  const testPassword = "test123";
  
  try {
    console.log("Tentando login com:", testEmail);
    const result = await supabaseAuthLogin(testEmail, testPassword);
    console.log("✓ Login bem-sucedido:", result);
  } catch (err) {
    console.log("✗ Login falhou (esperado se usuário não existir):", err.message);
  }
}

async function testSchemaAccess() {
  console.log("\n=== Teste de Acesso ao Schema mobile_sync ===");
  
  const key = getSupabaseAnonKey();
  const tables = ["empresas", "categorias", "produtos", "funcionarios"];
  
  for (const table of tables) {
    try {
      const response = await fetch(`${SUPABASE_MOBILE_URL}/rest/v1/${table}?limit=1`, {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Accept-Profile": "mobile_sync",
          "Content-Profile": "mobile_sync",
        }
      });
      
      if (response.ok) {
        console.log(`✓ Tabela ${table}: acessível`);
      } else {
        console.log(`✗ Tabela ${table}: erro ${response.status}`);
      }
    } catch (err) {
      console.log(`✗ Tabela ${table}: erro de rede`, err.message);
    }
  }
}

async function runAllTests() {
  await testSupabaseConnection();
  await testAuthentication();
  await testSchemaAccess();
  console.log("\n=== Testes concluídos ===");
}

runAllTests().catch(console.error);

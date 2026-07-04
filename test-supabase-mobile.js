/**
 * Teste de conexão ao Supabase Mobile (sync operacional)
 * Uso: SUPABASE_MOBILE_ANON_KEY=sua_chave node test-supabase-mobile.js
 */
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const SUPABASE_MOBILE_URL = process.env.SUPABASE_MOBILE_URL || "https://chraknilhnoknuevukng.supabase.co";
const SUPABASE_MOBILE_ANON_KEY = process.env.SUPABASE_MOBILE_ANON_KEY || "";

console.log("--- Teste Supabase Mobile ---");
console.log("URL:", SUPABASE_MOBILE_URL);
console.log("Chave anon:", SUPABASE_MOBILE_ANON_KEY ? "Configurada" : "AUSENTE");

if (!SUPABASE_MOBILE_ANON_KEY) {
  console.error("\nDefina SUPABASE_MOBILE_ANON_KEY no .env ou como variável de ambiente.");
  console.error("Obter em: Supabase Dashboard → Settings → API → anon public");
  process.exit(1);
}

const supabase = createClient(SUPABASE_MOBILE_URL, SUPABASE_MOBILE_ANON_KEY);

async function run() {
  // 1. Licenças (public)
  const { data: licenses, error: licErr } = await supabase.from("licenses").select("license_key, login_email, status").limit(3);
  if (licErr) {
    console.error("✗ Erro ao ler licenses:", licErr.message);
  } else {
    console.log(`✓ licenses: ${licenses?.length ?? 0} registos`);
  }

  // 2. Schema mobile_sync — produtos
  const { data: produtos, error: prodErr } = await supabase
    .schema("mobile_sync")
    .from("produtos")
    .select("id, nome, license_key")
    .limit(3);

  if (prodErr) {
    console.error("✗ Erro ao ler mobile_sync.produtos:", prodErr.message);
    if (prodErr.message.includes("permission denied") || prodErr.message.includes("schema")) {
      console.log("Dica: Execute SUPABASE_SCHEMA_MOBILE.sql e SUPABASE_SCHEMA_MOBILE_RLS.sql");
      console.log("Dica: Exponha o schema mobile_sync em Settings → API → Exposed schemas");
    }
  } else {
    console.log(`✓ mobile_sync.produtos: ${produtos?.length ?? 0} registos`);
  }

  // 3. Devices
  const { error: devErr } = await supabase.schema("mobile_sync").from("devices").select("id").limit(1);
  if (devErr) {
    console.error("✗ Erro ao ler mobile_sync.devices:", devErr.message);
  } else {
    console.log("✓ mobile_sync.devices acessível");
  }

  console.log("\n--- Teste concluído ---");
}

run().catch((err) => {
  console.error("Erro:", err.message);
  process.exit(1);
});

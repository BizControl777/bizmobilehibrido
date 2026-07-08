/**
 * Configuração do Supabase Mobile (sync operacional)
 * Banco separado do licenciamento principal — schema mobile_sync
 */

export const SUPABASE_MOBILE_URL = "https://chraknilhnoknuevuknuevukng.supabase.co";
export const MOBILE_SYNC_SCHEMA = "public";

/**
 * Chave anon pública do projeto mobile.
 * Obter em: Supabase Dashboard → Settings → API → anon public
 * Pode ser sobreescrita em runtime:
 *   localStorage.setItem('biz_supabase_anon_key', 'sua_chave')
 */
const DEFAULT_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNocmFrbmlsaG5va251ZXZ1a25nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMxMDU3NTUsImV4cCI6MjA5ODY4MTc1NX0.DJVxu3Ja2wM5M9TiDnJcyQHw2WTyItuicCVLqt-8e64";

export function getSupabaseAnonKey() {
  try {
    const fromStorage = localStorage.getItem("biz_supabase_anon_key");
    if (fromStorage) return fromStorage;
    const meta = document.querySelector('meta[name="supabase-anon-key"]');
    if (meta?.content && meta.content !== "SUA_CHAVE_ANON_AQUI") return meta.content.trim();
    return DEFAULT_ANON_KEY;
  } catch (_) {
    return DEFAULT_ANON_KEY;
  }
}

export function isSupabaseSyncConfigured() {
  const key = getSupabaseAnonKey();
  return !!(SUPABASE_MOBILE_URL && key && key !== "YOUR_ANON_KEY_HERE");
}

/** Activa sync directo mobile ↔ Supabase (v1.1.2) */
export const ENABLE_SUPABASE_SYNC = true;

export function getMobileDeviceId() {
  try {
    let id = localStorage.getItem("biz_device_id");
    if (!id) {
      id = `mobile_${crypto.randomUUID()}`;
      localStorage.setItem("biz_device_id", id);
    }
    return id;
  } catch (_) {
    return `mobile_${Date.now()}`;
  }
}

export function getLicenseKey() {
  try {
    return localStorage.getItem("biz_license_key") || "";
  } catch (_) {
    return "";
  }
}

export function setLicenseKey(key) {
  try {
    if (key) localStorage.setItem("biz_license_key", key);
  } catch (_) {
    /* ignore */
  }
}

export function getPlatform() {
  if (typeof window.Capacitor !== "undefined") return "android";
  if (location.protocol === "capacitor:" || location.protocol === "ionic:") return "android";
  return "pwa";
}

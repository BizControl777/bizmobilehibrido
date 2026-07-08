/**
 * BizController 360 — Web API Bridge
 * Bridge HTTP para browser/mobile (online + offline aware)
 * 
 * Quando não está no Electron, este módulo substitui o electron-bridge.js
 * Deteta automaticamente: online → fetch para servidor | offline → IndexedDB
 */

import {
  initOfflineDB,
  getProdutosOffline,
  getCategoriasOffline,
  getVendasOffline,
  getMovimentosOffline,
  getReservasOffline,
  getUsuariosOffline,
  getEmpresaOffline,
  getFinanceiroOffline,
  addVendaOffline,
  addMovimentoOffline,
  addReservaOffline,
  updateReservaStatusOffline,
  addFinanceiroOffline,
  getCaixaAtualOffline,
  getHistoricoCaixasOffline,
  abrirCaixaOffline,
  reabrirCaixaOffline,
  fecharCaixaOffline,
  addToSyncQueue,
  processSyncQueue,
  fullSync,
  getDashboardStatsOffline,
  getSyncStatus,
  getMeta,
  setMeta,
  saveProdutos,
  saveCategorias,
  saveVendas,
  saveMovimentos,
  saveReservas,
  saveUsuarios,
  upsertUsuarioOffline,
  saveEmpresa,
  saveFinanceiro,
  updateProdutoOffline,
  upsertProdutoOffline,
  patchUsuarioOffline,
  isOfflineId,
} from "./offline-db.js";

import {
  isSupabaseSyncEnabled,
  supabaseAuthLogin,
  onLoginSync,
  startRealtimeSync,
  stopRealtimeSync,
  schedulePush,
  flushPushQueue,
  fullSupabaseSync,
  getSupabaseSyncStatus,
} from "./supabase-sync.js";

import { setLicenseKey, getLicenseKey } from "./supabase-config.js";

// =============================================
// CONFIGURAÇÃO
// =============================================

// URL do servidor remoto — configurar antes do deploy
// Em desenvolvimento (browser): usa localhost:3000
// Em produção mobile Capacitor: usar a URL pública do backend Node/Electron
// Este servidor consulta o Supabase e sincroniza dados locais.
const DEFAULT_REMOTE_SERVER_URL = "https://bizcontrol360.onrender.com";

/**
 * v1.1.2: sync operacional via Supabase mobile_sync (directo).
 * O servidor Render continua a servir licença legacy quando Supabase sync está off.
 */
export const ENABLE_OPERATIONAL_SERVER_SYNC = false;

function getServerURL() {
  // Verificar se há URL configurada manualmente (ex: no localStorage por settings)
  const saved = localStorage.getItem("biz_server_url");
  if (saved && saved.trim()) return saved.trim().replace(/\/$/, "");

  const isCapacitorApp = typeof window.Capacitor !== "undefined" || location.protocol === "capacitor:" || location.protocol === "ionic:";
  const isBrowserLocalhost = location.hostname === "localhost" || location.hostname === "127.0.0.1";

  // Em browser local (desenvolvimento), usar localhost:3000
  if (!isCapacitorApp && isBrowserLocalhost) {
    return "http://localhost:3000";
  }

  // Em app Capacitor instalado, usar o backend remoto por defeito
  if (isCapacitorApp) {
    console.warn("[WebBridge] Capacitor app detectada. Usando URL remota padrão para backend.");
    return DEFAULT_REMOTE_SERVER_URL;
  }

  // PWA hospedada: servidor na mesma origem
  return window.location.origin;
}

// =============================================
// ESTADO GLOBAL
// =============================================

let _initialized = false;
let _serverURL = "";
let _syncInProgress = false;
let _initPromise = null;
let _sessionId = 0;
let _abortController = new AbortController();

/** Invalida pedidos em curso (chamar ao sair ou antes de novo login). */
export function invalidateApiSession() {
  _sessionId += 1;
  _syncInProgress = false;
  stopRealtimeSync();
  try {
    _abortController.abort();
  } catch (_) {
    /* ignore */
  }
  _abortController = new AbortController();
}

// =============================================
// INICIALIZAÇÃO
// =============================================

export function initWebApiBridge() {
  if (_initialized) return Promise.resolve();
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    _serverURL = getServerURL();
    console.log("[WebBridge] URL do servidor:", _serverURL);

    await initOfflineDB();
    _initialized = true;

    window.addEventListener("online", onCameOnline);
    window.addEventListener("offline", onWentOffline);

    // Restaurar sync Supabase se sessão activa
    if (isSupabaseSyncEnabled() && getLicenseKey() && localStorage.getItem("biz_user") && navigator.onLine) {
      const token = localStorage.getItem("auth_token") || "";
      if (!token.startsWith("offline_")) {
        setTimeout(async () => {
          await startRealtimeSync(handleRemoteSyncChange);
          await triggerSync();
        }, 1500);
      }
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event) => {
        if (event.data?.type === "PROCESS_SYNC_QUEUE") {
          triggerSync();
        }
      });
    }

    if (navigator.onLine) {
      setTimeout(() => triggerSync(), 2000);
    }

    console.log("[WebBridge] Inicializado. Online:", navigator.onLine);
  })();

  return _initPromise;
}

/** Garante IndexedDB + window.api prontos (usar antes de login/operações). */
export async function ensureWebApiReady() {
  await initWebApiBridge();
  if (!window.api) {
    window.api = createWebApi();
  }
  return window.api;
}

function onCameOnline() {
  console.log("[WebBridge] Conexão restaurada.");
  if (isSupabaseSyncEnabled() && getLicenseKey() && !isOfflineSession()) {
    showSyncBanner("sync");
    triggerSync();
    return;
  }
  if (!ENABLE_OPERATIONAL_SERVER_SYNC) {
    showSyncBanner("hidden");
    return;
  }
  showSyncBanner("sync");
  triggerSync();
}

function onWentOffline() {
  console.log("[WebBridge] Conexão perdida. Modo offline ativo.");
  showOfflineBanner();
}

// =============================================
// BANNER DE STATUS (visível ao utilizador)
// =============================================

function showOfflineBanner() {
  let banner = document.getElementById("biz-offline-banner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "biz-offline-banner";
    banner.style.cssText = `
      position:fixed; bottom:16px; left:50%; transform:translateX(-50%);
      background:#1e2d45; border:1px solid #ff6b35; color:#ff6b35;
      padding:10px 20px; border-radius:24px; font-size:13px; font-weight:600;
      z-index:99999; display:flex; align-items:center; gap:8px;
      box-shadow:0 4px 20px rgba(0,0,0,0.5); transition: all 0.3s;
      font-family:'DM Sans',sans-serif;
    `;
    document.body.appendChild(banner);
  }
  banner.innerHTML = `<i class="fa-solid fa-wifi" style="opacity:0.4"></i> Modo Offline — dados locais`;
  banner.style.display = "flex";
  banner.style.borderColor = "#ff6b35";
  banner.style.color = "#ff6b35";
}

function showSyncBanner(state = "sync") {
  let banner = document.getElementById("biz-offline-banner");
  if (!banner) return;
  if (state === "sync") {
    banner.innerHTML = `<i class="fa-solid fa-rotate" style="animation:spin 1s linear infinite"></i> A sincronizar...`;
    banner.style.borderColor = "#00d4aa";
    banner.style.color = "#00d4aa";
  } else if (state === "done") {
    banner.innerHTML = `<i class="fa-solid fa-check"></i> Dados sincronizados!`;
    banner.style.borderColor = "#00d4aa";
    banner.style.color = "#00d4aa";
    setTimeout(() => {
      if (banner) banner.style.display = "none";
    }, 3000);
  } else if (state === "hidden") {
    if (banner) banner.style.display = "none";
  }
}

// =============================================
// SINCRONIZAÇÃO
// =============================================

export async function triggerSync() {
  return triggerSyncInternal();
}

async function triggerSyncInternal() {
  if (_syncInProgress || !navigator.onLine) return;

  // v1.1.2: Supabase sync directo
  if (isSupabaseSyncEnabled() && getLicenseKey() && !isOfflineSession()) {
    const token = localStorage.getItem("auth_token");
    if (!token || !localStorage.getItem("biz_user")) return;

    const syncSession = _sessionId;
    _syncInProgress = true;
    try {
      await fullSupabaseSync();
      if (syncSession !== _sessionId) return;
      showSyncBanner("done");
      window.dispatchEvent(new CustomEvent("biz-supabase-sync", { detail: { source: "full" } }));
    } catch (err) {
      console.error("[WebBridge] Erro Supabase sync:", err);
    } finally {
      if (syncSession === _sessionId) _syncInProgress = false;
    }
    return;
  }

  if (!ENABLE_OPERATIONAL_SERVER_SYNC) {
    console.log("[WebBridge] Sync operacional desactivada. Dados locais preservados.");
    return;
  }

  const token = localStorage.getItem("auth_token");
  if (!token || String(token).startsWith("offline_") || !localStorage.getItem("biz_user")) {
    return;
  }

  const syncSession = _sessionId;
  _syncInProgress = true;

  try {
    // 1. Processar fila de operações pendentes
    const { synced, errors } = await processSyncQueue(_serverURL, token);
    if (syncSession !== _sessionId) return;
    if (synced > 0) {
      console.log(`[WebBridge] ${synced} operações sincronizadas.`);
    }

    // 2. Atualizar dados locais com dados do servidor
    await fullSync(_serverURL, token);
    if (syncSession !== _sessionId) return;

    showSyncBanner("done");
  } catch (err) {
    console.error("[WebBridge] Erro durante sync:", err);
  } finally {
    if (syncSession === _sessionId) {
      _syncInProgress = false;
    }
  }
}

export function getSyncStatusInfo() {
  return getSyncStatus();
}

// =============================================
// REQUEST HELPER
// =============================================

function isOfflineError(err) {
  if (!err) return !navigator.onLine;
  const msg = String(err.message || err).toLowerCase();
  return (
    msg === "offline" ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("err_internet_disconnected") ||
    msg.includes("err_connection") ||
    err.name === "TypeError" ||
    !navigator.onLine
  );
}

function isPublicEndpoint(endpoint) {
  return (
    /^\/auth\//.test(endpoint) ||
    endpoint === "/activate" ||
    endpoint === "/validate" ||
    endpoint === "/license/status"
  );
}

function isStaleRequestError(err) {
  return err?.name === "AbortError" || String(err?.message || "") === "STALE_REQUEST_IGNORED";
}

function isOfflineSession() {
  const token = localStorage.getItem("auth_token") || "";
  return !navigator.onLine || String(token).startsWith("offline_");
}

function useLocalOperationalData() {
  if (isSupabaseSyncEnabled() && getLicenseKey() && !isOfflineSession()) {
    return true; // CRUD local + push Supabase imediato
  }
  return !ENABLE_OPERATIONAL_SERVER_SYNC || isOfflineSession();
}

function notifySupabasePush(entityType, record, operation = "upsert") {
  if (isSupabaseSyncEnabled() && getLicenseKey() && navigator.onLine && !isOfflineSession()) {
    schedulePush(entityType, record, operation);
  }
}

async function handleRemoteSyncChange() {
  window.dispatchEvent(new CustomEvent("biz-supabase-sync", { detail: { source: "realtime" } }));
}

async function initSupabaseAfterLogin(licenseKey) {
  if (!isSupabaseSyncEnabled() || !licenseKey) return;
  try {
    await onLoginSync(licenseKey);
    await startRealtimeSync(handleRemoteSyncChange);
    console.log("[WebBridge] Supabase sync activo para licença:", licenseKey);
  } catch (err) {
    console.error("[WebBridge] Falha ao iniciar Supabase sync:", err.message);
  }
}

async function queueOperationalSync(method, endpoint, data, description = "") {
  if (!ENABLE_OPERATIONAL_SERVER_SYNC) return null;
  return addToSyncQueue(method, endpoint, data, description);
}

function getSessionUserName() {
  try {
    const user = JSON.parse(localStorage.getItem("biz_user") || "{}");
    return String(user.nome || user.email || "Operador").trim() || "Operador";
  } catch (_) {
    return "Operador";
  }
}

function getSessionEmpresaId() {
  try {
    const user = JSON.parse(localStorage.getItem("biz_user") || "{}");
    return user.empresa_id ?? null;
  } catch (_) {
    return null;
  }
}

function normalizeRecordId(id) {
  return isOfflineId(id) ? String(id) : Number(id);
}

async function request(method, endpoint, data = null) {
  if (!navigator.onLine) {
    throw new Error("OFFLINE");
  }

  const requestSession = _sessionId;
  const isPublic = isPublicEndpoint(endpoint);
  const token = isPublic ? null : localStorage.getItem("auth_token");
  const url = `${_serverURL}/api${endpoint}`;

  const fetchOptions = {
    method,
    signal: _abortController.signal,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data && method !== "GET" ? { body: JSON.stringify(data) } : {}),
  };

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch (err) {
    if (isStaleRequestError(err)) {
      throw new Error("STALE_REQUEST_IGNORED");
    }
    if (isOfflineError(err)) {
      throw new Error("OFFLINE");
    }
    throw err;
  }

  if (requestSession !== _sessionId) {
    throw new Error("STALE_REQUEST_IGNORED");
  }

  // Ler o corpo como texto uma única vez para evitar 'body stream already read'
  const rawText = await response.text().catch(() => "");
  let parsed = null;
  if (rawText && rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      // deixar parsed como null e continuar com rawText
      parsed = null;
    }
  }

  if (!response.ok) {
    const errData = parsed || {};
    const serverMsg = (errData && (errData.message || errData.error)) || rawText || `Erro ${response.status}`;

    if (response.status === 401) {
      if (isPublic) {
        throw new Error(serverMsg);
      }
      if (requestSession !== _sessionId) {
        throw new Error("STALE_REQUEST_IGNORED");
      }
      const hasActiveSession = !!(localStorage.getItem("auth_token") && localStorage.getItem("biz_user"));
      if (hasActiveSession) {
        invalidateApiSession();
        localStorage.removeItem("auth_token");
        localStorage.removeItem("biz_user");
        if (typeof window.logout === "function") window.logout();
        throw new Error("Sessão expirada. Por favor faça login novamente.");
      }
      throw new Error(serverMsg);
    }

    throw new Error(serverMsg);
  }

  // Se conseguimos parsear JSON, retornar o objeto, senão retornar o texto bruto
  if (parsed !== null) return parsed;
  return rawText;
}

async function loginOffline(email, password) {
  await ensureWebApiReady();
  const usuarios = await getUsuariosOffline();
  const emailKey = String(email || "").toLowerCase().trim();
  const user = usuarios.find(
    (u) =>
      String(u.email || "").toLowerCase().trim() === emailKey &&
      u._offline_password_hash === password
  );

  if (!user) {
    throw new Error(
      "Credenciais não encontradas localmente. Verifique email e senha ou peça ao gestor para recriar o acesso."
    );
  }

  const fakeToken = `offline_${btoa(
    JSON.stringify({ userId: user.id, role: user.role, empresaId: user.empresa_id })
  )}`;
  localStorage.setItem("auth_token", fakeToken);
  localStorage.setItem("biz_user", JSON.stringify(user));
  return user;
}

// =============================================
// MAPEAMENTO DE PRODUTO (igual ao electron-bridge)
// =============================================

function mapProdutoRow(row) {
  const preco = Number(row.preco_venda ?? row.preco ?? 0);
  const preco_custo = Number(row.preco_custo ?? row.custo ?? 0);
  const qtdCx = Math.max(1, Number(row.qtd_por_caixa) || 1);
  const id = isOfflineId(row.id) ? String(row.id) : Number(row.id);
  return {
    ...row,
    id,
    nome: String(row.nome || "").trim() || "Produto",
    preco,
    preco_custo,
    custo: preco_custo,
    stock: Math.max(0, Number(row.stock) || 0),
    stockMin: Number(row.stock_minimo ?? row.stockMin ?? 10),
    icon: row.icon || "<i class='fa-solid fa-box'></i>",
    categoria: row.categoria_nome || row.categoria || row.cat || "Outros",
    cat: row.categoria_nome || row.categoria || row.cat || "Outros",
    unidade_medida: row.unidade_medida || "Unidade",
    qtd_por_caixa: qtdCx,
    preco_compra_caixa: Number(row.preco_compra_caixa ?? preco_custo * qtdCx),
    preco_venda_caixa: Number(row.preco_venda_caixa ?? preco * qtdCx),
    tamanho: row.tamanho || "",
    marca: row.marca || "",
    descricao: row.descricao || "",
    codigo_barras: row.codigo_barras || "",
    lote: row.lote || "",
    data_fabricacao: row.data_fabricacao || "",
    data_validade: row.data_validade || "",
  };
}

async function upsertUsuarioList(records) {
  const current = await getUsuariosOffline();
  const byEmail = new Map(
    current
      .filter((user) => user?.email)
      .map((user) => [String(user.email).toLowerCase().trim(), user])
  );

  for (const record of records) {
    if (!record?.email) continue;
    const key = String(record.email).toLowerCase().trim();
    const existing = byEmail.get(key) || {};
    byEmail.set(key, { ...existing, ...record });
  }

  await saveUsuarios(Array.from(byEmail.values()));
}

async function removeUsuarioOfflineEntry(id) {
  const users = await getUsuariosOffline();
  const filtered = users.filter((user) => Number(user.id) !== Number(id) && String(user.id) !== String(id));
  await saveUsuarios(filtered);
}

async function resolveUsuarioServerId(id) {
  if (!isOfflineId(id)) return id;

  const users = await getUsuariosOffline();
  const offlineUser = users.find((user) => String(user.id) === String(id));
  if (!offlineUser?.email) return id;

  const emailKey = String(offlineUser.email).toLowerCase().trim();
  const serverUser = users.find(
    (user) =>
      String(user.email || "").toLowerCase().trim() === emailKey && !isOfflineId(user.id)
  );
  return serverUser?.id ?? id;
}

async function usuarioEmailExists(email, ignoreId = null) {
  const emailKey = String(email || "").toLowerCase().trim();
  if (!emailKey) return false;
  const users = await getUsuariosOffline();
  return users.some(
    (user) =>
      String(user.email || "").toLowerCase().trim() === emailKey &&
      String(user.id) !== String(ignoreId ?? "")
  );
}

async function loadProdutosMerged() {
  const rows = await getProdutosOffline();
  return rows.map(mapProdutoRow);
}

// =============================================
// API PÚBLICA (mesma interface do electron-bridge)
// =============================================

export function createWebApi() {
  return {

    // ===== AUTH =====
    async authLogin({ email, password }) {
      if (!navigator.onLine) {
        return loginOffline(email, password);
      }

      // v1.1.2: Login directo Supabase Mobile
      if (isSupabaseSyncEnabled()) {
        try {
          const { user, license } = await supabaseAuthLogin(email, password);
          const token = `supabase_${btoa(JSON.stringify({ email: user.email, licenseKey: license.license_key }))}`;
          localStorage.setItem("auth_token", token);
          localStorage.setItem("biz_user", JSON.stringify(user));
          setLicenseKey(license.license_key);

          await upsertUsuarioOffline({
            ...user,
            _offline_password_hash: password,
          });

          await initSupabaseAfterLogin(license.license_key);
          return user;
        } catch (supaErr) {
          if (supaErr?.message === "STALE_REQUEST_IGNORED") throw supaErr;
          console.warn("[WebBridge] Login Supabase falhou, tentando servidor remoto:", supaErr.message);
        }
      }

      try {
        const data = await request("POST", "/auth/login", { email, senha: password, isOnline: true });
        if (data.token) {
          localStorage.setItem("auth_token", data.token);
        }
        if (!data.user) throw new Error("Resposta de login inválida.");

        // Guardar credenciais para login offline futuro
        await upsertUsuarioOffline({
          ...data.user,
          _offline_password_hash: password,
        });
        localStorage.setItem("biz_user", JSON.stringify(data.user));

        // Se licença disponível no cache, activar sync Supabase
        const cached = localStorage.getItem("biz_license_cache");
        if (cached && isSupabaseSyncEnabled()) {
          try {
            const lic = JSON.parse(cached);
            if (lic.license_key) await initSupabaseAfterLogin(lic.license_key);
          } catch (_) {
            /* ignore */
          }
        }

        return data.user;
      } catch (err) {
        if (err?.message === "STALE_REQUEST_IGNORED") throw err;
        if (isOfflineError(err)) {
          console.warn("[WebBridge] Rede indisponível — tentando login offline.");
          return loginOffline(email, password);
        }
        // Vendedores/funcionários podem existir só localmente — tentar credenciais locais
        try {
          console.warn("[WebBridge] Login remoto falhou — tentando credenciais locais.");
          return await loginOffline(email, password);
        } catch {
          throw err;
        }
      }
    },

    // ===== PRODUTOS =====
    async getProdutos() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return loadProdutosMerged();
      }
      try {
        const rows = await request("GET", "/produtos");
        const mapped = Array.isArray(rows) ? rows.map(mapProdutoRow) : [];
        await saveProdutos(mapped);
        return loadProdutosMerged();
      } catch (err) {
        if (isOfflineError(err)) {
          console.log("[WebBridge] Offline — usando produtos do IndexedDB");
          return loadProdutosMerged();
        }
        throw err;
      }
    },

    async addProduto(produto) {
      await ensureWebApiReady();
      const tempId = `offline_${Date.now()}`;
      const offlineProduct = {
        ...produto,
        id: tempId,
        empresa_id: produto.empresa_id ?? getSessionEmpresaId(),
        _offline: true,
      };

      const saveOfflineProduct = async (notify = true) => {
        await upsertProdutoOffline(offlineProduct);
        if (notify && window.showNotificationWrapper) {
          window.showNotificationWrapper(
            "Produto guardado localmente. Será sincronizado quando houver internet.",
            "warning"
          );
        }
        return mapProdutoRow(offlineProduct);
      };

      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/produtos", produto, `Adicionar produto: ${produto.nome}`);
        const saved = await saveOfflineProduct(false);
        notifySupabasePush("produto", offlineProduct);
        return saved;
      }

      try {
        const result = await request("POST", "/produtos", produto);
        const saved = await upsertProdutoOffline({
          ...offlineProduct,
          ...result,
          id: result?.id ?? tempId,
          _offline: false,
        });
        return mapProdutoRow(saved);
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/produtos", produto, `Adicionar produto: ${produto.nome}`);
          return saveOfflineProduct(false);
        }
        throw err;
      }
    },

    async atualizarProduto(id, dados) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("PUT", `/produtos/${id}`, dados, `Atualizar produto ID ${id}`);
        const updated = await updateProdutoOffline(id, dados);
        const full = await getProdutosOffline();
        const record = full.find((p) => String(p.id) === String(id));
        if (record) notifySupabasePush("produto", { ...record, ...dados, id });
        return { ...dados, id };
      }
      try {
        const result = await request("PUT", `/produtos/${id}`, dados);
        await updateProdutoOffline(id, dados);
        return result;
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("PUT", `/produtos/${id}`, dados, `Atualizar produto ID ${id}`);
          await updateProdutoOffline(id, dados);
          return { ...dados, id };
        }
        throw err;
      }
    },

    async deleteProduto({ id }) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("DELETE", `/produtos/${id}`, {}, `Eliminar produto ID ${id}`);
        const produtos = await getProdutosOffline();
        const removed = produtos.find((p) => String(p.id) === String(id));
        await saveProdutos(produtos.filter((p) => String(p.id) !== String(id)));
        if (removed) notifySupabasePush("produto", removed, "delete");
        return { success: true, _offline: true };
      }
      try {
        const result = await request("DELETE", `/produtos/${id}`);
        const produtos = await getProdutosOffline();
        await saveProdutos(produtos.filter((p) => Number(p.id) !== Number(id)));
        return result;
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("DELETE", `/produtos/${id}`, {}, `Eliminar produto ID ${id}`);
          const produtos = await getProdutosOffline();
          await saveProdutos(produtos.filter((p) => String(p.id) !== String(id)));
          return { success: true, _offline: true };
        }
        throw err;
      }
    },

    // ===== CATEGORIAS =====
    async getCategorias() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getCategoriasOffline();
      }
      try {
        const rows = await request("GET", "/categorias");
        const list = Array.isArray(rows) ? rows : [];
        await saveCategorias(list);
        return list;
      } catch (err) {
        if (isOfflineError(err)) {
          return getCategoriasOffline();
        }
        throw err;
      }
    },

    async addCategoria({ nome }) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/categorias", { nome }, `Adicionar categoria: ${nome}`);
        const newCat = { id: `offline_${Date.now()}`, nome, _offline: true };
        const cats = await getCategoriasOffline();
        await saveCategorias([...cats, newCat]);
        notifySupabasePush("categoria", newCat);
        return newCat;
      }
      try {
        const result = await request("POST", "/categorias", { nome });
        const cats = await getCategoriasOffline();
        await saveCategorias([...cats, result]);
        return result;
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/categorias", { nome }, `Adicionar categoria: ${nome}`);
          const newCat = { id: `offline_${Date.now()}`, nome, _offline: true };
          const cats = await getCategoriasOffline();
          await saveCategorias([...cats, newCat]);
          return newCat;
        }
        throw err;
      }
    },

    // ===== VENDAS =====
    async getVendas() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getVendasOffline();
      }
      try {
        const rows = await request("GET", "/vendas");
        const list = Array.isArray(rows) ? rows : [];
        await saveVendas(list);
        return list;
      } catch (err) {
        if (isOfflineError(err)) {
          return getVendasOffline();
        }
        throw err;
      }
    },

    async registarVenda(venda) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        const offlineVenda = await addVendaOffline(venda);
        notifySupabasePush("venda", offlineVenda);
        if (window.showNotificationWrapper) {
          window.showNotificationWrapper("Venda registada localmente.", "success");
        }
        return offlineVenda;
      }
      try {
        const result = await request("POST", "/vendas", venda);
        return result;
      } catch (err) {
        if (isOfflineError(err)) {
          console.log("[WebBridge] Venda offline — guardando localmente");
          await queueOperationalSync("POST", "/vendas", venda, `Venda offline — Total: ${venda.total}`);
          const offlineVenda = await addVendaOffline(venda);
          if (window.showNotificationWrapper) {
            window.showNotificationWrapper("Venda guardada offline. Será sincronizada com o servidor quando houver internet.", "warning");
          }
          return offlineVenda;
        }
        throw err;
      }
    },

    async atualizarPagamentoVenda(id, dados) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("PUT", `/vendas/${id}/pagamento`, dados, `Atualizar pagamento venda ${id}`);
        return { success: true, _offline: true };
      }
      try {
        return await request("PUT", `/vendas/${id}/pagamento`, dados);
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("PUT", `/vendas/${id}/pagamento`, dados, `Atualizar pagamento venda ${id}`);
          return { success: true, _offline: true };
        }
        throw err;
      }
    },

    // ===== MOVIMENTAÇÕES =====
    async getMovimentos() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getMovimentosOffline();
      }
      try {
        const rows = await request("GET", "/movimentacoes");
        const list = Array.isArray(rows) ? rows : [];
        await saveMovimentos(list);
        return list;
      } catch (err) {
        if (isOfflineError(err)) {
          return getMovimentosOffline();
        }
        throw err;
      }
    },

    async addMovimento(movimento) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/movimentacoes", movimento, "Movimento de stock offline");
        const saved = await addMovimentoOffline(movimento);
        notifySupabasePush("movimento", saved);
        return saved;
      }
      try {
        const result = await request("POST", "/movimentacoes", movimento);
        if (result?.stock != null && movimento.produto_id != null) {
          await updateProdutoOffline(movimento.produto_id, { stock: result.stock });
        }
        return result;
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/movimentacoes", movimento, `Movimento de stock offline`);
          return addMovimentoOffline(movimento);
        }
        throw err;
      }
    },

    // ===== RESERVAS =====
    async getReservas() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getReservasOffline();
      }
      try {
        const rows = await request("GET", "/reservas");
        const list = Array.isArray(rows) ? rows : [];
        await saveReservas(list);
        return list;
      } catch (err) {
        if (isOfflineError(err)) {
          return getReservasOffline();
        }
        throw err;
      }
    },

    async addReserva(dados) {
      await ensureWebApiReady();
      const payload = {
        ...dados,
        status: "Activa",
        usuario_nome: getSessionUserName(),
        usuario_id: (() => {
          try {
            return JSON.parse(localStorage.getItem("biz_user") || "{}").id ?? null;
          } catch {
            return null;
          }
        })(),
      };
      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/reservas", payload, "Reserva offline");
        const saved = await addReservaOffline(payload);
        notifySupabasePush("reserva", saved);
        return saved;
      }
      try {
        return await request("POST", "/reservas", payload);
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/reservas", payload, `Reserva offline`);
          return addReservaOffline(payload);
        }
        throw err;
      }
    },

    async atualizarStatusReserva(id, status) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("PUT", `/reservas/${id}/status`, { status }, `Atualizar reserva ${id}`);
        const saved = await updateReservaStatusOffline(id, status);
        notifySupabasePush("reserva", saved);
        return saved;
      }
      try {
        return await request("PUT", `/reservas/${id}/status`, { status });
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("PUT", `/reservas/${id}/status`, { status }, `Atualizar reserva ${id}`);
          return updateReservaStatusOffline(id, status);
        }
        throw err;
      }
    },

    // ===== UTILIZADORES =====
    async getUsuarios() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getUsuariosOffline();
      }
      try {
        const rows = await request("GET", "/usuarios");
        const list = Array.isArray(rows) ? rows : [];
        await saveUsuarios(list);
        return getUsuariosOffline();
      } catch (err) {
        if (isOfflineError(err)) {
          return getUsuariosOffline();
        }
        throw err;
      }
    },

    async addUsuario(dados) {
      await ensureWebApiReady();

      if (await usuarioEmailExists(dados.email)) {
        throw new Error("Já existe um utilizador com este email.");
      }

      const tempId = `offline_${Date.now()}`;
      const offlineUser = {
        ...dados,
        id: tempId,
        ativo: dados.ativo ?? true,
        empresa_id: dados.empresa_id ?? getSessionEmpresaId(),
        _offline: true,
        _offline_password_hash: dados.senha,
      };

      const saveOfflineUser = async (notify = true) => {
        await upsertUsuarioList([offlineUser]);
        if (notify && window.showNotificationWrapper) {
          window.showNotificationWrapper(
            "Funcionário guardado localmente. Será sincronizado quando houver internet.",
            "warning"
          );
        }
        return offlineUser;
      };

      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/usuarios", dados, "Adicionar utilizador");
        const saved = await saveOfflineUser(false);
        notifySupabasePush("funcionario", offlineUser);
        return saved;
      }

      try {
        const created = await request("POST", "/usuarios", dados);
        await upsertUsuarioList([
          {
            ...offlineUser,
            ...created,
            id: created?.id ?? tempId,
            _offline: false,
          },
        ]);
        const users = await getUsuariosOffline();
        return (
          users.find(
            (user) =>
              Number(user.id) === Number(created?.id) ||
              String(user.email || "").toLowerCase().trim() ===
                String(dados.email || "").toLowerCase().trim()
          ) || { ...dados, ...created }
        );
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/usuarios", dados, "Adicionar utilizador");
          return saveOfflineUser(false);
        }
        throw err;
      }
    },

    async updateUsuario(id, dados) {
      await ensureWebApiReady();
      const localUpdated = await patchUsuarioOffline(id, dados);

      if (useLocalOperationalData()) {
        await queueOperationalSync("PUT", `/usuarios/${id}`, dados, `Atualizar utilizador ${id}`);
        notifySupabasePush("funcionario", localUpdated);
        return localUpdated;
      }

      try {
        const targetId = await resolveUsuarioServerId(id);
        if (isOfflineId(targetId)) {
          await queueOperationalSync("PUT", `/usuarios/${id}`, dados, `Atualizar utilizador ${id}`);
          return localUpdated;
        }

        const updated = await request("PUT", `/usuarios/${targetId}`, dados);
        if (String(targetId) !== String(id)) {
          await patchUsuarioOffline(id, { ...dados, ...updated, id: targetId, _offline: false });
          await removeUsuarioOfflineEntry(id);
        } else {
          await patchUsuarioOffline(targetId, { ...dados, ...updated, _offline: false });
        }
        return { ...localUpdated, ...updated, id: targetId };
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("PUT", `/usuarios/${id}`, dados, `Atualizar utilizador ${id}`);
          return localUpdated;
        }
        throw err;
      }
    },

    async deleteUsuario(id) {
      await ensureWebApiReady();
      await removeUsuarioOfflineEntry(id);

      if (useLocalOperationalData()) {
        await queueOperationalSync("DELETE", `/usuarios/${id}`, {}, `Eliminar utilizador ${id}`);
        notifySupabasePush("funcionario", { id }, "delete");
        return { success: true, _offline: true };
      }

      try {
        const targetId = await resolveUsuarioServerId(id);
        if (isOfflineId(targetId)) {
          await queueOperationalSync("DELETE", `/usuarios/${id}`, {}, `Eliminar utilizador ${id}`);
          return { success: true, _offline: true };
        }
        return await request("DELETE", `/usuarios/${targetId}`);
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("DELETE", `/usuarios/${id}`, {}, `Eliminar utilizador ${id}`);
          return { success: true, _offline: true };
        }
        throw err;
      }
    },

    async atualizarMinhaSenha(senhaAtual, novaSenha) {
      return request("PUT", "/usuarios/me/senha", { senhaAtual, novaSenha });
    },

    // ===== EMPRESA =====
    async getEmpresa() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getEmpresaOffline();
      }
      try {
        const data = await request("GET", "/empresa");
        await saveEmpresa(data);
        return data;
      } catch (err) {
        if (isOfflineError(err)) {
          return getEmpresaOffline();
        }
        throw err;
      }
    },

    async atualizarEmpresa(dados) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("PUT", "/empresa", dados, "Atualizar dados da empresa");
        const saved = { ...dados, id: dados.id || 1 };
        await saveEmpresa(saved);
        notifySupabasePush("empresa", saved);
        return { ...dados, _offline: true };
      }
      try {
        const result = await request("PUT", "/empresa", dados);
        await saveEmpresa({ ...dados, id: dados.id || 1 });
        return result;
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("PUT", "/empresa", dados, `Atualizar dados da empresa`);
          await saveEmpresa({ ...dados, id: dados.id || 1 });
          return { ...dados, _offline: true };
        }
        throw err;
      }
    },

    // ===== CAIXA =====
    async getCaixaAtual() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getCaixaAtualOffline();
      }
      try {
        return await request("GET", "/caixas/atual");
      } catch (err) {
        if (isOfflineError(err)) {
          return getCaixaAtualOffline();
        }
        throw err;
      }
    },

    async abrirCaixa(valorInicial) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/caixas/abrir", { valor_inicial: valorInicial }, "Abrir caixa");
        const saved = await abrirCaixaOffline(valorInicial, getSessionUserName());
        notifySupabasePush("caixa", saved);
        return saved;
      }
      try {
        return await request("POST", "/caixas/abrir", { valor_inicial: valorInicial });
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/caixas/abrir", { valor_inicial: valorInicial }, `Abrir caixa`);
          return abrirCaixaOffline(valorInicial, getSessionUserName());
        }
        throw err;
      }
    },

    async reabrirCaixa(id) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/caixas/reabrir", { id }, `Reabrir caixa ${id}`);
        const saved = await reabrirCaixaOffline(id);
        notifySupabasePush("caixa", saved);
        return saved;
      }
      try {
        return await request("POST", "/caixas/reabrir", { id });
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/caixas/reabrir", { id }, `Reabrir caixa ${id}`);
          return reabrirCaixaOffline(id);
        }
        throw err;
      }
    },

    async fecharCaixa(id, valorFechamento, observacoes) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        const caixa = await getCaixaAtualOffline();
        const vendas = await getVendasOffline();
        const dinheiro = vendas
          .filter((v) => String(v.caixa_id) === String(id) && (v.metodo_pagamento || "dinheiro") === "dinheiro")
          .reduce((sum, v) => sum + Number(v.total || 0), 0);
        const valorEsperado = Number(caixa?.valor_inicial || 0) + dinheiro;
        await queueOperationalSync(
          "POST",
          "/caixas/fechar",
          { id, valor_fechamento: valorFechamento, observacoes },
          `Fechar caixa ${id}`
        );
        const saved = await fecharCaixaOffline(id, valorFechamento, observacoes, valorEsperado);
        notifySupabasePush("caixa", saved);
        return saved;
      }
      try {
        return await request("POST", "/caixas/fechar", { id, valor_fechamento: valorFechamento, observacoes });
      } catch (err) {
        if (isOfflineError(err)) {
          const caixa = await getCaixaAtualOffline();
          const vendas = await getVendasOffline();
          const dinheiro = vendas
            .filter((v) => String(v.caixa_id) === String(id) && (v.metodo_pagamento || "dinheiro") === "dinheiro")
            .reduce((sum, v) => sum + Number(v.total || 0), 0);
          const valorEsperado = Number(caixa?.valor_inicial || 0) + dinheiro;
          await queueOperationalSync(
            "POST",
            "/caixas/fechar",
            { id, valor_fechamento: valorFechamento, observacoes },
            `Fechar caixa ${id}`
          );
          const saved = await fecharCaixaOffline(id, valorFechamento, observacoes, valorEsperado);
          notifySupabasePush("caixa", saved);
          return saved;
        }
        throw err;
      }
    },

    async getHistoricoCaixas() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getHistoricoCaixasOffline();
      }
      try {
        return await request("GET", "/caixas/historico");
      } catch (err) {
        if (isOfflineError(err)) {
          return getHistoricoCaixasOffline();
        }
        throw err;
      }
    },

    // ===== FINANCEIRO =====
    async getFinanceiro() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getFinanceiroOffline();
      }
      try {
        const rows = await request("GET", "/financeiro");
        const list = Array.isArray(rows) ? rows : [];
        await saveFinanceiro(list);
        return list;
      } catch (err) {
        if (isOfflineError(err)) {
          return getFinanceiroOffline();
        }
        throw err;
      }
    },

    async addFinanceiro(dados) {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        await queueOperationalSync("POST", "/financeiro", dados, "Lançamento financeiro offline");
        const saved = await addFinanceiroOffline(dados);
        notifySupabasePush("financeiro", saved);
        return saved;
      }
      try {
        return await request("POST", "/financeiro", dados);
      } catch (err) {
        if (isOfflineError(err)) {
          await queueOperationalSync("POST", "/financeiro", dados, `Lançamento financeiro offline`);
          return addFinanceiroOffline(dados);
        }
        throw err;
      }
    },

    // ===== DASHBOARD =====
    async getDashboardStats() {
      await ensureWebApiReady();
      if (useLocalOperationalData()) {
        return getDashboardStatsOffline();
      }
      try {
        return await request("GET", "/dashboard/stats");
      } catch (err) {
        if (isOfflineError(err)) {
          return getDashboardStatsOffline();
        }
        throw err;
      }
    },

    // ===== LICENÇA =====
    async getLicenseStatus() {
      try {
        const status = await request("GET", "/license/status");
        localStorage.setItem("biz_license_cache", JSON.stringify(status));
        if (status.license_key) setLicenseKey(status.license_key);
        return status;
      } catch (err) {
        if (isOfflineError(err)) {
          const cached = localStorage.getItem("biz_license_cache");
          if (cached) {
            return { ...JSON.parse(cached), _offline: true };
          }
          return { status: "none", _offline: true };
        }
        throw err;
      }
    },

    async activateLicense(license_key, company_name, phone) {
      const result = await request("POST", "/activate", { license_key, company_name, phone });
      if (license_key) setLicenseKey(license_key);
      return result;
    },

    async validateLicense(license_key, version = "1.0.0") {
      if (!navigator.onLine) {
        console.warn("[WebBridge] Offline — validação de licença ignorada.");
        return { status: "ok", _offline: true };
      }
      return request("POST", "/validate", { license_key, version });
    },

    // ===== SUPER ADMIN =====
    async getSuperStats() {
      return request("GET", "/super/stats");
    },

    async getSuperEmpresas() {
      return request("GET", "/super/empresas");
    },

    async createFullCompany(dados) {
      return request("POST", "/super/empresas/completo", dados);
    },

    async updateSuperEmpresa(id, dados) {
      return request("PUT", `/super/empresas/${id}`, dados);
    },

    async getSuperLicenses() {
      return request("GET", "/super/licenses");
    },

    async blockLicenseRemote(license_key, status) {
      return request("POST", "/block", { license_key, status, api_key: "chave_mestra_bizcontrol" });
    },

    async getSupabaseSyncInfo() {
      return getSupabaseSyncStatus();
    },

    async triggerSupabaseSync() {
      return fullSupabaseSync();
    },
  };
}

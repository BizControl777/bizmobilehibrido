/**
 * BizController 360 — Offline Database (IndexedDB)
 * Camada de persistência local para modo mobile/PWA
 * 
 * Stores:
 *   - produtos       → catálogo completo de produtos
 *   - categorias     → categorias
 *   - vendas         → vendas registadas (incluindo offline)
 *   - movimentacoes  → movimentos de stock
 *   - reservas       → reservas de produtos
 *   - usuarios       → utilizadores
 *   - empresa        → dados da empresa
 *   - caixas         → histórico de caixas
 *   - financeiro     → lançamentos financeiros
 *   - sync_queue     → fila de operações a sincronizar
 *   - meta           → metadados (última sync, versão, etc.)
 */

const DB_NAME = "bizcontrol_offline";
const DB_VERSION = 1;

let _db = null;
const MIRRORED_STORES = new Set(["produtos", "categorias", "usuarios", "empresa"]);
const MIRROR_PREFIX = "biz_offline_mirror:";

function canUseLocalStorage() {
  try {
    return typeof localStorage !== "undefined";
  } catch (_) {
    return false;
  }
}

function getMirrorKey(storeName) {
  return `${MIRROR_PREFIX}${storeName}`;
}

function writeMirror(storeName, data) {
  if (!MIRRORED_STORES.has(storeName) || !canUseLocalStorage()) return;
  try {
    localStorage.setItem(getMirrorKey(storeName), JSON.stringify(data));
  } catch (err) {
    console.warn(`[OfflineDB] Não foi possível espelhar ${storeName} no localStorage:`, err);
  }
}

function readMirror(storeName) {
  if (!MIRRORED_STORES.has(storeName) || !canUseLocalStorage()) return [];
  try {
    const raw = localStorage.getItem(getMirrorKey(storeName));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (storeName === "empresa") {
      return parsed ? [parsed] : [];
    }
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn(`[OfflineDB] Não foi possível ler espelho local de ${storeName}:`, err);
    return [];
  }
}

async function syncMirrorFromStore(storeName) {
  if (!MIRRORED_STORES.has(storeName)) return;
  const rows = await txGetAll(storeName);
  writeMirror(storeName, storeName === "empresa" ? rows[0] || null : rows);
}

async function restoreMirroredStores() {
  for (const storeName of MIRRORED_STORES) {
    const existing = await txGetAll(storeName);
    if (existing.length > 0) continue;
    const mirrored = readMirror(storeName);
    if (!mirrored.length) continue;
    for (const row of mirrored) {
      await txPut(storeName, row);
    }
    console.log(`[OfflineDB] ${mirrored.length} registos restaurados do espelho local em ${storeName}.`);
  }
}

// =============================================
// INICIALIZAÇÃO
// =============================================

export async function initOfflineDB() {
  if (_db) return _db;

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Produtos
      if (!db.objectStoreNames.contains("produtos")) {
        const store = db.createObjectStore("produtos", { keyPath: "id" });
        store.createIndex("categoria_id", "categoria_id", { unique: false });
        store.createIndex("ativo", "ativo", { unique: false });
        store.createIndex("empresa_id", "empresa_id", { unique: false });
      }

      // Categorias
      if (!db.objectStoreNames.contains("categorias")) {
        db.createObjectStore("categorias", { keyPath: "id" });
      }

      // Vendas
      if (!db.objectStoreNames.contains("vendas")) {
        const store = db.createObjectStore("vendas", { keyPath: "id", autoIncrement: true });
        store.createIndex("data", "criado_em", { unique: false });
        store.createIndex("usuario_id", "usuario_id", { unique: false });
        store.createIndex("offline", "_offline", { unique: false });
      }

      // Movimentações
      if (!db.objectStoreNames.contains("movimentacoes")) {
        const store = db.createObjectStore("movimentacoes", { keyPath: "id", autoIncrement: true });
        store.createIndex("produto_id", "produto_id", { unique: false });
        store.createIndex("offline", "_offline", { unique: false });
      }

      // Reservas
      if (!db.objectStoreNames.contains("reservas")) {
        db.createObjectStore("reservas", { keyPath: "id", autoIncrement: true });
      }

      // Utilizadores
      if (!db.objectStoreNames.contains("usuarios")) {
        const store = db.createObjectStore("usuarios", { keyPath: "id" });
        store.createIndex("email", "email", { unique: true });
      }

      // Empresa
      if (!db.objectStoreNames.contains("empresa")) {
        db.createObjectStore("empresa", { keyPath: "id" });
      }

      // Caixas
      if (!db.objectStoreNames.contains("caixas")) {
        db.createObjectStore("caixas", { keyPath: "id", autoIncrement: true });
      }

      // Financeiro
      if (!db.objectStoreNames.contains("financeiro")) {
        db.createObjectStore("financeiro", { keyPath: "id", autoIncrement: true });
      }

      // Fila de sincronização (operações pendentes)
      if (!db.objectStoreNames.contains("sync_queue")) {
        const store = db.createObjectStore("sync_queue", { keyPath: "id", autoIncrement: true });
        store.createIndex("timestamp", "timestamp", { unique: false });
        store.createIndex("endpoint", "endpoint", { unique: false });
        store.createIndex("status", "status", { unique: false });
      }

      // Metadados
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }

      console.log("[OfflineDB] Schema criado com sucesso.");
    };

    req.onsuccess = async (event) => {
      try {
        _db = event.target.result;
        await restoreMirroredStores();
        console.log("[OfflineDB] Base de dados iniciada.");
        resolve(_db);
      } catch (err) {
        reject(err);
      }
    };

    req.onerror = (event) => {
      console.error("[OfflineDB] Erro ao abrir BD:", event.target.error);
      reject(event.target.error);
    };
  });
}

function getDB() {
  if (!_db) throw new Error("[OfflineDB] Base de dados não inicializada. Chame initOfflineDB() primeiro.");
  return _db;
}

// =============================================
// HELPERS GENÉRICOS
// =============================================

function txGet(storeName, id) {
  return new Promise((resolve, reject) => {
    const tx = getDB().transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function txGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = getDB().transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function txPut(storeName, data) {
  return new Promise((resolve, reject) => {
    const tx = getDB().transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).put(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txAdd(storeName, data) {
  return new Promise((resolve, reject) => {
    const tx = getDB().transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).add(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDelete(storeName, id) {
  return new Promise((resolve, reject) => {
    const tx = getDB().transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

function txClear(storeName) {
  return new Promise((resolve, reject) => {
    const tx = getDB().transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).clear();
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export function isOfflineId(id) {
  return id != null && String(id).startsWith("offline_");
}

function mergeProdutos(serverProdutos, localProdutos) {
  const map = new Map();
  const pendingOffline = [];

  for (const local of Array.isArray(localProdutos) ? localProdutos : []) {
    if (isOfflineId(local.id) || local._offline) {
      pendingOffline.push({ ...local });
      continue;
    }
    if (local.id != null) {
      map.set(String(local.id), { ...local, _offline: false });
    }
  }

  for (const server of Array.isArray(serverProdutos) ? serverProdutos : []) {
    if (isOfflineId(server.id) || server._offline) {
      map.set(String(server.id), server);
      continue;
    }

    const sid = String(server.id);
    const existing = map.get(sid);
    const offlineIdx = pendingOffline.findIndex(
      (item) =>
        item.nome === server.nome &&
        (item.codigo_barras === server.codigo_barras || !item.codigo_barras)
    );

    if (offlineIdx >= 0) {
      const offline = pendingOffline.splice(offlineIdx, 1)[0];
      map.set(sid, { ...offline, ...server, id: server.id, _offline: false });
    } else if (existing) {
      map.set(sid, { ...existing, ...server, _offline: false });
    } else {
      map.set(sid, { ...server, _offline: false });
    }
  }

  for (const item of pendingOffline) {
    map.set(String(item.id), item);
  }

  for (const local of Array.isArray(localProdutos) ? localProdutos : []) {
    if (isOfflineId(local.id) || local._offline) continue;
    if (local.id != null && !map.has(String(local.id))) {
      map.set(String(local.id), local);
    }
  }

  return Array.from(map.values());
}

function mergeCategorias(serverCategorias, localCategorias) {
  const map = new Map();

  for (const local of Array.isArray(localCategorias) ? localCategorias : []) {
    const key = local.id != null ? `id:${local.id}` : `nome:${String(local.nome || "").toLowerCase()}`;
    map.set(key, { ...local });
  }

  for (const server of Array.isArray(serverCategorias) ? serverCategorias : []) {
    const key = server.id != null ? `id:${server.id}` : `nome:${String(server.nome || "").toLowerCase()}`;
    const existing = [...map.values()].find(
      (item) =>
        (server.id != null && Number(item.id) === Number(server.id)) ||
        String(item.nome || "").toLowerCase() === String(server.nome || "").toLowerCase()
    );
    if (existing) {
      const existingKey =
        existing.id != null ? `id:${existing.id}` : `nome:${String(existing.nome || "").toLowerCase()}`;
      map.set(existingKey, { ...existing, ...server, _offline: false });
    } else {
      map.set(key, { ...server, _offline: false });
    }
  }

  return Array.from(map.values());
}

async function applySyncResponse(item, body) {
  if (!body || typeof body !== "object") return;

  if (item.method === "POST" && item.endpoint === "/usuarios" && body.id && item.data?.email) {
    const users = await getUsuariosOffline();
    const emailKey = String(item.data.email).toLowerCase().trim();
    const updated = users.map((user) =>
      String(user.email || "").toLowerCase().trim() === emailKey
        ? {
            ...user,
            ...item.data,
            ...body,
            id: body.id,
            ativo: user.ativo ?? item.data.ativo ?? true,
            _offline: false,
          }
        : user
    );
    await saveUsuarios(updated);
    return;
  }

  if (item.method === "POST" && item.endpoint === "/produtos" && body.id && item.data?.nome) {
    const produtos = await getProdutosOffline();
    const updated = produtos.map((produto) => {
      const sameOffline =
        isOfflineId(produto.id) &&
        produto.nome === item.data.nome &&
        (produto.codigo_barras === item.data.codigo_barras || !item.data.codigo_barras);
      return sameOffline ? { ...produto, ...item.data, ...body, id: body.id, _offline: false } : produto;
    });
    await saveProdutos(updated);
  }
}

// =============================================
// PRODUTOS
// =============================================

export async function saveProdutos(produtos) {
  const localProdutos = await txGetAll("produtos");
  const merged = mergeProdutos(Array.isArray(produtos) ? produtos : [], localProdutos);
  await txClear("produtos");
  for (const p of merged) {
    await txPut("produtos", p);
  }
  await setMeta("produtos_sync", new Date().toISOString());
  await syncMirrorFromStore("produtos");
  console.log(`[OfflineDB] ${merged.length} produtos guardados (${produtos.length} do servidor).`);
}

export async function getProdutosOffline() {
  return txGetAll("produtos");
}

export async function updateProdutoOffline(id, dados) {
  const existing = await txGet("produtos", id);
  if (existing) {
    await txPut("produtos", { ...existing, ...dados, id: existing.id });
    await syncMirrorFromStore("produtos");
    return { ...existing, ...dados, id: existing.id };
  }
  return null;
}

export async function upsertProdutoOffline(produto) {
  if (produto?.id == null) {
    throw new Error("Produto sem ID para guardar localmente.");
  }
  const existing = await txGet("produtos", produto.id);
  const merged = existing ? { ...existing, ...produto, id: existing.id } : produto;
  await txPut("produtos", merged);
  await syncMirrorFromStore("produtos");
  return merged;
}

export async function patchUsuarioOffline(id, dados) {
  const usuarios = await txGetAll("usuarios");
  const idx = usuarios.findIndex((u) => String(u.id) === String(id));
  if (idx < 0) {
    throw new Error("Utilizador não encontrado localmente.");
  }
  const updated = { ...usuarios[idx], ...dados, id: usuarios[idx].id };
  usuarios[idx] = updated;
  await saveUsuarios(usuarios);
  return updated;
}

// =============================================
// CATEGORIAS
// =============================================

export async function saveCategorias(categorias) {
  const localCategorias = await txGetAll("categorias");
  const merged = mergeCategorias(Array.isArray(categorias) ? categorias : [], localCategorias);
  await txClear("categorias");
  for (const c of merged) {
    await txPut("categorias", c);
  }
  await syncMirrorFromStore("categorias");
}

export async function getCategoriasOffline() {
  return txGetAll("categorias");
}

// =============================================
// VENDAS
// =============================================

export async function saveVendas(vendas) {
  // Guardar apenas vendas do servidor (não apagar as offline pendentes)
  const offlineVendas = (await txGetAll("vendas")).filter((v) => v._offline);
  await txClear("vendas");
  for (const v of vendas) {
    await txPut("vendas", { ...v, _offline: false });
  }
  // Re-inserir vendas offline pendentes
  for (const v of offlineVendas) {
    await txAdd("vendas", v);
  }
  await setMeta("vendas_sync", new Date().toISOString());
}

export async function getVendasOffline() {
  return txGetAll("vendas");
}

export async function addVendaOffline(venda) {
  if (Array.isArray(venda.itens)) {
    for (const item of venda.itens) {
      const produtos = await getProdutosOffline();
      const produto = produtos.find((p) => String(p.id) === String(item.produto_id));
      if (!produto) continue;
      const qty = Number(item.quantidade) || 0;
      if (qty <= 0) continue;
      await updateProdutoOffline(produto.id, {
        stock: Math.max(0, Number(produto.stock || 0) - qty),
      });
    }
  }

  const offlineVenda = {
    ...venda,
    _offline: true,
    _offline_id: `offline_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    criado_em: new Date().toISOString(),
    data: new Date().toISOString().split("T")[0],
  };
  const id = await txAdd("vendas", offlineVenda);

  if ((venda.status_pagamento || "pago") === "pago") {
    await addFinanceiroOffline({
      tipo: "entrada",
      categoria: "Venda",
      valor: Number(venda.total || 0),
      metodo_pagamento: venda.metodo_pagamento || "dinheiro",
      entidade_nome: venda.cliente_nome || "Cliente POS",
      observacao: `Venda offline ID: ${id}`,
    });
  }

  console.log("[OfflineDB] Venda offline guardada com ID:", id);
  return { ...offlineVenda, id };
}

// =============================================
// MOVIMENTAÇÕES
// =============================================

export async function saveMovimentos(movimentos) {
  const offlineMovs = (await txGetAll("movimentacoes")).filter((m) => m._offline);
  await txClear("movimentacoes");
  for (const m of movimentos) {
    await txPut("movimentacoes", { ...m, _offline: false });
  }
  for (const m of offlineMovs) {
    await txAdd("movimentacoes", m);
  }
}

export async function getMovimentosOffline() {
  return txGetAll("movimentacoes");
}

export async function addMovimentoOffline(movimento) {
  const qty = Math.abs(Number(movimento.quantidade) || 0);
  const tipoNorm = String(movimento.tipo || "entrada").toLowerCase();
  let novoStock = null;

  const produtos = await getProdutosOffline();
  const produto = produtos.find((p) => String(p.id) === String(movimento.produto_id));
  if (produto && qty > 0) {
    let delta = qty;
    if (tipoNorm === "saida" || tipoNorm === "venda") delta = -qty;
    novoStock = Number(produto.stock || 0) + delta;
    await updateProdutoOffline(produto.id, { stock: novoStock });
  }

  const offlineMov = {
    ...movimento,
    _offline: true,
    criado_em: new Date().toISOString(),
  };
  const id = await txAdd("movimentacoes", offlineMov);
  return { ...offlineMov, id, stock: novoStock };
}

// =============================================
// RESERVAS
// =============================================

export async function saveReservas(reservas) {
  await txClear("reservas");
  for (const r of reservas) {
    await txPut("reservas", r);
  }
}

export async function getReservasOffline() {
  return txGetAll("reservas");
}

export async function addReservaOffline(dados) {
  const produtos = await getProdutosOffline();
  const produto = produtos.find((p) => String(p.id) === String(dados.produto_id));
  if (!produto) {
    throw new Error("Produto não encontrado.");
  }
  const qty = Number(dados.quantidade) || 0;
  if (qty <= 0) {
    throw new Error("Quantidade inválida.");
  }
  if (Number(produto.stock || 0) < qty) {
    throw new Error(`Stock insuficiente para ${produto.nome}`);
  }

  await updateProdutoOffline(produto.id, { stock: Number(produto.stock || 0) - qty });

  const reserva = {
    ...dados,
    id: dados.id || `offline_${Date.now()}`,
    status: dados.status || "Activa",
    produto_nome: dados.produto_nome || produto.nome,
    usuario_nome: dados.usuario_nome || "Vendedor",
    _offline: true,
    criado_em: dados.criado_em || new Date().toISOString(),
  };
  await txPut("reservas", reserva);
  return reserva;
}

export async function updateReservaStatusOffline(id, status) {
  const reservas = await getReservasOffline();
  const reserva = reservas.find((r) => String(r.id) === String(id));
  if (!reserva) {
    throw new Error("Reserva não encontrada.");
  }
  if (reserva.status === status) {
    return reserva;
  }

  if (status === "Cancelada" && reserva.status !== "Cancelada") {
    const produtos = await getProdutosOffline();
    const produto = produtos.find((p) => String(p.id) === String(reserva.produto_id));
    if (produto) {
      await updateProdutoOffline(produto.id, {
        stock: Number(produto.stock || 0) + Number(reserva.quantidade || 0),
      });
    }
  }

  const updated = {
    ...reserva,
    status,
    atualizado_em: new Date().toISOString(),
  };
  await txPut("reservas", updated);
  return updated;
}

// =============================================
// CAIXAS
// =============================================

export async function getCaixaAtualOffline() {
  const all = await txGetAll("caixas");
  return all.find((c) => c.status === "aberto") || null;
}

export async function getHistoricoCaixasOffline() {
  const all = await txGetAll("caixas");
  return all.sort((a, b) => new Date(b.aberto_em || 0) - new Date(a.aberto_em || 0));
}

export async function abrirCaixaOffline(valorInicial, operadorNome = "Operador") {
  const aberto = await getCaixaAtualOffline();
  if (aberto) {
    throw new Error("Já existe um caixa aberto.");
  }
  const caixa = {
    id: `offline_${Date.now()}`,
    valor_inicial: Number(valorInicial) || 0,
    status: "aberto",
    aberto_em: new Date().toISOString(),
    operador_abertura: operadorNome,
    _offline: true,
  };
  await txPut("caixas", caixa);
  return caixa;
}

export async function reabrirCaixaOffline(id) {
  const caixa = await txGet("caixas", id);
  if (!caixa) {
    throw new Error("Caixa não encontrado.");
  }
  const aberto = await getCaixaAtualOffline();
  if (aberto && String(aberto.id) !== String(id)) {
    throw new Error("Já existe outro caixa aberto.");
  }
  const updated = {
    ...caixa,
    status: "aberto",
    fechado_em: null,
    valor_fechamento: null,
    valor_esperado: null,
    diferenca: null,
    observacoes: null,
  };
  await txPut("caixas", updated);
  return updated;
}

export async function saveCaixas(caixas) {
  await txClear("caixas");
  for (const c of caixas) {
    await txPut("caixas", c);
  }
}

export async function fecharCaixaOffline(id, valorFechamento, observacoes, valorEsperado) {
  const caixa = await txGet("caixas", id);
  if (!caixa) {
    throw new Error("Caixa não encontrado.");
  }
  const esperado = Number(valorEsperado ?? 0);
  const contado = Number(valorFechamento) || 0;
  const updated = {
    ...caixa,
    status: "fechado",
    fechado_em: new Date().toISOString(),
    valor_fechamento: contado,
    valor_esperado: esperado,
    diferenca: contado - esperado,
    observacoes: observacoes || "",
  };
  await txPut("caixas", updated);
  return updated;
}

// =============================================
// UTILIZADORES
// =============================================

function dedupeUsuariosByEmail(usuarios) {
  const map = new Map();
  for (const u of usuarios) {
    if (!u?.email) continue;
    const key = String(u.email).toLowerCase().trim();
    const prev = map.get(key);
    map.set(key, prev ? { ...prev, ...u } : u);
  }
  return Array.from(map.values());
}

function mergeUsuarioRecords(serverUsers, localUsers) {
  const map = new Map();

  for (const local of Array.isArray(localUsers) ? localUsers : []) {
    if (!local?.email) continue;
    const key = String(local.email).toLowerCase().trim();
    map.set(key, { ...local });
  }

  for (const server of Array.isArray(serverUsers) ? serverUsers : []) {
    if (!server?.email) continue;
    const key = String(server.email).toLowerCase().trim();
    const existing = map.get(key) || {};
    map.set(key, {
      ...existing,
      ...server,
      id: server.id ?? existing.id,
      _offline_password_hash: existing._offline_password_hash || server._offline_password_hash,
      _offline: isOfflineId(existing.id) && !server.id,
    });
  }

  return Array.from(map.values());
}

export async function saveUsuarios(usuarios) {
  const localUsuarios = await txGetAll("usuarios");
  const merged = mergeUsuarioRecords(usuarios, localUsuarios);
  const deduped = dedupeUsuariosByEmail(merged);
  await txClear("usuarios");
  for (const u of deduped) {
    await txPut("usuarios", u);
  }
  await syncMirrorFromStore("usuarios");
}

export async function upsertUsuarioOffline(user) {
  if (!user?.email) return;
  const usuarios = await getUsuariosOffline();
  const emailKey = String(user.email).toLowerCase().trim();
  const idx = usuarios.findIndex(
    (u) => String(u.email || "").toLowerCase().trim() === emailKey
  );
  if (idx >= 0) {
    usuarios[idx] = { ...usuarios[idx], ...user };
  } else {
    usuarios.push(user);
  }
  await saveUsuarios(usuarios);
}

export async function getUsuariosOffline() {
  return txGetAll("usuarios");
}

// =============================================
// EMPRESA
// =============================================

export async function saveEmpresa(empresa) {
  if (!empresa) return;
  await txPut("empresa", { ...empresa, id: empresa.id || 1 });
  await syncMirrorFromStore("empresa");
}

export async function getEmpresaOffline() {
  const all = await txGetAll("empresa");
  return all[0] || null;
}

// =============================================
// FINANCEIRO
// =============================================

export async function saveFinanceiro(lancamentos) {
  await txClear("financeiro");
  for (const l of lancamentos) {
    await txPut("financeiro", l);
  }
}

export async function getFinanceiroOffline() {
  return txGetAll("financeiro");
}

export async function addFinanceiroOffline(dados) {
  const lancamento = {
    ...dados,
    id: dados.id || `offline_${Date.now()}`,
    _offline: true,
    criado_em: new Date().toISOString(),
  };
  await txPut("financeiro", lancamento);
  return lancamento;
}

// =============================================
// FILA DE SINCRONIZAÇÃO
// =============================================

/**
 * Adiciona uma operação à fila de sync (para executar quando voltar internet)
 * @param {string} method - GET, POST, PUT, DELETE
 * @param {string} endpoint - ex: "/vendas"
 * @param {object} data - dados da operação
 * @param {string} description - descrição legível (para UI)
 */
export async function addToSyncQueue(method, endpoint, data, description = "") {
  const item = {
    method,
    endpoint,
    data,
    description,
    timestamp: new Date().toISOString(),
    status: "pending", // pending | syncing | done | error
    attempts: 0,
    last_error: null,
  };
  const id = await txAdd("sync_queue", item);
  console.log(`[OfflineDB] Operação adicionada à fila de sync: ${method} ${endpoint} (ID: ${id})`);

  // Registar Background Sync se disponível
  if ("serviceWorker" in navigator && "sync" in window.ServiceWorkerRegistration.prototype) {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.sync.register("biz-sync");
    } catch (e) {
      console.warn("[OfflineDB] Background Sync não disponível:", e);
    }
  }

  return id;
}

export async function getSyncQueue() {
  return (await txGetAll("sync_queue")).filter((i) => i.status === "pending");
}

export async function getAllSyncQueue() {
  return txGetAll("sync_queue");
}

export async function updateSyncItem(id, updates) {
  const item = await txGet("sync_queue", id);
  if (item) await txPut("sync_queue", { ...item, ...updates });
}

export async function removeSyncItem(id) {
  return txDelete("sync_queue", id);
}

export async function clearDoneSyncItems() {
  const all = await txGetAll("sync_queue");
  const done = all.filter((i) => i.status === "done" || i.status === "error");
  for (const item of done) {
    await txDelete("sync_queue", item.id);
  }
}

/**
 * Processa a fila de sync — envia operações pendentes ao servidor
 * @param {function} fetchFn - função fetch para fazer requests (padrão: window.fetch)
 * @param {string} baseURL - URL base do servidor
 * @param {string} token - JWT token
 */
export async function processSyncQueue(baseURL, token, onProgress = null) {
  const queue = await getSyncQueue();
  if (queue.length === 0) {
    console.log("[OfflineDB] Fila de sync vazia.");
    return { synced: 0, errors: 0 };
  }

  console.log(`[OfflineDB] Processando ${queue.length} operações pendentes...`);
  let synced = 0;
  let errors = 0;

  for (const item of queue) {
    await updateSyncItem(item.id, { status: "syncing", attempts: (item.attempts || 0) + 1 });

    try {
      const response = await fetch(`${baseURL}/api${item.endpoint}`, {
        method: item.method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: item.method !== "GET" ? JSON.stringify(item.data) : undefined,
      });

      if (response.ok) {
        const body = await response.json().catch(() => ({}));
        await applySyncResponse(item, body);
        await updateSyncItem(item.id, { status: "done" });
        synced++;
        if (onProgress) onProgress({ type: "success", item, synced, total: queue.length });
        console.log(`[OfflineDB] Sync OK: ${item.method} ${item.endpoint}`);
      } else {
        const err = await response.text();
        await updateSyncItem(item.id, { status: "error", last_error: err });
        errors++;
        if (onProgress) onProgress({ type: "error", item, error: err });
        console.error(`[OfflineDB] Sync ERRO: ${item.method} ${item.endpoint} — ${err}`);
      }
    } catch (err) {
      await updateSyncItem(item.id, { status: "pending", last_error: err.message });
      errors++;
      if (onProgress) onProgress({ type: "network_error", item, error: err.message });
      console.warn(`[OfflineDB] Sync falhou (rede): ${item.method} ${item.endpoint}`);
    }
  }

  // Limpar itens concluídos
  await clearDoneSyncItems();

  return { synced, errors };
}

// =============================================
// METADADOS
// =============================================

export async function setMeta(key, value) {
  return txPut("meta", { key, value, updated_at: new Date().toISOString() });
}

export async function getMeta(key) {
  const record = await txGet("meta", key);
  return record ? record.value : null;
}

// =============================================
// SYNC STATUS
// =============================================

export async function getSyncStatus() {
  const queue = await getSyncQueue();
  const lastSync = await getMeta("last_full_sync");
  return {
    pending: queue.length,
    lastSync,
    isOnline: navigator.onLine,
  };
}

// =============================================
// FULL SYNC (baixar todos os dados do servidor)
// =============================================

export async function fullSync(baseURL, token) {
  if (!navigator.onLine) {
    console.warn("[OfflineDB] Offline — não é possível fazer full sync.");
    return false;
  }

  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const endpoints = [
    { key: "produtos", url: "/api/produtos", save: saveProdutos },
    { key: "categorias", url: "/api/categorias", save: saveCategorias },
    { key: "vendas", url: "/api/vendas", save: saveVendas },
    { key: "movimentacoes", url: "/api/movimentacoes", save: saveMovimentos },
    { key: "reservas", url: "/api/reservas", save: saveReservas },
    { key: "usuarios", url: "/api/usuarios", save: saveUsuarios },
  ];

  let success = 0;
  for (const ep of endpoints) {
    try {
      const res = await fetch(`${baseURL}${ep.url}`, { headers });
      if (res.ok) {
        const data = await res.json();
        await ep.save(Array.isArray(data) ? data : data[ep.key] || []);
        success++;
      }
    } catch (e) {
      console.warn(`[OfflineDB] Erro ao sincronizar ${ep.key}:`, e);
    }
  }

  // Empresa
  try {
    const res = await fetch(`${baseURL}/api/empresa`, { headers });
    if (res.ok) {
      const empresa = await res.json();
      await saveEmpresa(empresa);
      success++;
    }
  } catch (e) {}

  await setMeta("last_full_sync", new Date().toISOString());
  console.log(`[OfflineDB] Full sync completo: ${success}/${endpoints.length + 1} endpoints.`);
  return true;
}

// =============================================
// DASHBOARD STATS (calculadas localmente)
// =============================================

export async function getDashboardStatsOffline() {
  const [produtos, vendas, movimentos] = await Promise.all([
    getProdutosOffline(),
    getVendasOffline(),
    getMovimentosOffline(),
  ]);

  const hoje = new Date().toDateString();
  const vendasHoje = vendas.filter((v) => {
    const d = v.criado_em ? new Date(v.criado_em).toDateString() : "";
    return d === hoje;
  });

  const totalHoje = vendasHoje.reduce((s, v) => s + Number(v.total || 0), 0);
  const lucroHoje = vendasHoje.reduce((s, v) => s + Number(v.lucro || 0), 0);
  const produtosAtivos = produtos.filter((p) => p.ativo !== 0 && p.ativo !== false);
  const stockBaixo = produtosAtivos.filter(
    (p) => Number(p.stock || 0) <= Number(p.stock_minimo || p.stockMin || 10)
  );

  return {
    vendas_hoje: vendasHoje.length,
    total_hoje: totalHoje,
    lucro_hoje: lucroHoje,
    total_produtos: produtosAtivos.length,
    stock_baixo: stockBaixo.length,
    offline: true,
    last_sync: await getMeta("last_full_sync"),
  };
}

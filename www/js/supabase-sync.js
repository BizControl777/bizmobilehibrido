/**
 * BizController 360 — Supabase Mobile Sync
 * Sincronização bidireccional IndexedDB ↔ mobile_sync (Supabase)
 *
 * Fluxo:
 *   1. Login via public.licenses (gestor) ou mobile_sync.funcionarios (vendedor/gestor)
 *   2. Pull completo após login (outro dispositivo recebe dados da nuvem)
 *   3. Push imediato após cada alteração local
 *   4. Realtime listener para alterações remotas
 */

import {
  SUPABASE_MOBILE_URL,
  MOBILE_SYNC_SCHEMA,
  getSupabaseAnonKey,
  isSupabaseSyncConfigured,
  ENABLE_SUPABASE_SYNC,
  getMobileDeviceId,
  getLicenseKey,
  setLicenseKey,
  getPlatform,
} from "./supabase-config.js";

import {
  isOfflineId,
  getMeta,
  setMeta,
  saveProdutos,
  getProdutosOffline,
  updateProdutoOffline,
  upsertProdutoOffline,
  saveCategorias,
  getCategoriasOffline,
  saveVendas,
  getVendasOffline,
  saveMovimentos,
  getMovimentosOffline,
  saveReservas,
  getReservasOffline,
  saveUsuarios,
  getUsuariosOffline,
  upsertUsuarioOffline,
  saveEmpresa,
  getEmpresaOffline,
  saveFinanceiro,
  getFinanceiroOffline,
  getHistoricoCaixasOffline,
  saveCaixas,
} from "./offline-db.js";

// =============================================
// ESTADO INTERNO
// =============================================

let _bcrypt = null;
let _realtimeChannel = null;
let _pushTimer = null;
const _pushQueue = new Map();
let _onRemoteChange = null;
let _pullInProgress = false;

const SYNC_TABLES = [
  "empresas",
  "categorias",
  "produtos",
  "funcionarios",
  "caixas",
  "vendas",
  "movimentacoes_stock",
  "reservas",
  "financeiro",
];

const REALTIME_TABLES = [
  "empresas",
  "categorias",
  "produtos",
  "funcionarios",
  "caixas",
  "vendas",
  "movimentacoes_stock",
  "reservas",
  "financeiro",
];

// =============================================
// HELPERS REST (PostgREST)
// =============================================

function apiHeaders(schema = null) {
  const key = getSupabaseAnonKey();
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (schema) {
    headers["Accept-Profile"] = schema;
    headers["Content-Profile"] = schema;
  }
  return headers;
}

async function supabaseRest(table, { method = "GET", body = null, query = "", schema = MOBILE_SYNC_SCHEMA, prefer = null } = {}) {
  const url = `${SUPABASE_MOBILE_URL}/rest/v1/${table}${query}`;
  const headers = apiHeaders(schema);
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(url, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    let msg = errText;
    try {
      msg = JSON.parse(errText).message || errText;
    } catch (_) {
      /* keep text */
    }
    throw new Error(`Supabase ${method} ${table}: ${msg || res.status}`);
  }

  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text);
}

async function getBcrypt() {
  if (!_bcrypt) {
    const mod = await import("https://cdn.jsdelivr.net/npm/bcryptjs@2.4.3/+esm");
    _bcrypt = mod.default || mod;
  }
  return _bcrypt;
}

async function verifyPassword(plain, hash) {
  if (!hash) return false;
  if (hash.startsWith("$2b$") || hash.startsWith("$2a$")) {
    const bcrypt = await getBcrypt();
    return bcrypt.compareSync(plain, hash);
  }
  return plain === hash;
}

async function hashPassword(plain) {
  const bcrypt = await getBcrypt();
  return bcrypt.hashSync(plain, 10);
}

// =============================================
// ID MAP (offline ↔ cloud UUID)
// =============================================

async function getIdMap() {
  const raw = await getMeta("supabase_id_map");
  if (!raw) return {};
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch (_) {
    return {};
  }
}

async function saveIdMap(map) {
  await setMeta("supabase_id_map", JSON.stringify(map));
}

async function setCloudId(entityType, localId, cloudId) {
  const map = await getIdMap();
  if (!map[entityType]) map[entityType] = {};
  map[entityType][String(localId)] = cloudId;
  await saveIdMap(map);
}

export async function resolveCloudId(entityType, localId) {
  if (localId == null) return null;
  const str = String(localId);
  if (/^[0-9a-f-]{36}$/i.test(str) && !isOfflineId(str)) return str;
  const record = await findLocalRecord(entityType, localId);
  if (record?._cloud_id) return record._cloud_id;
  const map = await getIdMap();
  return map[entityType]?.[str] || null;
}

async function findLocalRecord(entityType, localId) {
  switch (entityType) {
    case "produto": {
      const rows = await getProdutosOffline();
      return rows.find((r) => String(r.id) === String(localId));
    }
    case "categoria": {
      const rows = await getCategoriasOffline();
      return rows.find((r) => String(r.id) === String(localId));
    }
    case "funcionario": {
      const rows = await getUsuariosOffline();
      return rows.find((r) => String(r.id) === String(localId));
    }
    default:
      return null;
  }
}

// =============================================
// AUTENTICAÇÃO
// =============================================

export function isSupabaseSyncEnabled() {
  return ENABLE_SUPABASE_SYNC && isSupabaseSyncConfigured();
}

/**
 * Login directo no Supabase Mobile
 * 1. Gestor titular → public.licenses
 * 2. Funcionário → mobile_sync.funcionarios (requer license_key em cache ou email único)
 */
export async function supabaseAuthLogin(email, password) {
  if (!isSupabaseSyncEnabled()) {
    throw new Error("Sync Supabase não configurado. Defina biz_supabase_anon_key no localStorage.");
  }

  const emailNorm = String(email || "").toLowerCase().trim();

  // 1. Tentar gestor titular (licenses)
  const licenses = await supabaseRest("licenses", {
    query: `?login_email=eq.${encodeURIComponent(emailNorm)}&select=*`,
    schema: "public",
  });

  const license = Array.isArray(licenses) ? licenses[0] : licenses;
  if (license) {
    if (license.status === "blocked") {
      throw new Error("Esta licença está bloqueada. Contacte o suporte.");
    }

    const valid = await verifyPassword(password, license.login_password);
    if (!valid) throw new Error("Senha incorreta.");

    const user = {
      id: license.login_email,
      nome: license.owner_name || license.company_name,
      email: license.login_email,
      role: "gestor",
      empresa_id: 1,
      permissoes: ["admin", "all"],
      license_key: license.license_key,
    };

    setLicenseKey(license.license_key);
    await registerDevice(license.license_key);
    await updateLicenseHeartbeat(license.license_key);

    return { user, license, type: "gestor" };
  }

  // 2. Tentar funcionário (funcionarios) — procurar por email em todas as licenças
  const funcs = await supabaseRest("funcionarios", {
    query: `?email=eq.${encodeURIComponent(emailNorm)}&deleted_at=is.null&select=*`,
  });

  const funcList = Array.isArray(funcs) ? funcs : funcs ? [funcs] : [];
  for (const func of funcList) {
    const valid = await verifyPassword(password, func.senha_hash);
    if (!valid) continue;

    if (!func.ativo) throw new Error("Conta de funcionário desactivada.");

    const user = {
      id: func.client_offline_id || func.id,
      _cloud_id: func.id,
      nome: func.nome,
      email: func.email,
      role: func.role || "vendedor",
      empresa_id: 1,
      permissoes: Array.isArray(func.permissoes) ? func.permissoes : JSON.parse(func.permissoes || "[]"),
      license_key: func.license_key,
    };

    setLicenseKey(func.license_key);
    await registerDevice(func.license_key);

    return { user, license: { license_key: func.license_key, company_name: "" }, type: "funcionario" };
  }

  throw new Error("Credenciais não encontradas no Supabase.");
}

async function registerDevice(licenseKey) {
  const deviceId = getMobileDeviceId();
  try {
    await supabaseRest("devices", {
      method: "POST",
      body: {
        license_key: licenseKey,
        device_id: deviceId,
        platform: getPlatform(),
        app_version: "1.1.2",
        last_sync_at: new Date().toISOString(),
        is_active: true,
      },
      prefer: "resolution=merge-duplicates",
    });
  } catch (err) {
    console.warn("[SupabaseSync] Registo de dispositivo:", err.message);
  }
}

async function updateLicenseHeartbeat(licenseKey) {
  try {
    await supabaseRest("licenses", {
      method: "PATCH",
      query: `?license_key=eq.${encodeURIComponent(licenseKey)}`,
      schema: "public",
      body: {
        last_validation_at: new Date().toISOString(),
        device_id: getMobileDeviceId(),
      },
    });
  } catch (err) {
    console.warn("[SupabaseSync] Heartbeat:", err.message);
  }
}

// =============================================
// MAPEAMENTO LOCAL ↔ CLOUD
// =============================================

function toBool(v) {
  return v !== false && v !== 0 && v !== "0";
}

async function mapProdutoToCloud(p, licenseKey) {
  const catCloudId = p.categoria_id ? await resolveCloudId("categoria", p.categoria_id) : null;
  return {
    license_key: licenseKey,
    client_offline_id: isOfflineId(p.id) ? String(p.id) : p._cloud_id ? null : String(p.id),
    nome: p.nome,
    tipo_produto: p.tipo_produto || "Unidade",
    unidade_medida: p.unidade_medida || "Unidade",
    qtd_por_caixa: Number(p.qtd_por_caixa) || 1,
    preco_venda: Number(p.preco_venda ?? p.preco ?? 0),
    preco_custo: Number(p.preco_custo ?? p.custo ?? 0),
    preco_compra_caixa: Number(p.preco_compra_caixa ?? 0),
    preco_venda_caixa: Number(p.preco_venda_caixa ?? 0),
    stock: Number(p.stock ?? 0),
    stock_minimo: Number(p.stock_minimo ?? p.stockMin ?? 10),
    tamanho: p.tamanho || null,
    marca: p.marca || null,
    descricao: p.descricao || null,
    codigo_barras: p.codigo_barras || null,
    lote: p.lote || null,
    data_fabricacao: p.data_fabricacao || null,
    data_validade: p.data_validade || null,
    categoria_id: catCloudId,
    ativo: toBool(p.ativo),
  };
}

function mapProdutoFromCloud(row) {
  return {
    id: row.client_offline_id || row.id,
    _cloud_id: row.id,
    nome: row.nome,
    tipo_produto: row.tipo_produto,
    unidade_medida: row.unidade_medida,
    qtd_por_caixa: row.qtd_por_caixa,
    preco: Number(row.preco_venda),
    preco_venda: Number(row.preco_venda),
    preco_custo: Number(row.preco_custo),
    custo: Number(row.preco_custo),
    preco_compra_caixa: Number(row.preco_compra_caixa),
    preco_venda_caixa: Number(row.preco_venda_caixa),
    stock: Number(row.stock),
    stock_minimo: Number(row.stock_minimo),
    stockMin: Number(row.stock_minimo),
    tamanho: row.tamanho || "",
    marca: row.marca || "",
    descricao: row.descricao || "",
    codigo_barras: row.codigo_barras || "",
    lote: row.lote || "",
    data_fabricacao: row.data_fabricacao || "",
    data_validade: row.data_validade || "",
    categoria_id: row.categoria_id,
    ativo: row.ativo,
    _offline: false,
  };
}

function mapCategoriaToCloud(c, licenseKey) {
  return {
    license_key: licenseKey,
    client_offline_id: isOfflineId(c.id) ? String(c.id) : null,
    nome: c.nome,
    ativo: toBool(c.ativo),
  };
}

function mapCategoriaFromCloud(row) {
  return {
    id: row.client_offline_id || row.id,
    _cloud_id: row.id,
    nome: row.nome,
    ativo: row.ativo,
    _offline: false,
  };
}

async function mapFuncionarioToCloud(u, licenseKey) {
  const row = {
    license_key: licenseKey,
    client_offline_id: isOfflineId(u.id) ? String(u.id) : null,
    nome: u.nome,
    email: u.email,
    role: u.role === "super" ? "gestor" : u.role || "vendedor",
    permissoes: Array.isArray(u.permissoes) ? u.permissoes : [],
    ativo: toBool(u.ativo),
    is_license_owner: !!u.is_license_owner,
  };
  if (u.senha) row.senha_hash = await hashPassword(u.senha);
  else if (u._offline_password_hash && !u._offline_password_hash.startsWith("$2")) {
    row.senha_hash = await hashPassword(u._offline_password_hash);
  }
  return row;
}

function mapFuncionarioFromCloud(row) {
  return {
    id: row.client_offline_id || row.id,
    _cloud_id: row.id,
    nome: row.nome,
    email: row.email,
    role: row.role,
    permissoes: row.permissoes,
    ativo: row.ativo,
    is_license_owner: row.is_license_owner,
    _offline: false,
  };
}

function mapEmpresaToCloud(e, licenseKey) {
  return {
    license_key: licenseKey,
    nome: e.nome,
    cnpj: e.cnpj || null,
    endereco: e.endereco || null,
    telefone: e.telefone || null,
    email: e.email || null,
    background_image: e.background_image || null,
    bi: e.bi || null,
    empresario_nome: e.empresario_nome || null,
    ativo: toBool(e.ativo),
  };
}

function mapEmpresaFromCloud(row) {
  return {
    id: 1,
    _cloud_id: row.id,
    nome: row.nome,
    cnpj: row.cnpj,
    endereco: row.endereco,
    telefone: row.telefone,
    email: row.email,
    background_image: row.background_image,
    bi: row.bi,
    empresario_nome: row.empresario_nome,
    ativo: row.ativo,
  };
}

function mapVendaToCloud(v, licenseKey) {
  return {
    license_key: licenseKey,
    client_offline_id: isOfflineId(v.id) || typeof v.id === "number" ? `venda_${v.id}` : String(v.id),
    total: Number(v.total || 0),
    lucro: Number(v.lucro || 0),
    status: v.status || "concluida",
    metodo_pagamento: v.metodo_pagamento || "dinheiro",
    status_pagamento: v.status_pagamento || "pago",
    cliente_nome: v.cliente_nome || "Cliente balcão",
    cliente_contacto: v.cliente_contacto || null,
    valor_recebido: Number(v.valor_recebido || 0),
    troco: Number(v.troco || 0),
    produtos_json: v.produtos || v.itens || null,
    criado_em: v.criado_em || new Date().toISOString(),
  };
}

function mapVendaFromCloud(row) {
  return {
    id: row.client_offline_id?.replace("venda_", "") || row.id,
    _cloud_id: row.id,
    total: Number(row.total),
    lucro: Number(row.lucro),
    status: row.status,
    metodo_pagamento: row.metodo_pagamento,
    status_pagamento: row.status_pagamento,
    cliente_nome: row.cliente_nome,
    cliente_contacto: row.cliente_contacto,
    valor_recebido: Number(row.valor_recebido),
    troco: Number(row.troco),
    produtos: row.produtos_json,
    criado_em: row.criado_em,
    _offline: false,
  };
}

function mapMovimentoToCloud(m, licenseKey) {
  return {
    license_key: licenseKey,
    client_offline_id: typeof m.id === "number" ? `mov_${m.id}` : String(m.id),
    tipo: m.tipo,
    quantidade: Number(m.quantidade || 0),
    preco_unitario: m.preco_unitario != null ? Number(m.preco_unitario) : null,
    total: m.total != null ? Number(m.total) : null,
    descricao: m.descricao || null,
    criado_em: m.criado_em || new Date().toISOString(),
  };
}

function mapMovimentoFromCloud(row) {
  return {
    id: row.client_offline_id?.replace("mov_", "") || row.id,
    _cloud_id: row.id,
    produto_id: row.produto_id,
    tipo: row.tipo,
    quantidade: Number(row.quantidade),
    preco_unitario: row.preco_unitario,
    total: row.total,
    descricao: row.descricao,
    criado_em: row.criado_em,
    _offline: false,
  };
}

function mapReservaToCloud(r, licenseKey) {
  return {
    license_key: licenseKey,
    client_offline_id: isOfflineId(r.id) ? String(r.id) : String(r.id),
    quantidade: Number(r.quantidade || 0),
    titular: r.titular || null,
    bi: r.bi || null,
    status: r.status || "Activa",
    criado_em: r.criado_em || new Date().toISOString(),
  };
}

function mapReservaFromCloud(row) {
  return {
    id: row.client_offline_id || row.id,
    _cloud_id: row.id,
    produto_id: row.produto_id,
    quantidade: Number(row.quantidade),
    titular: row.titular,
    bi: row.bi,
    status: row.status,
    criado_em: row.criado_em,
    atualizado_em: row.atualizado_em,
    _offline: false,
  };
}

function mapCaixaToCloud(c, licenseKey) {
  return {
    license_key: licenseKey,
    client_offline_id: isOfflineId(c.id) ? String(c.id) : String(c.id),
    valor_inicial: Number(c.valor_inicial || 0),
    valor_fechamento: c.valor_fechamento != null ? Number(c.valor_fechamento) : null,
    valor_esperado: c.valor_esperado != null ? Number(c.valor_esperado) : null,
    diferenca: c.diferenca != null ? Number(c.diferenca) : null,
    status: c.status || "aberto",
    observacoes: c.observacoes || null,
    aberto_em: c.aberto_em || new Date().toISOString(),
    fechado_em: c.fechado_em || null,
  };
}

function mapCaixaFromCloud(row) {
  return {
    id: row.client_offline_id || row.id,
    _cloud_id: row.id,
    valor_inicial: Number(row.valor_inicial),
    valor_fechamento: row.valor_fechamento,
    valor_esperado: row.valor_esperado,
    diferenca: row.diferenca,
    status: row.status,
    observacoes: row.observacoes,
    aberto_em: row.aberto_em,
    fechado_em: row.fechado_em,
    _offline: false,
  };
}

function mapFinanceiroToCloud(f, licenseKey) {
  return {
    license_key: licenseKey,
    client_offline_id: isOfflineId(f.id) ? String(f.id) : String(f.id),
    tipo: f.tipo,
    categoria: f.categoria,
    valor: Number(f.valor || 0),
    metodo_pagamento: f.metodo_pagamento || null,
    entidade_nome: f.entidade_nome || null,
    observacao: f.observacao || null,
    data: f.data || f.criado_em || new Date().toISOString(),
  };
}

function mapFinanceiroFromCloud(row) {
  return {
    id: row.client_offline_id || row.id,
    _cloud_id: row.id,
    tipo: row.tipo,
    categoria: row.categoria,
    valor: Number(row.valor),
    metodo_pagamento: row.metodo_pagamento,
    entidade_nome: row.entidade_nome,
    observacao: row.observacao,
    data: row.data,
    criado_em: row.created_at || row.data,
    _offline: false,
  };
}

// =============================================
// PUSH (local → Supabase)
// =============================================

const ENTITY_TABLE = {
  produto: "produtos",
  categoria: "categorias",
  funcionario: "funcionarios",
  empresa: "empresas",
  venda: "vendas",
  movimento: "movimentacoes_stock",
  reserva: "reservas",
  caixa: "caixas",
  financeiro: "financeiro",
};

const ENTITY_MAPPER_TO_CLOUD = {
  produto: mapProdutoToCloud,
  categoria: mapCategoriaToCloud,
  funcionario: mapFuncionarioToCloud,
  empresa: mapEmpresaToCloud,
  venda: mapVendaToCloud,
  movimento: mapMovimentoToCloud,
  reserva: mapReservaToCloud,
  caixa: mapCaixaToCloud,
  financeiro: mapFinanceiroToCloud,
};

export function schedulePush(entityType, record, operation = "upsert") {
  if (!isSupabaseSyncEnabled() || !navigator.onLine) return;
  const key = `${entityType}:${record?.id ?? "empresa"}`;
  _pushQueue.set(key, { entityType, record, operation });
  clearTimeout(_pushTimer);
  _pushTimer = setTimeout(() => flushPushQueue(), 400);
}

export async function flushPushQueue() {
  if (!isSupabaseSyncEnabled() || !navigator.onLine) return;
  const licenseKey = getLicenseKey();
  if (!licenseKey) return;

  const items = [..._pushQueue.values()];
  _pushQueue.clear();

  for (const item of items) {
    try {
      await pushEntity(item.entityType, item.record, item.operation);
    } catch (err) {
      console.error(`[SupabaseSync] Push ${item.entityType} falhou:`, err.message);
    }
  }
}

export async function pushEntity(entityType, record, operation = "upsert") {
  if (!isSupabaseSyncEnabled() || !navigator.onLine) return null;
  const licenseKey = getLicenseKey();
  if (!licenseKey) return null;

  const table = ENTITY_TABLE[entityType];
  const mapper = ENTITY_MAPPER_TO_CLOUD[entityType];
  if (!table || !mapper) return null;

  if (operation === "delete") {
    const cloudId = record._cloud_id || (await resolveCloudId(entityType, record.id));
    if (cloudId) {
      await supabaseRest(table, {
        method: "PATCH",
        query: `?id=eq.${cloudId}`,
        body: { deleted_at: new Date().toISOString(), ativo: false },
      });
    }
    return null;
  }

  const row = await mapper(record, licenseKey);
  const cloudId = record._cloud_id || (await resolveCloudId(entityType, record.id));

  if (cloudId) {
    await supabaseRest(table, {
      method: "PATCH",
      query: `?id=eq.${cloudId}`,
      body: row,
    });
    return cloudId;
  }

  const inserted = await supabaseRest(table, {
    method: "POST",
    body: row,
    prefer: "return=representation",
  });

  const result = Array.isArray(inserted) ? inserted[0] : inserted;
  if (result?.id && record.id != null) {
    await setCloudId(entityType, record.id, result.id);
    await updateLocalCloudId(entityType, record.id, result.id);
  }
  return result?.id || null;
}

async function updateLocalCloudId(entityType, localId, cloudId) {
  switch (entityType) {
    case "produto":
      await updateProdutoOffline(localId, { _cloud_id: cloudId, _offline: false });
      break;
    case "categoria": {
      const cats = await getCategoriasOffline();
      const idx = cats.findIndex((c) => String(c.id) === String(localId));
      if (idx >= 0) {
        cats[idx] = { ...cats[idx], _cloud_id: cloudId, _offline: false };
        await saveCategorias(cats);
      }
      break;
    }
    case "funcionario":
      await upsertUsuarioOffline({ id: localId, _cloud_id: cloudId, _offline: false });
      break;
    default:
      break;
  }
}

export async function pushAllLocalChanges() {
  if (!isSupabaseSyncEnabled() || !navigator.onLine) return;
  const licenseKey = getLicenseKey();
  if (!licenseKey) return;

  console.log("[SupabaseSync] Push completo iniciado...");

  const empresa = await getEmpresaOffline();
  if (empresa) await pushEntity("empresa", empresa);

  for (const c of await getCategoriasOffline()) {
    if (c._offline || isOfflineId(c.id) || !c._cloud_id) await pushEntity("categoria", c);
  }

  for (const p of await getProdutosOffline()) {
    if (p._offline || isOfflineId(p.id) || !p._cloud_id) await pushEntity("produto", p);
  }

  for (const u of await getUsuariosOffline()) {
    if (u.role === "super") continue;
    if (u._offline || isOfflineId(u.id) || !u._cloud_id) await pushEntity("funcionario", u);
  }

  for (const v of await getVendasOffline()) {
    if (v._offline || !v._cloud_id) await pushEntity("venda", v);
  }

  for (const m of await getMovimentosOffline()) {
    if (m._offline || !m._cloud_id) await pushEntity("movimento", m);
  }

  for (const r of await getReservasOffline()) {
    if (r._offline || !r._cloud_id) await pushEntity("reserva", r);
  }

  for (const c of await getHistoricoCaixasOffline()) {
    if (c._offline || !c._cloud_id) await pushEntity("caixa", c);
  }

  for (const f of await getFinanceiroOffline()) {
    if (f._offline || !f._cloud_id) await pushEntity("financeiro", f);
  }

  await setMeta("supabase_last_push", new Date().toISOString());
  console.log("[SupabaseSync] Push completo concluído.");
}

// =============================================
// PULL (Supabase → local)
// =============================================

const ENTITY_MAPPER_FROM_CLOUD = {
  empresas: (rows) => rows.map(mapEmpresaFromCloud),
  categorias: (rows) => rows.map(mapCategoriaFromCloud),
  produtos: (rows) => rows.map(mapProdutoFromCloud),
  funcionarios: (rows) => rows.map(mapFuncionarioFromCloud),
  vendas: (rows) => rows.map(mapVendaFromCloud),
  movimentacoes_stock: (rows) => rows.map(mapMovimentoFromCloud),
  reservas: (rows) => rows.map(mapReservaFromCloud),
  caixas: (rows) => rows.map(mapCaixaFromCloud),
  financeiro: (rows) => rows.map(mapFinanceiroFromCloud),
};

async function fetchTableSince(table, licenseKey, since) {
  const sinceISO = since || "1970-01-01T00:00:00Z";
  const query = `?license_key=eq.${encodeURIComponent(licenseKey)}&updated_at=gte.${encodeURIComponent(sinceISO)}&deleted_at=is.null&select=*`;
  try {
    return (await supabaseRest(table, { query })) || [];
  } catch (err) {
    // Tabelas com criado_em em vez de updated_at para filtro inicial
    const fallbackQuery = `?license_key=eq.${encodeURIComponent(licenseKey)}&deleted_at=is.null&select=*`;
    return (await supabaseRest(table, { query: fallbackQuery })) || [];
  }
}

async function mergeRemoteTable(table, rows) {
  const mapper = ENTITY_MAPPER_FROM_CLOUD[table];
  if (!mapper || !rows?.length) return;

  const mapped = mapper(rows);

  switch (table) {
    case "empresas":
      if (mapped[0]) await saveEmpresa(mapped[0]);
      break;
    case "categorias": {
      const local = await getCategoriasOffline();
      await saveCategorias(mergeByCloudId(local, mapped));
      break;
    }
    case "produtos": {
      const local = await getProdutosOffline();
      await saveProdutos(mergeByCloudId(local, mapped));
      break;
    }
    case "funcionarios": {
      const local = await getUsuariosOffline();
      const merged = mergeByCloudId(local, mapped);
      await saveUsuarios(merged);
      break;
    }
    case "vendas": {
      const local = await getVendasOffline();
      await saveVendas(mergeByCloudId(local.filter((v) => !v._offline), mapped));
      break;
    }
    case "movimentacoes_stock": {
      const local = await getMovimentosOffline();
      await saveMovimentos(mergeByCloudId(local.filter((m) => !m._offline), mapped));
      break;
    }
    case "reservas":
      await saveReservas(mapped);
      break;
    case "caixas": {
      const local = await getHistoricoCaixasOffline();
      await saveCaixas(mergeByCloudId(local, mapped));
      break;
    }
    case "financeiro":
      await saveFinanceiro(mapped);
      break;
    default:
      break;
  }

  for (const row of rows) {
    const entityType = table.replace(/s$/, "").replace("movimentacoes_stock", "movimento");
    const localId = row.client_offline_id || row.id;
    await setCloudId(entityType, localId, row.id);
  }
}

function mergeByCloudId(local, remote) {
  const map = new Map();

  for (const item of local) {
    const key = item._cloud_id || String(item.id);
    map.set(key, { ...item });
  }

  for (const item of remote) {
    const key = item._cloud_id || String(item.id);
    const existing = [...map.values()].find(
      (e) =>
        e._cloud_id === item._cloud_id ||
        String(e.id) === String(item.id) ||
        (item._cloud_id && e._cloud_id === item._cloud_id)
    );
    if (existing) {
      const existingKey = existing._cloud_id || String(existing.id);
      map.set(existingKey, { ...existing, ...item, _offline: false });
    } else {
      map.set(key, item);
    }
  }

  return Array.from(map.values());
}

export async function pullAllChanges(since = null) {
  if (!isSupabaseSyncEnabled() || !navigator.onLine) return false;
  const licenseKey = getLicenseKey();
  if (!licenseKey) return false;
  if (_pullInProgress) return false;

  _pullInProgress = true;
  try {
    const sinceISO = since || (await getMeta("supabase_last_pull")) || "1970-01-01T00:00:00Z";
    console.log("[SupabaseSync] Pull desde:", sinceISO);

    for (const table of SYNC_TABLES) {
      const rows = await fetchTableSince(table, licenseKey, sinceISO);
      if (rows.length) {
        console.log(`[SupabaseSync] Pull ${table}: ${rows.length} registos`);
        await mergeRemoteTable(table, rows);
      }
    }

    await setMeta("supabase_last_pull", new Date().toISOString());
    return true;
  } finally {
    _pullInProgress = false;
  }
}

export async function onLoginSync(licenseKey) {
  setLicenseKey(licenseKey);
  await registerDevice(licenseKey);
  await pullAllChanges("1970-01-01T00:00:00Z");
  await pushAllLocalChanges();
  await setMeta("supabase_last_full_sync", new Date().toISOString());
}

// =============================================
// REALTIME (Supabase → local automático)
// =============================================

export async function startRealtimeSync(onChange) {
  if (!isSupabaseSyncEnabled() || !navigator.onLine) return;
  const licenseKey = getLicenseKey();
  if (!licenseKey) return;

  await stopRealtimeSync();
  _onRemoteChange = onChange;

  try {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    const supabase = createClient(SUPABASE_MOBILE_URL, getSupabaseAnonKey(), {
      realtime: { params: { eventsPerSecond: 5 } },
    });

    _realtimeChannel = supabase.channel(`mobile-sync-${licenseKey}`);

    for (const table of REALTIME_TABLES) {
      _realtimeChannel.on(
        "postgres_changes",
        {
          event: "*",
          schema: MOBILE_SYNC_SCHEMA,
          table,
          filter: `license_key=eq.${licenseKey}`,
        },
        (payload) => handleRealtimeEvent(table, payload)
      );
    }

    _realtimeChannel.subscribe((status) => {
      console.log("[SupabaseSync] Realtime status:", status);
    });
  } catch (err) {
    console.warn("[SupabaseSync] Realtime indisponível, usando polling:", err.message);
    startPollingSync(onChange);
  }
}

let _pollInterval = null;

function startPollingSync(onChange) {
  if (_pollInterval) return;
  _pollInterval = setInterval(async () => {
    if (!navigator.onLine) return;
    const changed = await pullAllChanges();
    if (changed && onChange) onChange({ source: "poll" });
  }, 30000);
}

export async function stopRealtimeSync() {
  if (_realtimeChannel) {
    try {
      await _realtimeChannel.unsubscribe();
    } catch (_) {
      /* ignore */
    }
    _realtimeChannel = null;
  }
  if (_pollInterval) {
    clearInterval(_pollInterval);
    _pollInterval = null;
  }
}

async function handleRealtimeEvent(table, payload) {
  const row = payload.new || payload.old;
  if (!row) return;

  console.log(`[SupabaseSync] Realtime ${payload.eventType} em ${table}`);

  if (payload.eventType === "DELETE" || row.deleted_at) {
    await handleRemoteDelete(table, row);
  } else {
    await mergeRemoteTable(table, [row]);
  }

  if (_onRemoteChange) {
    _onRemoteChange({ table, event: payload.eventType, source: "realtime" });
  }

  window.dispatchEvent(
    new CustomEvent("biz-supabase-sync", {
      detail: { table, event: payload.eventType },
    })
  );
}

async function handleRemoteDelete(table, row) {
  const cloudId = row.id;
  switch (table) {
    case "produtos": {
      const produtos = await getProdutosOffline();
      await saveProdutos(produtos.filter((p) => p._cloud_id !== cloudId && String(p.id) !== cloudId));
      break;
    }
    case "categorias": {
      const cats = await getCategoriasOffline();
      await saveCategorias(cats.filter((c) => c._cloud_id !== cloudId));
      break;
    }
    case "funcionarios": {
      const users = await getUsuariosOffline();
      await saveUsuarios(users.filter((u) => u._cloud_id !== cloudId));
      break;
    }
    default:
      break;
  }
}

// =============================================
// SYNC COMPLETO (push + pull)
// =============================================

export async function fullSupabaseSync() {
  if (!isSupabaseSyncEnabled() || !navigator.onLine) return { pushed: false, pulled: false };
  await pushAllLocalChanges();
  const pulled = await pullAllChanges();
  await updateDeviceSyncTimestamps();
  return { pushed: true, pulled };
}

async function updateDeviceSyncTimestamps() {
  const licenseKey = getLicenseKey();
  if (!licenseKey) return;
  try {
    await supabaseRest("devices", {
      method: "PATCH",
      query: `?license_key=eq.${encodeURIComponent(licenseKey)}&device_id=eq.${encodeURIComponent(getMobileDeviceId())}`,
      body: {
        last_sync_at: new Date().toISOString(),
        last_push_at: new Date().toISOString(),
        last_pull_at: new Date().toISOString(),
      },
    });
  } catch (_) {
    /* ignore */
  }
}

export async function getSupabaseSyncStatus() {
  return {
    enabled: isSupabaseSyncEnabled(),
    configured: isSupabaseSyncConfigured(),
    licenseKey: getLicenseKey(),
    deviceId: getMobileDeviceId(),
    lastPush: await getMeta("supabase_last_push"),
    lastPull: await getMeta("supabase_last_pull"),
    lastFullSync: await getMeta("supabase_last_full_sync"),
  };
}

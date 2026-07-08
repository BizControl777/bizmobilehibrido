import { api } from "./api.js";
import { STATE, setDataCallbacks, navigateTo, PAGES, setInitVendedorCallback, doLogin, logout, restoreSession } from "./app.js";
import { initCartHelpers, renderCart, setCartState, showNotification } from "./paginas/helpers.js";
import { initVendedorPages, syncVendedorProdutos } from "./paginas/vendedor.js";
import { initGestorPages } from "./paginas/gestor.js";
import { initSuperPages } from "./paginas/super.js";
import { debounce } from "./utils.js";

import { initTheme } from "./theme.js";
import { ensureWebApiReady } from "./web-api-bridge.js";

// Inicializar preferências
initTheme();

// Estado reativo — inicia vazio; dados reais vêm do backend / IndexedDB após login
let currentProdutos = [];
let currentVendas = [];

// Wrappers para atualizar estado
function setProdutos(newProdutos) {
  const arr = Array.isArray(newProdutos) ? newProdutos : [];
  currentProdutos.length = 0;
  currentProdutos.push(...arr);
  
  syncVendedorProdutos(currentProdutos);
  const ca = document.getElementById("content-area");
  if (ca && STATE.currentPage && PAGES[STATE.currentPage]) {
    ca.innerHTML = "";
    PAGES[STATE.currentPage](ca);
  }
}

function setVendas(newVendas) {
  const arr = Array.isArray(newVendas) ? newVendas : [];
  currentVendas.length = 0;
  currentVendas.push(...arr);
}

function setCart(newCart) {
  STATE.cart = Array.isArray(newCart) ? newCart : [];
  setCartState(STATE.cart);
  renderCart();
}

const formatSaleFromMovement = (movement) => {
  const data = movement.criado_em ? movement.criado_em.split("T")[0] : movement.data?.split(" ")[0] || "";
  const quantidade = Number(movement.quantidade || 0);
  const precoUnitario = Number(movement.preco_unitario || 0);
  const custoUnitario = Number(movement.produto_preco_custo || 0);
  const total = Number(movement.total || precoUnitario * quantidade);

  return {
    id: movement.id,
    data,
    vendedor: movement.usuario_nome || "—",
    produtos: [
      {
        nome: movement.produto_nome || "—",
        qty: quantidade,
        preco: precoUnitario,
      },
    ],
    total,
    lucro: Math.max(0, total - custoUnitario * quantidade),
  };
};

const formatSaleFromVenda = (venda) => {
  const data = venda.criado_em
    ? String(venda.criado_em).split("T")[0].split(" ")[0]
    : (venda.data_venda ? String(venda.data_venda).split("T")[0].split(" ")[0] : venda.data || "");
  return {
    id: venda.id,
    data,
    criado_em: venda.criado_em,
    usuario_id: venda.usuario_id,
    vendedor: venda.vendedor || venda.usuario_nome || "—",
    produtos: Array.isArray(venda.produtos) ? venda.produtos : [],
    total: Number(venda.total || 0),
    lucro: Number(venda.lucro || 0),
    metodo_pagamento: venda.metodo_pagamento || "dinheiro",
    status_pagamento: venda.status_pagamento || "pago",
    cliente_nome: venda.cliente_nome || "Cliente balcão",
    cliente_contacto: venda.cliente_contacto || "",
    valor_recebido: Number(venda.valor_recebido || 0),
    troco: Number(venda.troco || 0),
  };
};

const syncBackendData = async () => {
  if (!window.api) return;

  try {
    const produtos = await window.api.getProdutos();
    setProdutos(produtos);
  } catch (error) {
    if (String(error?.message || "") !== "STALE_REQUEST_IGNORED") {
      console.error("Erro ao carregar produtos do backend:", error);
    }
  }

  try {
    const vendasRows = window.api.getVendas ? await window.api.getVendas() : null;
    const vendas = Array.isArray(vendasRows)
      ? vendasRows.map(formatSaleFromVenda)
      : (await window.api.getMovimentos()).filter((m) => m.tipo === "venda").map(formatSaleFromMovement);
    setVendas(vendas);
  } catch (error) {
    console.error("Erro ao carregar vendas do backend:", error);
  }
};

function initVendedorAfterLogin(user) {
  initVendedorPages(STATE.cart, setCart, currentProdutos, setProdutos, user, currentVendas, setVendas);
  initGestorPages(currentProdutos, setProdutos, currentVendas, setVendas, user);
}

setDataCallbacks(currentProdutos, setProdutos, currentVendas, setVendas);
setInitVendedorCallback(async (user) => {
  await syncBackendData();
  initVendedorAfterLogin(user);
});

// Refresh automático quando Supabase sync recebe alterações remotas
window.addEventListener("biz-supabase-sync", () => {
  if (STATE.currentUser) {
    void syncBackendData();
  }
});
initCartHelpers(STATE.cart, setCart);
initGestorPages(currentProdutos, setProdutos, currentVendas, setVendas, null);
initSuperPages();

window.debounce = debounce;

window.fetchProductImageWrapper = async function() {
  const name = (document.getElementById("p-nome") || {}).value || "";
  const input = document.getElementById("p-image") || {};
  const preview = document.getElementById("p-image-preview");
  if (!preview || !input) return;
  let url = input.value && input.value.trim();
  if (!url && name) {
    url = `https://source.unsplash.com/400x300/?${encodeURIComponent(name)}`;
  }
  const saveBtn = document.getElementById("p-save-local");
  if (!url) {
    preview.style.display = "none";
    if (saveBtn) saveBtn.style.display = "none";
    return;
  }
  preview.src = url;
  preview.style.display = "block";
  if (saveBtn) saveBtn.style.display = "inline-flex";
  input.value = url;
};

window.saveImageToDiskWrapper = async function() {
  try {
    const url = (document.getElementById("p-image") || {}).value;
    if (!url) {
       if (window.showNotificationWrapper) window.showNotificationWrapper("Nenhuma imagem para salvar", "warning");
       return;
    }
    const resp = await fetch(url);
    if (!resp.ok) {
       if (window.showNotificationWrapper) window.showNotificationWrapper("Falha ao baixar a imagem", "error");
       return;
    }
    const blob = await resp.blob();
    const nomeBase = ((document.getElementById("p-nome") || {}).value || "image").replace(/[^a-z0-9\-]/gi, "_");
    const ext = (blob.type.split("/")[1] || "png").split("+")[0];
    const fileName = `${nomeBase}.${ext}`;

    if (window.showSaveFilePicker) {
      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: "Image", accept: { [blob.type]: ["." + ext] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      if (window.showNotificationWrapper) window.showNotificationWrapper("Imagem salva: " + handle.name, "success");
      return;
    }

    if (window.showDirectoryPicker) {
      const dir = await window.showDirectoryPicker();
      const fh = await dir.getFileHandle(fileName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(blob);
      await writable.close();
      if (window.showNotificationWrapper) window.showNotificationWrapper("Imagem salva: " + fileName, "success");
      return;
    }

    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    if (window.showNotificationWrapper) window.showNotificationWrapper("Download iniciado: " + fileName, "info");
  } catch (e) {
    console.error(e);
    if (window.showNotificationWrapper) window.showNotificationWrapper("Erro ao salvar imagem: " + e.message, "error");
  }
};

(function attachAutoImage() {
  const nameEl = document.getElementById("p-nome");
  const auto = document.getElementById("p-autoimage");
  if (!nameEl || !auto) return;
  const deb = debounce(() => {
    if (auto.checked) window.fetchProductImageWrapper();
  }, 600);
  nameEl.addEventListener("input", deb);
})();

document.addEventListener("click", (e) => {
  if (e.target.id === "modal-overlay") window.closeModal();
});

function wireLoginUi() {
  const submit = document.getElementById("login-submit-btn");
  console.log("wireLoginUi: botão submit encontrado?", !!submit);
  if (submit) {
    submit.addEventListener("click", (ev) => {
      ev.preventDefault();
      console.log("Botão de login clicado");
      void doLogin();
    });
  }
  const pass = document.getElementById("login-pass");
  const user = document.getElementById("login-user");
  const onEnter = (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      console.log("Enter pressionado no campo de login");
      void doLogin();
    }
  };
  if (pass) pass.addEventListener("keydown", onEnter);
  if (user) user.addEventListener("keydown", onEnter);

  const out = document.getElementById("logout-btn");
  if (out) {
    out.addEventListener("click", (ev) => {
      ev.preventDefault();
      logout();
    });
  }
}

function hideAppSplash() {
  const splash = document.getElementById("app-splash");
  if (!splash) return;
  splash.classList.add("hidden");
  setTimeout(() => splash.remove(), 400);
}

async function checkLicenseAndInit() {
  const licenseScreen = document.getElementById("license-screen");
  const loginScreen = document.getElementById("login-screen");

  try {
    // Bypass de ativação: sempre ir direto para o ecrã de login
    if (licenseScreen) licenseScreen.classList.add("hidden");
    if (loginScreen) loginScreen.classList.remove("hidden");
    wireLoginUi();
    await restoreSession();
  } catch (err) {
    console.error("Erro ao iniciar sistema (bypass ativação):", err);
    if (loginScreen) loginScreen.classList.remove("hidden");
    wireLoginUi();
    await restoreSession();
  } finally {
    hideAppSplash();
  }
}

function setupActivationListener() {
  const activateBtn = document.getElementById("activate-btn");
  activateBtn?.addEventListener("click", async () => {
    const key = document.getElementById("license-key").value.trim();
    const company = document.getElementById("license-company").value.trim();
    const phone = document.getElementById("license-phone").value.trim();

    if (!key) return showNotification("Insira a chave de licença.", "warning");

    activateBtn.disabled = true;
    activateBtn.textContent = "Ativando...";

    // Limpar token antigo para evitar conflitos na ativação/licenciamento
    localStorage.removeItem("auth_token");
    localStorage.removeItem("biz_user");

    try {
      const activationResult = await api.activateLicense(key, company, phone);

      const isActivationOk = (() => {
        if (activationResult == null) return true;
        if (typeof activationResult === "string") {
          const txt = activationResult.toLowerCase();
          return txt.includes("active") || txt.includes("ativ") || txt.includes("sucesso");
        }
        if (typeof activationResult === "object") {
          if (activationResult.status && String(activationResult.status).toLowerCase() === "active") return true;
          if (activationResult.status && String(activationResult.status).toLowerCase() === "ok") return true;
          if (activationResult.message && String(activationResult.message).toLowerCase().includes("ativ")) return true;
          return Boolean(activationResult.success) || Boolean(activationResult.activated);
        }
        return false;
      })();

      if (isActivationOk) {
        showNotification("Sistema ativado com sucesso!", "success");
        setTimeout(() => window.location.reload(), 1500);
      } else {
        console.warn("[ACTIVATE] Resposta inesperada na ativação:", activationResult);
        showNotification("Ativação concluída (resposta inesperada).", "warning");
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch (err) {
      showNotification(err.message || "Erro na ativação", "error");
      activateBtn.disabled = false;
      activateBtn.textContent = "Ativar Agora";
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    void checkLicenseAndInit();
  });
} else {
  void checkLicenseAndInit();
}

console.log("BizController 360 inicializado!");

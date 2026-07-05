import { fmt, printHtml, jsId } from "../utils.js";
import { STATE, syncCaixaStatus } from "../app.js";
import { showNotification, showModal, closeModal, showConfirmModal } from "./helpers.js";

export async function renderCaixa(el) {
  await syncCaixaStatus();
  
  const isAberto = STATE.caixa && STATE.caixa.status === "aberto";
  
  el.innerHTML = ""; // Limpar antes de renderizar

  if (!isAberto) {
    if (STATE.role === "vendedor") {
      // Buscar histórico para ver se o ÚLTIMO caixa pode ser reaberto
      let historico = [];
      try {
        historico = await window.api.getHistoricoCaixas();
      } catch (e) {}

      const ultimoCaixa = historico[0]; // O primeiro é o mais recente devido ao ORDER BY DESC
      
      let podeReabrir = false;
      if (ultimoCaixa && ultimoCaixa.status === 'fechado') {
        const fechadoEm = new Date(ultimoCaixa.fechado_em).getTime();
        const agora = new Date().getTime();
        const horasPassadas = (agora - fechadoEm) / (1000 * 60 * 60);
        if (horasPassadas <= 4) podeReabrir = true;
      }

      if (podeReabrir) {
        renderOpcoesAbertura(el, ultimoCaixa);
      } else {
        renderAbertura(el);
      }
    } else {
      el.innerHTML = `
        <div class="page-header">
          <div class="page-title"><i class="fa-solid fa-cash-register" style="margin-right:8px"></i> Gestão de Caixa</div>
          <div class="page-sub">Nenhum caixa aberto no momento.</div>
        </div>
        <div class="alert-card alert-info"><i class="fa-solid fa-circle-info"></i> Aguarde que um vendedor inicie a abertura do caixa para visualizar o dashboard em tempo real.</div>
      `;
    }
  } else {
    await renderDashboardCaixa(el);
  }

  const historyEl = document.createElement("div");
  historyEl.style.marginTop = "30px";
  el.appendChild(historyEl);
  renderHistorico(historyEl);
}

function renderAbertura(el) {
  el.innerHTML = `
    <div class="page-header">
      <div class="page-title"><i class="fa-solid fa-lock-open" style="margin-right:8px"></i> Abrir Novo Caixa</div>
      <div class="page-sub">Inicie um novo turno registrando o valor inicial.</div>
    </div>
    <div class="card" style="max-width: 500px; margin: 20px auto;">
      <div class="form-row">
        <div class="field">
          <label>Valor Inicial (Dinheiro)</label>
          <input id="cx-valor-inicial" type="number" min="0" step="0.01" value="0.00" style="font-size: 20px; font-weight: bold; text-align: center; color: var(--accent)"/>
        </div>
      </div>
      <div style="margin-top: 20px">
        <button class="btn btn-green" id="btn-abrir-caixa" style="width: 100%; justify-content: center; padding: 15px;">
          <i class="fa-solid fa-check" style="margin-right:8px"></i> Abrir Caixa agora
        </button>
      </div>
    </div>
  `;

  document.getElementById("btn-abrir-caixa")?.addEventListener("click", async () => {
    const valor = parseFloat(document.getElementById("cx-valor-inicial")?.value || 0);
    try {
      await window.api.abrirCaixa(valor);
      showNotification("Caixa aberto com sucesso!", "success");
      const ca = document.getElementById("content-area");
      if (ca) renderCaixa(ca);
    } catch (err) {
      showNotification(err.message, "error");
    }
  });
}

function renderOpcoesAbertura(el, ultimoCaixa) {
  el.innerHTML = `
    <div class="page-header">
      <div class="page-title"><i class="fa-solid fa-cash-register" style="margin-right:8px"></i> Gestão de Turno</div>
      <div class="page-sub">O que deseja fazer agora?</div>
    </div>
    <div class="caixa-opcoes-grid">
      <div class="card" style="border-top: 4px solid var(--accent2); text-align: center;">
        <div style="font-size: 30px; color: var(--accent2); margin-bottom: 15px;"><i class="fa-solid fa-rotate-left"></i></div>
        <h3>Reabrir Anterior</h3>
        <p style="font-size: 13px; color: var(--text2); margin: 10px 0;">Fechado há pouco tempo. Utilize para corrigir erros no fecho anterior.</p>
        <button class="btn btn-blue" id="btn-reabrir-caixa" style="width: 100%; justify-content: center; margin-top: 15px;">Reabrir Sessão</button>
      </div>

      <div class="card" style="border-top: 4px solid var(--green); text-align: center;">
        <div style="font-size: 30px; color: var(--green); margin-bottom: 15px;"><i class="fa-solid fa-plus"></i></div>
        <h3>Novo Turno</h3>
        <p style="font-size: 13px; color: var(--text2); margin: 10px 0;">Iniciar um novo caixa do zero para um novo colega ou dia.</p>
        <button class="btn btn-green" id="btn-mostrar-abertura" style="width: 100%; justify-content: center; margin-top: 15px;">Abrir Novo Caixa</button>
      </div>
    </div>
  `;

  document.getElementById("btn-reabrir-caixa")?.addEventListener("click", async () => {
    try {
      await window.api.reabrirCaixa(ultimoCaixa.id);
      showNotification("Sessão anterior recuperada!", "success");
      const ca = document.getElementById("content-area");
      if (ca) renderCaixa(ca);
    } catch (err) {
      showNotification(err.message, "error");
    }
  });

  document.getElementById("btn-mostrar-abertura")?.addEventListener("click", () => {
    renderAbertura(el);
  });
}

async function renderDashboardCaixa(el) {
  const caixa = STATE.caixa;
  let vendas = [];
  try {
    const todasVendas = await window.api.getVendas();
    vendas = todasVendas.filter((v) => String(v.caixa_id) === String(caixa.id));
  } catch (err) {
    console.error("Erro ao buscar vendas do caixa:", err);
  }

  const totais = vendas.reduce((acc, v) => {
    const m = v.metodo_pagamento || "dinheiro";
    acc[m] = (acc[m] || 0) + Number(v.total || 0);
    acc.total += Number(v.total || 0);
    return acc;
  }, { dinheiro: 0, mpesa: 0, emola: 0, cartao: 0, transferencia: 0, total: 0 });

  const valorEsperado = Number(caixa.valor_inicial) + totais.dinheiro;
  const abertoEm = new Date(caixa.aberto_em);
  const duracao = Math.floor((Date.now() - abertoEm.getTime()) / 60000);
  const duracaoStr = duracao < 60 ? `${duracao}min` : `${Math.floor(duracao/60)}h ${duracao%60}min`;

  const metodos = [
    { key: "dinheiro",      label: "Dinheiro",      icon: "fa-money-bill-1",     color: "#22c55e" },
    { key: "mpesa",         label: "M-Pesa",         icon: "fa-mobile-screen",   color: "#3b82f6" },
    { key: "emola",         label: "E-Mola",         icon: "fa-mobile-screen",   color: "#a855f7" },
    { key: "cartao",        label: "Cartão",         icon: "fa-credit-card",     color: "#f59e0b" },
    { key: "transferencia", label: "Transferência",  icon: "fa-building-columns", color: "#64748b" },
  ].filter(m => totais[m.key] > 0);

  el.innerHTML = `
    <style>
      .cx-hero {
        background: linear-gradient(135deg, #0f2027, #203a43, #2c5364);
        border-radius: 16px;
        padding: 24px;
        margin-bottom: 20px;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        flex-wrap: wrap;
        gap: 16px;
        position: relative;
        overflow: hidden;
      }
      .cx-hero::before {
        content: '';
        position: absolute;
        top: -40px; right: -40px;
        width: 180px; height: 180px;
        border-radius: 50%;
        background: rgba(255,255,255,.04);
      }
      .cx-hero-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: rgba(34,197,94,.15);
        border: 1px solid rgba(34,197,94,.35);
        color: #4ade80;
        border-radius: 20px;
        padding: 4px 12px;
        font-size: 12px;
        font-weight: 600;
        margin-bottom: 8px;
      }
      .cx-hero-badge .dot {
        width: 7px; height: 7px;
        border-radius: 50%;
        background: #4ade80;
        animation: pulse-dot 1.5s infinite;
      }
      @keyframes pulse-dot {
        0%,100% { opacity:1; transform:scale(1); }
        50% { opacity:.5; transform:scale(1.4); }
      }
      .cx-hero-title { font-size: 22px; font-weight: 700; color: #fff; margin: 0 0 4px; }
      .cx-hero-sub { font-size: 13px; color: rgba(255,255,255,.6); margin: 0; }
      .cx-hero-duration {
        background: rgba(255,255,255,.08);
        border-radius: 10px;
        padding: 10px 16px;
        text-align: center;
        min-width: 90px;
      }
      .cx-hero-duration .dur-val { font-size: 20px; font-weight: 700; color: #fff; }
      .cx-hero-duration .dur-label { font-size: 11px; color: rgba(255,255,255,.5); margin-top: 2px; }

      .cx-metrics {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: 14px;
        margin-bottom: 20px;
      }
      .cx-metric-card {
        background: var(--bg2);
        border: 1px solid var(--border);
        border-radius: 14px;
        padding: 18px 16px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        transition: transform .15s, box-shadow .15s;
      }
      .cx-metric-card:hover { transform: translateY(-2px); box-shadow: 0 6px 20px rgba(0,0,0,.15); }
      .cx-metric-icon {
        width: 36px; height: 36px;
        border-radius: 10px;
        display: flex; align-items: center; justify-content: center;
        font-size: 16px;
      }
      .cx-metric-label { font-size: 12px; color: var(--text2); font-weight: 500; }
      .cx-metric-value { font-size: 20px; font-weight: 700; color: var(--text); line-height: 1; }
      .cx-metric-value.green { color: #22c55e; }
      .cx-metric-value.blue  { color: #3b82f6; }
      .cx-metric-value.amber { color: #f59e0b; }
      .cx-metric-value.purple{ color: #a855f7; }

      .cx-methods-card {
        background: var(--bg2);
        border: 1px solid var(--border);
        border-radius: 14px;
        padding: 20px;
        margin-bottom: 16px;
      }
      .cx-methods-title {
        font-size: 14px;
        font-weight: 600;
        color: var(--text);
        margin-bottom: 16px;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .cx-method-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 0;
        border-bottom: 1px solid var(--border);
      }
      .cx-method-row:last-child { border-bottom: none; }
      .cx-method-left { display: flex; align-items: center; gap: 10px; }
      .cx-method-dot {
        width: 32px; height: 32px;
        border-radius: 8px;
        display: flex; align-items: center; justify-content: center;
        font-size: 13px;
      }
      .cx-method-name { font-size: 14px; font-weight: 500; color: var(--text); }
      .cx-method-amount { font-size: 15px; font-weight: 700; color: var(--text); }
      .cx-method-bar-wrap {
        width: 100%;
        height: 4px;
        background: var(--border);
        border-radius: 4px;
        margin-top: 4px;
        overflow: hidden;
      }
      .cx-method-bar { height: 100%; border-radius: 4px; transition: width .4s ease; }

      .cx-empty-methods {
        text-align: center;
        padding: 20px;
        color: var(--text2);
        font-size: 13px;
      }

      .cx-close-card {
        background: var(--bg2);
        border: 1px solid var(--border);
        border-top: 3px solid #3b82f6;
        border-radius: 14px;
        padding: 20px;
        margin-bottom: 16px;
      }
      .cx-close-title { font-size: 15px; font-weight: 600; color: var(--text); margin-bottom: 6px; }
    </style>

    <!-- HERO HEADER -->
    <div class="cx-hero">
      <div>
        <div class="cx-hero-badge">
          <span class="dot"></span>
          Sessão Activa
        </div>
        <h2 class="cx-hero-title"><i class="fa-solid fa-cash-register" style="margin-right:8px;opacity:.8"></i>Caixa Aberto</h2>
        <p class="cx-hero-sub">
          <i class="fa-regular fa-calendar" style="margin-right:4px"></i>
          ${abertoEm.toLocaleDateString("pt-BR")} às ${abertoEm.toLocaleTimeString("pt-BR", {hour:"2-digit",minute:"2-digit"})}
          &nbsp;·&nbsp;
          <i class="fa-regular fa-user" style="margin-right:4px"></i>
          ${caixa.operador_abertura || "Operador"}
        </p>
      </div>
      <div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap">
        <div class="cx-hero-duration">
          <div class="dur-val">${duracaoStr}</div>
          <div class="dur-label">Duração</div>
        </div>
        ${STATE.role === "gestor" ? `<button type="button" class="btn btn-sm btn-blue" id="btn-print-caixa-pdf" style="white-space:nowrap"><i class="fa-solid fa-file-pdf"></i> PDF</button>` : ""}
      </div>
    </div>

    <!-- METRIC CARDS -->
    <div class="cx-metrics">
      <div class="cx-metric-card">
        <div class="cx-metric-icon" style="background:rgba(34,197,94,.12);color:#22c55e"><i class="fa-solid fa-vault"></i></div>
        <div class="cx-metric-label">Valor Inicial</div>
        <div class="cx-metric-value">${fmt(caixa.valor_inicial)}</div>
      </div>
      <div class="cx-metric-card">
        <div class="cx-metric-icon" style="background:rgba(59,130,246,.12);color:#3b82f6"><i class="fa-solid fa-arrow-trend-up"></i></div>
        <div class="cx-metric-label">Total Vendido</div>
        <div class="cx-metric-value blue">${fmt(totais.total)}</div>
      </div>
      <div class="cx-metric-card">
        <div class="cx-metric-icon" style="background:rgba(245,158,11,.12);color:#f59e0b"><i class="fa-solid fa-coins"></i></div>
        <div class="cx-metric-label">Dinheiro em Caixa</div>
        <div class="cx-metric-value amber">${fmt(valorEsperado)}</div>
      </div>
      <div class="cx-metric-card">
        <div class="cx-metric-icon" style="background:rgba(168,85,247,.12);color:#a855f7"><i class="fa-solid fa-receipt"></i></div>
        <div class="cx-metric-label">Transações</div>
        <div class="cx-metric-value purple">${vendas.length}</div>
      </div>
    </div>

    <!-- MÉTODOS DE PAGAMENTO -->
    <div class="cx-methods-card">
      <div class="cx-methods-title">
        <i class="fa-solid fa-chart-pie" style="color:var(--accent2)"></i>
        Vendas por Método de Pagamento
      </div>
      ${metodos.length === 0
        ? `<div class="cx-empty-methods"><i class="fa-solid fa-inbox" style="font-size:24px;margin-bottom:8px;display:block"></i>Nenhuma venda registada nesta sessão</div>`
        : metodos.map(m => {
          const pct = totais.total > 0 ? Math.round((totais[m.key] / totais.total) * 100) : 0;
          return `
          <div class="cx-method-row">
            <div class="cx-method-left">
              <div class="cx-method-dot" style="background:${m.color}22;color:${m.color}">
                <i class="fa-solid ${m.icon}"></i>
              </div>
              <div>
                <div class="cx-method-name">${m.label}</div>
                <div class="cx-method-bar-wrap" style="width:100px">
                  <div class="cx-method-bar" style="width:${pct}%;background:${m.color}"></div>
                </div>
              </div>
            </div>
            <div style="text-align:right">
              <div class="cx-method-amount">${fmt(totais[m.key])}</div>
              <div style="font-size:11px;color:var(--text2)">${pct}%</div>
            </div>
          </div>`;
        }).join("")
      }
    </div>

    <!-- PAINEL DO VENDEDOR -->
    ${STATE.role === "vendedor" ? `
    <div class="cx-close-card" style="border-top-color:#64748b">
      <div class="cx-close-title"><i class="fa-solid fa-circle-info" style="color:#64748b;margin-right:6px"></i>Informação</div>
      <p class="page-sub" style="margin:0">O fechamento do caixa é realizado pelo gestor.
      Valor esperado em dinheiro: <strong style="color:#f59e0b">${fmt(valorEsperado)}</strong></p>
    </div>
    ` : ""}

    <!-- PAINEL DE FECHAR (GESTOR) -->
    ${STATE.role === "gestor" ? `
    <div class="cx-close-card">
      <div class="cx-close-title"><i class="fa-solid fa-lock" style="color:#3b82f6;margin-right:6px"></i>Fechar Caixa</div>
      <p class="page-sub" style="margin-bottom:14px">Insira o valor físico contado no caixa (apenas dinheiro).</p>
      <div class="field">
        <label>Valor Contado (Dinheiro)</label>
        <input id="cx-valor-contado" type="number" min="0" step="0.01" value="${valorEsperado}" style="font-size:18px;font-weight:bold;text-align:center"/>
      </div>
      <div class="field" style="margin-top:10px">
        <label>Observações</label>
        <textarea id="cx-observacoes" placeholder="Opcional..." style="width:100%;min-height:70px;resize:vertical"></textarea>
      </div>
      <div id="cx-preview-resultado" style="margin-top:14px;padding:12px;border-radius:10px;text-align:center;background:var(--bg3);font-weight:700;font-size:15px;transition:all .2s">
        Diferença: MT 0.00
      </div>
      <button class="btn btn-blue" id="btn-fechar-caixa" style="width:100%;justify-content:center;margin-top:16px;padding:14px;font-size:15px">
        <i class="fa-solid fa-lock" style="margin-right:8px"></i>Finalizar Fechamento
      </button>
    </div>
    ` : ""}
  `;


  if (STATE.role === "gestor") {
    document.getElementById("btn-print-caixa-pdf")?.addEventListener("click", () => {
      const ok = printHtml(
        renderReceiptActiveHtml(caixa, totais, valorEsperado, vendas.length),
        "Caixa Activo"
      );
      if (!ok) showNotification("Não foi possível abrir o PDF do caixa.", "warning");
    });

    const inputContado = document.getElementById("cx-valor-contado");
    const preview = document.getElementById("cx-preview-resultado");
    
    const updatePreview = () => {
      const contado = parseFloat(inputContado?.value || 0);
      const dif = contado - valorEsperado;
      if (preview) {
        preview.style.color = dif === 0 ? "var(--green)" : dif > 0 ? "var(--accent2)" : "var(--red)";
        preview.textContent = `Diferença: ${fmt(dif)} (${dif === 0 ? "Correto" : dif > 0 ? "Sobra" : "Falta"})`;
      }
    };

    inputContado?.addEventListener("input", updatePreview);
    updatePreview();

    document.getElementById("btn-fechar-caixa")?.addEventListener("click", () => {
      const contado = parseFloat(inputContado?.value || 0);
      const obs = document.getElementById("cx-observacoes")?.value || "";
      
      showConfirmModal(`Deseja realmente fechar o caixa? Esta ação não pode ser desfeita.`, async () => {
        try {
          await window.api.fecharCaixa(caixa.id, contado, obs);
          showNotification("Caixa fechado com sucesso!", "success");
          const ca = document.getElementById("content-area");
          if (ca) renderCaixa(ca);
        } catch (err) {
          showNotification(err.message, "error");
        }
      });
    });
  }
}

async function renderHistorico(el) {
  let historico = [];
  try {
    historico = await window.api.getHistoricoCaixas();
  } catch (err) {
    console.error("Erro ao carregar histórico:", err);
  }

  el.innerHTML += `
    <div class="card" style="margin-top: 20px">
      <div class="card-title"><i class="fa-solid fa-clock-rotate-left" style="margin-right:8px"></i> Histórico de Fechamentos</div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Abertura</th>
              <th>Fechamento</th>
              <th>Operador</th>
              <th style="text-align: right">Esperado</th>
              <th style="text-align: right">Contado</th>
              <th style="text-align: right">Diferença</th>
              <th style="text-align: center">Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${historico.map(h => {
              const dif = Number(h.diferenca || 0);
              const statusClass = h.status === 'aberto' ? 'badge blue' : 'badge gray';
              const difColor = dif === 0 ? "var(--green)" : dif > 0 ? "var(--accent2)" : "var(--red)";
              return `
                <tr>
                  <td>${new Date(h.aberto_em).toLocaleString()}</td>
                  <td>${h.fechado_em ? new Date(h.fechado_em).toLocaleString() : "—"}</td>
                  <td>${h.operador_abertura || 'Operador'}</td>
                  <td style="text-align: right">${fmt(h.valor_esperado)}</td>
                  <td style="text-align: right">${fmt(h.valor_fechamento)}</td>
                  <td style="text-align: right; font-weight: 600; color: ${difColor}">${fmt(dif)}</td>
                  <td style="text-align: center"><span class="${statusClass}">${h.status}</span></td>
                  <td style="text-align: right">
                    <button type="button" class="btn btn-sm btn-blue" onclick='window.imprimirFechoWrapper(${jsId(h.id)})' title="Imprimir PDF"><i class="fa-solid fa-file-pdf"></i></button>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderReceiptActiveHtml(caixa, totais, valorEsperado, transacoes) {
  return `
    <html>
      <head>
        <title>Resumo de Caixa Activo</title>
        <style>
          body{font-family:Arial,sans-serif;color:#111;margin:18px;max-width:420px}
          h1{font-size:18px;margin:0 0 6px;text-align:center}
          .sub{font-size:11px;color:#555;text-align:center;margin-bottom:14px;line-height:1.5}
          table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}
          th,td{border:1px solid #ddd;padding:6px;text-align:left}
          th{background:#f2f2f2}
          .row{display:flex;justify-content:space-between;margin:5px 0;font-size:12px}
          .highlight{font-size:15px;font-weight:700;margin-top:12px;padding:10px;border:1px dashed #333;text-align:center}
        </style>
      </head>
      <body>
        <h1>BizControl — Caixa Activo</h1>
        <div class="sub">
          Aberto em: ${new Date(caixa.aberto_em).toLocaleString()}<br>
          Operador: ${caixa.operador_abertura || "Operador"}<br>
          Gerado em: ${new Date().toLocaleString()}
        </div>
        <div class="row"><span>Valor inicial</span><span>${fmt(caixa.valor_inicial)}</span></div>
        <div class="row"><span>Total vendido</span><span>${fmt(totais.total)}</span></div>
        <div class="row"><span>Transacções</span><span>${transacoes}</span></div>
        <table>
          <thead><tr><th>Método</th><th style="text-align:right">Total</th></tr></thead>
          <tbody>
            <tr><td>Dinheiro</td><td style="text-align:right">${fmt(totais.dinheiro)}</td></tr>
            <tr><td>M-Pesa</td><td style="text-align:right">${fmt(totais.mpesa)}</td></tr>
            <tr><td>E-Mola</td><td style="text-align:right">${fmt(totais.emola)}</td></tr>
            <tr><td>Cartão</td><td style="text-align:right">${fmt(totais.cartao)}</td></tr>
            <tr><td>Transferência</td><td style="text-align:right">${fmt(totais.transferencia)}</td></tr>
          </tbody>
        </table>
        <div class="highlight">Dinheiro esperado em caixa: ${fmt(valorEsperado)}</div>
      </body>
    </html>`;
}

function renderReceiptClosureHtml(h) {
  const dif = Number(h.diferenca || 0);
  const difText = dif === 0 ? "CORRETO" : dif > 0 ? "SOBRA" : "FALTA";
  return `
    <html>
      <head>
        <title>Recibo de Fechamento de Caixa</title>
        <style>
          body{font-family:Arial,sans-serif;color:#111;margin:18px;max-width:360px}
          h1{font-size:18px;margin:0 0 6px;text-align:center}
          .sub{font-size:11px;color:#555;text-align:center;margin-bottom:12px}
          .totals{margin-top:12px;font-size:12px;border-top:1px solid #ddd;padding-top:8px}
          .row{display:flex;justify-content:space-between;margin:5px 0}
          .total{font-size:14px;font-weight:700}
          .dif{font-size:15px;font-weight:700;margin-top:10px;text-align:center;padding:10px;border:1px dashed #333}
        </style>
      </head>
      <body>
        <h1>BizControl - Fecho de Caixa</h1>
        <div class="sub">ID: ${h.id} | Status: ${h.status.toUpperCase()}</div>
        <div class="sub">Aberto em: ${new Date(h.aberto_em).toLocaleString()}<br>Fechado em: ${h.fechado_em ? new Date(h.fechado_em).toLocaleString() : "N/A"}</div>
        <div class="sub">Operador: ${h.operador_abertura || 'Operador'}</div>
        
        <div class="totals">
          <div class="row"><span>Valor Inicial</span><span>${fmt(h.valor_inicial)}</span></div>
          <div class="row"><span>Valor Esperado (Sessão)</span><span>${fmt(h.valor_esperado)}</span></div>
          <div class="row total"><span>VALOR CONTADO</span><span>${fmt(h.valor_fechamento)}</span></div>
        </div>

        <div class="dif">
          DIFERENÇA: ${fmt(dif)}<br>
          <small>(${difText})</small>
        </div>

        ${h.observacoes ? `<div class="sub" style="margin-top:15px; text-align:left"><strong>Obs:</strong> ${h.observacoes}</div>` : ""}
        
        <div class="sub" style="margin-top:30px; border-top:1px solid #000; padding-top:10px">
          Assinatura do Operador
        </div>
      </body>
    </html>`;
}

window.imprimirFechoWrapper = async function(id) {
  try {
    const historico = await window.api.getHistoricoCaixas();
    const h = historico.find((x) => String(x.id) === String(id));
    if (!h) {
      showNotification("Registo de caixa não encontrado.", "error");
      return;
    }
    printHtml(renderReceiptClosureHtml(h), "Fecho de Caixa");
  } catch (err) {
    console.error(err);
    showNotification("Erro ao imprimir fecho.", "error");
  }
};

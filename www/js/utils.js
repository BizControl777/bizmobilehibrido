// Funções utilitárias

/** Valor seguro para argumentos JS em onclick='...' (aspas simples no atributo HTML). */
export function jsId(value) {
  return JSON.stringify(value == null ? "" : String(value));
}

/** Escapa valor para atributos HTML data-* */
export function escAttr(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function fmt(valor) {
  return "MT " + Number(valor).toLocaleString("pt-MZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

export function getExpirationStatus(dateStr) {
  if (!dateStr) return { color: "green", days: 999, text: "Sem validade" };
  const val = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  val.setHours(0, 0, 0, 0);

  const diffTime = val - today;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return { color: "red", days: diffDays, text: "Produto vencido" };
  if (diffDays <= 30) return { color: "amber", days: diffDays, text: "Produto próximo da validade" };
  return { color: "green", days: diffDays, text: "Produto dentro do prazo" };
}

export function getExpirationBadge(dateStr) {
  const status = getExpirationStatus(dateStr);
  if (!dateStr) return "";
  return `<span class="badge ${status.color}">${status.text} (${status.days} dias)</span>`;
}

export function debounce(func, wait) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => func(...a), wait);
  };
}

export function destroyCharts(charts) {
  Object.values(charts).forEach((c) => {
    try {
      c.destroy();
    } catch (e) {}
  });
  return {};
}

export function getRandomHour(index) {
  const horas = ["09:12", "10:35", "11:20", "13:45", "15:02", "16:30"];
  return horas[index] || "—";
}

export function formatDate(date) {
  return date.toISOString().split("T")[0];
}

function isCapacitorApp() {
  return typeof window.Capacitor !== "undefined" || location.protocol === "capacitor:" || location.protocol === "ionic:";
}

/** Descarrega ficheiro (Excel, etc.) — funciona em browser e mobile. */
export function downloadBlob(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);

  try {
    const file = new File([blob], filename, { type });
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: filename }).finally(() => URL.revokeObjectURL(url));
      return true;
    }
  } catch (_) {}

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.target = "_blank";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return true;
}

function printViaIframe(html, title) {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("title", title);
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0";
    document.body.appendChild(iframe);
    const frameWindow = iframe.contentWindow;
    if (!frameWindow) {
      iframe.remove();
      resolve(false);
      return;
    }
    const cleanup = () => setTimeout(() => iframe.remove(), 2000);
    iframe.onload = () => {
      try {
        frameWindow.focus();
        frameWindow.print();
        cleanup();
        resolve(true);
      } catch {
        iframe.remove();
        resolve(false);
      }
    };
    frameWindow.document.open();
    frameWindow.document.write(html);
    frameWindow.document.close();
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        try {
          frameWindow.focus();
          frameWindow.print();
          cleanup();
          resolve(true);
        } catch {
          iframe.remove();
          resolve(false);
        }
      }
    }, 500);
  });
}

function printViaBlobWindow(html, title) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    URL.revokeObjectURL(url);
    return false;
  }
  win.onload = () => {
    try {
      win.document.title = title;
      win.focus();
      win.print();
    } catch (_) {}
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

/** Imprime HTML — tenta várias estratégias para browser e mobile. */
export function printHtml(html, title = "Documento") {
  if (isCapacitorApp()) {
    if (printViaBlobWindow(html, title)) return true;
    printViaIframe(html, title);
    return true;
  }

  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.document.title = title;
    win.focus();
    win.print();
    return true;
  }

  if (printViaBlobWindow(html, title)) return true;

  printViaIframe(html, title);
  return true;
}

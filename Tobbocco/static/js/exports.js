// PDF (Telugu-safe HTML-to-Canvas + jsPDF), Excel (.xlsx), Print, and JSON Backup Export

import { escapeHtml, formatDateDMY, formatINR, showToast, todayISO } from "./utils.js";

/**
 * Generate a crisp, Telugu-compatible PDF from structured title, summary KPIs, and table rows.
 */
export async function exportStructuredPdf({ filename, title, subtitle, summaryPairs = [], headers = [], rows = [] }) {
  if (!window.html2canvas || !window.jspdf?.jsPDF) {
    showToast("PDF library not loaded", "error");
    return;
  }

  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-10000px";
  host.style.top = "0";
  host.style.width = "820px";
  host.style.background = "#ffffff";
  host.style.padding = "28px";
  host.style.color = "#0f291a";
  host.style.fontFamily = '"Noto Sans Telugu", "Plus Jakarta Sans", Arial, sans-serif';

  const summaryHtml = summaryPairs.length
    ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:16px 0;">
        ${summaryPairs
          .map(
            ([lbl, val]) => `<div style="border:1px solid #d8eadf;background:#f0fdf4;padding:10px 12px;border-radius:8px;">
              <div style="font-size:11px;color:#4b6856;font-weight:700;">${escapeHtml(lbl)}</div>
              <div style="font-size:15px;font-weight:800;color:#14532d;margin-top:4px;">${escapeHtml(val)}</div>
            </div>`
          )
          .join("")}
      </div>`
    : "";

  const tableHtml = headers.length
    ? `<table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-top:12px;">
        <thead>
          <tr>
            ${headers.map((h) => `<th style="background:#15803d;color:#fff;padding:8px 9px;text-align:left;border:1px solid #15803d;">${escapeHtml(h)}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${
            rows.length
              ? rows
                  .map(
                    (r, idx) => `<tr style="background:${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
                      ${r.map((cell) => `<td style="padding:7px 9px;border:1px solid #d8eadf;">${escapeHtml(cell)}</td>`).join("")}
                    </tr>`
                  )
                  .join("")
              : `<tr><td colspan="${headers.length}" style="padding:14px;text-align:center;color:#64748b;">No data</td></tr>`
          }
        </tbody>
      </table>`
    : "";

  host.innerHTML = `
    <div style="border-bottom:3px solid #15803d;padding-bottom:10px;display:flex;justify-content:space-between;align-items:flex-end;">
      <div>
        <div style="font-size:20px;font-weight:800;color:#14532d;">${escapeHtml(title)}</div>
        <div style="font-size:12px;color:#4b6856;margin-top:3px;">${escapeHtml(subtitle || "")}</div>
      </div>
      <div style="font-size:11px;color:#4b6856;">Date: ${formatDateDMY(todayISO())}</div>
    </div>
    ${summaryHtml}
    ${tableHtml}
  `;

  document.body.appendChild(host);
  try {
    const canvas = await window.html2canvas(host, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
    const imgData = canvas.toDataURL("image/png");
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgW = pageW - 16;
    const imgH = (canvas.height * imgW) / canvas.width;

    let heightLeft = imgH;
    let position = 8;
    pdf.addImage(imgData, "PNG", 8, position, imgW, imgH);
    heightLeft -= pageH - 16;
    while (heightLeft > 0) {
      position = heightLeft - imgH + 8;
      pdf.addPage();
      pdf.addImage(imgData, "PNG", 8, position, imgW, imgH);
      heightLeft -= pageH - 16;
    }
    pdf.save(filename);
    showToast(`PDF downloaded: ${filename}`);
  } finally {
    host.remove();
  }
}

export function exportToExcel(filename, sheets) {
  if (!window.XLSX) {
    showToast("Excel library not loaded", "error");
    return;
  }
  const wb = window.XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = window.XLSX.utils.aoa_to_sheet([sheet.headers, ...sheet.rows]);
    window.XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  window.XLSX.writeFile(wb, filename);
  showToast(`Excel downloaded: ${filename}`);
}

export function downloadJsonBackup(state) {
  const payload = {
    exported_at: new Date().toISOString(),
    app: "Tobacco Farm Mitra",
    version: 1,
    data: {
      farms: state.farms || [],
      seasons: state.seasons || [],
      expenses: state.expenses || [],
      labour_entries: state.labour_entries || [],
      labour_payments: state.labour_payments || [],
      productions: state.productions || [],
      sales: state.sales || [],
    },
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tobacco-farm-backup-${formatDateDMY(todayISO())}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function buildSummaryPairsForMetrics(m, lang, t) {
  return [
    [t(lang, "dash.totalExpenses"), formatINR(m.totalExpenses)],
    [t(lang, "dash.totalIncome"), formatINR(m.totalIncome)],
    [m.netProfit >= 0 ? t(lang, "dash.netProfit") : t(lang, "dash.netLoss"), formatINR(m.netProfit)],
    [t(lang, "dash.profitMargin"), `${m.profitMargin}%`],
    [t(lang, "dash.producedKg"), `${m.totalProducedDryKg} KG`],
    [t(lang, "dash.remainingStock"), `${m.remainingStockKg} KG`],
  ];
}

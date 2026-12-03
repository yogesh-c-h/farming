// Pages 7 to 11: Profit & Loss, Reports, Bills & Receipts, Farm & Season Management, Settings

import { EXPENSE_CATEGORIES, t } from "./i18n.js";
import { currentMonthISO, escapeHtml, formatBytes, formatDateDMY, formatINR, formatNumber, todayISO } from "./utils.js";
import { buildCombinedExpenseRows, computeMetrics, computeStockForScope } from "./calculations.js";
import { renderCategoryChart, renderSimpleBarChart } from "./charts.js";
import { buildSummaryPairsForMetrics, downloadJsonBackup, exportStructuredPdf, exportToExcel } from "./exports.js";
import { db, getSupabaseConfig, resetClientCache, saveSupabaseConfig } from "./db.js";
import { ICONS } from "./icons.js";

function lookupName(list, id, fallback = "-") {
  const found = (list || []).find((x) => x.id === id);
  return found ? found.name : fallback;
}

// 7. PROFIT & LOSS
export function renderProfitLossPage(container, ctx) {
  const { state, lang, uiFilters } = ctx;
  const pl = uiFilters.pl || { mode: "overall", date: todayISO(), month: currentMonthISO(), seasonId: "", farmId: "" };

  let fromDate = "";
  let toDate = "";
  let seasonId = pl.seasonId || "";
  if (pl.mode === "daily") {
    fromDate = pl.date || todayISO();
    toDate = fromDate;
    seasonId = "";
  } else if (pl.mode === "monthly") {
    const ym = pl.month || currentMonthISO();
    fromDate = `${ym}-01`;
    toDate = `${ym}-31`;
    seasonId = "";
  } else if (pl.mode === "overall") {
    seasonId = "";
  }

  const m = computeMetrics(state, { farmId: pl.farmId || "", seasonId, fromDate, toDate });
  const isProfit = m.netProfit >= 0;

  const gradeTotals = {};
  for (const s of m.sales) {
    if (!gradeTotals[s.grade]) gradeTotals[s.grade] = { kg: 0, amt: 0 };
    gradeTotals[s.grade].kg += Number(s.quantity_kg) || 0;
    gradeTotals[s.grade].amt += Number(s.total_amount) || 0;
  }

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(t(lang, "plPage.title"))}</h2>
        <span class="badge badge-green">✓ ${escapeHtml(t(lang, "plPage.noDoubleCountBadge"))}</span>
      </div>

      <div class="pill-tabs" style="margin-bottom:14px;">
        ${["daily", "monthly", "season", "overall"]
          .map(
            (mode) => `<button class="pill-tab ${pl.mode === mode ? "active" : ""}" data-pl-mode="${mode}">
              ${escapeHtml(mode === "season" ? t(lang, "plPage.seasonWise") : t(lang, `plPage.${mode}`))}
            </button>`
          )
          .join("")}
      </div>

      <div class="filter-bar">
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="pl-farm">
            <option value="">${escapeHtml(t(lang, "allFarms"))}</option>
            ${state.farms.map((f) => `<option value="${escapeHtml(f.id)}" ${pl.farmId === f.id ? "selected" : ""}>${escapeHtml(f.name)}</option>`).join("")}
          </select>
        </div>
        ${
          pl.mode === "daily"
            ? `<div class="form-group"><label>${escapeHtml(t(lang, "plPage.pickDate"))}</label><input id="pl-date" type="date" class="input" value="${escapeHtml(pl.date || todayISO())}" /></div>`
            : ""
        }
        ${
          pl.mode === "monthly"
            ? `<div class="form-group"><label>${escapeHtml(t(lang, "plPage.pickMonth"))}</label><input id="pl-month" type="month" class="input" value="${escapeHtml(pl.month || currentMonthISO())}" /></div>`
            : ""
        }
        ${
          pl.mode === "season"
            ? `<div class="form-group"><label>${escapeHtml(t(lang, "common.season"))}</label>
                <select id="pl-season">
                  <option value="">${escapeHtml(t(lang, "allSeasons"))}</option>
                  ${state.seasons.map((s) => `<option value="${escapeHtml(s.id)}" ${pl.seasonId === s.id ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("")}
                </select>
              </div>`
            : ""
        }
        <div class="btn-group">
          <button class="btn btn-primary btn-sm" id="pl-pdf-btn">${escapeHtml(t(lang, "reportsPage.exportPnlPdf"))}</button>
          <button class="btn btn-secondary btn-sm" id="pl-print-btn">${escapeHtml(t(lang, "common.print"))}</button>
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card kpi-expense">
        <div class="kpi-label">${escapeHtml(t(lang, "plPage.directExpenses"))}</div>
        <div class="kpi-value">${escapeHtml(formatINR(m.directExpensesTotal))}</div>
      </div>
      <div class="kpi-card kpi-expense">
        <div class="kpi-label">${escapeHtml(t(lang, "plPage.labourCosts"))}</div>
        <div class="kpi-value">${escapeHtml(formatINR(m.labourModuleTotal))}</div>
      </div>
      <div class="kpi-card kpi-expense">
        <div class="kpi-label">${escapeHtml(t(lang, "plPage.totalExpenses"))}</div>
        <div class="kpi-value text-red">${escapeHtml(formatINR(m.totalExpenses))}</div>
      </div>
      <div class="kpi-card kpi-income">
        <div class="kpi-label">${escapeHtml(t(lang, "plPage.totalIncome"))}</div>
        <div class="kpi-value text-green">${escapeHtml(formatINR(m.totalIncome))}</div>
      </div>
      <div class="kpi-card ${isProfit ? "kpi-profit" : "kpi-loss"}">
        <div class="kpi-label">${escapeHtml(t(lang, "plPage.netResult"))}</div>
        <div class="kpi-value ${isProfit ? "text-green" : "text-red"}">${escapeHtml(formatINR(m.netProfit))}</div>
        <div class="kpi-sub">${escapeHtml(t(lang, "plPage.margin"))}: ${m.profitMargin}%</div>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header"><h3 class="card-title">${escapeHtml(t(lang, "plPage.categoryBreakdown"))}</h3></div>
        <div class="table-wrap"><table>
          <thead><tr><th>${escapeHtml(t(lang, "common.category"))}</th><th class="text-right">${escapeHtml(t(lang, "common.amount"))}</th></tr></thead>
          <tbody>
            ${
              Object.keys(m.categoryTotals).length
                ? Object.entries(m.categoryTotals)
                    .sort((a, b) => b[1] - a[1])
                    .map(([cat, amt]) => `<tr><td>${escapeHtml(t(lang, `categories.${cat}`))}</td><td class="text-right"><strong>${escapeHtml(formatINR(amt))}</strong></td></tr>`)
                    .join("")
                : `<tr><td colspan="2" class="text-muted">${escapeHtml(t(lang, "common.noData"))}</td></tr>`
            }
          </tbody>
        </table></div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">${escapeHtml(t(lang, "plPage.salesBreakdown"))}</h3></div>
        <div class="table-wrap"><table>
          <thead><tr><th>${escapeHtml(t(lang, "productionPage.grade"))}</th><th class="text-right">${escapeHtml(t(lang, "common.kg"))}</th><th class="text-right">${escapeHtml(t(lang, "common.amount"))}</th></tr></thead>
          <tbody>
            ${
              Object.keys(gradeTotals).length
                ? Object.entries(gradeTotals)
                    .map(([g, obj]) => `<tr><td><span class="badge badge-green">${escapeHtml(g)}</span></td><td class="text-right">${escapeHtml(formatNumber(obj.kg))} KG</td><td class="text-right text-green"><strong>${escapeHtml(formatINR(obj.amt))}</strong></td></tr>`)
                    .join("")
                : `<tr><td colspan="3" class="text-muted">${escapeHtml(t(lang, "common.noData"))}</td></tr>`
            }
          </tbody>
        </table></div>
      </div>
    </div>
  `;

  uiFilters.pl = pl;
  container.querySelectorAll("[data-pl-mode]").forEach((b) => {
    b.addEventListener("click", () => {
      uiFilters.pl.mode = b.dataset.plMode;
      ctx.rerender();
    });
  });
  container.querySelector("#pl-farm").addEventListener("change", (e) => {
    uiFilters.pl.farmId = e.target.value;
    ctx.rerender();
  });
  container.querySelector("#pl-date")?.addEventListener("change", (e) => {
    uiFilters.pl.date = e.target.value;
    ctx.rerender();
  });
  container.querySelector("#pl-month")?.addEventListener("change", (e) => {
    uiFilters.pl.month = e.target.value;
    ctx.rerender();
  });
  container.querySelector("#pl-season")?.addEventListener("change", (e) => {
    uiFilters.pl.seasonId = e.target.value;
    ctx.rerender();
  });
  container.querySelector("#pl-print-btn").addEventListener("click", () => window.print());
  container.querySelector("#pl-pdf-btn").addEventListener("click", () => {
    exportStructuredPdf({
      filename: `tobacco-pnl-${formatDateDMY(todayISO())}.pdf`,
      title: t(lang, "plPage.title"),
      subtitle: `${t(lang, "appName")} • ${pl.mode.toUpperCase()}`,
      summaryPairs: buildSummaryPairsForMetrics(m, lang, t),
      headers: [t(lang, "common.category"), t(lang, "common.amount")],
      rows: Object.entries(m.categoryTotals).map(([cat, amt]) => [t(lang, `categories.${cat}`), formatINR(amt)]),
    });
  });
}

// 8. REPORTS & ANALYTICS
export function renderReportsPage(container, ctx) {
  const { state, lang, uiFilters } = ctx;
  const rf = uiFilters.rep || { type: "daily", fromDate: "", toDate: "", farmId: "", seasonId: "", category: "" };

  const scope = { farmId: rf.farmId || "", seasonId: rf.seasonId || "", fromDate: rf.fromDate || "", toDate: rf.toDate || "" };
  const m = computeMetrics(state, scope);
  const allExpenses = buildCombinedExpenseRows(state, scope).filter((r) => !rf.category || r.category === rf.category);

  let headers = [];
  let rows = [];
  let chartLabels = [];
  let chartValues = [];
  let chartTitle = t(lang, `reportsPage.types.${rf.type}`);

  if (["daily", "weekly", "monthly", "yearly"].includes(rf.type)) {
    headers = [t(lang, "common.date"), t(lang, "common.category"), t(lang, "common.description"), t(lang, "common.farm"), t(lang, "common.paymentMethod"), t(lang, "common.amount")];
    rows = allExpenses.map((e) => [e.dateDMY, t(lang, `categories.${e.category}`), e.description, lookupName(state.farms, e.farm_id), t(lang, `methods.${e.payment_method}`), formatINR(e.amount)]);
    const bucket = new Map();
    for (const e of allExpenses) {
      let key = e.date;
      if (rf.type === "weekly") {
        const d = new Date(e.date);
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        d.setDate(diff);
        key = `Wk ${formatDateDMY(d.toISOString().slice(0, 10))}`;
      } else if (rf.type === "monthly") {
        key = `${e.date.slice(5, 7)}-${e.date.slice(0, 4)}`;
      } else if (rf.type === "yearly") {
        key = e.date.slice(0, 4);
      } else {
        key = e.dateDMY;
      }
      bucket.set(key, (bucket.get(key) || 0) + e.amount);
    }
    chartLabels = Array.from(bucket.keys()).slice(0, 12);
    chartValues = chartLabels.map((k) => bucket.get(k));
  } else if (rf.type === "season") {
    headers = [t(lang, "common.season"), t(lang, "dash.totalExpenses"), t(lang, "dash.totalIncome"), t(lang, "plPage.netResult"), t(lang, "dash.producedKg"), t(lang, "dash.soldKg")];
    rows = state.seasons.map((s) => {
      const sm = computeMetrics(state, { farmId: rf.farmId || "", seasonId: s.id });
      chartLabels.push(s.name);
      chartValues.push(sm.netProfit);
      return [s.name, formatINR(sm.totalExpenses), formatINR(sm.totalIncome), formatINR(sm.netProfit), `${formatNumber(sm.totalProducedDryKg)} KG`, `${formatNumber(sm.totalSoldKg)} KG`];
    });
  } else if (rf.type === "labour") {
    headers = [t(lang, "labourPage.workDate"), t(lang, "labourPage.workerName"), t(lang, "labourPage.workType"), t(lang, "labourPage.workingDays"), t(lang, "labourPage.totalWage"), t(lang, "labourPage.status")];
    rows = m.labourEntries.map((l) => [formatDateDMY(l.work_date), l.worker_name, l.work_type, formatNumber(l.working_days), formatINR(l.total_wage), t(lang, `statuses.${l.payment_status}`)]);
    chartLabels = m.labourEntries.map((l) => l.worker_name.slice(0, 16));
    chartValues = m.labourEntries.map((l) => Number(l.total_wage) || 0);
  } else if (rf.type === "sales") {
    headers = [t(lang, "salesPage.saleDate"), t(lang, "salesPage.buyerName"), t(lang, "productionPage.grade"), t(lang, "salesPage.qtySold"), t(lang, "salesPage.pricePerKg"), t(lang, "salesPage.totalAmount"), t(lang, "salesPage.paymentStatus")];
    rows = m.sales.map((s) => [formatDateDMY(s.sale_date), s.buyer_name, s.grade, `${formatNumber(s.quantity_kg)} KG`, formatINR(s.price_per_kg), formatINR(s.total_amount), t(lang, `statuses.${s.payment_status}`)]);
    chartLabels = m.sales.map((s) => `${formatDateDMY(s.sale_date)} ${s.grade}`);
    chartValues = m.sales.map((s) => Number(s.total_amount) || 0);
  } else {
    headers = [t(lang, "common.category"), t(lang, "common.amount")];
    rows = Object.entries(m.categoryTotals).map(([c, val]) => [t(lang, `categories.${c}`), formatINR(val)]);
    chartLabels = Object.keys(m.categoryTotals).map((c) => t(lang, `categories.${c}`));
    chartValues = Object.values(m.categoryTotals);
  }

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(t(lang, "reportsPage.title"))}</h2>
        <div class="btn-group no-print">
          <button class="btn btn-sm btn-secondary" id="rep-exp-pdf">${escapeHtml(t(lang, "reportsPage.exportExpensePdf"))}</button>
          <button class="btn btn-sm btn-secondary" id="rep-inc-pdf">${escapeHtml(t(lang, "reportsPage.exportIncomePdf"))}</button>
          <button class="btn btn-sm btn-primary" id="rep-pnl-pdf">${escapeHtml(t(lang, "reportsPage.exportPnlPdf"))}</button>
          <button class="btn btn-sm btn-primary" id="rep-excel">${escapeHtml(t(lang, "reportsPage.exportExcel"))}</button>
          <button class="btn btn-sm btn-secondary" id="rep-print">${escapeHtml(t(lang, "common.print"))}</button>
        </div>
      </div>

      <div class="filter-bar no-print">
        <div class="form-group">
          <label>${escapeHtml(t(lang, "reportsPage.reportType"))}</label>
          <select id="rep-type">
            ${Object.keys(t(lang, "reportsPage.types"))
              .map((k) => `<option value="${k}" ${rf.type === k ? "selected" : ""}>${escapeHtml(t(lang, `reportsPage.types.${k}`))}</option>`)
              .join("")}
          </select>
        </div>
        <div class="form-group"><label>${escapeHtml(t(lang, "common.fromDate"))}</label><input id="rep-from" type="date" class="input" value="${escapeHtml(rf.fromDate || "")}" /></div>
        <div class="form-group"><label>${escapeHtml(t(lang, "common.toDate"))}</label><input id="rep-to" type="date" class="input" value="${escapeHtml(rf.toDate || "")}" /></div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="rep-farm"><option value="">${escapeHtml(t(lang, "allFarms"))}</option>${state.farms.map((f) => `<option value="${escapeHtml(f.id)}" ${rf.farmId === f.id ? "selected" : ""}>${escapeHtml(f.name)}</option>`).join("")}</select>
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.season"))}</label>
          <select id="rep-season"><option value="">${escapeHtml(t(lang, "allSeasons"))}</option>${state.seasons.map((s) => `<option value="${escapeHtml(s.id)}" ${rf.seasonId === s.id ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("")}</select>
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.category"))}</label>
          <select id="rep-cat"><option value="">${escapeHtml(t(lang, "allCategories"))}</option>${EXPENSE_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${rf.category === c ? "selected" : ""}>${escapeHtml(t(lang, `categories.${c}`))}</option>`).join("")}</select>
        </div>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header"><h3 class="card-title">${escapeHtml(chartTitle)}</h3></div>
        <div class="chart-box"><canvas id="rep-bar-chart"></canvas></div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">${escapeHtml(t(lang, "dash.chartCategory"))}</h3></div>
        <div class="chart-box"><canvas id="rep-cat-chart"></canvas></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">${escapeHtml(chartTitle)}</h3></div>
      ${
        rows.length
          ? `<div class="table-wrap"><table>
              <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
              <tbody>${rows.map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.fileBar}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>
  `;

  uiFilters.rep = rf;
  const bind = (id, key) => {
    container.querySelector(id).addEventListener("change", (e) => {
      uiFilters.rep[key] = e.target.value;
      ctx.rerender();
    });
  };
  bind("#rep-type", "type");
  bind("#rep-from", "fromDate");
  bind("#rep-to", "toDate");
  bind("#rep-farm", "farmId");
  bind("#rep-season", "seasonId");
  bind("#rep-cat", "category");

  renderSimpleBarChart("rep-bar-chart", chartLabels, chartValues, chartTitle);
  renderCategoryChart("rep-cat-chart", m.categoryTotals, lang, t);

  container.querySelector("#rep-print").addEventListener("click", () => window.print());
  container.querySelector("#rep-exp-pdf").addEventListener("click", () => {
    exportStructuredPdf({
      filename: `tobacco-expenses-${formatDateDMY(todayISO())}.pdf`,
      title: t(lang, "reportsPage.exportExpensePdf"),
      subtitle: t(lang, "appName"),
      summaryPairs: [[t(lang, "dash.totalExpenses"), formatINR(m.totalExpenses)]],
      headers: [t(lang, "common.date"), t(lang, "common.category"), t(lang, "common.description"), t(lang, "common.amount")],
      rows: allExpenses.map((e) => [e.dateDMY, t(lang, `categories.${e.category}`), e.description, formatINR(e.amount)]),
    });
  });
  container.querySelector("#rep-inc-pdf").addEventListener("click", () => {
    exportStructuredPdf({
      filename: `tobacco-income-${formatDateDMY(todayISO())}.pdf`,
      title: t(lang, "reportsPage.exportIncomePdf"),
      subtitle: t(lang, "appName"),
      summaryPairs: [
        [t(lang, "dash.totalIncome"), formatINR(m.totalIncome)],
        [t(lang, "dash.soldKg"), `${formatNumber(m.totalSoldKg)} KG`],
      ],
      headers: [t(lang, "salesPage.saleDate"), t(lang, "salesPage.buyerName"), t(lang, "productionPage.grade"), t(lang, "salesPage.qtySold"), t(lang, "salesPage.totalAmount")],
      rows: m.sales.map((s) => [formatDateDMY(s.sale_date), s.buyer_name, s.grade, `${formatNumber(s.quantity_kg)} KG`, formatINR(s.total_amount)]),
    });
  });
  container.querySelector("#rep-pnl-pdf").addEventListener("click", () => {
    exportStructuredPdf({
      filename: `tobacco-profit-loss-${formatDateDMY(todayISO())}.pdf`,
      title: t(lang, "reportsPage.exportPnlPdf"),
      subtitle: t(lang, "appName"),
      summaryPairs: buildSummaryPairsForMetrics(m, lang, t),
      headers,
      rows,
    });
  });
  container.querySelector("#rep-excel").addEventListener("click", () => {
    exportToExcel(`tobacco-farm-report-${formatDateDMY(todayISO())}.xlsx`, [
      {
        name: "Expenses",
        headers: ["Date", "Category", "Description", "Farm", "Method", "Amount (INR)"],
        rows: allExpenses.map((e) => [e.dateDMY, e.category, e.description, lookupName(state.farms, e.farm_id), e.payment_method, e.amount]),
      },
      {
        name: "Sales",
        headers: ["Date", "Buyer", "Grade", "KG", "Price/KG", "Total (INR)", "Status"],
        rows: m.sales.map((s) => [formatDateDMY(s.sale_date), s.buyer_name, s.grade, s.quantity_kg, s.price_per_kg, s.total_amount, s.payment_status]),
      },
      {
        name: "Labour",
        headers: ["Date", "Worker", "Work Type", "Days", "Daily Wage", "Total Wage", "Status"],
        rows: m.labourEntries.map((l) => [formatDateDMY(l.work_date), l.worker_name, l.work_type, l.working_days, l.daily_wage, l.total_wage, l.payment_status]),
      },
      {
        name: "Profit & Loss",
        headers: ["Metric", "Value"],
        rows: buildSummaryPairsForMetrics(m, lang, t),
      },
    ]);
  });
}

// 9. BILLS & RECEIPTS
export function renderReceiptsPage(container, ctx) {
  const { state, lang, uploadReceipt, openReceiptModal, deleteReceipt } = ctx;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(t(lang, "receiptsPage.uploadTitle"))}</h2>
      </div>
      <form id="receipt-form" class="form-grid">
        <div class="form-group">
          <label for="rec-title">${escapeHtml(t(lang, "receiptsPage.billTitle"))} *</label>
          <input id="rec-title" type="text" class="input" required placeholder="e.g., DAP Fertilizer Bill" />
        </div>
        <div class="form-group">
          <label for="rec-expense">${escapeHtml(t(lang, "receiptsPage.linkExpense"))}</label>
          <select id="rec-expense">
            <option value="">-- ${escapeHtml(t(lang, "receiptsPage.unlinked"))} --</option>
            ${state.expenses
              .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(formatDateDMY(e.expense_date))} • ${escapeHtml(t(lang, `categories.${e.category}`))} • ${escapeHtml(formatINR(e.amount))}</option>`)
              .join("")}
          </select>
        </div>
        <div class="form-group full">
          <label for="rec-file">${escapeHtml(t(lang, "receiptsPage.chooseFile"))} *</label>
          <input id="rec-file" type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" class="input" required />
        </div>
        <div class="form-group full">
          <label for="rec-notes">${escapeHtml(t(lang, "common.notes"))}</label>
          <input id="rec-notes" type="text" class="input" />
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-primary">${escapeHtml(t(lang, "receiptsPage.uploadBtn"))}</button>
        </div>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">${escapeHtml(t(lang, "nav.receipts"))} (${state.receipts.length})</h3></div>
      ${
        state.receipts.length
          ? `<div class="receipts-grid">
              ${state.receipts
                .map((r) => {
                  const exp = state.expenses.find((e) => e.id === r.expense_id);
                  const isPdf = (r.file_type || "").includes("pdf") || (r.file_name || "").toLowerCase().endsWith(".pdf");
                  return `<div class="receipt-card">
                    <div class="receipt-thumb" data-view-rec="${escapeHtml(r.id)}">
                      ${
                        isPdf
                          ? `<div style="text-align:center;color:var(--green-800);font-weight:800;">📄 PDF<br/><span style="font-size:0.75rem;">${escapeHtml(r.file_name)}</span></div>`
                          : `<img data-img-rec="${escapeHtml(r.id)}" alt="${escapeHtml(r.title)}" src="" />`
                      }
                    </div>
                    <div class="receipt-body">
                      <strong>${escapeHtml(r.title || r.file_name)}</strong>
                      <div class="text-muted" style="font-size:0.8rem;">${escapeHtml(formatBytes(r.file_size))} • ${escapeHtml(formatDateDMY(r.created_at))}</div>
                      <div style="font-size:0.82rem;">
                        ${exp ? `<span class="badge badge-green">${escapeHtml(formatDateDMY(exp.expense_date))} • ${escapeHtml(formatINR(exp.amount))}</span>` : `<span class="badge badge-amber">${escapeHtml(t(lang, "receiptsPage.unlinked"))}</span>`}
                      </div>
                      <div class="btn-group" style="margin-top:auto;padding-top:8px;">
                        <button class="btn btn-sm btn-secondary" data-view-rec="${escapeHtml(r.id)}">${escapeHtml(t(lang, "common.view"))}</button>
                        <button class="btn btn-sm btn-primary" data-dl-rec="${escapeHtml(r.id)}">${escapeHtml(t(lang, "common.download"))}</button>
                        <button class="btn btn-sm btn-danger" data-del-rec="${escapeHtml(r.id)}">${escapeHtml(t(lang, "common.delete"))}</button>
                      </div>
                    </div>
                  </div>`;
                })
                .join("")}
            </div>`
          : `<div class="empty-state">${ICONS.receipt}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>
  `;

  // Populate image thumbnails safely (works for both Local API & Supabase Signed URLs)
  container.querySelectorAll("[data-img-rec]").forEach(async (img) => {
    const rec = state.receipts.find((r) => r.id === img.dataset.imgRec);
    if (rec) {
      try {
        img.src = await db.getReceiptUrl(rec, false);
      } catch {
        // ignore
      }
    }
  });

  container.querySelector("#receipt-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = container.querySelector("#rec-file").files?.[0];
    if (!file) return;
    await uploadReceipt({
      file,
      title: container.querySelector("#rec-title").value.trim(),
      expense_id: container.querySelector("#rec-expense").value || null,
      notes: container.querySelector("#rec-notes").value.trim(),
    });
  });

  container.querySelectorAll("[data-view-rec]").forEach((el) => {
    el.addEventListener("click", () => {
      const rec = state.receipts.find((r) => r.id === el.dataset.viewRec);
      if (rec) openReceiptModal(rec);
    });
  });
  container.querySelectorAll("[data-dl-rec]").forEach((el) => {
    el.addEventListener("click", async () => {
      const rec = state.receipts.find((r) => r.id === el.dataset.dlRec);
      if (rec) {
        const url = await db.getReceiptUrl(rec, true);
        const a = document.createElement("a");
        a.href = url;
        a.download = rec.file_name;
        a.click();
      }
    });
  });
  container.querySelectorAll("[data-del-rec]").forEach((el) => {
    el.addEventListener("click", () => deleteReceipt(el.dataset.delRec));
  });
}

// 10. FARM & SEASON MANAGEMENT
export function renderFarmsSeasonsPage(container, ctx) {
  const { state, lang, editItem, clearEdit, startEdit, saveFarm, saveSeason, confirmDelete } = ctx;
  const fEdit = editItem && editItem.table === "farms" ? editItem.data : null;
  const sEdit = editItem && editItem.table === "seasons" ? editItem.data : null;

  container.innerHTML = `
    <div class="two-col">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(t(lang, "farmsPage.addFarmTitle"))}</h2>
          ${fEdit ? `<button class="btn btn-sm btn-secondary" id="cancel-farm-edit">${escapeHtml(t(lang, "common.cancel"))}</button>` : ""}
        </div>
        <form id="farm-form" class="form-grid">
          <div class="form-group">
            <label>${escapeHtml(t(lang, "farmsPage.farmName"))} *</label>
            <input id="farm-name" class="input" value="${escapeHtml(fEdit?.name || "")}" required />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "farmsPage.location"))}</label>
            <input id="farm-loc" class="input" value="${escapeHtml(fEdit?.location || "")}" />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "productionPage.landArea"))} *</label>
            <input id="farm-acres" type="number" step="0.01" min="0.01" class="input" value="${escapeHtml(fEdit?.area_acres ?? 2)}" required />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "farmsPage.soilType"))}</label>
            <input id="farm-soil" class="input" value="${escapeHtml(fEdit?.soil_type || "")}" placeholder="Black Cotton / Red Loamy" />
          </div>
          <div class="form-group full">
            <label>${escapeHtml(t(lang, "common.notes"))}</label>
            <input id="farm-notes" class="input" value="${escapeHtml(fEdit?.notes || "")}" />
          </div>
          <div class="form-group full">
            <button type="submit" class="btn btn-primary">${escapeHtml(fEdit ? t(lang, "common.update") : t(lang, "common.save"))}</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(t(lang, "farmsPage.addSeasonTitle"))}</h2>
          ${sEdit ? `<button class="btn btn-sm btn-secondary" id="cancel-season-edit">${escapeHtml(t(lang, "common.cancel"))}</button>` : ""}
        </div>
        <form id="season-form" class="form-grid">
          <div class="form-group">
            <label>${escapeHtml(t(lang, "farmsPage.seasonName"))} *</label>
            <input id="season-name" class="input" value="${escapeHtml(sEdit?.name || "")}" required />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "farmsPage.status"))}</label>
            <select id="season-status">
              ${["Active", "Completed", "Planned"].map((st) => `<option value="${st}" ${(sEdit?.status || "Active") === st ? "selected" : ""}>${escapeHtml(t(lang, `statuses.${st}`))}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "farmsPage.startDate"))} *</label>
            <input id="season-start" type="date" class="input" value="${escapeHtml(sEdit?.start_date || todayISO())}" required />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "farmsPage.endDate"))}</label>
            <input id="season-end" type="date" class="input" value="${escapeHtml(sEdit?.end_date || "")}" />
          </div>
          <div class="form-group full">
            <label>${escapeHtml(t(lang, "common.notes"))}</label>
            <input id="season-notes" class="input" value="${escapeHtml(sEdit?.notes || "")}" />
          </div>
          <div class="form-group full">
            <button type="submit" class="btn btn-primary">${escapeHtml(sEdit ? t(lang, "common.update") : t(lang, "common.save"))}</button>
          </div>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">${escapeHtml(t(lang, "common.farm"))} (${state.farms.length})</h3></div>
      ${
        state.farms.length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "farmsPage.farmName"))}</th>
                  <th>${escapeHtml(t(lang, "farmsPage.location"))}</th>
                  <th>${escapeHtml(t(lang, "common.acres"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "dash.totalExpenses"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "dash.totalIncome"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "plPage.netResult"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "dash.remainingStock"))}</th>
                  <th>${escapeHtml(t(lang, "common.actions"))}</th>
                </tr>
              </thead>
              <tbody>
                ${state.farms
                  .map((f) => {
                    const fm = computeMetrics(state, { farmId: f.id });
                    const stock = computeStockForScope(state, f.id, "");
                    return `<tr>
                      <td><strong>${escapeHtml(f.name)}</strong> ${f.is_sample ? `<span class="badge badge-sample">${escapeHtml(t(lang, "sampleBadge"))}</span>` : ""}</td>
                      <td>${escapeHtml(f.location || "-")}</td>
                      <td>${escapeHtml(formatNumber(f.area_acres))} ac</td>
                      <td class="text-right text-red">${escapeHtml(formatINR(fm.totalExpenses))}</td>
                      <td class="text-right text-green">${escapeHtml(formatINR(fm.totalIncome))}</td>
                      <td class="text-right ${fm.netProfit >= 0 ? "text-green" : "text-red"}"><strong>${escapeHtml(formatINR(fm.netProfit))}</strong></td>
                      <td class="text-right">${escapeHtml(formatNumber(stock))} KG</td>
                      <td>
                        <div class="btn-group">
                          <button class="btn btn-sm btn-secondary" data-edit-farm="${escapeHtml(f.id)}">${escapeHtml(t(lang, "common.edit"))}</button>
                          <button class="btn btn-sm btn-danger" data-del-farm="${escapeHtml(f.id)}">${escapeHtml(t(lang, "common.delete"))}</button>
                        </div>
                      </td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.mapPin}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">${escapeHtml(t(lang, "common.season"))} (${state.seasons.length})</h3></div>
      ${
        state.seasons.length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "farmsPage.seasonName"))}</th>
                  <th>${escapeHtml(t(lang, "farmsPage.startDate"))}</th>
                  <th>${escapeHtml(t(lang, "farmsPage.endDate"))}</th>
                  <th>${escapeHtml(t(lang, "farmsPage.status"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "dash.totalExpenses"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "dash.totalIncome"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "plPage.netResult"))}</th>
                  <th>${escapeHtml(t(lang, "common.actions"))}</th>
                </tr>
              </thead>
              <tbody>
                ${state.seasons
                  .map((s) => {
                    const sm = computeMetrics(state, { seasonId: s.id });
                    return `<tr>
                      <td><strong>${escapeHtml(s.name)}</strong> ${s.is_sample ? `<span class="badge badge-sample">${escapeHtml(t(lang, "sampleBadge"))}</span>` : ""}</td>
                      <td>${escapeHtml(formatDateDMY(s.start_date))}</td>
                      <td>${escapeHtml(formatDateDMY(s.end_date))}</td>
                      <td><span class="badge ${s.status === "Active" ? "badge-green" : "badge-blue"}">${escapeHtml(t(lang, `statuses.${s.status}`))}</span></td>
                      <td class="text-right text-red">${escapeHtml(formatINR(sm.totalExpenses))}</td>
                      <td class="text-right text-green">${escapeHtml(formatINR(sm.totalIncome))}</td>
                      <td class="text-right ${sm.netProfit >= 0 ? "text-green" : "text-red"}"><strong>${escapeHtml(formatINR(sm.netProfit))}</strong></td>
                      <td>
                        <div class="btn-group">
                          <button class="btn btn-sm btn-secondary" data-edit-season="${escapeHtml(s.id)}">${escapeHtml(t(lang, "common.edit"))}</button>
                          <button class="btn btn-sm btn-danger" data-del-season="${escapeHtml(s.id)}">${escapeHtml(t(lang, "common.delete"))}</button>
                        </div>
                      </td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.sprout}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>
  `;

  container.querySelector("#cancel-farm-edit")?.addEventListener("click", () => { clearEdit(); ctx.rerender(); });
  container.querySelector("#cancel-season-edit")?.addEventListener("click", () => { clearEdit(); ctx.rerender(); });

  container.querySelector("#farm-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await saveFarm(
      {
        name: container.querySelector("#farm-name").value.trim(),
        location: container.querySelector("#farm-loc").value.trim(),
        area_acres: parseFloat(container.querySelector("#farm-acres").value) || 1,
        soil_type: container.querySelector("#farm-soil").value.trim(),
        notes: container.querySelector("#farm-notes").value.trim(),
      },
      fEdit?.id || null
    );
  });

  container.querySelector("#season-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await saveSeason(
      {
        name: container.querySelector("#season-name").value.trim(),
        status: container.querySelector("#season-status").value,
        start_date: container.querySelector("#season-start").value,
        end_date: container.querySelector("#season-end").value || "",
        notes: container.querySelector("#season-notes").value.trim(),
      },
      sEdit?.id || null
    );
  });

  container.querySelectorAll("[data-edit-farm]").forEach((b) => b.addEventListener("click", () => {
    const row = state.farms.find((x) => x.id === b.dataset.editFarm);
    if (row) { startEdit("farms", row); ctx.rerender(); }
  }));
  container.querySelectorAll("[data-del-farm]").forEach((b) => b.addEventListener("click", () => confirmDelete("farms", b.dataset.delFarm)));
  container.querySelectorAll("[data-edit-season]").forEach((b) => b.addEventListener("click", () => {
    const row = state.seasons.find((x) => x.id === b.dataset.editSeason);
    if (row) { startEdit("seasons", row); ctx.rerender(); }
  }));
  container.querySelectorAll("[data-del-season]").forEach((b) => b.addEventListener("click", () => confirmDelete("seasons", b.dataset.delSeason)));
}

// 11. SETTINGS
export function renderSettingsPage(container, ctx) {
  const { state, lang, saveProfile, changePassword, seedSample, clearSample, restoreBackup } = ctx;
  const p = state.profile || {};
  const sbCfg = getSupabaseConfig() || { url: "", anonKey: "" };

  container.innerHTML = `
    <div class="two-col">
      <div class="card">
        <div class="card-header"><h2 class="card-title">${escapeHtml(t(lang, "settingsPage.profileTitle"))}</h2></div>
        <form id="profile-form" class="form-grid">
          <div class="form-group">
            <label>${escapeHtml(t(lang, "auth.fullName"))}</label>
            <input id="prof-name" class="input" value="${escapeHtml(p.full_name || "")}" />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "auth.phone"))}</label>
            <input id="prof-phone" class="input" value="${escapeHtml(p.phone || "")}" />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "auth.village"))}</label>
            <input id="prof-village" class="input" value="${escapeHtml(p.village || "")}" />
          </div>
          <div class="form-group">
            <label>${escapeHtml(t(lang, "auth.district"))}</label>
            <input id="prof-district" class="input" value="${escapeHtml(p.district || "")}" />
          </div>
          <div class="form-group">
            <label>Language / భాష</label>
            <select id="prof-lang">
              <option value="te" ${lang === "te" ? "selected" : ""}>తెలుగు (Telugu)</option>
              <option value="en" ${lang === "en" ? "selected" : ""}>English</option>
            </select>
          </div>
          <div class="form-group full">
            <button type="submit" class="btn btn-primary">${escapeHtml(t(lang, "common.save"))}</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">${escapeHtml(t(lang, "settingsPage.passwordTitle"))}</h2></div>
        <form id="pw-form" class="form-grid">
          <div class="form-group full">
            <label>${escapeHtml(t(lang, "settingsPage.currentPassword"))}</label>
            <input id="pw-cur" type="password" class="input" />
          </div>
          <div class="form-group full">
            <label>${escapeHtml(t(lang, "settingsPage.newPassword"))}</label>
            <input id="pw-new" type="password" minlength="6" class="input" required />
          </div>
          <div class="form-group full">
            <button type="submit" class="btn btn-primary">${escapeHtml(t(lang, "common.update"))}</button>
          </div>
        </form>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header"><h2 class="card-title">${escapeHtml(t(lang, "settingsPage.backupTitle"))}</h2></div>
        <div class="btn-group" style="margin-bottom:14px;">
          <button class="btn btn-primary" id="btn-export-json">${escapeHtml(t(lang, "settingsPage.exportBackup"))}</button>
          <button class="btn btn-secondary" id="btn-seed-sample">${escapeHtml(t(lang, "loadSampleBtn"))}</button>
          <button class="btn btn-warning" id="btn-clear-sample">${escapeHtml(t(lang, "clearSampleBtn"))}</button>
        </div>
        <form id="restore-form" class="form-grid">
          <div class="form-group">
            <label>${escapeHtml(t(lang, "settingsPage.restoreBackup"))}</label>
            <input id="restore-file" type="file" accept=".json" class="input" required />
          </div>
          <div class="form-group">
            <label>Mode</label>
            <select id="restore-mode">
              <option value="merge">${escapeHtml(t(lang, "settingsPage.restoreModeMerge"))}</option>
              <option value="replace">${escapeHtml(t(lang, "settingsPage.restoreModeReplace"))}</option>
            </select>
          </div>
          <div class="form-group full">
            <button type="submit" class="btn btn-secondary">${escapeHtml(t(lang, "settingsPage.restoreBackup"))}</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(t(lang, "settingsPage.cloudTitle"))}</h2>
          <span class="badge ${db.mode() === "supabase" ? "badge-green" : "badge-blue"}">
            ${escapeHtml(db.mode() === "supabase" ? t(lang, "modeCloud") : t(lang, "modeLocal"))}
          </span>
        </div>
        <form id="cloud-form" class="form-grid">
          <div class="form-group full">
            <label>${escapeHtml(t(lang, "settingsPage.supabaseUrl"))}</label>
            <input id="sb-url" class="input" value="${escapeHtml(sbCfg.url)}" placeholder="https://your-project.supabase.co" />
          </div>
          <div class="form-group full">
            <label>${escapeHtml(t(lang, "settingsPage.supabaseKey"))}</label>
            <input id="sb-key" class="input" value="${escapeHtml(sbCfg.anonKey)}" placeholder="eyJhbGciOi..." />
          </div>
          <div class="form-group full btn-group">
            <button type="submit" class="btn btn-primary">${escapeHtml(t(lang, "settingsPage.saveCloud"))}</button>
            <button type="button" class="btn btn-secondary" id="btn-local-mode">${escapeHtml(t(lang, "settingsPage.disconnectCloud"))}</button>
          </div>
        </form>
      </div>
    </div>
  `;

  container.querySelector("#profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await saveProfile({
      full_name: container.querySelector("#prof-name").value.trim(),
      phone: container.querySelector("#prof-phone").value.trim(),
      village: container.querySelector("#prof-village").value.trim(),
      district: container.querySelector("#prof-district").value.trim(),
      preferred_language: container.querySelector("#prof-lang").value,
    });
  });

  container.querySelector("#pw-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await changePassword({
      current_password: container.querySelector("#pw-cur").value,
      new_password: container.querySelector("#pw-new").value,
    });
  });

  container.querySelector("#btn-export-json").addEventListener("click", () => downloadJsonBackup(state));
  container.querySelector("#btn-seed-sample").addEventListener("click", () => seedSample());
  container.querySelector("#btn-clear-sample").addEventListener("click", () => clearSample());

  container.querySelector("#restore-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = container.querySelector("#restore-file").files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    const data = parsed.data || parsed;
    await restoreBackup(data, container.querySelector("#restore-mode").value);
  });

  container.querySelector("#cloud-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = container.querySelector("#sb-url").value.trim();
    const key = container.querySelector("#sb-key").value.trim();
    saveSupabaseConfig(url, key);
    resetClientCache();
    window.location.reload();
  });

  container.querySelector("#btn-local-mode").addEventListener("click", () => {
    saveSupabaseConfig("", "");
    resetClientCache();
    window.location.reload();
  });
}

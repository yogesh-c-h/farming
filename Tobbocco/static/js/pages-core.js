// Pages 1 to 6: Dashboard, Add Expense, Expense History, Labour Management, Tobacco Production, Tobacco Sales

import { EXPENSE_CATEGORIES, PAYMENT_METHODS, TOBACCO_GRADES, t } from "./i18n.js";
import { escapeHtml, formatDateDMY, formatINR, formatNumber, todayISO } from "./utils.js";
import { buildCombinedExpenseRows, computeMetrics, computeMonthlySeries, computeStockForScope } from "./calculations.js";
import { renderCategoryChart, renderIncomeExpenseChart } from "./charts.js";
import { ICONS } from "./icons.js";

function farmOptions(farms, selectedId, lang, includeAll = false) {
  const first = includeAll
    ? `<option value="">${escapeHtml(t(lang, "allFarms"))}</option>`
    : `<option value="">-- ${escapeHtml(t(lang, "selectFarm"))} --</option>`;
  return (
    first +
    (farms || [])
      .map((f) => `<option value="${escapeHtml(f.id)}" ${f.id === selectedId ? "selected" : ""}>${escapeHtml(f.name)} (${formatNumber(f.area_acres)} ac)</option>`)
      .join("")
  );
}

function seasonOptions(seasons, selectedId, lang, includeAll = false) {
  const first = includeAll
    ? `<option value="">${escapeHtml(t(lang, "allSeasons"))}</option>`
    : `<option value="">-- ${escapeHtml(t(lang, "selectSeason"))} --</option>`;
  return (
    first +
    (seasons || [])
      .map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === selectedId ? "selected" : ""}>${escapeHtml(s.name)}</option>`)
      .join("")
  );
}

function lookupName(list, id, fallback = "-") {
  const found = (list || []).find((x) => x.id === id);
  return found ? found.name : fallback;
}

// 1. DASHBOARD
export function renderDashboard(container, ctx) {
  const { state, lang, navigate, uiFilters } = ctx;
  const scope = { farmId: uiFilters.dashFarmId || "", seasonId: uiFilters.dashSeasonId || "" };
  const m = computeMetrics(state, scope);
  const monthlySeries = computeMonthlySeries(state, scope);
  const isProfit = m.netProfit >= 0;

  // Build recent transactions list (expenses + labour + sales)
  const combined = [
    ...m.expenses.map((e) => ({
      date: e.expense_date,
      type: t(lang, `categories.${e.category}`),
      desc: e.description || "-",
      amount: e.amount,
      kind: "expense",
      farm: lookupName(state.farms, e.farm_id),
      isSample: e.is_sample,
    })),
    ...m.labourEntries.map((l) => ({
      date: l.work_date,
      type: t(lang, "nav.labour"),
      desc: `${l.worker_name} (${l.work_type || "-"})`,
      amount: l.total_wage,
      kind: "expense",
      farm: lookupName(state.farms, l.farm_id),
      isSample: l.is_sample,
    })),
    ...m.sales.map((s) => ({
      date: s.sale_date,
      type: t(lang, "nav.sales"),
      desc: `${s.buyer_name} (${formatNumber(s.quantity_kg)} KG)`,
      amount: s.total_amount,
      kind: "income",
      farm: lookupName(state.farms, s.farm_id),
      isSample: s.is_sample,
    })),
  ]
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, 8);

  container.innerHTML = `
    <div class="card">
      <div class="filter-bar">
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="dash-farm-filter">${farmOptions(state.farms, scope.farmId, lang, true)}</select>
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.season"))}</label>
          <select id="dash-season-filter">${seasonOptions(state.seasons, scope.seasonId, lang, true)}</select>
        </div>
        <div class="quick-actions" style="grid-column: span 2;">
          <button class="btn btn-primary" data-go="add-expense">${escapeHtml(t(lang, "dash.quickAddExpense"))}</button>
          <button class="btn btn-secondary" data-go="labour">${escapeHtml(t(lang, "dash.quickAddLabour"))}</button>
          <button class="btn btn-secondary" data-go="production">${escapeHtml(t(lang, "dash.quickAddProduction"))}</button>
          <button class="btn btn-secondary" data-go="sales">${escapeHtml(t(lang, "dash.quickAddSale"))}</button>
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.totalInvestment"))}</span><span class="kpi-icon">${ICONS.rupee}</span></div>
        <div class="kpi-value">${escapeHtml(formatINR(m.totalInvestment))}</div>
        <div class="kpi-sub">${escapeHtml(t(lang, "plPage.noDoubleCountBadge"))}</div>
      </div>
      <div class="kpi-card kpi-expense">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.totalExpenses"))}</span><span class="kpi-icon">${ICONS.receipt}</span></div>
        <div class="kpi-value">${escapeHtml(formatINR(m.totalExpenses))}</div>
        <div class="kpi-sub">${escapeHtml(t(lang, "dash.pendingWages"))}: ${escapeHtml(formatINR(m.labourPending))}</div>
      </div>
      <div class="kpi-card kpi-income">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.totalIncome"))}</span><span class="kpi-icon">${ICONS.cart}</span></div>
        <div class="kpi-value text-green">${escapeHtml(formatINR(m.totalIncome))}</div>
        <div class="kpi-sub">${escapeHtml(t(lang, "dash.pendingReceivable"))}: ${escapeHtml(formatINR(m.salesPending))}</div>
      </div>
      <div class="kpi-card ${isProfit ? "kpi-profit" : "kpi-loss"}">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(isProfit ? t(lang, "dash.netProfit") : t(lang, "dash.netLoss"))}</span><span class="kpi-icon">${ICONS.trending}</span></div>
        <div class="kpi-value ${isProfit ? "text-green" : "text-red"}">${escapeHtml(formatINR(m.netProfit))}</div>
        <div class="kpi-sub">${escapeHtml(t(lang, "dash.profitMargin"))}: ${m.profitMargin}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.producedKg"))}</span><span class="kpi-icon">${ICONS.sprout}</span></div>
        <div class="kpi-value">${escapeHtml(formatNumber(m.totalProducedDryKg))} KG</div>
        <div class="kpi-sub">${escapeHtml(t(lang, "dash.greenLeafSub"))}: ${escapeHtml(formatNumber(m.totalHarvestedGreenKg))} KG</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.soldKg"))}</span><span class="kpi-icon">${ICONS.cart}</span></div>
        <div class="kpi-value">${escapeHtml(formatNumber(m.totalSoldKg))} KG</div>
        <div class="kpi-sub">${m.sales.length} ${escapeHtml(t(lang, "nav.sales"))}</div>
      </div>
      <div class="kpi-card kpi-stock">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.remainingStock"))}</span><span class="kpi-icon">${ICONS.leaf}</span></div>
        <div class="kpi-value">${escapeHtml(formatNumber(m.remainingStockKg))} KG</div>
        <div class="kpi-sub">${escapeHtml(t(lang, "productionPage.storageStock"))}</div>
      </div>
      <div class="kpi-card kpi-expense">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.todayExpenses"))}</span><span class="kpi-icon">${ICONS.plusCircle}</span></div>
        <div class="kpi-value">${escapeHtml(formatINR(m.todayExpenses))}</div>
        <div class="kpi-sub">${escapeHtml(formatDateDMY(todayISO()))}</div>
      </div>
      <div class="kpi-card kpi-expense">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.monthlyExpenses"))}</span><span class="kpi-icon">${ICONS.fileBar}</span></div>
        <div class="kpi-value">${escapeHtml(formatINR(m.monthlyExpenses))}</div>
        <div class="kpi-sub">${escapeHtml(formatDateDMY(todayISO()).slice(3))}</div>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(t(lang, "dash.chartIncomeExpense"))}</h3>
        </div>
        <div class="chart-box"><canvas id="dash-trend-chart"></canvas></div>
      </div>
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(t(lang, "dash.chartCategory"))}</h3>
        </div>
        <div class="chart-box"><canvas id="dash-cat-chart"></canvas></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(t(lang, "dash.recentActivity"))}</h3>
        <button class="btn btn-sm btn-secondary" data-go="expense-history">${escapeHtml(t(lang, "nav.expenseHistory"))}</button>
      </div>
      ${
        combined.length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "common.date"))}</th>
                  <th>${escapeHtml(t(lang, "common.farm"))}</th>
                  <th>${escapeHtml(t(lang, "common.category"))}</th>
                  <th>${escapeHtml(t(lang, "common.description"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "common.amount"))}</th>
                </tr>
              </thead>
              <tbody>
                ${combined
                  .map(
                    (row) => `<tr>
                    <td>${escapeHtml(formatDateDMY(row.date))}</td>
                    <td>${escapeHtml(row.farm)}</td>
                    <td>${escapeHtml(row.type)} ${row.isSample ? `<span class="badge badge-sample">${escapeHtml(t(lang, "sampleBadge"))}</span>` : ""}</td>
                    <td>${escapeHtml(row.desc)}</td>
                    <td class="text-right ${row.kind === "income" ? "text-green" : "text-red"}">
                      ${row.kind === "income" ? "+" : "-"}${escapeHtml(formatINR(row.amount))}
                    </td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.leaf}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>
  `;

  container.querySelector("#dash-farm-filter")?.addEventListener("change", (e) => {
    uiFilters.dashFarmId = e.target.value;
    ctx.rerender();
  });
  container.querySelector("#dash-season-filter")?.addEventListener("change", (e) => {
    uiFilters.dashSeasonId = e.target.value;
    ctx.rerender();
  });
  container.querySelectorAll("[data-go]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.go));
  });

  renderIncomeExpenseChart("dash-trend-chart", monthlySeries, lang, t);
  renderCategoryChart("dash-cat-chart", m.categoryTotals, lang, t);
}

// 2. ADD EXPENSE
export function renderAddExpense(container, ctx) {
  const { state, lang, editItem, clearEdit, saveExpense, navigate } = ctx;
  const item = editItem && editItem.table === "expenses" ? editItem.data : null;
  const defaultFarm = item?.farm_id || state.farms[0]?.id || "";
  const defaultSeason = item?.season_id || state.seasons.find((s) => s.status === "Active")?.id || state.seasons[0]?.id || "";
  const expDate = item?.expense_date || todayISO();

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(item ? t(lang, "expenseForm.titleEdit") : t(lang, "expenseForm.titleAdd"))}</h2>
        ${item ? `<button type="button" class="btn btn-sm btn-secondary" id="cancel-exp-edit">${escapeHtml(t(lang, "common.cancel"))}</button>` : ""}
      </div>

      <div id="labour-cat-tip" class="callout callout-amber ${item?.category === "Labour Charges" ? "" : "hidden"}" style="margin-bottom:14px;">
        <span>${escapeHtml(t(lang, "expenseForm.labourTip"))}</span>
      </div>

      <form id="expense-form" class="form-grid">
        <div class="form-group">
          <label for="exp-date">${escapeHtml(t(lang, "common.date"))} *</label>
          <input id="exp-date" type="date" class="input" value="${escapeHtml(expDate)}" required />
          <span class="date-hint" id="exp-date-dmy">DD-MM-YYYY: ${escapeHtml(formatDateDMY(expDate))}</span>
        </div>
        <div class="form-group">
          <label for="exp-category">${escapeHtml(t(lang, "common.category"))} *</label>
          <select id="exp-category" required>
            ${EXPENSE_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${(item?.category || "Fertilizers") === c ? "selected" : ""}>${escapeHtml(t(lang, `categories.${c}`))}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="exp-amount">${escapeHtml(t(lang, "common.amount"))} *</label>
          <input id="exp-amount" type="number" step="0.01" min="0.01" class="input" value="${escapeHtml(item?.amount ?? "")}" placeholder="0.00" required />
        </div>
        <div class="form-group">
          <label for="exp-method">${escapeHtml(t(lang, "common.paymentMethod"))} *</label>
          <select id="exp-method" required>
            ${PAYMENT_METHODS.map((pm) => `<option value="${escapeHtml(pm)}" ${(item?.payment_method || "Cash") === pm ? "selected" : ""}>${escapeHtml(t(lang, `methods.${pm}`))}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="exp-farm">${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="exp-farm">${farmOptions(state.farms, defaultFarm, lang)}</select>
        </div>
        <div class="form-group">
          <label for="exp-season">${escapeHtml(t(lang, "common.season"))}</label>
          <select id="exp-season">${seasonOptions(state.seasons, defaultSeason, lang)}</select>
        </div>
        <div class="form-group">
          <label for="exp-desc">${escapeHtml(t(lang, "common.description"))} *</label>
          <input id="exp-desc" type="text" class="input" value="${escapeHtml(item?.description || "")}" placeholder="${escapeHtml(t(lang, "expenseForm.descPlaceholder"))}" required />
        </div>
        <div class="form-group">
          <label for="exp-qty">${escapeHtml(t(lang, "common.quantity"))}</label>
          <input id="exp-qty" type="text" class="input" value="${escapeHtml(item?.quantity || "")}" placeholder="${escapeHtml(t(lang, "expenseForm.qtyPlaceholder"))}" />
        </div>
        <div class="form-group full">
          <label for="exp-notes">${escapeHtml(t(lang, "common.notes"))}</label>
          <textarea id="exp-notes" class="input">${escapeHtml(item?.notes || "")}</textarea>
        </div>
        ${
          !item
            ? `<div class="form-group full">
                <label for="exp-bill-file">${escapeHtml(t(lang, "expenseForm.attachBill"))}</label>
                <input id="exp-bill-file" type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" class="input" />
              </div>`
            : ""
        }
        <div class="form-group full btn-group">
          <button type="submit" class="btn btn-primary">${escapeHtml(item ? t(lang, "common.update") : t(lang, "common.save"))}</button>
          <button type="button" class="btn btn-secondary" id="go-exp-history">${escapeHtml(t(lang, "nav.expenseHistory"))}</button>
        </div>
      </form>
    </div>
  `;

  const dateInput = container.querySelector("#exp-date");
  dateInput.addEventListener("change", () => {
    container.querySelector("#exp-date-dmy").textContent = `DD-MM-YYYY: ${formatDateDMY(dateInput.value)}`;
  });

  const catSelect = container.querySelector("#exp-category");
  catSelect.addEventListener("change", () => {
    container.querySelector("#labour-cat-tip").classList.toggle("hidden", catSelect.value !== "Labour Charges");
  });

  container.querySelector("#cancel-exp-edit")?.addEventListener("click", () => {
    clearEdit();
    navigate("expense-history");
  });
  container.querySelector("#go-exp-history")?.addEventListener("click", () => navigate("expense-history"));

  container.querySelector("#expense-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      expense_date: container.querySelector("#exp-date").value,
      category: container.querySelector("#exp-category").value,
      amount: parseFloat(container.querySelector("#exp-amount").value),
      payment_method: container.querySelector("#exp-method").value,
      farm_id: container.querySelector("#exp-farm").value || null,
      season_id: container.querySelector("#exp-season").value || null,
      description: container.querySelector("#exp-desc").value.trim(),
      quantity: container.querySelector("#exp-qty").value.trim(),
      notes: container.querySelector("#exp-notes").value.trim(),
    };
    const billFile = container.querySelector("#exp-bill-file")?.files?.[0] || null;
    await saveExpense(payload, item?.id || null, billFile);
  });
}

// 3. EXPENSE HISTORY
export function renderExpenseHistory(container, ctx) {
  const { state, lang, uiFilters, startEdit, confirmDelete, navigate } = ctx;
  const f = uiFilters.exp || {};

  const filtered = (state.expenses || []).filter((e) => {
    if (f.farmId && e.farm_id !== f.farmId) return false;
    if (f.seasonId && e.season_id !== f.seasonId) return false;
    if (f.category && e.category !== f.category) return false;
    if (f.method && e.payment_method !== f.method) return false;
    if (f.fromDate && e.expense_date < f.fromDate) return false;
    if (f.toDate && e.expense_date > f.toDate) return false;
    if (f.q) {
      const q = f.q.toLowerCase();
      const hay = `${e.description} ${e.notes} ${e.quantity} ${e.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const total = filtered.reduce((s, e) => s + (Number(e.amount) || 0), 0);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(t(lang, "expenseForm.historyTitle"))}</h2>
        <div class="btn-group">
          <span class="badge badge-green" style="font-size:0.9rem;padding:8px 14px;">
            ${escapeHtml(t(lang, "expenseForm.filteredTotal"))}: ${escapeHtml(formatINR(total))}
          </span>
          <button class="btn btn-primary btn-sm" id="btn-new-exp">${escapeHtml(t(lang, "dash.quickAddExpense"))}</button>
        </div>
      </div>

      <div class="filter-bar" style="margin-bottom:14px;">
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.search"))}</label>
          <input id="exp-q" type="text" class="input" value="${escapeHtml(f.q || "")}" placeholder="${escapeHtml(t(lang, "common.search"))}" />
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.fromDate"))}</label>
          <input id="exp-from" type="date" class="input" value="${escapeHtml(f.fromDate || "")}" />
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.toDate"))}</label>
          <input id="exp-to" type="date" class="input" value="${escapeHtml(f.toDate || "")}" />
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.category"))}</label>
          <select id="exp-cat-f">
            <option value="">${escapeHtml(t(lang, "allCategories"))}</option>
            ${EXPENSE_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${f.category === c ? "selected" : ""}>${escapeHtml(t(lang, `categories.${c}`))}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="exp-farm-f">${farmOptions(state.farms, f.farmId || "", lang, true)}</select>
        </div>
        <div class="form-group">
          <label>${escapeHtml(t(lang, "common.season"))}</label>
          <select id="exp-season-f">${seasonOptions(state.seasons, f.seasonId || "", lang, true)}</select>
        </div>
        <div class="form-group">
          <button type="button" class="btn btn-secondary" id="exp-reset-f">${escapeHtml(t(lang, "common.resetFilters"))}</button>
        </div>
      </div>

      ${
        filtered.length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "common.date"))}</th>
                  <th>${escapeHtml(t(lang, "common.category"))}</th>
                  <th>${escapeHtml(t(lang, "common.description"))}</th>
                  <th>${escapeHtml(t(lang, "common.farm"))}</th>
                  <th>${escapeHtml(t(lang, "common.quantity"))}</th>
                  <th>${escapeHtml(t(lang, "common.paymentMethod"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "common.amount"))}</th>
                  <th>${escapeHtml(t(lang, "common.actions"))}</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map((e) => {
                    const bills = (state.receipts || []).filter((r) => r.expense_id === e.id);
                    return `<tr>
                      <td>${escapeHtml(formatDateDMY(e.expense_date))}</td>
                      <td>
                        <span class="badge badge-green">${escapeHtml(t(lang, `categories.${e.category}`))}</span>
                        ${e.is_sample ? `<span class="badge badge-sample">${escapeHtml(t(lang, "sampleBadge"))}</span>` : ""}
                      </td>
                      <td>
                        <div><strong>${escapeHtml(e.description || "-")}</strong></div>
                        ${e.notes ? `<div class="text-muted" style="font-size:0.8rem;">${escapeHtml(e.notes)}</div>` : ""}
                        ${bills.length ? `<div style="margin-top:4px;"><span class="badge badge-blue">📎 ${bills.length} ${escapeHtml(t(lang, "nav.receipts"))}</span></div>` : ""}
                      </td>
                      <td>${escapeHtml(lookupName(state.farms, e.farm_id))}</td>
                      <td>${escapeHtml(e.quantity || "-")}</td>
                      <td>${escapeHtml(t(lang, `methods.${e.payment_method}`))}</td>
                      <td class="text-right text-red"><strong>${escapeHtml(formatINR(e.amount))}</strong></td>
                      <td>
                        <div class="btn-group">
                          <button class="btn btn-sm btn-secondary" data-edit-exp="${escapeHtml(e.id)}">${escapeHtml(t(lang, "common.edit"))}</button>
                          <button class="btn btn-sm btn-danger" data-del-exp="${escapeHtml(e.id)}">${escapeHtml(t(lang, "common.delete"))}</button>
                        </div>
                      </td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.receipt}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>
  `;

  uiFilters.exp = f;
  const syncFilter = (id, key) => {
    const el = container.querySelector(id);
    if (!el) return;
    el.addEventListener(el.tagName === "INPUT" && el.type === "text" ? "input" : "change", () => {
      uiFilters.exp[key] = el.value;
      ctx.rerender();
    });
  };
  syncFilter("#exp-q", "q");
  syncFilter("#exp-from", "fromDate");
  syncFilter("#exp-to", "toDate");
  syncFilter("#exp-cat-f", "category");
  syncFilter("#exp-farm-f", "farmId");
  syncFilter("#exp-season-f", "seasonId");

  container.querySelector("#exp-reset-f").addEventListener("click", () => {
    uiFilters.exp = {};
    ctx.rerender();
  });
  container.querySelector("#btn-new-exp").addEventListener("click", () => navigate("add-expense"));
  container.querySelectorAll("[data-edit-exp]").forEach((b) => {
    b.addEventListener("click", () => {
      const row = state.expenses.find((x) => x.id === b.dataset.editExp);
      if (row) {
        startEdit("expenses", row);
        navigate("add-expense");
      }
    });
  });
  container.querySelectorAll("[data-del-exp]").forEach((b) => {
    b.addEventListener("click", () => confirmDelete("expenses", b.dataset.delExp));
  });
}

// 4. LABOUR MANAGEMENT
export function renderLabourPage(container, ctx) {
  const { state, lang, editItem, clearEdit, startEdit, saveLabour, markLabourPaid, confirmDelete } = ctx;
  const item = editItem && editItem.table === "labour_entries" ? editItem.data : null;
  const defaultFarm = item?.farm_id || state.farms[0]?.id || "";
  const defaultSeason = item?.season_id || state.seasons.find((s) => s.status === "Active")?.id || state.seasons[0]?.id || "";
  const m = computeMetrics(state, {});

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "labourPage.totalCost"))}</span><span class="kpi-icon">${ICONS.users}</span></div>
        <div class="kpi-value">${escapeHtml(formatINR(m.labourTotal))}</div>
      </div>
      <div class="kpi-card kpi-income">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "labourPage.totalPaid"))}</span><span class="kpi-icon">${ICONS.rupee}</span></div>
        <div class="kpi-value text-green">${escapeHtml(formatINR(m.labourPaid))}</div>
      </div>
      <div class="kpi-card kpi-loss">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "labourPage.pendingWages"))}</span><span class="kpi-icon">${ICONS.receipt}</span></div>
        <div class="kpi-value text-red">${escapeHtml(formatINR(m.labourPending))}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(t(lang, "labourPage.addTitle"))}</h2>
        ${item ? `<button type="button" class="btn btn-sm btn-secondary" id="cancel-lab-edit">${escapeHtml(t(lang, "common.cancel"))}</button>` : ""}
      </div>
      <form id="labour-form" class="form-grid">
        <div class="form-group">
          <label for="lab-worker">${escapeHtml(t(lang, "labourPage.workerName"))} *</label>
          <input id="lab-worker" type="text" class="input" value="${escapeHtml(item?.worker_name || "")}" required />
        </div>
        <div class="form-group">
          <label for="lab-date">${escapeHtml(t(lang, "labourPage.workDate"))} *</label>
          <input id="lab-date" type="date" class="input" value="${escapeHtml(item?.work_date || todayISO())}" required />
          <span class="date-hint" id="lab-date-dmy">DD-MM-YYYY: ${escapeHtml(formatDateDMY(item?.work_date || todayISO()))}</span>
        </div>
        <div class="form-group">
          <label for="lab-type">${escapeHtml(t(lang, "labourPage.workType"))} *</label>
          <input id="lab-type" type="text" class="input" value="${escapeHtml(item?.work_type || "")}" placeholder="Transplanting / Weeding / Harvesting / Curing" required />
        </div>
        <div class="form-group">
          <label for="lab-days">${escapeHtml(t(lang, "labourPage.workingDays"))} *</label>
          <input id="lab-days" type="number" step="0.25" min="0.25" class="input" value="${escapeHtml(item?.working_days ?? 1)}" required />
        </div>
        <div class="form-group">
          <label for="lab-wage">${escapeHtml(t(lang, "labourPage.dailyWage"))} *</label>
          <input id="lab-wage" type="number" step="0.01" min="0" class="input" value="${escapeHtml(item?.daily_wage ?? 450)}" required />
        </div>
        <div class="form-group">
          <label for="lab-total">${escapeHtml(t(lang, "labourPage.totalWage"))}</label>
          <input id="lab-total" type="number" step="0.01" min="0" class="input" value="${escapeHtml(item?.total_wage ?? 450)}" readonly style="background:var(--green-50);font-weight:800;" />
        </div>
        <div class="form-group">
          <label for="lab-status">${escapeHtml(t(lang, "labourPage.status"))}</label>
          <select id="lab-status">
            <option value="Unpaid" ${(item?.payment_status || "Unpaid") === "Unpaid" ? "selected" : ""}>${escapeHtml(t(lang, "statuses.Unpaid"))}</option>
            <option value="Paid" ${item?.payment_status === "Paid" ? "selected" : ""}>${escapeHtml(t(lang, "statuses.Paid"))}</option>
          </select>
        </div>
        <div class="form-group">
          <label for="lab-method">${escapeHtml(t(lang, "common.paymentMethod"))}</label>
          <select id="lab-method">
            ${PAYMENT_METHODS.map((pm) => `<option value="${escapeHtml(pm)}" ${(item?.payment_method || "Cash") === pm ? "selected" : ""}>${escapeHtml(t(lang, `methods.${pm}`))}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="lab-farm">${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="lab-farm">${farmOptions(state.farms, defaultFarm, lang)}</select>
        </div>
        <div class="form-group">
          <label for="lab-season">${escapeHtml(t(lang, "common.season"))}</label>
          <select id="lab-season">${seasonOptions(state.seasons, defaultSeason, lang)}</select>
        </div>
        <div class="form-group full">
          <label for="lab-notes">${escapeHtml(t(lang, "common.notes"))}</label>
          <input id="lab-notes" type="text" class="input" value="${escapeHtml(item?.notes || "")}" />
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-primary">${escapeHtml(item ? t(lang, "common.update") : t(lang, "common.save"))}</button>
        </div>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(t(lang, "nav.labour"))}</h3>
      </div>
      ${
        (state.labour_entries || []).length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "labourPage.workDate"))}</th>
                  <th>${escapeHtml(t(lang, "labourPage.workerName"))}</th>
                  <th>${escapeHtml(t(lang, "labourPage.workType"))}</th>
                  <th>${escapeHtml(t(lang, "labourPage.workingDays"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "labourPage.dailyWage"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "labourPage.totalWage"))}</th>
                  <th>${escapeHtml(t(lang, "labourPage.status"))}</th>
                  <th>${escapeHtml(t(lang, "common.actions"))}</th>
                </tr>
              </thead>
              <tbody>
                ${state.labour_entries
                  .map(
                    (l) => `<tr>
                    <td>${escapeHtml(formatDateDMY(l.work_date))}</td>
                    <td><strong>${escapeHtml(l.worker_name)}</strong> ${l.is_sample ? `<span class="badge badge-sample">${escapeHtml(t(lang, "sampleBadge"))}</span>` : ""}</td>
                    <td>${escapeHtml(l.work_type)}</td>
                    <td>${escapeHtml(formatNumber(l.working_days))}</td>
                    <td class="text-right">${escapeHtml(formatINR(l.daily_wage))}</td>
                    <td class="text-right"><strong>${escapeHtml(formatINR(l.total_wage))}</strong></td>
                    <td>
                      <span class="badge ${l.payment_status === "Paid" ? "badge-green" : "badge-red"}">
                        ${escapeHtml(t(lang, `statuses.${l.payment_status}`))}
                      </span>
                    </td>
                    <td>
                      <div class="btn-group">
                        ${l.payment_status !== "Paid" ? `<button class="btn btn-sm btn-primary" data-pay-lab="${escapeHtml(l.id)}">${escapeHtml(t(lang, "labourPage.markPaid"))}</button>` : ""}
                        <button class="btn btn-sm btn-secondary" data-edit-lab="${escapeHtml(l.id)}">${escapeHtml(t(lang, "common.edit"))}</button>
                        <button class="btn btn-sm btn-danger" data-del-lab="${escapeHtml(l.id)}">${escapeHtml(t(lang, "common.delete"))}</button>
                      </div>
                    </td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.users}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(t(lang, "labourPage.paymentHistory"))}</h3>
      </div>
      ${
        (state.labour_payments || []).length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "common.date"))}</th>
                  <th>${escapeHtml(t(lang, "labourPage.workerName"))}</th>
                  <th>${escapeHtml(t(lang, "common.paymentMethod"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "common.amount"))}</th>
                  <th>${escapeHtml(t(lang, "common.notes"))}</th>
                </tr>
              </thead>
              <tbody>
                ${state.labour_payments
                  .map((p) => {
                    const worker = state.labour_entries.find((l) => l.id === p.labour_entry_id);
                    return `<tr>
                      <td>${escapeHtml(formatDateDMY(p.payment_date))}</td>
                      <td>${escapeHtml(worker?.worker_name || "-")}</td>
                      <td>${escapeHtml(t(lang, `methods.${p.payment_method}`))}</td>
                      <td class="text-right text-green"><strong>${escapeHtml(formatINR(p.amount))}</strong></td>
                      <td>${escapeHtml(p.notes || "-")}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.receipt}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>
  `;

  const daysEl = container.querySelector("#lab-days");
  const wageEl = container.querySelector("#lab-wage");
  const totalEl = container.querySelector("#lab-total");
  const recalc = () => {
    totalEl.value = ((parseFloat(daysEl.value) || 0) * (parseFloat(wageEl.value) || 0)).toFixed(2);
  };
  daysEl.addEventListener("input", recalc);
  wageEl.addEventListener("input", recalc);

  const dateEl = container.querySelector("#lab-date");
  dateEl.addEventListener("change", () => {
    container.querySelector("#lab-date-dmy").textContent = `DD-MM-YYYY: ${formatDateDMY(dateEl.value)}`;
  });

  container.querySelector("#cancel-lab-edit")?.addEventListener("click", () => {
    clearEdit();
    ctx.rerender();
  });

  container.querySelector("#labour-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const days = parseFloat(daysEl.value) || 1;
    const daily = parseFloat(wageEl.value) || 0;
    const payload = {
      worker_name: container.querySelector("#lab-worker").value.trim(),
      work_date: dateEl.value,
      work_type: container.querySelector("#lab-type").value.trim(),
      working_days: days,
      daily_wage: daily,
      total_wage: Math.round(days * daily * 100) / 100,
      payment_status: container.querySelector("#lab-status").value,
      payment_method: container.querySelector("#lab-method").value,
      farm_id: container.querySelector("#lab-farm").value || null,
      season_id: container.querySelector("#lab-season").value || null,
      notes: container.querySelector("#lab-notes").value.trim(),
    };
    await saveLabour(payload, item?.id || null);
  });

  container.querySelectorAll("[data-pay-lab]").forEach((b) => {
    b.addEventListener("click", () => markLabourPaid(b.dataset.payLab));
  });
  container.querySelectorAll("[data-edit-lab]").forEach((b) => {
    b.addEventListener("click", () => {
      const row = state.labour_entries.find((x) => x.id === b.dataset.editLab);
      if (row) {
        startEdit("labour_entries", row);
        ctx.rerender();
      }
    });
  });
  container.querySelectorAll("[data-del-lab]").forEach((b) => {
    b.addEventListener("click", () => confirmDelete("labour_entries", b.dataset.delLab));
  });
}

// 5. TOBACCO PRODUCTION
export function renderProductionPage(container, ctx) {
  const { state, lang, editItem, clearEdit, startEdit, saveProduction, confirmDelete } = ctx;
  const item = editItem && editItem.table === "productions" ? editItem.data : null;
  const defaultFarm = item?.farm_id || state.farms[0]?.id || "";
  const defaultSeason = item?.season_id || state.seasons.find((s) => s.status === "Active")?.id || state.seasons[0]?.id || "";
  const m = computeMetrics(state, {});
  const selectedFarmObj = state.farms.find((f) => f.id === defaultFarm);

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "productionPage.totalHarvested"))}</span><span class="kpi-icon">${ICONS.sprout}</span></div>
        <div class="kpi-value">${escapeHtml(formatNumber(m.totalHarvestedGreenKg))} KG</div>
      </div>
      <div class="kpi-card kpi-income">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "productionPage.totalDry"))}</span><span class="kpi-icon">${ICONS.leaf}</span></div>
        <div class="kpi-value text-green">${escapeHtml(formatNumber(m.totalProducedDryKg))} KG</div>
      </div>
      <div class="kpi-card kpi-stock">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "productionPage.availableStock"))}</span><span class="kpi-icon">${ICONS.leaf}</span></div>
        <div class="kpi-value">${escapeHtml(formatNumber(m.remainingStockKg))} KG</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(t(lang, "productionPage.addTitle"))}</h2>
        ${item ? `<button type="button" class="btn btn-sm btn-secondary" id="cancel-prod-edit">${escapeHtml(t(lang, "common.cancel"))}</button>` : ""}
      </div>
      <form id="prod-form" class="form-grid">
        <div class="form-group">
          <label for="prod-farm">${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="prod-farm">${farmOptions(state.farms, defaultFarm, lang)}</select>
        </div>
        <div class="form-group">
          <label for="prod-season">${escapeHtml(t(lang, "common.season"))}</label>
          <select id="prod-season">${seasonOptions(state.seasons, defaultSeason, lang)}</select>
        </div>
        <div class="form-group">
          <label for="prod-acres">${escapeHtml(t(lang, "productionPage.landArea"))} *</label>
          <input id="prod-acres" type="number" step="0.01" min="0.01" class="input" value="${escapeHtml(item?.land_area_acres ?? selectedFarmObj?.area_acres ?? 1)}" required />
        </div>
        <div class="form-group">
          <label for="prod-grade">${escapeHtml(t(lang, "productionPage.grade"))}</label>
          <select id="prod-grade">
            ${TOBACCO_GRADES.map((g) => `<option value="${escapeHtml(g)}" ${(item?.grade || "F1") === g ? "selected" : ""}>${escapeHtml(g)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="prod-plant-date">${escapeHtml(t(lang, "productionPage.plantingDate"))} *</label>
          <input id="prod-plant-date" type="date" class="input" value="${escapeHtml(item?.planting_date || todayISO())}" required />
          <span class="date-hint" id="prod-plant-dmy">DD-MM-YYYY: ${escapeHtml(formatDateDMY(item?.planting_date || todayISO()))}</span>
        </div>
        <div class="form-group">
          <label for="prod-harv-date">${escapeHtml(t(lang, "productionPage.harvestDate"))}</label>
          <input id="prod-harv-date" type="date" class="input" value="${escapeHtml(item?.harvest_date || "")}" />
        </div>
        <div class="form-group">
          <label for="prod-harv-kg">${escapeHtml(t(lang, "productionPage.harvestedQty"))} *</label>
          <input id="prod-harv-kg" type="number" step="0.01" min="0" class="input" value="${escapeHtml(item?.harvested_qty_kg ?? 0)}" required />
        </div>
        <div class="form-group">
          <label for="prod-dry-kg">${escapeHtml(t(lang, "productionPage.dryQty"))} *</label>
          <input id="prod-dry-kg" type="number" step="0.01" min="0" class="input" value="${escapeHtml(item?.dry_qty_kg ?? 0)}" required />
        </div>
        <div class="form-group">
          <label for="prod-storage">${escapeHtml(t(lang, "productionPage.storageLocation"))}</label>
          <input id="prod-storage" type="text" class="input" value="${escapeHtml(item?.storage_location || "")}" placeholder="Barn Godown / Store Room" />
        </div>
        <div class="form-group">
          <label for="prod-notes">${escapeHtml(t(lang, "common.notes"))}</label>
          <input id="prod-notes" type="text" class="input" value="${escapeHtml(item?.notes || "")}" />
        </div>
        <div class="form-group full">
          <button type="submit" class="btn btn-primary">${escapeHtml(item ? t(lang, "common.update") : t(lang, "common.save"))}</button>
        </div>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(t(lang, "nav.production"))}</h3>
      </div>
      ${
        (state.productions || []).length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "common.farm"))}</th>
                  <th>${escapeHtml(t(lang, "common.season"))}</th>
                  <th>${escapeHtml(t(lang, "common.acres"))}</th>
                  <th>${escapeHtml(t(lang, "productionPage.plantingDate"))}</th>
                  <th>${escapeHtml(t(lang, "productionPage.harvestDate"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "productionPage.harvestedQty"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "productionPage.dryQty"))}</th>
                  <th>${escapeHtml(t(lang, "productionPage.grade"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "productionPage.storageStock"))}</th>
                  <th>${escapeHtml(t(lang, "common.actions"))}</th>
                </tr>
              </thead>
              <tbody>
                ${state.productions
                  .map((p) => {
                    const scopeStock = computeStockForScope(state, p.farm_id || "", p.season_id || "");
                    return `<tr>
                      <td><strong>${escapeHtml(lookupName(state.farms, p.farm_id, p.farm_name_snapshot || "-"))}</strong> ${p.is_sample ? `<span class="badge badge-sample">${escapeHtml(t(lang, "sampleBadge"))}</span>` : ""}</td>
                      <td>${escapeHtml(lookupName(state.seasons, p.season_id))}</td>
                      <td>${escapeHtml(formatNumber(p.land_area_acres))}</td>
                      <td>${escapeHtml(formatDateDMY(p.planting_date))}</td>
                      <td>${escapeHtml(formatDateDMY(p.harvest_date))}</td>
                      <td class="text-right">${escapeHtml(formatNumber(p.harvested_qty_kg))} KG</td>
                      <td class="text-right text-green"><strong>${escapeHtml(formatNumber(p.dry_qty_kg))} KG</strong></td>
                      <td><span class="badge badge-green">${escapeHtml(p.grade)}</span></td>
                      <td class="text-right"><strong>${escapeHtml(formatNumber(scopeStock))} KG</strong></td>
                      <td>
                        <div class="btn-group">
                          <button class="btn btn-sm btn-secondary" data-edit-prod="${escapeHtml(p.id)}">${escapeHtml(t(lang, "common.edit"))}</button>
                          <button class="btn btn-sm btn-danger" data-del-prod="${escapeHtml(p.id)}">${escapeHtml(t(lang, "common.delete"))}</button>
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

  container.querySelector("#prod-farm").addEventListener("change", (e) => {
    const fObj = state.farms.find((x) => x.id === e.target.value);
    if (fObj && !item) container.querySelector("#prod-acres").value = fObj.area_acres;
  });
  container.querySelector("#prod-plant-date").addEventListener("change", (e) => {
    container.querySelector("#prod-plant-dmy").textContent = `DD-MM-YYYY: ${formatDateDMY(e.target.value)}`;
  });
  container.querySelector("#cancel-prod-edit")?.addEventListener("click", () => {
    clearEdit();
    ctx.rerender();
  });

  container.querySelector("#prod-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fId = container.querySelector("#prod-farm").value || null;
    const fObj = state.farms.find((x) => x.id === fId);
    const payload = {
      farm_id: fId,
      season_id: container.querySelector("#prod-season").value || null,
      farm_name_snapshot: fObj?.name || "",
      land_area_acres: parseFloat(container.querySelector("#prod-acres").value) || 1,
      planting_date: container.querySelector("#prod-plant-date").value,
      harvest_date: container.querySelector("#prod-harv-date").value || "",
      harvested_qty_kg: parseFloat(container.querySelector("#prod-harv-kg").value) || 0,
      dry_qty_kg: parseFloat(container.querySelector("#prod-dry-kg").value) || 0,
      grade: container.querySelector("#prod-grade").value,
      storage_location: container.querySelector("#prod-storage").value.trim(),
      notes: container.querySelector("#prod-notes").value.trim(),
    };
    await saveProduction(payload, item?.id || null);
  });

  container.querySelectorAll("[data-edit-prod]").forEach((b) => {
    b.addEventListener("click", () => {
      const row = state.productions.find((x) => x.id === b.dataset.editProd);
      if (row) {
        startEdit("productions", row);
        ctx.rerender();
      }
    });
  });
  container.querySelectorAll("[data-del-prod]").forEach((b) => {
    b.addEventListener("click", () => confirmDelete("productions", b.dataset.delProd));
  });
}

// 6. TOBACCO SALES
export function renderSalesPage(container, ctx) {
  const { state, lang, editItem, clearEdit, startEdit, saveSale, confirmDelete } = ctx;
  const item = editItem && editItem.table === "sales" ? editItem.data : null;
  const defaultFarm = item?.farm_id || state.farms[0]?.id || "";
  const defaultSeason = item?.season_id || state.seasons.find((s) => s.status === "Active")?.id || state.seasons[0]?.id || "";
  const m = computeMetrics(state, {});
  const scopeStock = computeStockForScope(state, defaultFarm, defaultSeason);

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card kpi-income">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "salesPage.totalSalesAmt"))}</span><span class="kpi-icon">${ICONS.cart}</span></div>
        <div class="kpi-value text-green">${escapeHtml(formatINR(m.totalIncome))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "salesPage.receivedAmt"))}</span><span class="kpi-icon">${ICONS.rupee}</span></div>
        <div class="kpi-value text-green">${escapeHtml(formatINR(m.salesReceived))}</div>
      </div>
      <div class="kpi-card kpi-loss">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "salesPage.pendingAmt"))}</span><span class="kpi-icon">${ICONS.receipt}</span></div>
        <div class="kpi-value text-red">${escapeHtml(formatINR(m.salesPending))}</div>
      </div>
      <div class="kpi-card kpi-stock">
        <div class="kpi-top"><span class="kpi-label">${escapeHtml(t(lang, "dash.soldKg"))}</span><span class="kpi-icon">${ICONS.leaf}</span></div>
        <div class="kpi-value">${escapeHtml(formatNumber(m.totalSoldKg))} KG</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">${escapeHtml(t(lang, "salesPage.addTitle"))}</h2>
        <span class="badge badge-green" id="sale-stock-badge">${escapeHtml(t(lang, "salesPage.stockNotice"))}: ${escapeHtml(formatNumber(scopeStock))} KG</span>
      </div>

      <form id="sale-form" class="form-grid">
        <div class="form-group">
          <label for="sale-date">${escapeHtml(t(lang, "salesPage.saleDate"))} *</label>
          <input id="sale-date" type="date" class="input" value="${escapeHtml(item?.sale_date || todayISO())}" required />
          <span class="date-hint" id="sale-date-dmy">DD-MM-YYYY: ${escapeHtml(formatDateDMY(item?.sale_date || todayISO()))}</span>
        </div>
        <div class="form-group">
          <label for="sale-buyer">${escapeHtml(t(lang, "salesPage.buyerName"))} *</label>
          <input id="sale-buyer" type="text" class="input" value="${escapeHtml(item?.buyer_name || "")}" placeholder="Tobacco Board / ITC / Local Trader" required />
        </div>
        <div class="form-group">
          <label for="sale-qty">${escapeHtml(t(lang, "salesPage.qtySold"))} *</label>
          <input id="sale-qty" type="number" step="0.01" min="0.01" class="input" value="${escapeHtml(item?.quantity_kg ?? "")}" required />
        </div>
        <div class="form-group">
          <label for="sale-price">${escapeHtml(t(lang, "salesPage.pricePerKg"))} *</label>
          <input id="sale-price" type="number" step="0.01" min="0" class="input" value="${escapeHtml(item?.price_per_kg ?? "")}" required />
        </div>
        <div class="form-group">
          <label for="sale-total">${escapeHtml(t(lang, "salesPage.totalAmount"))} *</label>
          <input id="sale-total" type="number" step="0.01" min="0" class="input" value="${escapeHtml(item?.total_amount ?? "")}" required style="background:var(--green-50);font-weight:800;" />
        </div>
        <div class="form-group">
          <label for="sale-grade">${escapeHtml(t(lang, "productionPage.grade"))}</label>
          <select id="sale-grade">
            ${TOBACCO_GRADES.map((g) => `<option value="${escapeHtml(g)}" ${(item?.grade || "F1") === g ? "selected" : ""}>${escapeHtml(g)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="sale-status">${escapeHtml(t(lang, "salesPage.paymentStatus"))}</label>
          <select id="sale-status">
            <option value="Paid" ${(item?.payment_status || "Paid") === "Paid" ? "selected" : ""}>${escapeHtml(t(lang, "statuses.Paid"))}</option>
            <option value="Pending" ${item?.payment_status === "Pending" ? "selected" : ""}>${escapeHtml(t(lang, "statuses.Pending"))}</option>
          </select>
        </div>
        <div class="form-group">
          <label for="sale-method">${escapeHtml(t(lang, "common.paymentMethod"))}</label>
          <select id="sale-method">
            ${PAYMENT_METHODS.map((pm) => `<option value="${escapeHtml(pm)}" ${(item?.payment_method || "Bank") === pm ? "selected" : ""}>${escapeHtml(t(lang, `methods.${pm}`))}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="sale-farm">${escapeHtml(t(lang, "common.farm"))}</label>
          <select id="sale-farm">${farmOptions(state.farms, defaultFarm, lang)}</select>
        </div>
        <div class="form-group">
          <label for="sale-season">${escapeHtml(t(lang, "common.season"))}</label>
          <select id="sale-season">${seasonOptions(state.seasons, defaultSeason, lang)}</select>
        </div>
        <div class="form-group full">
          <label for="sale-notes">${escapeHtml(t(lang, "common.notes"))}</label>
          <input id="sale-notes" type="text" class="input" value="${escapeHtml(item?.notes || "")}" />
        </div>
        <div class="form-group full btn-group">
          <button type="submit" class="btn btn-primary">${escapeHtml(item ? t(lang, "common.update") : t(lang, "common.save"))}</button>
          ${item ? `<button type="button" class="btn btn-secondary" id="cancel-sale-edit">${escapeHtml(t(lang, "common.cancel"))}</button>` : ""}
        </div>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(t(lang, "nav.sales"))}</h3>
      </div>
      ${
        (state.sales || []).length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>${escapeHtml(t(lang, "salesPage.saleDate"))}</th>
                  <th>${escapeHtml(t(lang, "salesPage.buyerName"))}</th>
                  <th>${escapeHtml(t(lang, "common.farm"))}</th>
                  <th>${escapeHtml(t(lang, "productionPage.grade"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "salesPage.qtySold"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "salesPage.pricePerKg"))}</th>
                  <th class="text-right">${escapeHtml(t(lang, "salesPage.totalAmount"))}</th>
                  <th>${escapeHtml(t(lang, "salesPage.paymentStatus"))}</th>
                  <th>${escapeHtml(t(lang, "common.actions"))}</th>
                </tr>
              </thead>
              <tbody>
                ${state.sales
                  .map(
                    (s) => `<tr>
                    <td>${escapeHtml(formatDateDMY(s.sale_date))}</td>
                    <td><strong>${escapeHtml(s.buyer_name)}</strong> ${s.is_sample ? `<span class="badge badge-sample">${escapeHtml(t(lang, "sampleBadge"))}</span>` : ""}</td>
                    <td>${escapeHtml(lookupName(state.farms, s.farm_id))}</td>
                    <td><span class="badge badge-green">${escapeHtml(s.grade)}</span></td>
                    <td class="text-right">${escapeHtml(formatNumber(s.quantity_kg))} KG</td>
                    <td class="text-right">${escapeHtml(formatINR(s.price_per_kg))}</td>
                    <td class="text-right text-green"><strong>${escapeHtml(formatINR(s.total_amount))}</strong></td>
                    <td><span class="badge ${s.payment_status === "Paid" ? "badge-green" : "badge-amber"}">${escapeHtml(t(lang, `statuses.${s.payment_status}`))}</span></td>
                    <td>
                      <div class="btn-group">
                        <button class="btn btn-sm btn-secondary" data-edit-sale="${escapeHtml(s.id)}">${escapeHtml(t(lang, "common.edit"))}</button>
                        <button class="btn btn-sm btn-danger" data-del-sale="${escapeHtml(s.id)}">${escapeHtml(t(lang, "common.delete"))}</button>
                      </div>
                    </td>
                  </tr>`
                  )
                  .join("")}
              </tbody>
            </table></div>`
          : `<div class="empty-state">${ICONS.cart}<p>${escapeHtml(t(lang, "common.noData"))}</p></div>`
      }
    </div>
  `;

  const qtyEl = container.querySelector("#sale-qty");
  const priceEl = container.querySelector("#sale-price");
  const totalEl = container.querySelector("#sale-total");
  const recalc = () => {
    totalEl.value = ((parseFloat(qtyEl.value) || 0) * (parseFloat(priceEl.value) || 0)).toFixed(2);
  };
  qtyEl.addEventListener("input", recalc);
  priceEl.addEventListener("input", recalc);

  const updateStockBadge = () => {
    const fId = container.querySelector("#sale-farm").value;
    const sId = container.querySelector("#sale-season").value;
    const st = computeStockForScope(state, fId, sId);
    container.querySelector("#sale-stock-badge").textContent = `${t(lang, "salesPage.stockNotice")}: ${formatNumber(st)} KG`;
  };
  container.querySelector("#sale-farm").addEventListener("change", updateStockBadge);
  container.querySelector("#sale-season").addEventListener("change", updateStockBadge);
  container.querySelector("#sale-date").addEventListener("change", (e) => {
    container.querySelector("#sale-date-dmy").textContent = `DD-MM-YYYY: ${formatDateDMY(e.target.value)}`;
  });
  container.querySelector("#cancel-sale-edit")?.addEventListener("click", () => {
    clearEdit();
    ctx.rerender();
  });

  container.querySelector("#sale-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const qty = parseFloat(qtyEl.value) || 0;
    const price = parseFloat(priceEl.value) || 0;
    const payload = {
      sale_date: container.querySelector("#sale-date").value,
      buyer_name: container.querySelector("#sale-buyer").value.trim(),
      quantity_kg: qty,
      price_per_kg: price,
      total_amount: parseFloat(totalEl.value) || Math.round(qty * price * 100) / 100,
      grade: container.querySelector("#sale-grade").value,
      payment_status: container.querySelector("#sale-status").value,
      payment_method: container.querySelector("#sale-method").value,
      farm_id: container.querySelector("#sale-farm").value || null,
      season_id: container.querySelector("#sale-season").value || null,
      notes: container.querySelector("#sale-notes").value.trim(),
    };
    await saveSale(payload, item?.id || null);
  });

  container.querySelectorAll("[data-edit-sale]").forEach((b) => {
    b.addEventListener("click", () => {
      const row = state.sales.find((x) => x.id === b.dataset.editSale);
      if (row) {
        startEdit("sales", row);
        ctx.rerender();
      }
    });
  });
  container.querySelectorAll("[data-del-sale]").forEach((b) => {
    b.addEventListener("click", () => confirmDelete("sales", b.dataset.delSale));
  });
}

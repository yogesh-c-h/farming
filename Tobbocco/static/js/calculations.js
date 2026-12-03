// Accurate Profit & Loss, Stock, Dashboard Metrics, and Report Calculations
// Prevents double-counting between expenses and labour_entries.

import { todayISO, currentMonthISO, formatDateDMY } from "./utils.js";

/**
 * Filter records by farmId, seasonId, and optional date bounds.
 */
export function filterByScope(records, { farmId = "", seasonId = "", fromDate = "", toDate = "", dateField = "date" } = {}) {
  return (records || []).filter((item) => {
    if (farmId && item.farm_id !== farmId) return false;
    if (seasonId && item.season_id !== seasonId) return false;
    const d = (item[dateField] || "").slice(0, 10);
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  });
}

/**
 * Deduplicated labour entries: excludes any labour entry already linked to an expense row
 * via linked_expense_id, preventing double counting.
 */
export function getStandaloneLabourEntries(labourEntries, expenses) {
  const expenseIds = new Set((expenses || []).map((e) => e.id));
  return (labourEntries || []).filter((l) => !l.linked_expense_id || !expenseIds.has(l.linked_expense_id));
}

/**
 * Compute core financials & stock for a scope and optional date range.
 */
export function computeMetrics(state, scope = {}) {
  const { farmId = "", seasonId = "", fromDate = "", toDate = "" } = scope;

  const expenses = filterByScope(state.expenses, {
    farmId,
    seasonId,
    fromDate,
    toDate,
    dateField: "expense_date",
  });

  const allLabour = filterByScope(state.labour_entries, {
    farmId,
    seasonId,
    fromDate,
    toDate,
    dateField: "work_date",
  });

  const standaloneLabour = getStandaloneLabourEntries(allLabour, state.expenses);

  const productions = filterByScope(state.productions, {
    farmId,
    seasonId,
    fromDate,
    toDate,
    dateField: "planting_date",
  });

  const sales = filterByScope(state.sales, {
    farmId,
    seasonId,
    fromDate,
    toDate,
    dateField: "sale_date",
  });

  const directExpensesTotal = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const labourModuleTotal = standaloneLabour.reduce((sum, l) => sum + (Number(l.total_wage) || 0), 0);
  const totalExpenses = round2(directExpensesTotal + labourModuleTotal);

  const totalIncome = round2(sales.reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0));
  const netProfit = round2(totalIncome - totalExpenses);
  const profitMargin = totalIncome > 0 ? round2((netProfit / totalIncome) * 100) : 0;

  const totalProducedDryKg = round2(productions.reduce((sum, p) => sum + (Number(p.dry_qty_kg) || 0), 0));
  const totalHarvestedGreenKg = round2(productions.reduce((sum, p) => sum + (Number(p.harvested_qty_kg) || 0), 0));
  const totalSoldKg = round2(sales.reduce((sum, s) => sum + (Number(s.quantity_kg) || 0), 0));
  const remainingStockKg = round2(Math.max(0, totalProducedDryKg - totalSoldKg));

  const today = todayISO();
  const curMonth = currentMonthISO();

  const todayExpenses = round2(
    expenses.filter((e) => e.expense_date === today).reduce((s, e) => s + (Number(e.amount) || 0), 0) +
      standaloneLabour.filter((l) => l.work_date === today).reduce((s, l) => s + (Number(l.total_wage) || 0), 0)
  );

  const monthlyExpenses = round2(
    expenses.filter((e) => (e.expense_date || "").startsWith(curMonth)).reduce((s, e) => s + (Number(e.amount) || 0), 0) +
      standaloneLabour.filter((l) => (l.work_date || "").startsWith(curMonth)).reduce((s, l) => s + (Number(l.total_wage) || 0), 0)
  );

  const labourPaid = round2(allLabour.filter((l) => l.payment_status === "Paid").reduce((s, l) => s + (Number(l.total_wage) || 0), 0));
  const labourPending = round2(allLabour.filter((l) => l.payment_status !== "Paid").reduce((s, l) => s + (Number(l.total_wage) || 0), 0));
  const salesReceived = round2(sales.filter((s) => s.payment_status === "Paid").reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0));
  const salesPending = round2(sales.filter((s) => s.payment_status !== "Paid").reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0));

  // Category breakdown (including standalone labour under Labour Charges for unified view)
  const categoryTotals = {};
  for (const e of expenses) {
    categoryTotals[e.category] = round2((categoryTotals[e.category] || 0) + (Number(e.amount) || 0));
  }
  if (labourModuleTotal > 0) {
    categoryTotals["Labour Charges"] = round2((categoryTotals["Labour Charges"] || 0) + labourModuleTotal);
  }

  return {
    totalInvestment: totalExpenses,
    directExpensesTotal: round2(directExpensesTotal),
    labourModuleTotal: round2(labourModuleTotal),
    totalExpenses,
    totalIncome,
    netProfit,
    profitMargin,
    totalProducedDryKg,
    totalHarvestedGreenKg,
    totalSoldKg,
    remainingStockKg,
    todayExpenses,
    monthlyExpenses,
    labourTotal: round2(allLabour.reduce((s, l) => s + (Number(l.total_wage) || 0), 0)),
    labourPaid,
    labourPending,
    salesReceived,
    salesPending,
    categoryTotals,
    expenses,
    labourEntries: allLabour,
    productions,
    sales,
  };
}

/**
 * Monthly time-series for charts (last 6-12 months or all months present in data).
 */
export function computeMonthlySeries(state, scope = {}) {
  const m = computeMetrics(state, scope);
  const map = new Map();

  const ensure = (ym) => {
    if (!ym) return null;
    if (!map.has(ym)) map.set(ym, { month: ym, expenses: 0, income: 0, profit: 0 });
    return map.get(ym);
  };

  for (const e of m.expenses) {
    const row = ensure((e.expense_date || "").slice(0, 7));
    if (row) row.expenses = round2(row.expenses + (Number(e.amount) || 0));
  }
  for (const l of getStandaloneLabourEntries(m.labourEntries, state.expenses)) {
    const row = ensure((l.work_date || "").slice(0, 7));
    if (row) row.expenses = round2(row.expenses + (Number(l.total_wage) || 0));
  }
  for (const s of m.sales) {
    const row = ensure((s.sale_date || "").slice(0, 7));
    if (row) row.income = round2(row.income + (Number(s.total_amount) || 0));
  }

  const rows = Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  for (const r of rows) {
    r.profit = round2(r.income - r.expenses);
    const [y, mo] = r.month.split("-");
    r.label = `${mo}-${y}`;
  }
  return rows;
}

/**
 * Compute remaining stock for a specific farm + season (or overall).
 */
export function computeStockForScope(state, farmId = "", seasonId = "") {
  const prods = filterByScope(state.productions, { farmId, seasonId, dateField: "planting_date" });
  const sales = filterByScope(state.sales, { farmId, seasonId, dateField: "sale_date" });
  const dry = prods.reduce((s, p) => s + (Number(p.dry_qty_kg) || 0), 0);
  const sold = sales.reduce((s, sl) => s + (Number(sl.quantity_kg) || 0), 0);
  return round2(Math.max(0, dry - sold));
}

/**
 * Build unified chronological ledger rows for Reports / Recent Activity.
 */
export function buildCombinedExpenseRows(state, scope = {}) {
  const m = computeMetrics(state, scope);
  const rows = [];
  for (const e of m.expenses) {
    rows.push({
      id: e.id,
      date: e.expense_date,
      dateDMY: formatDateDMY(e.expense_date),
      farm_id: e.farm_id,
      season_id: e.season_id,
      category: e.category,
      description: e.description || e.category,
      quantity: e.quantity || "-",
      payment_method: e.payment_method,
      amount: Number(e.amount) || 0,
      source: "expense",
    });
  }
  for (const l of getStandaloneLabourEntries(m.labourEntries, state.expenses)) {
    rows.push({
      id: l.id,
      date: l.work_date,
      dateDMY: formatDateDMY(l.work_date),
      farm_id: l.farm_id,
      season_id: l.season_id,
      category: "Labour Charges",
      description: `${l.worker_name}${l.work_type ? ` (${l.work_type})` : ""}`,
      quantity: `${l.working_days} d`,
      payment_method: l.payment_method || "Cash",
      amount: Number(l.total_wage) || 0,
      source: "labour",
    });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

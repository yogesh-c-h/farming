// Interactive Chart.js visualizations

const chartInstances = new Map();

function destroyChart(canvasId) {
  const existing = chartInstances.get(canvasId);
  if (existing) {
    existing.destroy();
    chartInstances.delete(canvasId);
  }
}

export function renderIncomeExpenseChart(canvasId, monthlySeries, lang, t) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !window.Chart) return;
  destroyChart(canvasId);

  const labels = monthlySeries.map((r) => r.label);
  const expData = monthlySeries.map((r) => r.expenses);
  const incData = monthlySeries.map((r) => r.income);
  const profitData = monthlySeries.map((r) => r.profit);

  const chart = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels: labels.length ? labels : ["-"],
      datasets: [
        {
          label: t(lang, "dash.totalExpenses"),
          data: expData.length ? expData : [0],
          backgroundColor: "rgba(234, 88, 12, 0.78)",
          borderRadius: 6,
        },
        {
          label: t(lang, "dash.totalIncome"),
          data: incData.length ? incData : [0],
          backgroundColor: "rgba(22, 163, 74, 0.85)",
          borderRadius: 6,
        },
        {
          label: t(lang, "dash.netProfit"),
          data: profitData.length ? profitData : [0],
          type: "line",
          borderColor: "#14532d",
          backgroundColor: "#14532d",
          borderWidth: 2.5,
          tension: 0.25,
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "bottom" },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ₹${Number(ctx.raw || 0).toLocaleString("en-IN")}`,
          },
        },
      },
      scales: {
        y: {
          ticks: {
            callback: (val) => `₹${Number(val).toLocaleString("en-IN")}`,
          },
        },
      },
    },
  });
  chartInstances.set(canvasId, chart);
}

export function renderCategoryChart(canvasId, categoryTotals, lang, t) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !window.Chart) return;
  destroyChart(canvasId);

  const entries = Object.entries(categoryTotals).filter(([, val]) => val > 0);
  const labels = entries.map(([cat]) => t(lang, `categories.${cat}`) || cat);
  const values = entries.map(([, val]) => val);

  const palette = [
    "#15803d", "#22c55e", "#ca8a04", "#ea580c", "#0284c7",
    "#0d9488", "#65a30d", "#d97706", "#4f46e5", "#166534", "#64748b",
  ];

  const chart = new window.Chart(canvas, {
    type: "doughnut",
    data: {
      labels: labels.length ? labels : [t(lang, "common.noData")],
      datasets: [
        {
          data: values.length ? values : [1],
          backgroundColor: values.length ? palette.slice(0, values.length) : ["#e2e8f0"],
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label: (ctx) => values.length ? `${ctx.label}: ₹${Number(ctx.raw || 0).toLocaleString("en-IN")}` : ctx.label,
          },
        },
      },
    },
  });
  chartInstances.set(canvasId, chart);
}

export function renderSimpleBarChart(canvasId, labels, values, datasetLabel, color = "#15803d") {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !window.Chart) return;
  destroyChart(canvasId);

  const chart = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels: labels.length ? labels : ["-"],
      datasets: [
        {
          label: datasetLabel,
          data: values.length ? values : [0],
          backgroundColor: color,
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" } },
      scales: {
        y: {
          ticks: {
            callback: (val) => `₹${Number(val).toLocaleString("en-IN")}`,
          },
        },
      },
    },
  });
  chartInstances.set(canvasId, chart);
}

// Main Application Controller for Tobacco Farm Mitra

import { t } from "./i18n.js";
import { escapeHtml, showToast, todayISO } from "./utils.js";
import { db, getSupabaseConfig, resetClientCache, saveSupabaseConfig } from "./db.js";
import { ICONS } from "./icons.js";
import {
  renderAddExpense,
  renderDashboard,
  renderExpenseHistory,
  renderLabourPage,
  renderProductionPage,
  renderSalesPage,
} from "./pages-core.js";
import {
  renderFarmsSeasonsPage,
  renderProfitLossPage,
  renderReceiptsPage,
  renderReportsPage,
  renderSettingsPage,
} from "./pages-analytics.js";

const LANG_KEY = "tobacco_app_lang";

const NAV_ITEMS = [
  { id: "dashboard", labelKey: "nav.dashboard", icon: "dashboard", render: renderDashboard },
  { id: "add-expense", labelKey: "nav.addExpense", icon: "plusCircle", render: renderAddExpense },
  { id: "expense-history", labelKey: "nav.expenseHistory", icon: "list", render: renderExpenseHistory },
  { id: "labour", labelKey: "nav.labour", icon: "users", render: renderLabourPage },
  { id: "production", labelKey: "nav.production", icon: "sprout", render: renderProductionPage },
  { id: "sales", labelKey: "nav.sales", icon: "cart", render: renderSalesPage },
  { id: "profit-loss", labelKey: "nav.profitLoss", icon: "trending", render: renderProfitLossPage },
  { id: "reports", labelKey: "nav.reports", icon: "fileBar", render: renderReportsPage },
  { id: "receipts", labelKey: "nav.receipts", icon: "receipt", render: renderReceiptsPage },
  { id: "farms-seasons", labelKey: "nav.farmsSeasons", icon: "mapPin", render: renderFarmsSeasonsPage },
  { id: "settings", labelKey: "nav.settings", icon: "settings", render: renderSettingsPage },
];

const appState = {
  lang: localStorage.getItem(LANG_KEY) || "te", // Default language: Telugu
  user: null,
  profile: null,
  farms: [],
  seasons: [],
  expenses: [],
  labour_entries: [],
  labour_payments: [],
  productions: [],
  sales: [],
  receipts: [],
  route: (window.location.hash || "#dashboard").replace("#", "") || "dashboard",
  authTab: "login",
  sidebarOpen: false,
  editItem: null,
  uiFilters: {
    dashFarmId: "",
    dashSeasonId: "",
    exp: {},
    pl: { mode: "overall", date: todayISO(), month: todayISO().slice(0, 7), seasonId: "", farmId: "" },
    rep: { type: "daily", fromDate: "", toDate: "", farmId: "", seasonId: "", category: "" },
  },
};

function setLanguage(lang) {
  appState.lang = lang === "en" ? "en" : "te";
  localStorage.setItem(LANG_KEY, appState.lang);
  document.documentElement.lang = appState.lang;
  if (appState.user && appState.profile) {
    db.updateProfile(appState.user.id, { ...appState.profile, preferred_language: appState.lang }).catch(() => {});
  }
  render();
}

function navigate(routeId) {
  const valid = NAV_ITEMS.some((n) => n.id === routeId);
  appState.route = valid ? routeId : "dashboard";
  appState.sidebarOpen = false;
  window.location.hash = `#${appState.route}`;
  render();
}

window.addEventListener("hashchange", () => {
  const r = (window.location.hash || "#dashboard").replace("#", "");
  if (NAV_ITEMS.some((n) => n.id === r) && r !== appState.route) {
    appState.route = r;
    render();
  }
});

async function loadAllData() {
  if (!appState.user) return;
  const data = await db.bootstrap(appState.user.id);
  appState.profile = data.profile;
  if (data.profile?.preferred_language && !localStorage.getItem(LANG_KEY)) {
    appState.lang = data.profile.preferred_language;
  }
  appState.farms = data.farms || [];
  appState.seasons = data.seasons || [];
  appState.expenses = data.expenses || [];
  appState.labour_entries = data.labour_entries || [];
  appState.labour_payments = data.labour_payments || [];
  appState.productions = data.productions || [];
  appState.sales = data.sales || [];
  appState.receipts = data.receipts || [];
}

function hasSampleData() {
  return [
    appState.farms,
    appState.seasons,
    appState.expenses,
    appState.labour_entries,
    appState.productions,
    appState.sales,
  ].some((arr) => (arr || []).some((item) => item.is_sample));
}

function openModal(html) {
  const backdrop = document.getElementById("modal-backdrop");
  const card = document.getElementById("modal-card");
  card.innerHTML = html;
  backdrop.classList.remove("hidden");
  backdrop.onclick = (e) => {
    if (e.target === backdrop) closeModal();
  };
}

function closeModal() {
  document.getElementById("modal-backdrop").classList.add("hidden");
  document.getElementById("modal-card").innerHTML = "";
}

function confirmDelete(table, id) {
  const lang = appState.lang;
  openModal(`
    <h3 style="margin-top:0;color:var(--danger);">${escapeHtml(t(lang, "common.confirmDeleteTitle"))}</h3>
    <p>${escapeHtml(t(lang, "common.confirmDeleteMsg"))}</p>
    <div class="btn-group" style="justify-content:flex-end;margin-top:18px;">
      <button class="btn btn-secondary" id="modal-cancel">${escapeHtml(t(lang, "common.cancel"))}</button>
      <button class="btn btn-danger" id="modal-confirm">${escapeHtml(t(lang, "common.delete"))}</button>
    </div>
  `);
  document.getElementById("modal-cancel").onclick = closeModal;
  document.getElementById("modal-confirm").onclick = async () => {
    try {
      await db.deleteRecord(table, appState.user.id, id);
      closeModal();
      showToast(t(lang, "common.deletedSuccess"));
      await loadAllData();
      render();
    } catch (err) {
      showToast(err.message, "error");
    }
  };
}

async function openReceiptModal(receipt) {
  const lang = appState.lang;
  try {
    const url = await db.getReceiptUrl(receipt, false);
    const dlUrl = await db.getReceiptUrl(receipt, true);
    const isPdf = (receipt.file_type || "").includes("pdf") || (receipt.file_name || "").toLowerCase().endsWith(".pdf");
    openModal(`
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(receipt.title || receipt.file_name)}</h3>
        <button class="btn btn-sm btn-secondary" id="modal-close-rec">✕</button>
      </div>
      ${
        isPdf
          ? `<iframe src="${escapeHtml(url)}" style="width:100%;height:65vh;border:1px solid var(--border);border-radius:10px;"></iframe>`
          : `<img src="${escapeHtml(url)}" alt="${escapeHtml(receipt.title)}" style="width:100%;max-height:68vh;object-fit:contain;border-radius:10px;background:#f8fafc;" />`
      }
      <div class="btn-group" style="justify-content:flex-end;margin-top:14px;">
        <a class="btn btn-primary" href="${escapeHtml(dlUrl)}" download="${escapeHtml(receipt.file_name)}">${escapeHtml(t(lang, "common.download"))}</a>
      </div>
    `);
    document.getElementById("modal-close-rec").onclick = closeModal;
  } catch (err) {
    showToast(err.message, "error");
  }
}

function openCloudSetupModal() {
  const lang = appState.lang;
  const cfg = getSupabaseConfig() || { url: "", anonKey: "" };
  openModal(`
    <div class="card-header">
      <h3 class="card-title">${escapeHtml(t(lang, "settingsPage.cloudTitle"))}</h3>
      <button class="btn btn-sm btn-secondary" id="close-cloud-m">✕</button>
    </div>
    <p class="text-muted" style="font-size:0.88rem;margin-top:0;">Run <code>supabase/schema.sql</code> in Supabase SQL Editor, then paste your URL &amp; Anon Key below.</p>
    <form id="modal-cloud-form" class="form-grid">
      <div class="form-group full">
        <label>${escapeHtml(t(lang, "settingsPage.supabaseUrl"))}</label>
        <input id="m-sb-url" class="input" value="${escapeHtml(cfg.url)}" placeholder="https://xxxx.supabase.co" />
      </div>
      <div class="form-group full">
        <label>${escapeHtml(t(lang, "settingsPage.supabaseKey"))}</label>
        <input id="m-sb-key" class="input" value="${escapeHtml(cfg.anonKey)}" placeholder="eyJhbGciOi..." />
      </div>
      <div class="form-group full btn-group">
        <button type="submit" class="btn btn-primary">${escapeHtml(t(lang, "settingsPage.saveCloud"))}</button>
        <button type="button" class="btn btn-secondary" id="m-sb-clear">${escapeHtml(t(lang, "settingsPage.disconnectCloud"))}</button>
      </div>
    </form>
  `);
  document.getElementById("close-cloud-m").onclick = closeModal;
  document.getElementById("modal-cloud-form").onsubmit = (e) => {
    e.preventDefault();
    saveSupabaseConfig(document.getElementById("m-sb-url").value, document.getElementById("m-sb-key").value);
    resetClientCache();
    window.location.reload();
  };
  document.getElementById("m-sb-clear").onclick = () => {
    saveSupabaseConfig("", "");
    resetClientCache();
    window.location.reload();
  };
}

// ---------------- Auth Screen ----------------
function renderAuthScreen(root) {
  const lang = appState.lang;
  const tab = appState.authTab;

  root.innerHTML = `
    <div class="auth-page">
      <div class="auth-shell">
        <div class="auth-hero">
          <div>
            <div class="auth-brand">
              <div class="auth-brand-icon">${ICONS.leaf}</div>
              <div>
                <div style="font-size:1.25rem;font-weight:800;">${escapeHtml(t(lang, "appName"))}</div>
                <div style="font-size:0.85rem;opacity:0.9;">${escapeHtml(t(lang, "appTagline"))}</div>
              </div>
            </div>
            <h1 style="margin-top:22px;">${escapeHtml(t(lang, "auth.heroTitle"))}</h1>
            <p>${escapeHtml(t(lang, "auth.heroDesc"))}</p>
            <ul class="auth-highlights">
              <li>✓ ${escapeHtml(t(lang, "auth.feat1"))}</li>
              <li>✓ ${escapeHtml(t(lang, "auth.feat2"))}</li>
              <li>✓ ${escapeHtml(t(lang, "auth.feat3"))}</li>
              <li>✓ ${escapeHtml(t(lang, "auth.feat4"))}</li>
            </ul>
          </div>
          <div style="font-size:0.82rem;opacity:0.9;">
            ${escapeHtml(db.mode() === "supabase" ? t(lang, "modeCloud") : t(lang, "modeLocal"))}
          </div>
        </div>

        <div class="auth-panel">
          <div class="auth-top-bar">
            <button class="lang-switch" id="auth-lang-btn">
              ${ICONS.globe}
              <span>${escapeHtml(t(lang, "switchLang"))}</span>
            </button>
            <button class="btn btn-sm btn-secondary" id="auth-cloud-btn">${escapeHtml(t(lang, "auth.cloudConfigHint"))}</button>
          </div>

          <div class="auth-tabs">
            <button class="auth-tab ${tab === "login" ? "active" : ""}" data-auth-tab="login">${escapeHtml(t(lang, "auth.loginTab"))}</button>
            <button class="auth-tab ${tab === "signup" ? "active" : ""}" data-auth-tab="signup">${escapeHtml(t(lang, "auth.signupTab"))}</button>
            <button class="auth-tab ${tab === "reset" ? "active" : ""}" data-auth-tab="reset">${escapeHtml(t(lang, "auth.resetTab"))}</button>
          </div>

          ${
            tab === "login"
              ? `<form id="login-form" class="form-grid">
                  <div class="form-group full">
                    <label>${escapeHtml(t(lang, "auth.email"))} *</label>
                    <input id="l-email" type="email" class="input" required placeholder="farmer@example.com" />
                  </div>
                  <div class="form-group full">
                    <label>${escapeHtml(t(lang, "auth.password"))} *</label>
                    <input id="l-pw" type="password" class="input" required placeholder="••••••••" />
                  </div>
                  <div class="form-group full">
                    <button type="submit" class="btn btn-primary" style="width:100%;">${escapeHtml(t(lang, "auth.loginBtn"))}</button>
                  </div>
                </form>`
              : tab === "signup"
              ? `<form id="signup-form" class="form-grid">
                  <div class="form-group full">
                    <label>${escapeHtml(t(lang, "auth.fullName"))} *</label>
                    <input id="s-name" class="input" required />
                  </div>
                  <div class="form-group full">
                    <label>${escapeHtml(t(lang, "auth.email"))} *</label>
                    <input id="s-email" type="email" class="input" required />
                  </div>
                  <div class="form-group">
                    <label>${escapeHtml(t(lang, "auth.phone"))}</label>
                    <input id="s-phone" class="input" />
                  </div>
                  <div class="form-group">
                    <label>${escapeHtml(t(lang, "auth.village"))}</label>
                    <input id="s-village" class="input" />
                  </div>
                  <div class="form-group full">
                    <label>${escapeHtml(t(lang, "auth.password"))} * (min 6)</label>
                    <input id="s-pw" type="password" minlength="6" class="input" required />
                  </div>
                  <div class="form-group full">
                    <label style="display:flex;align-items:center;gap:8px;font-weight:600;">
                      <input id="s-seed" type="checkbox" checked style="width:18px;height:18px;" />
                      <span>${escapeHtml(t(lang, "auth.seedOnSignup"))}</span>
                    </label>
                  </div>
                  <div class="form-group full">
                    <button type="submit" class="btn btn-primary" style="width:100%;">${escapeHtml(t(lang, "auth.signupBtn"))}</button>
                  </div>
                </form>`
              : `<form id="reset-form" class="form-grid">
                  <div class="form-group full">
                    <label>${escapeHtml(t(lang, "auth.email"))} *</label>
                    <input id="r-email" type="email" class="input" required />
                  </div>
                  ${
                    db.mode() === "local"
                      ? `<div class="form-group full">
                          <label>${escapeHtml(t(lang, "auth.newPassword"))} *</label>
                          <input id="r-pw" type="password" minlength="6" class="input" required />
                        </div>`
                      : ""
                  }
                  <div class="form-group full">
                    <button type="submit" class="btn btn-primary" style="width:100%;">${escapeHtml(t(lang, "auth.resetBtn"))}</button>
                  </div>
                </form>`
          }

          ${
            db.mode() === "local"
              ? `<div style="border-top:1px solid var(--border);padding-top:14px;">
                  <button type="button" id="demo-login-btn" class="btn btn-secondary" style="width:100%;">
                    🌿 ${escapeHtml(t(lang, "auth.demoBtn"))}
                  </button>
                </div>`
              : ""
          }
        </div>
      </div>
    </div>
  `;

  root.querySelector("#auth-lang-btn").onclick = () => setLanguage(lang === "te" ? "en" : "te");
  root.querySelector("#auth-cloud-btn").onclick = openCloudSetupModal;
  root.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.onclick = () => {
      appState.authTab = btn.dataset.authTab;
      render();
    };
  });

  root.querySelector("#demo-login-btn")?.addEventListener("click", async () => {
    try {
      const res = await db.demoLogin();
      appState.user = res.user;
      appState.profile = res.profile;
      await loadAllData();
      render();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  root.querySelector("#login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await db.signIn({
        email: root.querySelector("#l-email").value.trim(),
        password: root.querySelector("#l-pw").value,
      });
      appState.user = res.user;
      appState.profile = res.profile;
      await loadAllData();
      render();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  root.querySelector("#signup-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await db.signUp({
        full_name: root.querySelector("#s-name").value.trim(),
        email: root.querySelector("#s-email").value.trim(),
        phone: root.querySelector("#s-phone").value.trim(),
        village: root.querySelector("#s-village").value.trim(),
        district: "",
        password: root.querySelector("#s-pw").value,
        preferred_language: lang,
        seed_demo: root.querySelector("#s-seed").checked,
      });
      if (res.needsEmailConfirm) {
        showToast("Verification email sent! Please confirm your email to sign in.");
        appState.authTab = "login";
        render();
        return;
      }
      appState.user = res.user;
      appState.profile = res.profile;
      await loadAllData();
      render();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  root.querySelector("#reset-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await db.resetPassword({
        email: root.querySelector("#r-email").value.trim(),
        new_password: root.querySelector("#r-pw")?.value || "",
      });
      showToast(res.emailSent ? "Password reset email sent!" : t(lang, "common.updatedSuccess"));
      appState.authTab = "login";
      render();
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}

// ---------------- Main Logged-in Layout ----------------
function renderAppShell(root) {
  const lang = appState.lang;
  const activeNav = NAV_ITEMS.find((n) => n.id === appState.route) || NAV_ITEMS[0];
  const displayName = appState.profile?.full_name || appState.user?.email || "Farmer";
  const showSample = hasSampleData();

  root.innerHTML = `
    <div class="app-layout">
      <div class="sidebar-overlay ${appState.sidebarOpen ? "open" : ""}" id="sidebar-overlay"></div>
      <aside class="sidebar ${appState.sidebarOpen ? "open" : ""}" id="sidebar">
        <div class="sidebar-header">
          <div class="logo-badge">${ICONS.leaf}</div>
          <div>
            <div class="sidebar-brand-title">${escapeHtml(t(lang, "appName"))}</div>
            <div class="sidebar-brand-sub">${escapeHtml(t(lang, "appTagline"))}</div>
          </div>
        </div>
        <nav class="sidebar-nav">
          ${NAV_ITEMS.map(
            (item) => `<button class="nav-item ${item.id === activeNav.id ? "active" : ""}" data-nav="${item.id}">
              ${ICONS[item.icon]}
              <span>${escapeHtml(t(lang, item.labelKey))}</span>
            </button>`
          ).join("")}
        </nav>
        <div class="sidebar-footer">
          <div>${escapeHtml(db.mode() === "supabase" ? t(lang, "modeCloud") : t(lang, "modeLocal"))}</div>
          <button class="btn btn-sm btn-danger" id="sidebar-logout" style="width:100%;">
            ${ICONS.logout} <span>${escapeHtml(t(lang, "auth.logout"))}</span>
          </button>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <button class="menu-toggle" id="menu-toggle" aria-label="Menu">${ICONS.menu}</button>
            <h1 class="page-heading">${escapeHtml(t(lang, activeNav.labelKey))}</h1>
          </div>
          <div class="topbar-actions">
            <button class="lang-switch" id="topbar-lang-btn">
              ${ICONS.globe}
              <span>${escapeHtml(t(lang, "switchLang"))}</span>
            </button>
            <div class="user-pill">
              <span>👤</span>
              <span class="user-pill-name">${escapeHtml(displayName)}</span>
            </div>
          </div>
        </header>

        <main class="page-content">
          ${
            showSample
              ? `<div class="sample-banner no-print">
                  <span>ℹ️ ${escapeHtml(t(lang, "sampleBanner"))}</span>
                  <button class="btn btn-sm btn-warning" id="banner-clear-sample">${escapeHtml(t(lang, "clearSampleBtn"))}</button>
                </div>`
              : ""
          }
          <div id="page-body"></div>
        </main>
      </div>

      <nav class="mobile-bottom-nav no-print">
        <button class="mobile-nav-btn ${activeNav.id === "dashboard" ? "active" : ""}" data-nav="dashboard">${ICONS.dashboard}<span>${escapeHtml(t(lang, "nav.dashboard"))}</span></button>
        <button class="mobile-nav-btn ${activeNav.id === "add-expense" ? "active" : ""}" data-nav="add-expense">${ICONS.plusCircle}<span>${escapeHtml(t(lang, "nav.addExpense"))}</span></button>
        <button class="mobile-nav-btn ${activeNav.id === "labour" ? "active" : ""}" data-nav="labour">${ICONS.users}<span>${escapeHtml(t(lang, "nav.labour"))}</span></button>
        <button class="mobile-nav-btn ${activeNav.id === "sales" ? "active" : ""}" data-nav="sales">${ICONS.cart}<span>${escapeHtml(t(lang, "nav.sales"))}</span></button>
        <button class="mobile-nav-btn" id="mobile-more-btn">${ICONS.menu}<span>Menu</span></button>
      </nav>
    </div>
  `;

  root.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.nav));
  });
  root.querySelector("#menu-toggle").onclick = () => {
    appState.sidebarOpen = !appState.sidebarOpen;
    render();
  };
  root.querySelector("#mobile-more-btn").onclick = () => {
    appState.sidebarOpen = true;
    render();
  };
  root.querySelector("#sidebar-overlay").onclick = () => {
    appState.sidebarOpen = false;
    render();
  };
  root.querySelector("#topbar-lang-btn").onclick = () => setLanguage(lang === "te" ? "en" : "te");
  root.querySelector("#sidebar-logout").onclick = async () => {
    await db.signOut();
    appState.user = null;
    appState.profile = null;
    render();
  };
  root.querySelector("#banner-clear-sample")?.addEventListener("click", async () => {
    await db.clearSampleData(appState.user.id);
    showToast(t(lang, "common.deletedSuccess"));
    await loadAllData();
    render();
  });

  const ctx = {
    state: appState,
    lang,
    uiFilters: appState.uiFilters,
    editItem: appState.editItem,
    navigate,
    rerender: render,
    startEdit: (table, data) => {
      appState.editItem = { table, data };
    },
    clearEdit: () => {
      appState.editItem = null;
    },
    confirmDelete,
    openReceiptModal,
    async saveExpense(payload, editId, billFile) {
      try {
        let saved;
        if (editId) {
          saved = await db.updateRecord("expenses", appState.user.id, editId, payload);
          appState.editItem = null;
          showToast(t(lang, "common.updatedSuccess"));
        } else {
          saved = await db.createRecord("expenses", appState.user.id, payload);
          if (billFile && saved?.id) {
            await db.uploadReceipt(appState.user.id, {
              file: billFile,
              expense_id: saved.id,
              title: payload.description || billFile.name,
              notes: payload.notes || "",
            });
          }
          showToast(t(lang, "common.savedSuccess"));
        }
        await loadAllData();
        navigate("expense-history");
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async saveLabour(payload, editId) {
      try {
        if (editId) {
          await db.updateRecord("labour_entries", appState.user.id, editId, payload);
          appState.editItem = null;
          showToast(t(lang, "common.updatedSuccess"));
        } else {
          await db.createRecord("labour_entries", appState.user.id, payload);
          showToast(t(lang, "common.savedSuccess"));
        }
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async markLabourPaid(entryId) {
      const entry = appState.labour_entries.find((l) => l.id === entryId);
      if (!entry) return;
      try {
        await db.markLabourPaid(appState.user.id, entry, {
          payment_date: todayISO(),
          payment_method: entry.payment_method || "Cash",
          notes: "Paid via Labour Management",
        });
        showToast(t(lang, "common.updatedSuccess"));
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async saveProduction(payload, editId) {
      try {
        if (editId) {
          await db.updateRecord("productions", appState.user.id, editId, payload);
          appState.editItem = null;
          showToast(t(lang, "common.updatedSuccess"));
        } else {
          await db.createRecord("productions", appState.user.id, payload);
          showToast(t(lang, "common.savedSuccess"));
        }
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async saveSale(payload, editId) {
      try {
        if (editId) {
          await db.updateRecord("sales", appState.user.id, editId, payload);
          appState.editItem = null;
          showToast(t(lang, "common.updatedSuccess"));
        } else {
          await db.createRecord("sales", appState.user.id, payload);
          showToast(t(lang, "common.savedSuccess"));
        }
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async uploadReceipt(info) {
      try {
        await db.uploadReceipt(appState.user.id, info);
        showToast(t(lang, "common.savedSuccess"));
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async deleteReceipt(receiptId) {
      const rec = appState.receipts.find((r) => r.id === receiptId);
      if (!rec) return;
      openModal(`
        <h3 style="margin-top:0;color:var(--danger);">${escapeHtml(t(lang, "common.confirmDeleteTitle"))}</h3>
        <p>${escapeHtml(t(lang, "common.confirmDeleteMsg"))}</p>
        <div class="btn-group" style="justify-content:flex-end;margin-top:18px;">
          <button class="btn btn-secondary" id="m-rec-cancel">${escapeHtml(t(lang, "common.cancel"))}</button>
          <button class="btn btn-danger" id="m-rec-del">${escapeHtml(t(lang, "common.delete"))}</button>
        </div>
      `);
      document.getElementById("m-rec-cancel").onclick = closeModal;
      document.getElementById("m-rec-del").onclick = async () => {
        try {
          await db.deleteReceipt(appState.user.id, rec);
          closeModal();
          showToast(t(lang, "common.deletedSuccess"));
          await loadAllData();
          render();
        } catch (err) {
          showToast(err.message, "error");
        }
      };
    },
    async saveFarm(payload, editId) {
      try {
        if (editId) {
          await db.updateRecord("farms", appState.user.id, editId, payload);
          appState.editItem = null;
          showToast(t(lang, "common.updatedSuccess"));
        } else {
          await db.createRecord("farms", appState.user.id, payload);
          showToast(t(lang, "common.savedSuccess"));
        }
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async saveSeason(payload, editId) {
      try {
        if (editId) {
          await db.updateRecord("seasons", appState.user.id, editId, payload);
          appState.editItem = null;
          showToast(t(lang, "common.updatedSuccess"));
        } else {
          await db.createRecord("seasons", appState.user.id, payload);
          showToast(t(lang, "common.savedSuccess"));
        }
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async saveProfile(payload) {
      try {
        const res = await db.updateProfile(appState.user.id, payload);
        appState.profile = res.profile;
        if (payload.preferred_language) {
          appState.lang = payload.preferred_language;
          localStorage.setItem(LANG_KEY, appState.lang);
        }
        showToast(t(appState.lang, "common.updatedSuccess"));
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async changePassword(payload) {
      try {
        await db.changePassword(payload);
        showToast(t(lang, "common.updatedSuccess"));
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async seedSample() {
      try {
        await db.seedSampleData(appState.user.id);
        showToast(t(lang, "common.savedSuccess"));
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async clearSample() {
      try {
        await db.clearSampleData(appState.user.id);
        showToast(t(lang, "common.deletedSuccess"));
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
    async restoreBackup(data, mode) {
      try {
        await db.restoreBackup(appState.user.id, data, mode);
        showToast(t(lang, "common.savedSuccess"));
        await loadAllData();
        render();
      } catch (err) {
        showToast(err.message, "error");
      }
    },
  };

  activeNav.render(root.querySelector("#page-body"), ctx);
}

function render() {
  const root = document.getElementById("app-root");
  if (!appState.user) {
    renderAuthScreen(root);
  } else {
    renderAppShell(root);
  }
}

async function boot() {
  try {
    document.documentElement.lang = appState.lang;
    const session = await db.getSession();
    appState.user = session.user;
    appState.profile = session.profile;
    if (appState.user) {
      await loadAllData();
    }
  } catch (err) {
    console.error("Boot error:", err);
  }
  render();
}

boot();

// Unified Database & Auth Layer:
// Automatically uses Supabase Cloud when SUPABASE_URL + SUPABASE_ANON_KEY are configured,
// otherwise uses the persistent local Flask + SQLite backend (/api/...).

import { seedSupabaseSampleData } from "./demo-data.js";
import { todayISO } from "./utils.js";

const SUPABASE_CONFIG_KEY = "tobacco_supabase_config";

export function getSupabaseConfig() {
  const winCfg = window.TOBACCO_APP_CONFIG || {};
  if (winCfg.SUPABASE_URL && winCfg.SUPABASE_ANON_KEY) {
    return { url: winCfg.SUPABASE_URL.trim(), anonKey: winCfg.SUPABASE_ANON_KEY.trim() };
  }
  try {
    const raw = localStorage.getItem(SUPABASE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.url && parsed.anonKey) return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveSupabaseConfig(url, anonKey) {
  if (!url || !anonKey) {
    localStorage.removeItem(SUPABASE_CONFIG_KEY);
    return;
  }
  localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }));
}

let supabaseClient = null;

function getClient() {
  const cfg = getSupabaseConfig();
  if (!cfg || !window.supabase?.createClient) return null;
  if (!supabaseClient) {
    supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return supabaseClient;
}

export function resetClientCache() {
  supabaseClient = null;
}

export function isCloudMode() {
  return Boolean(getClient());
}

async function apiFetch(url, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData ? options.headers || {} : { "Content-Type": "application/json", ...(options.headers || {}) };
  const res = await fetch(url, { credentials: "same-origin", ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const db = {
  mode() {
    return isCloudMode() ? "supabase" : "local";
  },

  async getSession() {
    const client = getClient();
    if (client) {
      const { data, error } = await client.auth.getSession();
      if (error || !data?.session?.user) return { user: null, profile: null };
      const user = data.session.user;
      const { data: profile } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      return { user: { id: user.id, email: user.email }, profile: profile || null };
    }
    return await apiFetch("/api/auth/me");
  },

  async signUp({ email, password, full_name, phone, village, district, preferred_language, seed_demo }) {
    const client = getClient();
    if (client) {
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: { full_name, phone, village, district, preferred_language },
        },
      });
      if (error) throw error;
      if (seed_demo && data?.user) {
        try {
          await seedSupabaseSampleData(client, data.user.id);
        } catch {
          // If email confirmation is required before RLS insert, user can seed after confirming login
        }
      }
      return { user: data.user, needsEmailConfirm: !data.session };
    }
    return await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, full_name, phone, village, district, preferred_language, seed_demo }),
    });
  },

  async signIn({ email, password }) {
    const client = getClient();
    if (client) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const { data: profile } = await client.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
      return { user: { id: data.user.id, email: data.user.email }, profile };
    }
    return await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  async demoLogin() {
    if (isCloudMode()) {
      throw new Error("Demo one-click login is for Local mode. In Supabase mode, please sign up or log in with your email.");
    }
    return await apiFetch("/api/auth/demo", { method: "POST" });
  },

  async signOut() {
    const client = getClient();
    if (client) {
      await client.auth.signOut();
      return;
    }
    await apiFetch("/api/auth/logout", { method: "POST" });
  },

  async resetPassword({ email, new_password }) {
    const client = getClient();
    if (client) {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      return { emailSent: true };
    }
    return await apiFetch("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ email, new_password }),
    });
  },

  async changePassword({ current_password, new_password }) {
    const client = getClient();
    if (client) {
      const { error } = await client.auth.updateUser({ password: new_password });
      if (error) throw error;
      return { ok: true };
    }
    return await apiFetch("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    });
  },

  async updateProfile(userId, payload) {
    const client = getClient();
    if (client) {
      const { data, error } = await client
        .from("profiles")
        .upsert({ id: userId, ...payload })
        .select()
        .single();
      if (error) throw error;
      return { profile: data };
    }
    return await apiFetch("/api/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async bootstrap(userId) {
    const client = getClient();
    if (client) {
      const [profileRes, farmsRes, seasonsRes, expRes, labRes, lpRes, prodRes, salesRes, recRes] = await Promise.all([
        client.from("profiles").select("*").eq("id", userId).maybeSingle(),
        client.from("farms").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
        client.from("seasons").select("*").eq("user_id", userId).order("start_date", { ascending: false }),
        client.from("expenses").select("*").eq("user_id", userId).order("expense_date", { ascending: false }),
        client.from("labour_entries").select("*").eq("user_id", userId).order("work_date", { ascending: false }),
        client.from("labour_payments").select("*").eq("user_id", userId).order("payment_date", { ascending: false }),
        client.from("productions").select("*").eq("user_id", userId).order("planting_date", { ascending: false }),
        client.from("sales").select("*").eq("user_id", userId).order("sale_date", { ascending: false }),
        client.from("receipts").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      ]);
      return {
        profile: profileRes.data || null,
        farms: farmsRes.data || [],
        seasons: seasonsRes.data || [],
        expenses: expRes.data || [],
        labour_entries: labRes.data || [],
        labour_payments: lpRes.data || [],
        productions: prodRes.data || [],
        sales: salesRes.data || [],
        receipts: recRes.data || [],
      };
    }
    return await apiFetch("/api/bootstrap");
  },

  async createRecord(table, userId, payload) {
    const client = getClient();
    if (client) {
      const clean = { ...payload, user_id: userId };
      if (table === "labour_entries") {
        const { data: entry, error } = await client.from("labour_entries").insert(clean).select().single();
        if (error) throw error;
        let payments = [];
        if (entry.payment_status === "Paid" && Number(entry.total_wage) > 0) {
          const { data: pData } = await client
            .from("labour_payments")
            .insert({
              user_id: userId,
              labour_entry_id: entry.id,
              payment_date: entry.paid_date || entry.work_date,
              amount: entry.total_wage,
              payment_method: entry.payment_method || "Cash",
              notes: "Paid at entry",
            })
            .select();
          payments = pData || [];
        }
        return { entry, payments };
      }
      const { data, error } = await client.from(table).insert(clean).select().single();
      if (error) throw error;
      return data;
    }
    return await apiFetch(`/api/${table}`, { method: "POST", body: JSON.stringify(payload) });
  },

  async updateRecord(table, userId, id, payload) {
    const client = getClient();
    if (client) {
      const { data, error } = await client
        .from(table)
        .update({ ...payload, is_sample: false })
        .eq("id", id)
        .eq("user_id", userId)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    return await apiFetch(`/api/${table}/${id}`, { method: "PUT", body: JSON.stringify(payload) });
  },

  async deleteRecord(table, userId, id) {
    const client = getClient();
    if (client) {
      const { error } = await client.from(table).delete().eq("id", id).eq("user_id", userId);
      if (error) throw error;
      return { ok: true };
    }
    return await apiFetch(`/api/${table}/${id}`, { method: "DELETE" });
  },

  async markLabourPaid(userId, entry, { payment_date, payment_method, notes }) {
    const client = getClient();
    if (client) {
      const pDate = payment_date || todayISO();
      const method = payment_method || "Cash";
      const { data: pay, error: pErr } = await client
        .from("labour_payments")
        .insert({
          user_id: userId,
          labour_entry_id: entry.id,
          payment_date: pDate,
          amount: entry.total_wage,
          payment_method: method,
          notes: notes || "Wage settled",
        })
        .select()
        .single();
      if (pErr) throw pErr;
      const { data: updated, error: uErr } = await client
        .from("labour_entries")
        .update({ payment_status: "Paid", paid_date: pDate, payment_method: method })
        .eq("id", entry.id)
        .eq("user_id", userId)
        .select()
        .single();
      if (uErr) throw uErr;
      return { entry: updated, payment: pay };
    }
    return await apiFetch(`/api/labour_entries/${entry.id}/pay`, {
      method: "POST",
      body: JSON.stringify({ payment_date, payment_method, notes }),
    });
  },

  async uploadReceipt(userId, { file, expense_id, title, notes }) {
    const client = getClient();
    if (client) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${userId}/${Date.now()}_${safeName}`;
      const { error: upErr } = await client.storage.from("receipts").upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (upErr) throw upErr;
      const { data, error } = await client
        .from("receipts")
        .insert({
          user_id: userId,
          expense_id: expense_id || null,
          title: title || file.name,
          file_name: file.name,
          file_path: path,
          file_type: file.type || "application/octet-stream",
          file_size: file.size || 0,
          notes: notes || "",
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const fd = new FormData();
    fd.append("file", file);
    if (expense_id) fd.append("expense_id", expense_id);
    if (title) fd.append("title", title);
    if (notes) fd.append("notes", notes);
    return await apiFetch("/api/receipts/upload", { method: "POST", body: fd });
  },

  async getReceiptUrl(receipt, download = false) {
    const client = getClient();
    if (client) {
      const { data, error } = await client.storage
        .from("receipts")
        .createSignedUrl(receipt.file_path, 3600, download ? { download: receipt.file_name } : undefined);
      if (error) throw error;
      return data.signedUrl;
    }
    return `/api/receipts/file/${receipt.id}${download ? "?download=1" : ""}`;
  },

  async deleteReceipt(userId, receipt) {
    const client = getClient();
    if (client) {
      await client.storage.from("receipts").remove([receipt.file_path]);
      const { error } = await client.from("receipts").delete().eq("id", receipt.id).eq("user_id", userId);
      if (error) throw error;
      return { ok: true };
    }
    return await apiFetch(`/api/receipts/${receipt.id}`, { method: "DELETE" });
  },

  async seedSampleData(userId) {
    const client = getClient();
    if (client) {
      await seedSupabaseSampleData(client, userId);
      return { ok: true };
    }
    return await apiFetch("/api/demo/seed", { method: "POST" });
  },

  async clearSampleData(userId) {
    const client = getClient();
    if (client) {
      const tables = ["labour_payments", "receipts", "sales", "productions", "labour_entries", "expenses", "seasons", "farms"];
      for (const tbl of tables) {
        await client.from(tbl).delete().eq("user_id", userId).eq("is_sample", true);
      }
      await client.from("profiles").update({ is_sample_seeded: false }).eq("id", userId);
      return { ok: true };
    }
    return await apiFetch("/api/demo/clear", { method: "DELETE" });
  },

  async restoreBackup(userId, data, mode = "merge") {
    const client = getClient();
    if (client) {
      if (mode === "replace") {
        for (const tbl of ["labour_payments", "sales", "productions", "labour_entries", "expenses", "seasons", "farms"]) {
          await client.from(tbl).delete().eq("user_id", userId);
        }
      }
      const farmMap = new Map();
      for (const f of data.farms || []) {
        const { data: inserted } = await client
          .from("farms")
          .insert({ user_id: userId, name: f.name, location: f.location || "", area_acres: f.area_acres || 1, soil_type: f.soil_type || "", notes: f.notes || "" })
          .select()
          .single();
        if (inserted) farmMap.set(f.id, inserted.id);
      }
      const seasonMap = new Map();
      for (const s of data.seasons || []) {
        const { data: inserted } = await client
          .from("seasons")
          .insert({ user_id: userId, name: s.name, start_date: s.start_date, end_date: s.end_date || null, status: s.status || "Active", notes: s.notes || "" })
          .select()
          .single();
        if (inserted) seasonMap.set(s.id, inserted.id);
      }
      for (const e of data.expenses || []) {
        await client.from("expenses").insert({
          user_id: userId,
          farm_id: farmMap.get(e.farm_id) || null,
          season_id: seasonMap.get(e.season_id) || null,
          expense_date: e.expense_date,
          category: e.category,
          description: e.description || "",
          amount: e.amount || 0,
          quantity: e.quantity || "",
          notes: e.notes || "",
          payment_method: e.payment_method || "Cash",
        });
      }
      for (const l of data.labour_entries || []) {
        await client.from("labour_entries").insert({
          user_id: userId,
          farm_id: farmMap.get(l.farm_id) || null,
          season_id: seasonMap.get(l.season_id) || null,
          worker_name: l.worker_name,
          work_date: l.work_date,
          work_type: l.work_type || "",
          working_days: l.working_days || 1,
          daily_wage: l.daily_wage || 0,
          total_wage: l.total_wage || 0,
          payment_status: l.payment_status || "Unpaid",
          paid_date: l.paid_date || null,
          payment_method: l.payment_method || "Cash",
          notes: l.notes || "",
        });
      }
      for (const p of data.productions || []) {
        await client.from("productions").insert({
          user_id: userId,
          farm_id: farmMap.get(p.farm_id) || null,
          season_id: seasonMap.get(p.season_id) || null,
          farm_name_snapshot: p.farm_name_snapshot || "",
          land_area_acres: p.land_area_acres || 1,
          planting_date: p.planting_date,
          harvest_date: p.harvest_date || null,
          harvested_qty_kg: p.harvested_qty_kg || 0,
          dry_qty_kg: p.dry_qty_kg || 0,
          grade: p.grade || "F1",
          storage_location: p.storage_location || "",
          notes: p.notes || "",
        });
      }
      for (const sl of data.sales || []) {
        await client.from("sales").insert({
          user_id: userId,
          farm_id: farmMap.get(sl.farm_id) || null,
          season_id: seasonMap.get(sl.season_id) || null,
          sale_date: sl.sale_date,
          buyer_name: sl.buyer_name,
          quantity_kg: sl.quantity_kg || 0,
          price_per_kg: sl.price_per_kg || 0,
          total_amount: sl.total_amount || 0,
          grade: sl.grade || "F1",
          payment_status: sl.payment_status || "Paid",
          payment_method: sl.payment_method || "Bank",
          notes: sl.notes || "",
        });
      }
      return { ok: true };
    }
    return await apiFetch("/api/backup/restore", {
      method: "POST",
      body: JSON.stringify({ data, mode }),
    });
  },
};

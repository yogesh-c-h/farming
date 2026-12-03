// Realistic Indian FCV Tobacco farming demo dataset for Supabase Cloud Mode

import { todayISO } from "./utils.js";

export async function seedSupabaseSampleData(client, userId) {
  const { count } = await client
    .from("farms")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if ((count || 0) > 0) return;

  const today = todayISO();
  const ym = today.slice(0, 7);

  const { data: farms, error: fErr } = await client
    .from("farms")
    .insert([
      {
        user_id: userId,
        name: "నల్లరేగడి తూర్పు పొలం (East Black Soil Plot)",
        location: "ఒంగోలు / Ongole",
        area_acres: 4.5,
        soil_type: "Black Cotton Soil",
        notes: "FCV Virginia Tobacco main barn plot",
        is_sample: true,
      },
      {
        user_id: userId,
        name: "చెరువు గట్టు పొలం (Tank Bund Plot)",
        location: "కందుకూరు / Kandukur",
        area_acres: 2.5,
        soil_type: "Red Loamy Soil",
        notes: "Nursery & secondary tobacco plot",
        is_sample: true,
      },
    ])
    .select();
  if (fErr) throw fErr;

  const { data: seasons, error: sErr } = await client
    .from("seasons")
    .insert([
      {
        user_id: userId,
        name: "Rabi 2025-26 (రబీ 2025-26)",
        start_date: "2025-10-15",
        end_date: "2026-04-30",
        status: "Active",
        notes: "Main FCV curing season",
        is_sample: true,
      },
      {
        user_id: userId,
        name: "Rabi 2024-25 (రబీ 2024-25)",
        start_date: "2024-10-10",
        end_date: "2025-04-20",
        status: "Completed",
        notes: "Previous completed season",
        is_sample: true,
      },
    ])
    .select();
  if (sErr) throw sErr;

  const f1 = farms[0]?.id;
  const f2 = farms[1]?.id || f1;
  const s1 = seasons[0]?.id;
  const s2 = seasons[1]?.id || s1;

  await client.from("expenses").insert([
    { user_id: userId, farm_id: f1, season_id: s1, expense_date: `${ym}-02`, category: "Seeds / Nursery", description: "Virginia FCV నారు మొక్కలు (Seedlings 28,000)", amount: 14500, quantity: "28,000 Plants", notes: "Healthy nursery trays", payment_method: "Cash", is_sample: true },
    { user_id: userId, farm_id: f1, season_id: s1, expense_date: `${ym}-05`, category: "Tractor Charges", description: "దుక్కి మరియు బోదెలు వేయడం (Ploughing & Ridging)", amount: 9200, quantity: "8 Hours", notes: "Tractor hire", payment_method: "UPI", is_sample: true },
    { user_id: userId, farm_id: f1, season_id: s1, expense_date: `${ym}-10`, category: "Fertilizers", description: "DAP & Potash ఎరువులు", amount: 18600, quantity: "12 Bags", notes: "Basal & top dressing", payment_method: "Bank", is_sample: true },
    { user_id: userId, farm_id: f1, season_id: s1, expense_date: `${ym}-14`, category: "Pesticides", description: "పురుగుమందు స్ప్రే (Imidacloprid)", amount: 5400, quantity: "6 Liters", notes: "Aphid & caterpillar control", payment_method: "UPI", is_sample: true },
    { user_id: userId, farm_id: f2, season_id: s1, expense_date: `${ym}-16`, category: "Irrigation / Water", description: "బిందు సేద్యం పైపులు (Drip Maintenance)", amount: 4800, quantity: "1 Set", notes: "Drip lateral repair", payment_method: "Cash", is_sample: true },
    { user_id: userId, farm_id: f1, season_id: s1, expense_date: `${ym}-19`, category: "Curing / Drying", description: "బ్యారన్ క్యూరింగ్ కట్టెలు/బొగ్గు (Barn Wood & Coal)", amount: 26500, quantity: "4.5 Tons", notes: "2 barn loads curing fuel", payment_method: "Bank", is_sample: true },
    { user_id: userId, farm_id: f2, season_id: s1, expense_date: today, category: "Fuel / Transport", description: "ఆకు రవాణా మరియు డీజిల్ (Leaf Transport)", amount: 2800, quantity: "30 Liters", notes: "Barn transport", payment_method: "Cash", is_sample: true },
    { user_id: userId, farm_id: f1, season_id: s2, expense_date: "2025-01-18", category: "Curing / Drying", description: "గత సీజన్ బ్యారన్ క్యూరింగ్ (Last Season Curing)", amount: 22000, quantity: "3.8 Tons", notes: "Completed season sample", payment_method: "Bank", is_sample: true },
  ]);

  const { data: labourInserted } = await client
    .from("labour_entries")
    .insert([
      { user_id: userId, farm_id: f1, season_id: s1, worker_name: "రామయ్య & బృందం (Ramaiah Team - 6)", work_date: `${ym}-06`, work_type: "నాట్లు వేయడం (Transplanting)", working_days: 3, daily_wage: 2700, total_wage: 8100, payment_status: "Paid", paid_date: `${ym}-07`, payment_method: "Cash", notes: "6 workers x ₹450/day", is_sample: true },
      { user_id: userId, farm_id: f1, season_id: s1, worker_name: "సుబ్బారావు బృందం (Subba Rao Team - 4)", work_date: `${ym}-20`, work_type: "ఆకు కోత & కట్టడం (Harvesting)", working_days: 3, daily_wage: 2200, total_wage: 6600, payment_status: "Unpaid", paid_date: null, payment_method: "Cash", notes: "Due after barn unloading", is_sample: true },
    ])
    .select();

  if (labourInserted && labourInserted[0]) {
    await client.from("labour_payments").insert([
      { user_id: userId, labour_entry_id: labourInserted[0].id, payment_date: `${ym}-07`, amount: 8100, payment_method: "Cash", notes: "Paid full transplanting wages", is_sample: true },
    ]);
  }

  await client.from("productions").insert([
    { user_id: userId, farm_id: f1, season_id: s1, farm_name_snapshot: farms[0].name, land_area_acres: 4.5, planting_date: `${ym}-01`, harvest_date: today, harvested_qty_kg: 14200, dry_qty_kg: 2650, grade: "F1", storage_location: "Main Barn Godown #1", notes: "First 3 pickings cured cleanly", is_sample: true },
    { user_id: userId, farm_id: f2, season_id: s1, farm_name_snapshot: farms[1]?.name || farms[0].name, land_area_acres: 2.5, planting_date: `${ym}-03`, harvest_date: today, harvested_qty_kg: 7600, dry_qty_kg: 1380, grade: "F2", storage_location: "Home Store Room", notes: "Good bright leaf quality", is_sample: true },
  ]);

  await client.from("sales").insert([
    { user_id: userId, farm_id: f1, season_id: s1, sale_date: today, buyer_name: "Tobacco Board Auction - Ongole II", quantity_kg: 1450, price_per_kg: 268, total_amount: 388600, grade: "F1", payment_status: "Paid", payment_method: "Bank", notes: "29 bales sold in auction", is_sample: true },
    { user_id: userId, farm_id: f2, season_id: s1, sale_date: today, buyer_name: "ITC Leaf Tobacco Division", quantity_kg: 680, price_per_kg: 245, total_amount: 166600, grade: "F2", payment_status: "Pending", payment_method: "Bank", notes: "Payment expected in 5 days", is_sample: true },
  ]);

  await client.from("profiles").update({ is_sample_seeded: true }).eq("id", userId);
}

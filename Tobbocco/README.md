# Tobacco Farm Mitra (పొగాకు సాగు మిత్ర)

A complete, bilingual (**Telugu** default & **English**), mobile-friendly **Tobacco Farming Management & Profit Tracking Website** built for Indian tobacco farmers.

## Features Implemented
- **Bilingual UI (Telugu Default + English)** with instant top-bar switcher (`తెలుగు / English`), Indian Rupee (`₹`) formatting (`en-IN`), and `DD-MM-YYYY` dates.
- **11 Complete Pages**:
  1. Dashboard (9 KPIs, interactive trend & category charts, farm/season filters, recent transactions)
  2. Add Expense (11 farming expense categories, Cash/UPI/Bank, inline bill attachment)
  3. Expense History (Search, date range, category, farm, season filters, edit & delete with confirmation)
  4. Labour Management (Auto-calculated wages, Paid/Unpaid tracking, Mark Paid action, Payment History)
  5. Tobacco Production (Multiple farms & seasons, green leaf & dry KG tracking, grade, remaining storage stock)
  6. Tobacco Sales (Auto total amount, Paid/Pending status, buyer tracking, live remaining stock badge)
  7. Profit & Loss Calculator (Daily, Monthly, Season-wise, Overall; zero double-counting between direct expenses and labour entries)
  8. Reports & Analytics (8 report types with interactive charts and date/farm/season/category filters)
  9. Bills & Receipts (Image & PDF upload, link to expenses, in-app lightbox/PDF viewer, download, delete)
  10. Farm & Season Management (Per-farm and per-season isolated P&L and stock metrics)
  11. Settings (Farmer profile, password change, JSON Backup & Restore, Sample Data toggle, Supabase Cloud connection)
- **PDF, Excel & Print Exports**: Telugu-safe PDF generation (`html2canvas` + `jsPDF`), multi-sheet `.xlsx` export (`SheetJS`), and print-ready ledger styling.
- **Persistent Database & Security**:
  - Works out-of-the-box with persistent **Flask + SQLite** (`data/tobacco_farm.db`) + local file storage (`data/uploads/`).
  - Ready for **Supabase Cloud** (Auth, PostgreSQL with Row Level Security, and private `receipts` Storage bucket) using `supabase/schema.sql`.

## Running Locally
```bash
python app.py
```
Then open `http://127.0.0.1:5000` in your browser.

## Connecting Supabase Cloud
See [supabase/README.md](supabase/README.md).

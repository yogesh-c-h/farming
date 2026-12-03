# Supabase Cloud Setup Guide

This application works out-of-the-box with the included persistent SQLite backend (`app.py`), AND connects directly to **Supabase** (Auth, PostgreSQL with Row Level Security, and Storage) as soon as you provide your project credentials.

## 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Open **SQL Editor** in the Supabase dashboard.
3. Copy and run the entire contents of `supabase/schema.sql`.
   - This creates all 9 tables (`profiles`, `farms`, `seasons`, `expenses`, `labour_entries`, `labour_payments`, `productions`, `sales`, `receipts`), triggers, indexes, Row Level Security (RLS) policies, and the private `receipts` storage bucket.

## 2. Configure Credentials
You can connect Supabase in **either** of two ways:

### Option A: Inside the App UI (No code changes)
1. Open the website and go to **Settings** (or click **Cloud Settings** on the Login screen).
2. Enter your **Supabase Project URL** (`https://xxxx.supabase.co`) and **Supabase Anon Public Key**.
3. Click **Save & Connect Supabase**.

### Option B: Static `config.js`
1. Copy `config.example.js` to `config.js` in the project root (or `static/js/config.js`).
2. Fill in `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

## 3. Authentication URLs
In Supabase Dashboard -> **Authentication -> URL Configuration**, add your site URL (e.g., `http://127.0.0.1:5000` or your production domain) to **Site URL** and **Redirect URLs** so password reset emails redirect back to the app cleanly.

-- ============================================================================
-- Indian Tobacco Farming Management & Profit Tracking - Supabase Schema
-- Run this entire script in your Supabase Project -> SQL Editor
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper trigger function for updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text default '',
  village text default '',
  district text default '',
  preferred_language text not null default 'te' check (preferred_language in ('te', 'en')),
  is_sample_seeded boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Automatically create a profile row whenever a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, phone, village, preferred_language)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce(new.raw_user_meta_data->>'village', ''),
    coalesce(new.raw_user_meta_data->>'preferred_language', 'te')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Farms / Fields
create table if not exists public.farms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  location text default '',
  area_acres numeric(10, 2) not null default 1 check (area_acres > 0),
  soil_type text default '',
  notes text default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 3. Farming Seasons
create table if not exists public.seasons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date,
  status text not null default 'Active' check (status in ('Active', 'Completed', 'Planned')),
  notes text default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 4. Daily Expenses
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  farm_id uuid references public.farms(id) on delete set null,
  season_id uuid references public.seasons(id) on delete set null,
  expense_date date not null,
  category text not null check (category in (
    'Labour Charges',
    'Fertilizers',
    'Pesticides',
    'Seeds / Nursery',
    'Tractor Charges',
    'Irrigation / Water',
    'Electricity',
    'Fuel / Transport',
    'Equipment',
    'Curing / Drying',
    'Other Expenses'
  )),
  description text not null default '',
  amount numeric(12, 2) not null check (amount >= 0),
  quantity text default '',
  notes text default '',
  payment_method text not null default 'Cash' check (payment_method in ('Cash', 'UPI', 'Bank')),
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 5. Labour Management Entries
create table if not exists public.labour_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  farm_id uuid references public.farms(id) on delete set null,
  season_id uuid references public.seasons(id) on delete set null,
  worker_name text not null,
  work_date date not null,
  work_type text not null default '',
  working_days numeric(6, 2) not null default 1 check (working_days > 0),
  daily_wage numeric(10, 2) not null default 0 check (daily_wage >= 0),
  total_wage numeric(12, 2) not null default 0 check (total_wage >= 0),
  payment_status text not null default 'Unpaid' check (payment_status in ('Paid', 'Unpaid')),
  paid_date date,
  payment_method text default 'Cash' check (payment_method in ('Cash', 'UPI', 'Bank')),
  notes text default '',
  linked_expense_id uuid references public.expenses(id) on delete set null,
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 6. Labour Payment History
create table if not exists public.labour_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  labour_entry_id uuid not null references public.labour_entries(id) on delete cascade,
  payment_date date not null,
  amount numeric(12, 2) not null check (amount >= 0),
  payment_method text not null default 'Cash' check (payment_method in ('Cash', 'UPI', 'Bank')),
  notes text default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

-- 7. Tobacco Production
create table if not exists public.productions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  farm_id uuid references public.farms(id) on delete set null,
  season_id uuid references public.seasons(id) on delete set null,
  farm_name_snapshot text default '',
  land_area_acres numeric(10, 2) not null default 1 check (land_area_acres > 0),
  planting_date date not null,
  harvest_date date,
  harvested_qty_kg numeric(12, 2) not null default 0 check (harvested_qty_kg >= 0),
  dry_qty_kg numeric(12, 2) not null default 0 check (dry_qty_kg >= 0),
  grade text not null default 'F1',
  storage_location text default '',
  notes text default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 8. Income & Sales
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  farm_id uuid references public.farms(id) on delete set null,
  season_id uuid references public.seasons(id) on delete set null,
  sale_date date not null,
  buyer_name text not null,
  quantity_kg numeric(12, 2) not null check (quantity_kg > 0),
  price_per_kg numeric(10, 2) not null check (price_per_kg >= 0),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  grade text not null default 'F1',
  payment_status text not null default 'Paid' check (payment_status in ('Paid', 'Pending')),
  payment_method text not null default 'Bank' check (payment_method in ('Cash', 'UPI', 'Bank')),
  notes text default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 9. Bills & Receipts
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expense_id uuid references public.expenses(id) on delete set null,
  title text not null default '',
  file_name text not null,
  file_path text not null,
  file_type text not null default 'image/jpeg',
  file_size bigint not null default 0,
  notes text default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

-- Updated_at Triggers
do $$
declare
  tbl text;
begin
  foreach tbl in array array['profiles', 'farms', 'seasons', 'expenses', 'labour_entries', 'productions', 'sales'] loop
    execute format('drop trigger if exists set_updated_at_%I on public.%I', tbl, tbl);
    execute format('create trigger set_updated_at_%I before update on public.%I for each row execute function public.set_updated_at()', tbl, tbl);
  end loop;
end;
$$;

-- Helpful Indexes
create index if not exists idx_expenses_user_date on public.expenses(user_id, expense_date desc);
create index if not exists idx_labour_user_date on public.labour_entries(user_id, work_date desc);
create index if not exists idx_productions_user on public.productions(user_id, planting_date desc);
create index if not exists idx_sales_user_date on public.sales(user_id, sale_date desc);
create index if not exists idx_receipts_user_expense on public.receipts(user_id, expense_id);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.farms enable row level security;
alter table public.seasons enable row level security;
alter table public.expenses enable row level security;
alter table public.labour_entries enable row level security;
alter table public.labour_payments enable row level security;
alter table public.productions enable row level security;
alter table public.sales enable row level security;
alter table public.receipts enable row level security;

-- Profiles policies
drop policy if exists "Users view own profile" on public.profiles;
create policy "Users view own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Generic user_id RLS policies for all farm tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'farms', 'seasons', 'expenses', 'labour_entries',
    'labour_payments', 'productions', 'sales', 'receipts'
  ] loop
    execute format('drop policy if exists "Users select own %I" on public.%I', tbl, tbl);
    execute format('create policy "Users select own %I" on public.%I for select using (auth.uid() = user_id)', tbl, tbl);

    execute format('drop policy if exists "Users insert own %I" on public.%I', tbl, tbl);
    execute format('create policy "Users insert own %I" on public.%I for insert with check (auth.uid() = user_id)', tbl, tbl);

    execute format('drop policy if exists "Users update own %I" on public.%I', tbl, tbl);
    execute format('create policy "Users update own %I" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', tbl, tbl);

    execute format('drop policy if exists "Users delete own %I" on public.%I', tbl, tbl);
    execute format('create policy "Users delete own %I" on public.%I for delete using (auth.uid() = user_id)', tbl, tbl);
  end loop;
end;
$$;

-- ============================================================================
-- Supabase Storage Bucket for Bills & Receipts
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists "Users read own receipt files" on storage.objects;
create policy "Users read own receipt files"
  on storage.objects for select
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users upload own receipt files" on storage.objects;
create policy "Users upload own receipt files"
  on storage.objects for insert
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own receipt files" on storage.objects;
create policy "Users update own receipt files"
  on storage.objects for update
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own receipt files" on storage.objects;
create policy "Users delete own receipt files"
  on storage.objects for delete
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

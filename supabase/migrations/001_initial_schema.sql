-- ============================================================================
-- MEU FINANCEIRO - SCHEMA COMPLETO NO SUPABASE (PREFIXO ISOLADO fin_)
-- ============================================================================

create table if not exists public.fin_app_settings (
  id text primary key default 'default',
  opening_balance numeric(12,2) not null default 0,
  planned_income numeric(12,2) not null default 0,
  essential_pct integer not null default 50,
  lifestyle_pct integer not null default 30,
  savings_pct integer not null default 20,
  emergency_months integer not null default 6,
  monthly_savings_target numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.fin_categories (
  id text primary key,
  name text not null,
  icon text not null default 'tag',
  color text not null default '#10b981',
  type text not null check (type in ('income', 'expense')),
  monthly_limit numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.fin_transactions (
  id text primary key,
  description text not null,
  amount numeric(12,2) not null check (amount >= 0),
  type text not null check (type in ('income', 'expense')),
  category_id text references public.fin_categories(id) on delete set null,
  date date not null default current_date,
  is_paid boolean not null default true,
  is_recurring boolean not null default false,
  notes text,
  calendar_event_id text,
  external_id text,
  payment_method text,
  merchant text,
  created_at timestamptz not null default now()
);

create index if not exists idx_fin_transactions_external_id on public.fin_transactions(external_id);

create table if not exists public.fin_credit_cards (
  id text primary key,
  name text not null,
  brand text not null default 'Mastercard',
  color text not null default '#7c3aed',
  credit_limit numeric(12,2) not null default 0,
  closing_day integer not null default 3,
  due_day integer not null default 10,
  created_at timestamptz not null default now()
);

create table if not exists public.fin_card_invoices (
  id text primary key,
  card_id text not null references public.fin_credit_cards(id) on delete cascade,
  month text not null,
  amount numeric(12,2) not null default 0,
  is_paid boolean not null default false,
  paid_at text,
  notes text,
  calendar_event_id text,
  created_at timestamptz not null default now(),
  unique (card_id, month)
);

create table if not exists public.fin_savings_goals (
  id text primary key,
  name text not null,
  target_amount numeric(12,2) not null default 1000,
  current_amount numeric(12,2) not null default 0,
  color text not null default '#10b981',
  icon text not null default 'piggy-bank',
  created_at timestamptz not null default now()
);

create table if not exists public.fin_calendar_reminders (
  id text primary key,
  source_type text not null check (source_type in ('transaction', 'invoice', 'custom')),
  source_id text,
  title text not null,
  amount numeric(12,2) not null default 0,
  due_date date not null,
  reminder_time text not null default '09:00',
  reminder_minutes integer not null default 60,
  google_event_id text,
  google_event_link text,
  is_paid boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

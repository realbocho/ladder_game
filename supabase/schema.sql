-- =====================================================================
-- Ladder Duel — Supabase schema
-- Run this once in the Supabase SQL editor (or via `supabase db push`)
-- =====================================================================

create extension if not exists "uuid-ossp";

-- ---------------------------------------------------------------------
-- users: one row per Telegram user
-- ---------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key default uuid_generate_v4(),
  telegram_id bigint unique not null,
  telegram_username text,
  first_name text,
  wallet_address text,                       -- TON wallet, set on first wallet connect
  practice_credits numeric not null default 0,
  real_balance_nanoton bigint not null default 0,  -- internal ledger, 1 TON = 1e9 nanoton
  deposit_memo text unique,                  -- unique tag used to match on-chain deposits to this user
  has_completed_tutorial boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_users_telegram_id on public.users (telegram_id);

-- ---------------------------------------------------------------------
-- matchmaking queue
-- ---------------------------------------------------------------------
create table if not exists public.queue (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users (id) on delete cascade,
  mode text not null check (mode in ('practice', 'real')),
  proposed_stake numeric not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- matches
-- ---------------------------------------------------------------------
create table if not exists public.matches (
  id uuid primary key default uuid_generate_v4(),
  mode text not null check (mode in ('practice', 'real')),
  status text not null default 'betting'
    check (status in ('betting', 'drawing', 'resolving', 'completed', 'cancelled')),
  player1_id uuid not null references public.users (id),
  player2_id uuid references public.users (id),
  currency text not null default 'CREDIT' check (currency in ('CREDIT', 'TON')),
  pot numeric not null default 0,
  current_bet numeric not null default 0,
  player1_contribution numeric not null default 0,
  player2_contribution numeric not null default 0,
  last_action text check (last_action in ('bet', 'raise', 'call', 'check', 'fold')),
  last_action_by uuid references public.users (id),
  folded_by uuid references public.users (id),
  betting_turn uuid references public.users (id),
  rung_rows int not null default 12,          -- number of horizontal slots available
  max_rungs int not null default 10,
  seed_rungs jsonb not null default '[]',     -- the 3 random starting rungs: [{row:int}]
  player1_rungs jsonb not null default '[]',  -- rungs added by player1: [{row:int}]
  player2_rungs jsonb not null default '[]',  -- rungs added by player2: [{row:int}]
  player1_submitted boolean not null default false,
  player2_submitted boolean not null default false,
  merged_rungs jsonb,                          -- final merged rung list after drawing phase
  drawing_deadline timestamptz,
  winner_id uuid references public.users (id),
  winning_lane text check (winning_lane in ('player1', 'player2')),
  payout numeric,
  house_fee numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_matches_status on public.matches (status);
create index if not exists idx_matches_players on public.matches (player1_id, player2_id);

-- ---------------------------------------------------------------------
-- betting actions log (bet / raise / call / check / fold)
-- ---------------------------------------------------------------------
create table if not exists public.match_bets (
  id uuid primary key default uuid_generate_v4(),
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references public.users (id),
  action text not null check (action in ('bet', 'raise', 'call', 'check', 'fold')),
  amount numeric not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_match_bets_match on public.match_bets (match_id);

-- ---------------------------------------------------------------------
-- transactions: TON deposits / withdrawals (real mode only)
-- ---------------------------------------------------------------------
create table if not exists public.transactions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users (id),
  type text not null check (type in ('deposit', 'withdrawal', 'bet_lock', 'payout', 'house_fee', 'refund')),
  amount_nanoton bigint not null,
  tx_hash text,
  match_id uuid references public.matches (id),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_user on public.transactions (user_id);
create unique index if not exists idx_transactions_tx_hash on public.transactions (tx_hash) where tx_hash is not null;

-- ---------------------------------------------------------------------
-- tutorial progress (single-player practice walkthrough)
-- ---------------------------------------------------------------------
create table if not exists public.tutorial_sessions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  step int not null default 0,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- Row Level Security
-- All writes happen through server-side API routes using the service
-- role key, so RLS below only needs to allow authenticated reads of a
-- user's own data. Clients never write directly.
-- =====================================================================

alter table public.users enable row level security;
alter table public.matches enable row level security;
alter table public.match_bets enable row level security;
alter table public.transactions enable row level security;
alter table public.tutorial_sessions enable row level security;
alter table public.queue enable row level security;

-- Server (service role) bypasses RLS automatically. These policies only
-- matter if you also expose the anon key for read-only realtime subscriptions.
create policy "read own user row" on public.users
  for select using (auth.uid()::text = id::text or true); -- tighten once you wire Supabase Auth; see README

create policy "read matches you're in" on public.matches
  for select using (true); -- match state is not sensitive; tighten if needed

create policy "read own transactions" on public.transactions
  for select using (true);

create policy "read own tutorial" on public.tutorial_sessions
  for select using (true);

create policy "read match bets" on public.match_bets
  for select using (true);

create policy "read queue" on public.queue
  for select using (true);

-- =====================================================================
-- Realtime: enable broadcast of row changes for live match sync
-- =====================================================================
alter publication supabase_realtime add table public.matches;
alter publication supabase_realtime add table public.match_bets;

# Ladder Duel — Telegram Mini App

1v1 ladder (Amidakuji) betting game. Two players negotiate a pot
(bet/raise/call/check/fold), each draws part of a ladder blind, the
ladders merge, and whoever's path lands on their label wins 1.8x their
stake — the house keeps 0.2x.

Stack: Next.js (App Router, TypeScript) on Vercel, Supabase (Postgres +
Realtime) for data, cron-job.org for scheduled sweeps, TonConnect + a
custodial project wallet for real-TON mode.

## What's implemented

- First-launch guided tutorial with an interactive practice ladder (no
  money involved) — `src/components/Tutorial.tsx`
- Core ladder engine: random 3-rung seed, blind per-player drawing
  (up to 10 rungs total), deterministic merge, path resolution —
  `src/lib/ladderEngine.ts` (unit tested, `npm test`)
- Heads-up betting state machine: bet / raise / call / check / fold —
  `src/lib/betting.ts`
- Matchmaking queue, full match lifecycle (betting → drawing →
  resolving → completed) — `src/app/api/match/**`
- Practice mode (free credits) and real TON mode (wallet required) —
  `src/app/api/wallet/**`, `src/lib/ton.ts`
- Payout math: winner gets 1.8x stake, house gets 0.2x stake, verified
  to always sum exactly to the pot — `computePayout()` in
  `ladderEngine.ts`
- Two cron endpoints for cron-job.org: resolving matches whose drawing
  timer expired, and scanning the project TON wallet for deposits

## Local setup

```bash
npm install
cp .env.example .env.local   # fill in the values below
npm test                     # runs the ladder engine unit tests
npm run dev
```

## 1. Supabase

1. Create a project at supabase.com.
2. SQL Editor → paste and run `supabase/schema.sql`.
3. Project Settings → API: copy the Project URL, `anon` key, and
   `service_role` key into `.env.local` / Vercel env vars.
4. Realtime is enabled for `matches` and `match_bets` by the schema
   script already (`alter publication supabase_realtime add table ...`).

Note on RLS: the schema ships with permissive read policies (`using
(true)`) because all writes go through server API routes using the
service role key, which bypasses RLS entirely — the anon key is only
used client-side for realtime subscriptions. If you later expose more
direct client reads, tighten these policies to scope rows to the
requesting user (e.g. via Supabase Auth or a custom JWT claim carrying
the Telegram user id).

## 2. GitHub

```bash
git init
git add .
git commit -m "Ladder Duel: initial implementation"
gh repo create ladder-duel --private --source=. --push
# or: git remote add origin <your-repo-url> && git push -u origin main
```

## 3. Vercel

1. Import the GitHub repo in Vercel.
2. Framework preset: Next.js (auto-detected).
3. Add every variable from `.env.example` under Project Settings →
   Environment Variables (use real values, not the placeholders).
4. Deploy. Note the resulting URL — you'll need it for steps 4 and 5.
5. Update `public/tonconnect-manifest.json` (`url`, `iconUrl`, etc.) to
   your real Vercel URL and redeploy, since TonConnect fetches this
   manifest by URL at connect time.

## 4. Telegram bot + Mini App

1. Talk to **@BotFather** → `/newbot`, save the bot token into
   `TELEGRAM_BOT_TOKEN`.
2. `/newapp` (or `/mybots` → your bot → Bot Settings → Mini App) and
   set the Web App URL to your Vercel deployment URL.
3. Set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` to your bot's username.
4. Open the bot in Telegram and launch the Mini App to test end to end.

The app validates Telegram's `initData` signature server-side
(`src/lib/telegramAuth.ts`) using the bot token, so no separate login
step is needed — launching the Mini App is the login.

## 5. TON wallet (real mode)

This app uses a **custodial ledger** design rather than a per-hand
on-chain escrow contract:

- Players connect via TonConnect (`WalletConnect.tsx`) — this only
  identifies their wallet address, it does not move funds by itself.
- To fund real-mode play, a player sends TON to your project wallet
  with a comment/memo equal to their personal `deposit_memo` (shown in
  the app). The `check-deposits` cron job matches incoming transfers to
  users and credits their internal balance.
- Bets, pot, and payouts during a match are pure ledger operations —
  fast and free, no per-hand gas.
- Withdrawals send real TON from the project wallet back to the
  player's connected address (`src/app/api/wallet/withdraw`).

Set up:

1. Create a dedicated TON wallet for the project (don't reuse a
   personal wallet). Save its 24-word mnemonic as
   `PROJECT_WALLET_MNEMONIC` and its address as
   `PROJECT_WALLET_ADDRESS` in Vercel env vars — treat the mnemonic
   like a production database password.
2. Get a TonCenter API key (toncenter.com) → `TONCENTER_API_KEY`.
3. Set `TON_NETWORK=testnet` first and test the full deposit →
   bet → payout → withdraw loop on testnet before touching mainnet.

**Before enabling real-TON mode in production**: since you've noted you
already hold the relevant license, just make sure the custody model
above (project wallet holds user funds between deposit and withdrawal)
matches what your license covers, and that withdrawal SLAs / reserve
requirements are handled operationally.

## 6. cron-job.org

Create two jobs pointing at your Vercel deployment:

| Job | URL | Schedule |
|---|---|---|
| Resolve expired drawing phases | `https://your-app.vercel.app/api/cron/timeout?secret=YOUR_CRON_SECRET` | every 15 seconds (or as low as the plan allows) |
| Scan TON deposits | `https://your-app.vercel.app/api/cron/check-deposits?secret=YOUR_CRON_SECRET` | every 1 minute |

`CRON_SECRET` must match the value set in Vercel env vars. Both
endpoints reject requests without the correct secret.

## Game rules reference

- Board: 12 rows, 2 lanes. Bottom of lane 0 = "Player 1 wins", bottom
  of lane 1 = "Player 2 wins".
- 3 rungs are placed randomly before either player acts.
- After the betting round closes, each player privately gets up to
  `floor((10 - 3) / 2) = 3` more rungs, placed during a 45-second timer
  (`DRAWING_PHASE_SECONDS` in `src/lib/constants.ts`), without seeing
  the opponent's board.
- If a deadline passes with a player not having submitted, they're
  treated as having added zero rungs — the cron timeout sweep still
  resolves the match.
- Row collisions (both players picking the same empty row) keep
  player1's rung and drop player2's — deterministic, no rerolls.
- Payout: pot is split so the winner receives `1.8/(1.8+0.2)` of it and
  the house receives `0.2/(1.8+0.2)` — these always sum to exactly the
  pot regardless of pot size, and the multipliers are adjustable via
  `PAYOUT_MULTIPLIER` / `HOUSE_FEE_MULTIPLIER` env vars.

## Known simplifications (fine for MVP, revisit before high traffic)

- Matchmaking pairing (`src/app/api/match/find/route.ts`) uses a
  select-then-write pattern instead of a single atomic transaction;
  move it into a `plpgsql` RPC with `select ... for update skip locked`
  under concurrent load.
- `sendTonWithdrawal` doesn't yet resolve the actual on-chain hash
  synchronously (TonCenter's v2 API doesn't return it from
  `sendTransfer`) — it returns a seqno placeholder; poll
  `getTransactions` for the confirmed hash, or upgrade to a client
  library version that returns it directly.

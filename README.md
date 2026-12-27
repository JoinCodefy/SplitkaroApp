# SplitKaro

**SplitKaro** is a guest-first, offline-first Indian expense-sharing application built with **Expo (SDK 58)**, **React Native**, **Expo Router**, **TypeScript**, **Expo SQLite** (iOS/Android), **Dexie.js / IndexedDB** (Web), **Supabase** (Anonymous Auth, PostgreSQL, RLS, RPC, Realtime), and **Vercel** hosting.

---

## Key Features

- **Zero Forced Login / OTP**: First launch automatically creates and persists an anonymous guest session (`supabase.auth.signInAnonymously()`, with seamless local fallback when offline). Optional email account linking is available in Personal Settings.
- **Exact Integer Money Engine**: All amounts are stored and calculated in integer minor currency units (e.g., paise for `INR`) using `BigInt` Hamilton Largest-Remainder apportionment — zero floating-point rounding bugs.
- **5 Splitting Methods + Multi-Payer**:
  - Equal split, Unequal / Exact split, Percentage (`%` in basis points), Shares (`1x`, `2x`, etc.), and Exclude selected members.
  - Supports single or multiple payers with exact sum enforcement on both client and PostgreSQL RPC.
- **Minimum Practical Settlement Engine**: Eliminates exact opposing pairs first, then minimizes transfers without ever modifying original expense records. Partial settlements are fully supported.
- **Offline-First Storage & Real-Time Sync**:
  - **Mobile (iOS/Android)**: `expo-sqlite` with ordered versioned migrations (`schema_migrations`).
  - **Web**: IndexedDB via `Dexie.js` with versioned schema stores.
  - **Outbox Queue + Sync Engine**: Every local write commits atomically with an audit log and `sync_outbox` entry, automatically syncing on reconnect (`NetInfo`), app foreground (`AppState`), and opportunistic background tasks (`expo-background-task`).
  - **Realtime Reconciliation**: Supabase Realtime changes trigger authoritative RPC delta pulls (`pull_group_delta_rpc`) — raw realtime payloads are never trusted blindly.
  - **Conflict & Tombstone Resolution**: Optimistic concurrency via `revision` numbers, mutation idempotency (`processed_client_mutations`), soft-delete tombstones, and deterministic server-authoritative reconciliation with user-visible conflict notices.
- **Secure Group Invitations**: Raw invite tokens are never stored in PostgreSQL (`token_hash` SHA-256 only). Joining goes through rate-limited `join_group_by_invite_rpc`; direct `INSERT` into `group_members` is blocked by RLS. Includes QR code generation, camera QR scanning, WhatsApp share, link rotation, and revocation.
- **Backup & Restore**: Versioned JSON export with SHA-256 integrity checksum, Zod validation, duplicate detection, and non-destructive restore confirmation.
- **Bilingual UI + Dark Mode**: Instant English & हिन्दी (Hindi) switching and Light / Dark / System theme support.

---

## Project Architecture

```text
src/
├── app/                         # Expo Router screens (14 main flows + layouts)
│   ├── (tabs)/
│   │   ├── index.tsx            # 1. Home dashboard
│   │   ├── activity.tsx         # 10a. Global activity history
│   │   └── settings.tsx         # 12. Personal settings & guest recovery info
│   ├── group/
│   │   ├── create.tsx           # 2. Create group
│   │   └── [id]/
│   │       ├── index.tsx        # 3. Group details
│   │       ├── members.tsx      # 4. Add/manage members
│   │       ├── invite.tsx       # 14. Invite & QR screen
│   │       ├── settle.tsx       # 9. Settlement screen
│   │       ├── activity.tsx     # 10b. Group activity history
│   │       ├── settings.tsx     # 11. Group settings & report export
│   │       └── expense/
│   │           ├── add.tsx      # 6. Add expense
│   │           └── [expenseId]/
│   │               ├── index.tsx # 7. Expense details & audit trail
│   │               └── edit.tsx  # 8. Edit expense
│   ├── join.tsx                 # 5. Join group (deep link + QR scanner)
│   └── backup.tsx               # 13. Backup & restore
├── components/                  # Reusable fintech UI primitives, ExpenseForm, SyncStatusPill
├── db/                          # Unified LocalRepository + SQLite & Dexie adapters
├── domain/                      # Types, integer money math, splitting, settlement, Zod schemas
├── i18n/                        # English & Hindi dictionaries
├── services/                    # Supabase client, anonymous guest auth, backup, invite links
├── sync/                        # SyncEngine, RemoteSyncGateway, conflict resolver, background sync
└── theme/                       # Emerald green fintech light/dark palettes
supabase/
├── config.toml                  # Local Supabase CLI config (Anonymous sign-in enabled)
└── migrations/
    ├── 202612270001_initial_schema.sql
    ├── 202612270002_rls_and_realtime.sql
    └── 202612270003_rpc_functions.sql
api/                             # Optional Vercel serverless endpoints (health & OG invite landing)
tests/                           # Vitest unit, storage, multi-user sync, security & backup suites
```

---

## Local Setup & Supabase Configuration

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Supabase

1. Create a Supabase project (or start local Supabase with Docker via `supabase start`).
2. Enable **Anonymous Sign-Ins** in Supabase Dashboard:
   **Authentication -> Providers -> Anonymous Sign-Ins -> Enable**.
3. Apply SQL migrations in `supabase/migrations/` in order:
   ```bash
   supabase db push
   # Or run the three SQL files in Supabase SQL Editor:
   # 1. supabase/migrations/202612270001_initial_schema.sql
   # 2. supabase/migrations/202612270002_rls_and_realtime.sql
   # 3. supabase/migrations/202612270003_rpc_functions.sql
   ```
4. Copy `.env.example` to `.env.local` and set your public project keys (never put `SUPABASE_SERVICE_ROLE_KEY` in `EXPO_PUBLIC_*`):
   ```bash
   cp .env.example .env.local
   ```
   Set:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `EXPO_PUBLIC_APP_URL` (e.g. `https://your-splitkaro-domain.vercel.app`)

> Note: Even without Supabase configured, SplitKaro runs completely in offline local-first mode using SQLite on mobile and IndexedDB on web.

---

## Running the Application

```bash
# Start Expo dev server (choose Android, iOS, or Web)
npm start

# Run directly on platforms
npm run web
npm run android
npm run ios

# Build static production web bundle (outputs to dist/)
npm run build:web
```

---

## Running Checks & Tests

```bash
# TypeScript strict check
npm run typecheck

# ESLint / Expo lint
npm run lint

# Automated unit, IndexedDB, SQLite, multi-user sync & security tests
npm test
```

If `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are set in your environment, `tests/supabase-live.integration.test.ts` will also execute live anonymous auth, RPC, and cross-group RLS isolation checks against Supabase (otherwise it skips cleanly).

---

## Anonymous Account Recovery Limitations

- SplitKaro creates an anonymous Supabase identity on first launch with **no phone number or password**.
- Clearing browser storage (IndexedDB/localStorage) on web or uninstalling the app on mobile without linking an email or exporting a JSON backup permanently loses access to that anonymous identity's private key/session.
- Users are clearly informed in **Personal Settings** and encouraged to export JSON backups via **Backup & Restore** or optionally link an email address.

---

## Vercel Deployment

`vercel.json` is preconfigured for Expo single-page web export + SPA route fallback (`/join`, `/group/...`) + optional serverless routes (`/api/health`, `/api/invite-landing`).

1. Import the repository in Vercel.
2. Set Environment Variables in Vercel Project Settings:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `EXPO_PUBLIC_APP_URL` (your production URL, e.g. `https://splitkaro.vercel.app`)
   - `EXPO_PUBLIC_APP_SCHEME` (`splitkaro`)
3. Deploy:
   ```bash
   npx vercel --prod
   ```
4. Add your production URL (`https://your-domain.vercel.app/**`) to Supabase **Authentication -> URL Configuration -> Redirect URLs**.

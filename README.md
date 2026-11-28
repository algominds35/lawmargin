# LawMargin

B2B SaaS for US law firms: calculate **attorney compensation credits** from **Clio Manage** financial data (read-only).

Phase 1 vertical slice: **Connect Clio → sync → one collected-fees policy → calculate → review report**.

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js App Router (`apps/web`), TypeScript, Tailwind, shadcn-style UI |
| Data | Supabase Auth + Postgres + RLS |
| Packages | `@lawmargin/clio`, `@lawmargin/sync`, `@lawmargin/compensation`, `@lawmargin/db` |
| Hosting | Vercel (recommended) |

Monorepo layout:

```
apps/web                 # Next.js UI + API routes
packages/clio            # OAuth, HTTP client, pagination, rate limit, token crypto
packages/sync            # Importers → normalized tables
packages/compensation    # Pure engine + Phase 1 policy schema
packages/db              # Shared DB types
supabase/migrations      # Multi-tenant schema + RLS
```

## Prerequisites

- Node 20+
- pnpm 9+
- A Supabase project
- A Clio Manage developer app (US `app.clio.com`) with **read-only** scopes for Matters, Users, Billing, Accounting/Allocations

## Secrets / environment

Copy `.env.example` to `apps/web/.env.local`:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (browser + SSR) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only: OAuth token vault + sync upserts |
| `NEXT_PUBLIC_APP_URL` | App origin (e.g. `http://localhost:3000`) |
| `CLIO_CLIENT_ID` | Clio OAuth client id |
| `CLIO_CLIENT_SECRET` | Clio OAuth client secret |
| `CLIO_REDIRECT_URI` | Must match Clio app: `{APP_URL}/api/clio/callback` |
| `CLIO_TOKEN_ENCRYPTION_KEY` | 32+ char secret for AES-GCM token storage |
| `CLIO_SCOPES` | Optional override; default includes read scopes |

In the Clio developer portal, set the deauthorization callback to `{APP_URL}/api/clio/deauthorize` if available.

## Database setup

1. Create a Supabase project.
2. Apply `supabase/migrations/20241128000001_phase1_schema.sql` (SQL editor or `supabase db push`).
3. Enable Email magic-link Auth (and optionally Google).

RLS is enabled on all tenant tables. Helpers: `current_org_ids()`, `is_org_member()`, `has_org_role()`. Credential blobs live in `clio_credential_refs.secret_ref` (encrypted); prefer service-role access from API routes.

## Develop

```bash
pnpm install
pnpm --filter @lawmargin/web dev
```

```bash
pnpm test
pnpm --filter @lawmargin/web build
```

## Phase 1 product path

1. Sign in → create organization
2. **Clio** → Connect (OAuth) / Disconnect
3. **Sync** → users → matters → bills → line_items → allocations
4. **Policy** → `% of collected legal fees` to originating attorney; `partial_payment.mode = flag_unless_resolved`
5. **Reports** → draft calculation; review flags for mixed partial payments (credit withheld)

## Critical rule

**Never invent fee vs cost splits** on partial payments. Default mode flags for review and sets credit to `0` until resolved.

## Tests

- `@lawmargin/compensation` — fixture engine tests (fees-only paid bill; mixed partial → flag; void/interest excluded; manual resolution)
- `@lawmargin/clio` — authorize URL + token encrypt round-trip
- `@lawmargin/sync` — mappers (no invented bill expense subtotal)

## Non-goals (V1)

No Clio writebacks, no trust/IOLTA product, no payroll payouts, no silent pro-rata on partial pays.

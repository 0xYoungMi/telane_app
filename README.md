# Payrun WebApp

Frontend for Payrun, built with Next.js 16 + React 19 + TypeScript.

## Prerequisites

- Node.js 20+
- pnpm 9+ (recommended)

## Quick Start

1. Install dependencies

```bash
pnpm install
```

2. Create local env file

```bash
cp .env.example .env.local
```

3. Fill required env values in `.env.local`:

- `NEXT_PUBLIC_API_BASE_URL`
- `NEXT_PUBLIC_AUTH_SITE_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_API_KEY`

4. Start dev server

```bash
pnpm dev
```

Open `http://localhost:3000`.

## Environment Variables

Reference template: `.env.example`

### Runtime

- `NEXT_PUBLIC_API_BASE_URL`: backend API base URL
- `NEXT_PUBLIC_AUTH_SITE_URL`: frontend public URL used by auth redirects
- `NEXT_PUBLIC_SUPABASE_URL`: Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_API_KEY`: Supabase publishable key
- `NEXT_PUBLIC_TEMPO_EXPLORER_BASE_URL`: explorer base for tx links
- `NEXT_PUBLIC_TEMPO_CHAIN_IDS`: comma-separated supported chain IDs

### E2E (optional)

- `PLAYWRIGHT_BASE_URL`
- `E2E_SUPABASE_URL`
- `E2E_SUPABASE_PUBLISHABLE_API_KEY`
- `E2E_SUPABASE_STORAGE_KEY`
- `E2E_ACCESS_TOKEN`
- `E2E_REFRESH_TOKEN`
- `E2E_RUN_ID`

## Scripts

- `pnpm dev`: start local development server
- `pnpm build`: production build
- `pnpm start`: run production server (after `pnpm build`)
- `pnpm lint`: run ESLint
- `pnpm test:e2e`: run Playwright tests
- `pnpm test:e2e:ui`: run Playwright in UI mode
- `pnpm test:e2e:headed`: run Playwright in headed browser mode

## Auth Redirect Setup (Supabase)

For email confirmation / password reset to return to this app:

- Set `NEXT_PUBLIC_AUTH_SITE_URL` in env.
- In Supabase Auth settings, allow redirect URLs including:
  - `http://localhost:3000/auth/confirmed`
  - `http://localhost:3000/auth/reset-password`
  - Production equivalents on your deployed domain.

## CI / Release Baseline

Suggested minimal CI steps:

1. `pnpm install --frozen-lockfile`
2. `pnpm lint`
3. `pnpm build`

Provide env vars in CI using repository/hosting secrets (do not commit real `.env` files).

## Deployment (Vercel)

- Framework preset: Next.js
- Build command: `pnpm build`
- Install command: `pnpm install --frozen-lockfile`
- Start command: `pnpm start` (used for self-hosting; Vercel uses Next output directly)
- Configure all `NEXT_PUBLIC_*` env vars in Vercel project settings.

## Notes

- `.env*` files are gitignored by default.
- `.env.example` is committed as the reproducible env contract for contributors and CI.

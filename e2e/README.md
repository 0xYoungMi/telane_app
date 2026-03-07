# E2E Tests (Playwright)

## 1) Install

```bash
pnpm add -D @playwright/test
pnpm exec playwright install
```

## 2) Required env

- `PLAYWRIGHT_BASE_URL` (default: `http://localhost:3000`)
- `E2E_ACCESS_TOKEN` (optional)
- `E2E_REFRESH_TOKEN` (optional)
- `E2E_RUN_ID` (required for `run-detail.spec.ts`)

## 3) Run

```bash
pnpm test:e2e
pnpm test:e2e:headed
pnpm test:e2e:ui
```

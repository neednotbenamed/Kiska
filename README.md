# Kiska

Real-time group expense splitting and settlement web application.

## Architecture

- **`src/`** — React + Vite + TypeScript SPA with Tailwind CSS v4, shadcn/ui, GSAP, and React Router.
- **`shared/`** — Pure, deterministic math and settlement logic shared between client and backend.
- **`convex/`** — Convex reactive database, queries, mutations, and real-time sync.

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript (`strict`, `noUncheckedIndexedAccess`), Tailwind CSS v4, shadcn/ui, Lucide Icons, GSAP
- **Backend**: Convex
- **Testing**: Vitest
- **Infra**: Vercel SPA rewrites, Cloudflare Quick Tunnels (`*.trycloudflare.com`), GitHub Actions CI

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` (populated automatically by `npx convex dev`):
   ```bash
   cp .env.example .env.local
   ```
3. Start the Convex dev server and Vite dev server:
   ```bash
   npx convex dev
   npm run dev
   ```
4. For Cloudflare Quick Tunnel testing:
   ```bash
   npm run dev:tunnel
   ```

## Scripts

- `npm run typecheck` — TypeScript type checking (`tsc -b --noEmit`)
- `npm run test` — Vitest unit and integration tests (`vitest run`)
- `npm run build` — Production build (`tsc -b && vite build`)
- `npm run lint` — Oxlint static analysis

## Schema

Planned for Phase 1.

## Settlement Formulas & Edge Cases

Planned for Phase 2.

## Demo

Demo video link will be added upon completion.

# Kiska

Kiska is a real-time group expense splitting and settlement web application.

## Architecture Overview

- **Frontend (`src/`)**: React + Vite + TypeScript SPA with Tailwind CSS v4, shadcn/ui, GSAP animations, and React Router.
- **Shared Domain (`shared/`)**: Pure, deterministic math and settlement logic shared between client and backend.
- **Backend (`convex/`)**: Convex reactive database, queries, mutations, and real-time sync.

## Tech Stack

- **UI**: React 19, Vite, TypeScript (`strict`, `noUncheckedIndexedAccess`), Tailwind CSS v4, shadcn/ui, Lucide Icons, GSAP
- **Backend**: Convex
- **Testing**: Vitest
- **Deployment & Tunnels**: Vercel SPA rewrites, Cloudflare Quick Tunnels (`*.trycloudflare.com`), GitHub Actions CI

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and set `VITE_CONVEX_URL` (populated automatically by `npx convex dev`):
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

## Verification

- `npm run typecheck` — TypeScript type checking
- `npm run test` — Vitest unit and integration tests
- `npm run build` — Production build

## Schema

_To be documented in Phase 1._

## Settlement Formulas & Edge Cases

_To be documented in Phase 2._

## Demo

_Demo video link will be added upon completion._

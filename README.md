# Levotrade · Ocean Gate — Clearance Agent prototype

Clickable prototype of the Clearance Agent workspace, built on the **Levotrade Design System** React reference implementation. Runs on dummy data only.

- **Sign in:** `ahmad@oceangate.pk` / `demo1234` (Ahmad Mukhtar · Admin)
- **Data:** seeded in-memory store saved to `localStorage` per browser. User menu → **Reset demo data** restores the seed.

## Stack
React 18 + Vite + TypeScript + React Router. No backend.

The design system lives in `public/ds/` (`bundle.js`, `bundle.css` from the DS artifact; `tokens.css` generated from `design-system/tokens.json` with `npm run tokens`). `src/main.tsx` exposes this app's React on `window` and loads the bundle; components are used as `L.Button`, `L.DataTableCard` … (`src/ds.ts`). Prop types: `design-system/index.d.ts`.

## Structure
- `src/app` — shell (sidebar, top bar, notifications, user menu) and the side-menu config
- `src/engine` — shared list / form / detail / activity / modal pages, form validation, status toggles
- `src/store` — types, seed data, store with persistence and session
- `src/modules` — Carrier Management, Commodities, Container Pickup Locations, Shipping Line & Vessel, Shippers, Users, Roles
- `src/pages` — login, password setup (user side), home, placeholders

## Scripts
`npm run dev` · `npm run build` · `npm run tokens`

Deployed on Netlify from `main` (build `npm run build`, publish `dist`, SPA redirect in `netlify.toml`).

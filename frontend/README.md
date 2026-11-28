# Detecto Frontend

React 18 + TypeScript single-page app built with Vite (not Next.js). Tailwind CSS + shadcn/ui, React Router v6, TanStack Query. It talks only to the gateway, through `src/lib/api.ts`.

**Phase 0 status:** app shell, routes (Home, About, Privacy, NotFound; Scan/Report/History are labelled "In development"), and a live status indicator driven by the gateway's real `/health` endpoint.

## Run (dev)

```bash
cp .env.example .env   # Windows: copy .env.example .env
npm install
npm run dev            # http://localhost:5173
```

## Checks

```bash
npm run lint && npm run format:check && npm run typecheck && npm test && npm run build
```

Add shadcn components later with `npx shadcn@latest add <component>` (config in `components.json`).

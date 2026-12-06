# Ink Tasks

A lightweight stylus-first assignment extension for Microsoft Teams classrooms.

## M0.1 — foundation

React + TypeScript frontend, framework-independent domain model, asynchronous classroom adapter contract, local synthetic classroom implementation and lifecycle tests. No live Microsoft 365 connection, student accounts, canvas UI or external storage yet.

## Run locally

Install Node.js 22.16+ and npm. From the repository root:

```sh
npm install
npm test
npm run typecheck
npm run dev
```

Open the URL printed by Vite. The foundation screen runs a synthetic publish → answer → submit → mark → return exercise. It is not a classroom-ready application. `npm run build` produces a static site in `dist/`; `npm run preview` previews it.

Never enter real student data in this development build. The demo adapter is in-memory, intentionally not a security boundary.

## Documentation

- [Technical specification](docs/architecture.md)
- [Roadmap and acceptance gates](docs/roadmap.md)
- [Microsoft 365 integration plan](docs/teams-integration.md)

No backend, SQL database, AI or PDF export is required for M0.1. Production hosting and authentication remain subject to school IT approval.

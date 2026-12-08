# Status

What actually works today, and what does not exist yet. This file is kept honest: if a feature is listed in the README but is not here as done, it is not done.

**Current phase:** Phase 0 (scaffold and hygiene) complete. Phase 1 not started.

## Works

- Monorepo: pnpm workspaces + Turborepo with `apps/web` and six `@habai/*` packages.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e` pass locally.
- CI workflow (lint, format check, typecheck, unit, build, Playwright e2e).
- Husky pre-commit hook with lint-staged. Changesets initialised.
- OSS docs: LICENSE (Apache-2.0), README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue and PR templates, label list.

## Not built yet

| Area                       | State                                                                           |
| -------------------------- | ------------------------------------------------------------------------------- |
| `@habai/schema`            | Empty scaffold (exports only its package name). No HabPlan schema yet. Phase 1. |
| `@habai/engine`            | Empty scaffold. three.js is not installed yet. Phase 1.                         |
| `@habai/plan-tools`        | Empty scaffold. Phase 1–2.                                                      |
| `@habai/ai`                | Empty scaffold. No providers or prompts. Phase 2.                               |
| `@habai/catalog`           | Empty scaffold. No assets. Phase 3–4.                                           |
| `@habai/eval`              | Empty scaffold. Phase 2.                                                        |
| `samples/`                 | Does not exist yet. Phase 1 adds three hand-authored plans.                     |
| Web app                    | Static placeholder page only. No upload, viewer or editor.                      |
| shadcn/ui                  | Not initialised (ADR-007). Phase 1.                                             |
| Dockerfile / Vercel config | Not present (ADR-007). Phase 2.                                                 |
| Repository labels          | Defined in `.github/labels.yml` but not yet created on GitHub.                  |
| Screenshot tests           | Smoke e2e only. Baselines arrive with the viewer in Phase 1.                    |

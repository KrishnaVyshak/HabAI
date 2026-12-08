# Architecture Decision Records

Short ADRs. Each records the context, the decision and its consequences. Newest last.

## ADR-001: Licence is Apache-2.0

- **Context:** PLAN.md asks for Apache-2.0 and says the choice should be easy to revisit.
- **Decision:** Apache-2.0 for all code. Assets must be CC0 or compatible, with a manifest entry each.
- **Consequences:** Apache-2.0 includes an explicit patent grant and is compatible with MIT, BSD and CC0 dependencies. Switching later is easy while the maintainers own all contributions. Once outside contributions arrive, it needs their agreement.

## ADR-002: pnpm workspaces + Turborepo, Node 22 LTS

- **Context:** One web app plus six internal packages.
- **Decision:** pnpm 12.26 (pinned via `packageManager` and corepack), Turborepo 2.11 for task orchestration and caching, Node `>=22.12` (Vitest 5 and ESLint 10 floor), `.nvmrc` = 22.
- **Consequences:** pnpm 12 enforces a minimum release age on new package versions. We keep that supply-chain gate on and pin slightly older versions instead of adding exclusions. `peerDependencyRules.allowedVersions.eslint = "10"` silences peer warnings from eslint-config-next's plugins, which Next.js documents as ESLint 10 compatible.

## ADR-003: TypeScript pinned to 6.0.x (not 7)

- **Context:** TypeScript 7.0 (native compiler) is the npm `latest`. `typescript-eslint@8.x` and `eslint-config-next@16.5` declare the peer range `typescript >=4.8.4 <6.1.0`. Next.js documents a side-by-side alias setup (TS 7 as `tsc`, TS 6 for linting).
- **Decision:** Use `typescript@6.0.3` everywhere. Do not run two compilers yet.
- **Consequences:** Typechecking is slower than TS 7 would be, but the toolchain is simple and consistent. Revisit when typescript-eslint supports TS 7 natively.

## ADR-004: Internal packages export TypeScript source (no build step)

- **Context:** The packages are consumed only by `apps/web` and by Vitest for now. Turbopack transpiles workspace packages automatically (Next docs: `transpilePackages`).
- **Decision:** Each `@habai/*` package sets `"exports": { ".": "./src/index.ts" }` and is `private`. `typecheck` and `lint` run per package. There is no `build` script in packages.
- **Consequences:** Edits are instant, with no stale `dist`. If a package is later published to npm (likely `@habai/engine` and `@habai/schema`), it will add a bundler build (tsdown or tsup) and conditional exports at that point.

## ADR-005: Test layout: Vitest projects + Playwright in the app

- **Context:** Unit tests live beside the code in each package. E2E needs a real browser.
- **Decision:** The root `vitest.config.ts` uses `test.projects: ["packages/*"]`, so `pnpm test` runs every package in one process. Playwright lives in `apps/web` (`e2e/`) and runs against `next start` on port 3100. It runs as a separate CI job and is not part of `pnpm test`.
- **Consequences:** Unit runs are fast and run in one place. E2E needs a prior `pnpm build`.

## ADR-006: ESLint flat configs: root for packages, eslint-config-next for the app

- **Context:** ESLint 10 resolves the nearest `eslint.config.*` per file.
- **Decision:** The root config (`@eslint/js` + `typescript-eslint` recommended + `eslint-config-prettier`) covers packages and root files. It bans `any` and enforces type-only imports. `apps/web/eslint.config.mjs` uses `eslint-config-next` (core-web-vitals + typescript) + prettier. Prettier owns formatting.
- **Consequences:** lint-staged runs `eslint --fix` from the root and each file still gets its nearest config.

## ADR-007: Deferred from Phase 0

- **Decision:** shadcn/ui is initialised in Phase 1, together with the first real UI (the viewer), so that it is not added unused. The Dockerfile and Vercel config arrive once there is a server surface (Phase 2 route handlers). Both are tracked in `docs/STATUS.md`.

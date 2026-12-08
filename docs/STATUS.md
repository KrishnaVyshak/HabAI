# Status

What actually works today, and what does not exist yet. This file is kept honest: if a feature is listed in the README but is not here as done, it is not done.

**Current phase:** Phase 2 (AI extraction + review) in progress. Done: steps 1–2 (provider adapters, prompts). Next: step 3 (plan-tools cleanup), pending plan review.

## Works

- Monorepo: pnpm workspaces + Turborepo with `apps/web`, six `@habai/*` packages and `@habai/samples`.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e` pass locally.
- CI workflow (lint, format check, typecheck, unit, build, Playwright e2e). Husky + lint-staged, Changesets.
- OSS docs: LICENSE (Apache-2.0), README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue and PR templates, label list.
- **`@habai/schema`:** HabPlan v1 Zod schema with defaults, a migration hook (`migrate`, no migrations yet), `parseHabPlan`, and a draft 2020-12 JSON Schema (`habPlanJsonSchema()`, checked in as `packages/schema/habplan.schema.json`). Validators: zero-length walls, collinear overlaps, loose wall ends (with location and nearest-wall distance), opening fit, opening overlap, opening taller than wall, unknown wall ids, duplicate ids, label-to-room-type mapping, and sanity warnings for wall thickness, door width and ceiling height.
- **`@habai/plan-tools`:** planar wall graph (T and X junctions, endpoint merging), mitered wall footprints that tile every junction with no gap or overlap (L, T, X, mixed thickness), face-finding room derivation with clear floor outlines, holes for free-standing wall loops, label matching by containment, and derivation warnings.
- **`@habai/engine`:** pure `buildHouse(plan)` producing per-material buffers: mitered walls cut at openings without CSG, door and window casings and sills, glazing, hinged door leaves posed by `swing`, French doors and sliding doors as framed glazed panels, archways, room floors (finish by room type), ceilings, and a slab from the outside face. `HabEngine` renders it with three.js r187: orbit camera with damping, zoom to cursor and iso/top/front/side presets, a directional sun with a shadow camera fitted to the house, hemisphere sky light, AgX tone mapping, on-demand rendering and full disposal.
- **Samples:** hand-authored 1BHK (7 × 8 m), 2BHK (10 × 10 m) and L-shaped 3BHK (15 × 15 m) in `samples/`, each validating with no issues.
- **Pass schemas (`@habai/schema` `extraction.ts`):** strict per-pass output schemas for Pass A (global read), Pass B (geometry) and Pass C (critique as a restricted JSON Patch), plus `RawPlan`, all in normalized image units (ADR-013). `passJsonSchema(pass)` exports each as JSON Schema.
- **`@habai/ai` adapters:** `VisionProvider` with Anthropic, OpenAI, Google Gemini and OpenAI-compatible adapters on the official SDKs, each using its structured-output mode and streaming JSON text, with errors normalized to `ProviderError` (ADR-014). `toProviderSchema` produces the strict subset all three APIs accept. `parsePartialJson` reads streaming JSON prefixes without ever yielding half-written values. Tested against each provider's SSE wire format with a stubbed `fetch`; **not yet run against a live API**.
- **Prompts:** versioned `pass-a`, `pass-b`, `pass-c` Markdown prompts, embedded by a generator with a freshness test (ADR-015). Not yet scored.
- **Web app:** `/samples/[id]` viewer (prerendered per sample, engine lazy-loaded, room list with net areas). The home page links the samples.
- **Tests:** 78 unit tests, including golden geometry per sample (no validation issues, one floor per room, exact slab tiling, watertight outward solids, exact wall volume after openings, floor and ceiling areas, determinism, snapshot of bounds, counts and areas). Playwright checks each sample renders without console errors and saves review screenshots.

## Not built yet

| Area                             | State                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JSON Patch edits, undo/redo      | Not built. Phase 2 (2D editor and critique loop).                                                                                                                               |
| Schema fields the engine ignores | `Wall.bulge` (arcs: walls are built straight), `Wall.material` and `Room.floorMaterial` (Phase 1 uses flat colours per slot), `stairs` and `fixtures` (not rendered).           |
| Engine API beyond `load`         | `applyPatch`, `animateConstruction`, `setTime` (solar position), `setQuality`, `setMode`, picking, `exportGLB` and `renderStill` do not exist yet. `setSun` takes plain angles. |
| Engine realism                   | No PBR textures, sky model, IBL, window portals, interior lights, AO or post-processing (Phase 3). No skirting, thresholds or wall caps.                                        |
| Engine performance               | No Web Worker build, no incremental rebuild, no quality tiers.                                                                                                                  |
| Leak test                        | Disposal is implemented but no automated test reloads plans and checks `renderer.info` yet.                                                                                     |
| Screenshot baselines             | Playwright saves review screenshots only. Pixel baselines (`toHaveScreenshot`) need Linux baselines generated for CI.                                                           |
| Unknown sample id                | Shows the not-found page, but with HTTP 200: the route streams before `notFound()` runs (partial prerendering).                                                                 |
| `@habai/ai` pipeline             | Adapters and prompts exist. No orchestrator, retries, repair prompt, cassettes or route handlers yet (Phase 2 steps 4–8).                                                       |
| `@habai/eval`                    | Empty scaffold. Phase 2 step 9.                                                                                                                                                 |
| `@habai/catalog`                 | Empty scaffold. Phase 3–4.                                                                                                                                                      |
| shadcn/ui                        | Not initialised (ADR-012). Phase 2.                                                                                                                                             |
| Dockerfile / Vercel config       | Not present (ADR-007). Phase 2.                                                                                                                                                 |
| Repository labels                | Defined in `.github/labels.yml` but not yet created on GitHub.                                                                                                                  |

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

## ADR-008: `Room.at` locates a room without a polygon

- **Context:** PLAN.md §6.2 derives room polygons from the wall graph and matches them to AI room labels by containment, but the sketched `Room` shape has no point to test containment with.
- **Decision:** `Room` gains an optional `at: [x, y]` (the label position on the plan). A room with `polygon` uses it as given; otherwise it claims the smallest derived face containing `at`. Unclaimed faces become unlabelled rooms of type `other`, with a warning.
- **Consequences:** Pass A of the extraction pipeline must output label positions, which it already plans to ("rough centres"). Hand-authored samples use `at`, so face-finding is exercised by every sample.

## ADR-009: Wall junction and opening geometry

- **Context:** Walls must join cleanly at L, T and X junctions of mixed thickness, and openings must be cut without CSG (PLAN.md §7.1).
- **Decision:** `plan-tools` builds a planar graph of centrelines, split at T and X junctions. At each node the incident edges are sorted by angle and each neighbouring pair shares the intersection of their facing offset lines (miter limit 4 × thickness, else square ends). Where one wall passes through a node it is the _continuous_ wall (thickest, then smallest id) and the others stop flush on its faces; where every wall ends at a node, each wall end also includes the node centre, so the walls tile the junction exactly. The engine slices each footprint along the wall axis at every opening into full-height, below-sill and above-head pieces. All pieces of one wall segment form one closed solid: side bands that lie flush against a neighbouring piece are not emitted, and side faces split at every sill and head height of that wall.
- **Consequences:** Tests can assert exact invariants: wall footprints plus room floors tile the slab outline, and wall volume equals footprint area × height minus the openings. Skipping hidden bands removed visible shadow-map acne lines at every opening edge. Arc walls (`bulge`) are not supported yet.

## ADR-010: Pure geometry step, thin three.js runtime

- **Context:** Geometry must be testable in CI without WebGL, and deterministic.
- **Decision:** `buildHouse(plan)` returns plain arrays (positions, normals, world-metre UVs, indices, solid ranges) merged per material slot. `HabEngine` only converts them to `BufferGeometry` and handles the scene, lights, camera and disposal. Triangulation uses three's `ShapeUtils.triangulateShape` (earcut inside) rather than a separate `earcut` dependency.
- **Consequences:** Golden tests run in Node. The pure step can later move to a Web Worker unchanged. three r187 removed `PCFSoftShadowMap`, so the engine uses `PCFShadowMap`.

## ADR-011: Samples are a workspace package

- **Context:** The viewer, the golden tests and (in Phase 2) the eval harness all need the sample plans.
- **Decision:** `samples/` is the `@habai/samples` workspace package: one folder per plan with `plan.habplan.json`, and an `index.ts` that lists them and exposes `loadSample(id)`, which validates and throws on bad data. The JSON stays language-neutral.
- **Consequences:** Next.js bundles the JSON at build time, and the sample pages are prerendered. Phase 2 adds plan images and recorded LLM cassettes in the same folders.

## ADR-012: shadcn/ui deferred to Phase 2

- **Context:** ADR-007 planned to initialise shadcn/ui with the Phase 1 viewer.
- **Decision:** The viewer needs only a few buttons and a list, so it uses plain Tailwind. shadcn/ui is initialised in Phase 2 with the 2D editor and inspector, which need real components (dialogs, sliders, tabs).
- **Consequences:** No unused dependencies in Phase 1. Viewer controls are restyled when shadcn arrives.

## ADR-013: Models return per-pass JSON in normalized image units

- **Context:** PLAN.md §2 forbids model-generated geometry beyond `HabPlan` or patches, and §6.2 has models work in normalized coordinates while `plan-tools` calibrates the scale. A model cannot know metres before calibration.
- **Decision:** `@habai/schema` defines one strict schema per pass (`PassAResult`, `PassBResult`, `PassCResult`) plus `RawPlan` (Pass A rooms + Pass B geometry), all in units of 0–1000 on the image's longest side. Pass C returns a restricted JSON Patch (`add`, `remove`, `replace`) on the `RawPlan`, not on the `HabPlan`. `plan-tools` converts a `RawPlan` into a `HabPlan` deterministically. Every object property is required and optional values are `null`; points are 2-item arrays, not tuples.
- **Consequences:** One JSON Schema per pass works in OpenAI strict mode, Anthropic structured outputs and Gemini `responseJsonSchema`. Range limits are stripped from the provider copy (and kept as description text) and enforced by Zod afterwards. The critique loop re-runs cleanup after each patch, so the model never touches calibrated geometry.

## ADR-014: Official SDK per provider, retries owned by the pipeline

- **Context:** Four providers (PLAN.md §6.1), each with its own structured-output API and error types.
- **Decision:** Adapters use `@anthropic-ai/sdk` (Messages API, `output_config.format`, adaptive thinking at effort `high`, server-side refusal fallback where the model supports it), `openai` (Chat Completions with a strict `json_schema` response format, which also serves OpenAI-compatible servers through `baseURL`) and `@google/genai` (`responseJsonSchema`). All three are Apache-2.0. Each adapter streams JSON text and maps errors to one `ProviderError` (`auth`, `rate-limit`, `server`, `bad-request`, `refusal`, `truncated`, `aborted`, `network`). SDK retries are off (`maxRetries: 0`); the pipeline retries retryable errors with exponential backoff.
- **Consequences:** Backoff and cancellation behave the same on every provider, and cassette replay needs no SDK. Chat Completions rather than the OpenAI Responses API keeps one code path for OpenAI and compatible servers. `protobufjs` (pulled in by `@google/genai`) is denied its install script; it is not needed at runtime.

## ADR-015: Prompts are Markdown, embedded by a generator

- **Context:** Prompts must live in `packages/ai/prompts/*.md` and be versioned (PLAN.md §6.1), but Node, Vitest and Turbopack would each need a loader to import `.md`.
- **Decision:** Each prompt file has frontmatter (`id`, `version`, `schema`) and `## System` / `## User` sections with `{{name}}` placeholders. `pnpm --filter @habai/ai prompts` writes `src/prompts.generated.ts`; a unit test fails if it is stale. `renderPrompt` throws on a missing or unused placeholder. The stamp `pass-a@x+pass-b@y+pass-c@z` goes into `meta.extractor.promptVersion`.
- **Consequences:** No bundler configuration, and prompt edits show in diffs as Markdown. Contributors must run the generator after editing a prompt.

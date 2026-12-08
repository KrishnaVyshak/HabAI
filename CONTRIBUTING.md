# Contributing to HabAI

Thanks for your interest! HabAI is in early development. Check [`docs/STATUS.md`](docs/STATUS.md) to see what exists before you start.

## Dev setup

1. Install Node.js ≥ 22.12, then run `corepack enable` (this provides the pinned pnpm version).
2. `pnpm install`
3. `pnpm dev` starts the app at http://localhost:3000.

Before opening a PR, run:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm test:e2e   # after `pnpm build`; run `pnpm --filter @habai/web exec playwright install chromium` once
```

A pre-commit hook formats and lints staged files. For user-facing changes, add a changeset with `pnpm changeset`.

## Ground rules

- **The AI never generates meshes.** It produces `HabPlan` JSON, and the engine builds geometry deterministically.
- **The engine stays framework-agnostic.** No React in `packages/engine`.
- **CI never calls an LLM.** Tests use recorded responses ("cassettes") in `samples/`.
- **No fake features.** Unfinished work goes in `docs/STATUS.md`, never in a silent `TODO`.
- TypeScript strict. No `any` without a comment explaining why. Public APIs get TSDoc.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat(engine): ...`, `fix(ai): ...`).
- Record notable decisions as a short ADR in `docs/DECISIONS.md`.

## How to add a vision provider

The provider interface lands in Phase 2 (`packages/ai`). Each provider will be an adapter implementing `VisionProvider` that uses the provider's structured-output or tool-use mode with the generated JSON Schema. Free-text parsing is not allowed. This section will gain a step-by-step guide when the interface exists.

## Contribute a plan

Sample plans power the demo and the benchmark.

1. Use only a plan **you drew yourself** or one with a **permissive licence** (CC0, CC-BY or similar). Never submit plans scraped from listings or copyrighted sources.
2. Open a "Contribute a floor plan" issue, or a PR that adds a folder `samples/<id>/` with the image and a ground-truth `plan.habplan.json`, and registers it in `samples/index.ts`. Coordinates are metres; give each room an `at` point inside it. `pnpm test` then runs the golden geometry tests on it; update their snapshot with `pnpm test -u` and review the diff.
3. State the source and licence in the PR. The eval harness picks up new samples automatically (Phase 2).

## Adding a catalog asset

Assets must be **CC0 or compatible** (Poly Haven, ambientCG, Kenney, etc.). Every asset needs a manifest entry with its source URL, licence and attribution. PRs that add assets without one will not be merged.

## Running the eval

The benchmark arrives in Phase 2: `pnpm eval` replays recorded responses, and `pnpm eval:live` runs real models with your own key.

## Labels

`good first issue`, `help wanted`, `area:engine`, `area:ai`, `area:ui`, `area:schema`, `area:eval`, `area:docs`. They are defined in `.github/labels.yml`.

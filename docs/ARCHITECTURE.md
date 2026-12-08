# Architecture

> Phase 0: this describes the intended structure. Only the scaffold exists today. See `STATUS.md`.

## Data flow

```
 plan image / PDF
        │
        ▼
 ┌──────────────┐   HabPlan JSON (normalized coords)   ┌────────────────┐
 │  @habai/ai   │ ───────────────────────────────────▶ │ @habai/plan-   │
 │  vision LLM  │ ◀─── JSON Patch critique loop ────── │ tools          │
 └──────────────┘                                      │ scale, snap,   │
                                                       │ wall graph,    │
                                                       │ room faces     │
                                                       └───────┬────────┘
                                                               │ HabPlan (metres)
                                                               ▼
                    ┌───────────────────┐   validate   ┌────────────────┐
  2D editor ──────▶ │ JSON Patch + undo │ ───────────▶ │ @habai/schema  │
  (apps/web)        └───────────────────┘              └───────┬────────┘
                                                               │
                                                               ▼
                                                       ┌────────────────┐
                                                       │ @habai/engine  │  three.js, deterministic
                                                       │ walls, floors, │  geometry, lighting,
                                                       │ lights, camera │  quality tiers
                                                       └────────────────┘
```

## Rules that shape the design

- The **AI never generates meshes**. It produces `HabPlan` JSON only. The engine is a pure function of the plan (plus quality and lighting settings), which makes builds testable and reproducible.
- **Every mutation is a JSON Patch.** The AI critique loop and the user's 2D edits share one path, so undo and redo and incremental rebuilds work the same way for both.
- **The engine has no React dependency.** `apps/web` wraps it.

## Packages

| Package             | Responsibility                                                                   | Depends on             |
| ------------------- | -------------------------------------------------------------------------------- | ---------------------- |
| `@habai/schema`     | Zod schema, types, JSON Schema export, migrations, validators, patch application | zod                    |
| `@habai/plan-tools` | Scale calibration, snapping, wall graph, face-finding room derivation            | schema                 |
| `@habai/engine`     | three.js scene construction, materials, lighting, cameras, export                | schema, three          |
| `@habai/ai`         | Provider adapters, versioned prompts, multi-pass extraction, repair              | schema, plan-tools     |
| `@habai/catalog`    | Material and furniture manifests (CC0)                                           | –                      |
| `@habai/eval`       | Benchmark metrics and reports over `samples/`                                    | schema, plan-tools, ai |
| `@habai/web`        | Next.js UI and stateless route handlers                                          | all of the above       |

Packages are internal source packages with no build step (ADR-004).

## Tooling

pnpm 12 workspaces, Turborepo, TypeScript 6.0 strict, ESLint 10 flat config, Prettier, Vitest 5 (projects), Playwright, Changesets, Husky + lint-staged. Versions and reasons are in `DECISIONS.md`.

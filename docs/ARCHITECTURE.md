# Architecture

> Phase 1: `schema`, `plan-tools`, `engine` (geometry, orbit camera, sun) and the sample viewer exist. AI extraction and the editor do not yet. See `STATUS.md`.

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

Packages are internal source packages with no build step (ADR-004). `@habai/samples` (in `samples/`) holds the hand-authored plans and a validating loader (ADR-011).

## From plan to pixels (Phase 1)

```
HabPlan JSON ──parseHabPlan──▶ HabPlan (defaults applied, validated)
                                   │
            plan-tools             ▼
  buildWallGraph ─▶ planar graph of wall centrelines, split at T / X junctions
        │
        ├─ computeWallFootprints ─▶ mitered footprint polygons per wall segment
        └─ deriveRooms ───────────▶ room floor outlines (face-finding), slab outline
                                   │
            engine (pure)          ▼
  buildHouse ─▶ per-material buffers: walls cut at openings, frames, glazing,
                leaves, floors, ceilings, slab           (tested in Node)
                                   │
            engine (three.js)      ▼
  HabEngine ─▶ BufferGeometry + materials, sun with fitted shadows,
               hemisphere light, orbit camera, on-demand rendering
```

Junction and opening geometry are described in ADR-009. Everything up to `buildHouse` is deterministic and WebGL-free (ADR-010).

## Web app

- `/` lists the samples.
- `/samples/[id]` is prerendered per sample. The server parses and validates the plan; the client `Viewer` lazy-loads `@habai/engine`, so three.js is not in the initial route bundle.

## Tooling

pnpm 12 workspaces, Turborepo, TypeScript 6.0 strict, ESLint 10 flat config, Prettier, Vitest 5 (projects), Playwright, Changesets, Husky + lint-staged. Versions and reasons are in `DECISIONS.md`.

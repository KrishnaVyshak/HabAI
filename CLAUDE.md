# CLAUDE.md: working rules for HabAI

HabAI turns a 2D floor plan (image or PDF) into a walkable, naturally lit 3D house. An AI vision model reads the plan and emits a validated `HabPlan` JSON. A custom three.js engine builds the house from it deterministically. The full spec is `PLAN.md`. Read the section you are working on before changing code.

## Commands

```bash
pnpm install            # Node >= 22.12, pnpm 12 (via corepack: `corepack enable`)
pnpm dev                # Next.js app at http://localhost:3000
pnpm lint               # turbo: eslint in every package + root files
pnpm typecheck          # turbo: tsc --noEmit everywhere (web runs `next typegen` first)
pnpm test               # vitest, one project per packages/*
pnpm build              # turbo build (Next.js production build)
pnpm test:e2e           # Playwright against `next start` (run `pnpm build` first)
pnpm format             # prettier
pnpm changeset          # describe a user-facing change
```

Run `lint`, `typecheck`, `test` and `build` before declaring any milestone done.

## Repo map

- `apps/web`: Next.js App Router app (UI and route handlers). It has its own `eslint.config.mjs` (eslint-config-next). **This Next.js version differs from training data.** Read `apps/web/AGENTS.md` and the guides in `apps/web/node_modules/next/dist/docs/` before writing Next code.
- `packages/schema`: HabPlan Zod schema, types, JSON Schema, migrations, validators.
- `packages/engine`: framework-agnostic three.js engine (no React).
- `packages/ai`: provider adapters, prompts (`prompts/*.md`, versioned), extraction pipeline, repair loop.
- `packages/plan-tools`: snapping, wall graph, room detection, scale calibration.
- `packages/catalog`: CC0 material and furniture manifests with attribution.
- `packages/eval`: benchmark harness.
- `samples/`: demo plans, ground-truth HabPlan JSON, recorded LLM cassettes.
- `docs/`: `ARCHITECTURE.md`, `DECISIONS.md` (ADRs), `STATUS.md`, `PROMPTS.md`.

Workspace packages are internal source packages. `exports` points at `src/index.ts` with no build step, and Turbopack transpiles them (ADR-004).

## Toolchain notes

- **TypeScript is pinned to 6.0.x**, not 7. `typescript-eslint` and `eslint-config-next` require `typescript <6.1` (ADR-003).
- pnpm enforces a minimum release age for new versions. Do not add `minimumReleaseAgeExclude` entries. Pin a slightly older version instead.
- Verify library versions with `npm view` and the official docs before using them. Three.js, Next.js and the AI SDKs change fast.

## Non-negotiable principles (PLAN.md §2)

1. **The AI never generates meshes.** It outputs strictly validated `HabPlan` JSON. The engine builds geometry deterministically.
2. **The engine is a framework-agnostic TypeScript package** on vanilla three.js. React only wraps it.
3. **Human-in-the-loop.** Every AI-derived element carries `confidence` and `source`, and everything is editable.
4. **Works with no API key.** Demo mode ships sample plans with pre-extracted JSON. Real extraction is bring-your-own-key.
5. **Model-agnostic.** Adapters cover Anthropic, OpenAI, Google and OpenAI-compatible endpoints (Ollama, vLLM, OpenRouter).
6. **Privacy by default.** Plans are never stored or logged. Keys stay in the browser or pass through a stateless proxy that never logs them.
7. **CI never calls an LLM.** Use recorded fixtures (cassettes).
8. **Open-source hygiene from commit 1.** Licence, docs, CI, contribution flow.
9. **Honesty.** No stubs presented as features. Unfinished work is listed in `docs/STATUS.md`.

## HabPlan contract (PLAN.md §5)

`HabPlan` is the single source of truth between AI, editor and engine. It lives in `packages/schema` (Zod), is versioned (`version: "1"`) and has a migration hook. Keep it small and strict.

**Conventions**

- Units are **metres** after calibration. Plan `(x, y)` maps to 3D `(x, z)`, with Y up.
- Models extract in **normalized image coordinates** (0–1000 on the longest side). `plan-tools` converts them to metres using the calibrated scale.

**Shape**

```ts
HabPlan {
  version: "1"
  meta: {
    title?: string
    source: { width: number; height: number; fileHash?: string }
    scale: { pxPerMeter: number; method: "dimension" | "scalebar" | "room-area" | "door-heuristic" | "user" | "default"; confidence: number }
    northDeg?: number                  // plan-up vs true north, default 0
    location?: { lat: number; lon: number }
    extractor?: { provider: string; model: string; promptVersion: string }
  }
  storeys: Storey[]
}
Storey {
  id; name; elevation: number; height: number         // default 3.0 m
  slabThickness: number                                // default 0.15
  walls: Wall[]; openings: Opening[]; rooms: Room[]
  stairs: Stair[]; fixtures: Fixture[]
}
Wall {
  id; a: [x,y]; b: [x,y]; thickness: number
  kind: "exterior" | "interior" | "partition" | "parapet" | "compound"
  bulge?: number; height?: number; material?: MaterialRef
  confidence: number; source: "ai" | "cv" | "user" | "derived"
}
Opening {
  id; wallId; kind: "door" | "window" | "sliding" | "french" | "archway" | "garage"
  offset: number                                       // metres from wall.a to opening centre
  width: number; height: number; sill: number
  swing?: { hinge: "a" | "b"; side: "left" | "right"; inward: boolean }
  confidence; source
}
Room {
  id; label: string; type: RoomType
  polygon?: [x,y][]                                    // normally DERIVED from the wall graph
  floorMaterial?: MaterialRef; confidence; source
}
Stair { id; kind: "straight" | "L" | "U" | "spiral"; path: [x,y][]; width; rise; direction: "up" | "down"; toStorey: string }
Fixture { id; kind: string; at: [x,y]; rotation: number; roomId?: string }
```

**RoomType**: `living, dining, kitchen, bedroom, master-bedroom, bathroom, toilet, utility, store, balcony, sit-out, porch, pooja, study, garage, courtyard, corridor, staircase, other`.

**Required validators** (beyond the Zod shape)

- An opening fits inside its wall (offset ± width/2 within the wall length). Openings on one wall do not overlap.
- Walls have non-zero length. No duplicate or near-duplicate collinear overlaps.
- The wall graph is closed enough to form rooms. Report unclosed gaps with their locations.
- Every room label maps to a valid `RoomType`.
- Units sanity, as warnings and not failures: wall thickness 0.05–0.5 m, door width 0.6–1.2 m, ceiling height 2.2–4.5 m.

**Edits** use a restricted JSON Patch (RFC 6902) subset, so the AI critique loop and the 2D editor share one mutation path. Undo and redo sit on top of it.

## Working agreements (PLAN.md §12)

- Keep a task list and keep it updated.
- Plan before large changes. Record each major decision as a short ADR in `docs/DECISIONS.md`.
- **Verify, don't assume.** Check library versions and APIs against current docs, and run the code. For 3D output, **take Playwright screenshots and look at them** before claiming it looks right.
- Run `lint`, `typecheck`, `test` and `build` before declaring any milestone done. Fix root causes, not symptoms.
- No fake features, no silent `TODO` stubs, no dead code. Unfinished items go in `docs/STATUS.md`.
- Keep modules small and typed. No `any` without a comment. Document public APIs with TSDoc.
- Add dependencies deliberately. Prefer small, maintained, permissively licensed libraries, and note licence compatibility. Assets must be CC0 or compatible, each with a manifest entry (source URL, licence, attribution).
- Never commit secrets. `.env.example` documents every variable.
- Keep `README.md` and `docs/ARCHITECTURE.md` current as the code changes.
- Work phase by phase (PLAN.md §11). Commit at each milestone with Conventional Commits. Do not start the next phase until the current phase's checks pass.

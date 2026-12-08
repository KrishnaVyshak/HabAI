# HabAI: Master Build Prompt for Claude Code

You are the lead engineer building **HabAI**, an open-source web app that converts a 2D house floor plan (image or PDF) into a cinematic, realistic, interactive 3D house with natural lighting. An AI vision model reads the plan and emits a structured description. A custom 3D engine, built on three.js, constructs the house from that description dynamically.

Build the whole project in the current directory. Work autonomously, phase by phase (Section 11). Make sensible defaults yourself and note them in `docs/DECISIONS.md`. Ask me only about blocking things, such as API keys or a licence change.

---

## 1. Product

**One-liner:** Drop in a floor plan, get a walkable, beautifully lit 3D home in under a minute.

**Core flow**
1. **Upload** a floor plan (PNG, JPG, WebP, PDF) or pick a bundled sample.
2. **AI reads the plan** and streams progress. Walls, rooms, doors, windows and scale are extracted into `HabPlan` JSON.
3. **Live construction.** The house builds itself in 3D as the data arrives: walls rise, floors fill, openings cut.
4. **Review overlay.** The 3D result sits next to or over the original plan, with confidence highlights. The user fixes mistakes in a 2D editor and the 3D rebuilds instantly.
5. **Explore and render.** Orbit, walk through, change time of day, swap materials, add furniture, render a cinematic still or fly-through, export glTF.

**Success criteria**
- A typical 2BHK or 3BHK plan image becomes a correct-looking 3D house in under 60 s on a mid laptop.
- A user can fix the typical AI mistakes (a missed door, a wrong wall) in under 2 minutes.
- The "Medium" quality tier holds 60 fps on an integrated GPU for a 3BHK.

---

## 2. Non-negotiable principles

1. **The AI never generates meshes.** It outputs a strictly validated `HabPlan` JSON. The engine builds geometry deterministically from it, which makes results testable, editable and reproducible.
2. **The engine is a framework-agnostic TypeScript package** built on vanilla three.js. React only wraps it.
3. **Human-in-the-loop.** Every AI-derived element carries a `confidence` and `source`, and everything is editable.
4. **Works with no API key.** Demo mode ships sample plans with pre-extracted JSON. Real extraction is bring-your-own-key.
5. **Model-agnostic.** Provider adapters cover Anthropic, OpenAI, Google and any OpenAI-compatible endpoint (Ollama, vLLM, OpenRouter).
6. **Privacy by default.** Plans are never stored or logged. API keys stay in the browser or pass through a stateless proxy that never logs them.
7. **CI never calls an LLM.** Use recorded fixtures.
8. **Open-source hygiene from commit 1.** Licence, docs, CI, contribution flow.
9. **Honesty.** No stubs presented as features. Unfinished work is listed in `docs/STATUS.md`.

---

## 3. Stack

Before using any library, verify its current stable version and API with `npm view` and its official docs. Three.js, Next.js and the AI SDKs change fast, so do not rely on memory.

- **Monorepo:** pnpm workspaces + Turborepo
- **App:** Next.js (App Router, latest stable), React 19, TypeScript `strict`, Tailwind CSS, shadcn/ui
- **3D:** three.js (latest stable). WebGL2 by default, WebGPU renderer as progressive enhancement if stable. Evaluate `three-mesh-bvh` (collision, raycasts), `postprocessing` or `n8ao` (AO, bloom), `three-gpu-pathtracer` (cinematic stills), `earcut` (triangulation), `suncalc` or equivalent (sun position)
- **Validation:** Zod, with JSON Schema generated from it for the LLM structured-output APIs
- **State:** Zustand
- **PDF:** pdf.js
- **Optional CV:** OpenCV.js or a small custom pipeline for deskew, contrast and axis snapping. Tesseract.js only as a cross-check for dimension text
- **Tests:** Vitest (unit), Playwright (e2e and screenshot), a recorded-LLM fixture harness
- **Quality:** ESLint, Prettier, `tsc --noEmit`, Changesets, Husky + lint-staged
- **Deploy targets:** Vercel one-click plus a `Dockerfile` for self-hosting

---

## 4. Repo layout

```
habai/
├─ apps/web/                  # Next.js app (UI, route handlers)
├─ packages/
│  ├─ schema/                 # HabPlan Zod schema, types, JSON Schema, migrations, validators
│  ├─ engine/                 # Framework-agnostic 3D engine (three.js)
│  ├─ ai/                     # Provider adapters, prompts, extraction pipeline, repair loop
│  ├─ plan-tools/             # Geometry utils: snapping, wall graph, room detection, scale calibration
│  ├─ catalog/                # Materials + furniture manifests (CC0 only) with attribution
│  └─ eval/                   # Benchmark harness: metrics, fixtures, report generator
├─ samples/                   # Demo plans + ground-truth HabPlan JSON + recorded LLM cassettes
├─ docs/                      # ARCHITECTURE.md, DECISIONS.md (ADRs), STATUS.md, PROMPTS.md
├─ CLAUDE.md                  # Working rules for future Claude Code sessions (create it)
└─ LICENSE, README.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, .github/
```

**Licence:** Apache-2.0 (easy to switch, so note it in `DECISIONS.md`). **Assets:** CC0 or compatible only (Poly Haven, ambientCG, Kenney, etc.). Every asset gets a manifest entry with source URL, licence and attribution.

---

## 5. `HabPlan` schema (the contract)

The single source of truth between AI, editor and engine. Define it in `packages/schema` with Zod. It must be versioned (`version: "1"`) with a migration hook.

**Conventions**
- Units are **metres** after calibration. Plan `(x, y)` maps to 3D `(x, z)`, with Y up.
- Models extract in **normalized image coordinates** (0–1000 on the longest side) because they are more reliable that way. `plan-tools` converts to metres using the calibrated scale.

**Shape (refine as needed, keep it small and strict)**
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
  bulge?: number                                       // arc support (optional)
  height?: number; material?: MaterialRef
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
  id; label: string; type: RoomType                    // enum, see below
  polygon?: [x,y][]                                    // optional, normally DERIVED from wall graph
  floorMaterial?: MaterialRef; confidence; source
}
Stair { id; kind: "straight" | "L" | "U" | "spiral"; path: [x,y][]; width; rise; direction: "up" | "down"; toStorey: string }
Fixture { id; kind: string; at: [x,y]; rotation: number; roomId?: string }   // AI-labelled symbols: sink, WC, bed, etc.
```

**RoomType enum** includes the common set plus regional ones: `living, dining, kitchen, bedroom, master-bedroom, bathroom, toilet, utility, store, balcony, sit-out, porch, pooja, study, garage, courtyard, corridor, staircase, other`.

**Required validators** (beyond Zod shape):
- Opening fits inside its wall (offset ± width/2 within the wall length). Openings on one wall do not overlap.
- Walls have non-zero length. No duplicate or near-duplicate collinear overlaps.
- Wall graph is closed enough to form rooms. Report unclosed gaps with locations.
- Every room label maps to a valid `RoomType`.
- Units sanity: wall thickness 0.05–0.5 m, door width 0.6–1.2 m, ceiling height 2.2–4.5 m, with warnings and not hard failures.

**Edits** use a restricted JSON Patch (RFC 6902) subset, so the AI critique loop and the 2D editor share one mutation path. Add undo/redo on top.

---

## 6. AI pipeline (`packages/ai`)

### 6.1 Provider abstraction
```ts
interface VisionProvider {
  id: string
  extract(req: {
    images: ImageInput[]; system: string; user: string
    schema: JSONSchema; signal?: AbortSignal
  }): AsyncIterable<ProviderEvent>      // partial JSON deltas, usage, final
}
```
- Adapters: Anthropic, OpenAI, Google Gemini, OpenAI-compatible (custom base URL).
- Use each provider's **structured output or tool-use** mode with the generated JSON Schema. Never regex-parse free text.
- Prompts live in `packages/ai/prompts/*.md`, are versioned, and their version is stamped into `meta.extractor.promptVersion`.
- **Key handling:** keys are entered in the UI and held in memory (optionally encrypted in `localStorage`). Browser-direct calls where the provider allows CORS, otherwise a stateless Next.js route handler proxy with no logging of bodies or keys. A server-side key for a hosted demo is gated by strict rate limits.

### 6.2 Multi-pass extraction
1. **Ingest.** Rasterize PDFs, downscale to a model-friendly size, optionally tile large plans with overlap. Optional deskew and contrast with CV.
2. **Pass A, global read.** Output: floor-plan or not, number of storeys, units used (m, mm, ft-in), dimension annotations, scale bar, overall bounding box, room list with labels and rough centres. Support feet-inches strings such as `10'-6" x 12'` and metric strings.
3. **Pass B, geometry.** Output walls (centrelines + thickness), openings (door and window symbols mapped to a wall id + offset + width + swing), stairs, fixtures. Coordinates are normalized.
4. **Scale calibration** (`plan-tools`). Priority: explicit dimension text > scale bar > labelled room area > door-width heuristic (about 0.9 m / 3 ft) > default. Output a confidence. The UI offers a two-click "calibrate" tool for manual override.
5. **Deterministic cleanup** (`plan-tools`). Snap to an orthogonal grid within a tolerance (keep intentional diagonals), merge collinear segments, close small gaps, resolve T and L junctions, build a planar wall graph, **derive room polygons by face-finding** and match them to AI room labels by containment.
6. **Pass C, self-critique loop (max 2–3 iterations).** Render the extracted plan as an SVG overlay on the original image, send both back to the model, and ask for a *patch* (JSON Patch ops) fixing missing or wrong elements. Apply, re-validate, stop when the model reports no issues or the iteration cap is hit.
7. **Furnish (optional, Phase 4).** The AI selects furniture *from the catalog only* (by id) for each room with intent ("bed against the long wall"). A deterministic solver places items (Section 7.6). Never let the model invent coordinates for furniture.
8. **Style (optional).** A natural-language style request ("warm Scandinavian, oak floors") maps to a constrained JSON of material ids and lighting presets.

### 6.3 UX contract for streaming
- Stream stages and partial results over SSE or provider streaming. The engine consumes partial `HabPlan` fragments and animates construction as they arrive.
- Every stage reports `{stage, progress, message}` plus token and cost estimates.
- Cancellation (`AbortSignal`) works everywhere. Retries use exponential backoff on 429 and 5xx. Schema failures trigger one automatic repair prompt.

---

## 7. 3D engine (`packages/engine`)

A real engine, not a scene dump. Public API sketch:

```ts
const engine = new HabEngine(canvas, { quality: "medium" })
engine.load(plan)                    // full build
engine.applyPatch(ops)               // incremental rebuild of affected walls/rooms only
engine.animateConstruction()         // walls rise, floors fade in
engine.setTime({ date, hour, lat, lon })
engine.setQuality("low" | "medium" | "high" | "cinematic")
engine.setMode("orbit" | "walk" | "cutaway" | "plan-overlay")
engine.on("pick", handler)           // wall, room, opening, furniture
engine.exportGLB() / engine.renderStill({ width, height, samples })
engine.dispose()
```

### 7.1 Geometry generation (deterministic, no CSG dependency)
- **Wall graph → solid.** Build half-edge nodes, sort incident walls by angle at each junction, compute mitered offset corners so L, T and X joints are clean.
- **Openings without boolean ops.** Split each wall into solid pieces (below sill, above head, between openings), so there are no CSG failures. Add door frames, door leaves (with swing pose), window frames, glass (transmissive, thin), sills and lintels.
- **Floors and ceilings** from derived room polygons (earcut, holes supported for courtyards and stair voids). Slabs per storey with thickness.
- **Skirting, thresholds, wall caps** for realism.
- **UVs in world metres** so materials keep real-world scale regardless of room size. Add triplanar fallback.
- **Stairs** (straight, L, U) generated parametrically from `Stair`. **Roofs** start flat with parapet. Add gable and hip via straight skeleton in Phase 6.
- **Site:** ground plane, plot boundary, compound wall and gate (if present), instanced vegetation.
- Geometry is merged per material and storey, cached, and rebuilt incrementally on patches. Heavy builds run in a Web Worker.

### 7.2 Materials
- PBR (albedo, normal, roughness, AO) from the CC0 catalog, KTX2-compressed, with procedural fallbacks so the app works offline.
- Per-room floor and wall material overrides. Presets (Modern, Scandinavian, Traditional Kerala, Industrial) are JSON.
- Glass uses transmission with sensible IOR. Metals and wood are roughness-correct.

### 7.3 Lighting (the "natural lighting" requirement)
- **Sun** from lat/lon/date/time (accurate solar position), with the plan's `northDeg` applied. Cascaded or tightly fitted shadow maps sized to the house bounds.
- **Sky** from a procedural atmosphere (Preetham or Hosek-Wilkie) *and/or* Poly Haven HDRIs. Generate an environment map from the sky for IBL, and update it when time changes.
- **Interior daylight:** RectAreaLight "window portals" fed by sky colour and sun intensity, plus light probes. Interiors must read as lit by windows, not as flat ambient.
- **Interior artificial lights:** per-room ceiling and lamp lights, driven by day/night with an exposure curve.
- **Presets:** Morning, Noon, Golden Hour, Overcast, Night.
- **Post:** AgX or ACES tone mapping, auto-exposure, GTAO (N8AO), subtle bloom, optional SSR for floors and glass, vignette, optional DOF for stills.

### 7.4 Quality tiers
| Tier | Target | Features |
|---|---|---|
| low | phones | no real-time shadows from lamps, baked-style AO approximation, DPR cap |
| medium | integrated GPU, 60 fps | sun shadows, AO, IBL, window portals |
| high | discrete GPU | + SSR, bloom, soft shadows, higher-res textures |
| cinematic | stills/video | progressive path tracing (`three-gpu-pathtracer`) with accumulation + denoise, 4K export |

Adaptive resolution scaling keeps the frame rate in range. Quality auto-selects from a GPU benchmark on first load, and the user can override it.

### 7.5 Camera and interaction
- **Orbit** with smooth damping. **Walk mode:** pointer-lock first person (WASD, mouse look) and a touch joystick, with capsule collision against walls via `three-mesh-bvh`, door passage and stair climbing.
- **Cutaway/dollhouse:** roof and upper storeys hide, and walls facing the camera fade. Click a room to focus and fly to it.
- **Picking** (walls, rooms, openings, furniture) with highlight and info card (room name, area, dimensions).
- **Measure tool** (two-click distance) and **section cut** plane.
- **Auto fly-through generator:** builds a camera spline from the room adjacency graph (entry → living → … ), with easing and optional DOF. Export WebM/MP4 via WebCodecs or MediaRecorder.
- **Construction animation:** walls rise from the plan, then floors, openings and furniture.

### 7.6 Furniture
- Start with **procedural primitive furniture** (proportionally correct boxes and simple shapes per category) so nothing blocks on assets. Upgrade to CC0 GLB models behind the same catalog interface, using instancing.
- **Catalog manifest:** `id, category, roomTypes[], footprint, clearance, modelUri, licence, attribution`.
- **Placement solver** (deterministic): wall-aligned or centred as rule dictates, keep-out zones for door swings and a 0.8 m minimum circulation path, collision-free, seeded RNG for reproducibility. The user can drag, rotate, swap or delete.

### 7.7 Performance rules
- Draw-call budget per tier, instancing, geometry merging per material, frustum culling, KTX2 and meshopt/Draco, lazy-loaded engine chunk (initial route stays light), `renderer.info` surfaced in a dev HUD, a worker for geometry, and a dispose discipline (no leaks across plan reloads, which tests must cover).

---

## 8. Web app UI (`apps/web`)

- **Landing:** hero with a pre-rendered loop, upload dropzone, sample plans, "Bring your own key" panel (provider picker, model picker, test-connection button), a plain-language privacy note.
- **Workspace** (single page, resizable panes): left = original plan with overlay toggle and 2D editor, centre = 3D viewport, right = inspector (room, materials, lighting, time-of-day slider, quality).
- **2D editor:** select/move/split walls, drag opening along wall, change door/window type and swing, rename room, set scale (calibrate tool), undo/redo, low-confidence elements highlighted. Edits go through the patch path so 3D updates live.
- **Toolbar:** orbit / walk / cutaway / measure / screenshot / render / export / share.
- **Share:** export `.habplan.json` (and import), shareable URL carrying compressed plan JSON for small plans, GLB export.
- **Polish:** dark/light, keyboard shortcuts, accessibility (focus states, aria on controls, reduced-motion respects construction animation), responsive down to tablet, usable touch controls on phones, i18n-ready strings (English first).
- **Design direction:** quiet, architectural, spacious. The 3D scene is the hero. Use a restrained palette, strong typography, and no generic template look.

---

## 9. Backend (route handlers)

- `POST /api/extract`: stateless, streams SSE. Accepts the image plus provider config. Never persists the image or key. Rejects oversize or non-image content, sniffs MIME by magic bytes, and enforces a size cap (about 15 MB).
- `POST /api/critique`: the same, for the refinement pass.
- Rate limiting for the hosted demo, strict CORS and CSP, no SSRF (no server-side URL fetching of user-supplied URLs), no request-body logging, and a short `maxDuration` strategy with streaming to avoid timeouts.
- `SECURITY.md` documents the threat model and responsible disclosure.

---

## 10. Testing and evaluation

- **Unit (Vitest):** schema validators, snapping, wall-graph and room derivation, scale calibration (ft-in parsing included), patch application, placement solver.
- **Golden geometry tests:** for each sample `HabPlan`, assert vertex counts, bounding boxes, watertight walls, room-area sums, and no overlapping openings. Snapshot deterministic outputs.
- **Engine tests:** headless where possible. Verify disposal (no geometry or texture leaks after repeated reloads).
- **E2E (Playwright):** upload sample → construct → pick room → change time → export. Screenshot tests against baselines with generous tolerances, on software GL in CI.
- **LLM fixtures:** record provider responses ("cassettes") per sample plan and replay in CI. A separate manual `pnpm eval:live` runs real models.
- **Benchmark (`packages/eval`):** ground-truth set of plans with labelled `HabPlan`. Metrics: wall IoU/F1, room-count accuracy, opening F1 (position and type), scale error %, end-to-end seconds and cost. Produce a Markdown report and keep a results table in the README. **Check each dataset's licence before using or redistributing it.** Use only plans with permissive licences, or your own drawn ones, in the repo.
- **CI (GitHub Actions):** install, lint, typecheck, unit, build, e2e on PRs. Release with Changesets.

---

## 11. Phases and acceptance criteria

Work in order. Commit at each milestone with Conventional Commits. Do not start the next phase until the current one's checks pass.

**Phase 0: Scaffold and hygiene**
- Monorepo, tooling, CI, licence, README skeleton, `CLAUDE.md`, `docs/`.
- ✅ `pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build` is green on a clean clone.

**Phase 1: Schema + engine MVP from hand-written JSON**
- `HabPlan` schema and validators. Engine builds mitered walls, openings (door/window), floors, ceilings, orbit camera, basic sun and shadows. Three hand-authored sample plans (1BHK, 2BHK, L-shaped 3BHK).
- ✅ Samples render correctly. Golden geometry tests pass. A viewer page works with no AI.

**Phase 2: AI extraction + review**
- Provider adapters, multi-pass pipeline, scale calibration, cleanup, derived rooms, critique loop, SSE streaming, **demo mode**. Plan overlay and the basic 2D editor with patch-based undo/redo. Live construction animation.
- ✅ With a real key, at least 3 sample plans extract to a plausible 3D house. In demo mode with no key everything works from fixtures. Eval harness runs and prints metrics.

**Phase 3: Realism**
- PBR materials from the catalog, accurate sun and sky, time-of-day slider, window portals, interior lights, GTAO, tone mapping, presets, quality tiers and auto-detect.
- ✅ Side-by-side screenshots at 5 lighting presets look clearly natural. The Medium tier meets the fps target on the reference scene.

**Phase 4: Interaction and furniture**
- Walk mode with collision, cutaway/dollhouse, picking and info cards, measure tool, procedural furniture + placement solver + drag/swap, per-room materials, style presets.
- ✅ A user can walk from the entrance to every room of a sample, and the camera never passes through walls.

**Phase 5: Cinematic output and sharing**
- Path-traced stills (up to 4K), auto fly-through video export, GLB export, `.habplan.json` import/export, share URL.
- ✅ A still and a 10 s fly-through are produced from the 2BHK sample. The exported GLB opens in a standard viewer.

**Phase 6: Depth and release**
- Multi-storey plans, stairs, gable/hip roofs, site (compound wall, vegetation), CC0 GLB furniture upgrade, benchmark published in the README, docs site or `docs/` polish, `v0.1.0` release.
- ✅ A two-storey sample works end to end. The README has a GIF demo, a quickstart, and an architecture diagram.

---

## 12. Working agreements

- Start by creating a task list. Keep it updated.
- Plan before large changes. Record each major decision as a short ADR in `docs/DECISIONS.md`.
- **Verify, don't assume.** Check library versions and APIs against current docs. Run the code. For 3D output, **take Playwright screenshots and look at them** before claiming it looks right.
- Run `lint`, `typecheck`, `test` and `build` before declaring any milestone done. Fix root causes, not symptoms.
- No fake features, no silent `TODO` stubs, no dead code. Unfinished items go in `docs/STATUS.md`.
- Keep modules small and typed. No `any` without a comment. Public APIs documented with TSDoc.
- Add dependencies deliberately. Prefer small, maintained, permissively licensed libs. Note licence compatibility.
- Never commit secrets. `.env.example` documents every variable.
- Keep `README.md` and `docs/ARCHITECTURE.md` current as the code changes.
- Create a repo-root `CLAUDE.md` that captures Sections 2, 5 and 12 so future sessions follow the same rules.

---

## 13. Open-source deliverables

- `README.md`: pitch, demo GIF, features, quickstart (`pnpm i && pnpm dev`), BYOK setup per provider, self-host with Docker, architecture diagram, benchmark table, roadmap, licence.
- `CONTRIBUTING.md`: dev setup, how to add a provider, how to add a sample plan or a catalog asset (with licence rules), how to run the eval.
- `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue and PR templates, labels (`good first issue`, `area:engine`, `area:ai`, `area:ui`), and a Discussions-ready layout.
- A "Contribute a plan" workflow: contributors add a plan image they have rights to + a ground-truth `HabPlan` JSON, and the eval picks it up.

---

## 14. Out of scope for v1

User accounts and cloud storage, real-time collaboration, structural or MEP engineering accuracy, exact BIM/IFC export, VR/AR (design the engine so it can be added later), and generating plans from text.

---

## 15. Start now

1. Read this whole prompt. Write a short plan and the initial task list.
2. Execute **Phase 0**. Verify the current versions of Next.js, three.js and tooling first.
3. Proceed through the phases. After each phase, report in 5 lines or fewer: what works, how you verified it, what's next, and any decision I need to make.
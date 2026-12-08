# HabAI

**Drop in a floor plan, get a walkable, beautifully lit 3D home in under a minute.**

HabAI is an open-source web app. A vision model reads a 2D house plan (image or PDF) and emits a strictly validated `HabPlan` JSON. A custom three.js engine then builds the house from it deterministically: mitred walls, doors and windows, floors, natural sun and sky lighting, and walk-through.

> **Status: early development (Phase 1 done).** The `HabPlan` schema, validators, wall graph and 3D engine work: three hand-authored sample plans build into lit, orbitable 3D houses at `/samples/<id>`. AI extraction from images is not built yet. [`docs/STATUS.md`](docs/STATUS.md) lists exactly what works.

## Planned features

- Upload a PNG, JPG, WebP or PDF plan, or use a bundled sample. Demo mode works with no API key.
- Bring your own key: Anthropic, OpenAI, Google Gemini, or any OpenAI-compatible endpoint (Ollama, vLLM, OpenRouter).
- Live construction as the AI streams results, with a 2D review editor for fixing mistakes.
- Accurate sun position, sky lighting, window daylight, time-of-day presets and quality tiers.
- Orbit, walk-through, cutaway, measure, path-traced stills, fly-through video and glTF export.

## Quickstart

Requires Node.js ≥ 22.12 and pnpm 12 (enable it with `corepack enable`).

```bash
pnpm install
pnpm dev          # http://localhost:3000, then open a sample plan
```

Other commands: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`.

## Repository layout

```
apps/web/            Next.js app (UI, route handlers)
packages/schema/     HabPlan schema, validators, migrations
packages/engine/     Framework-agnostic three.js engine
packages/ai/         Provider adapters, prompts, extraction pipeline
packages/plan-tools/ Snapping, wall graph, room detection, scale calibration
packages/catalog/    CC0 materials and furniture manifests
packages/eval/       Benchmark harness
samples/             Hand-authored sample plans (ground-truth HabPlan JSON)
docs/                Architecture, decisions (ADRs), status, prompts
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the data flow.

## Privacy

Floor plans are never stored or logged. API keys stay in your browser, or pass through a stateless proxy that never logs them. See [`SECURITY.md`](SECURITY.md).

## Roadmap

Phase 0 scaffold ✅ · Phase 1 schema + engine MVP ✅ · Phase 2 AI extraction + review · Phase 3 realism · Phase 4 interaction + furniture · Phase 5 cinematic output + sharing · Phase 6 multi-storey, roofs, v0.1.0.

## Contributing

Contributions are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## Licence

[Apache-2.0](LICENSE). Bundled assets are CC0 or compatible, with attribution in the catalog manifests.

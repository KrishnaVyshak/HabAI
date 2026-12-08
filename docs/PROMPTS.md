# Prompts

Extraction prompts live in `packages/ai/prompts/*.md`. Each file has frontmatter (`id`, `version`, `schema`) and two sections, `## System` and `## User`. The user section uses `{{name}}` placeholders. After editing a prompt, run:

```bash
pnpm --filter @habai/ai prompts   # regenerates src/prompts.generated.ts
```

A unit test fails if the generated file is stale. The versions of all three passes are stamped into `HabPlan.meta.extractor.promptVersion` as `pass-a@1.0.0+pass-b@1.0.0+pass-c@1.0.0`.

Models never return geometry in metres or meshes. Each pass returns JSON that matches its schema in `@habai/schema` (`extraction.ts`), with coordinates in normalized image units (0–1000 on the longest side). See ADR-013.

| Prompt   | Version | Output schema | Purpose                                                                                       |
| -------- | ------- | ------------- | --------------------------------------------------------------------------------------------- |
| `pass-a` | 1.0.0   | `PassAResult` | Global read: is it a plan, storeys, units, dimension lines, scale bar, room labels and sizes. |
| `pass-b` | 1.0.0   | `PassBResult` | Geometry: wall centrelines and thickness, openings on walls with swing, stairs, fixtures.     |
| `pass-c` | 1.0.0   | `PassCResult` | Self-critique: compares the drawing with an overlay and returns a JSON Patch on the trace.    |

## Changelog

- **1.0.0 (all passes):** first version. Not yet scored on the benchmark; scores are added here once `packages/eval` runs.

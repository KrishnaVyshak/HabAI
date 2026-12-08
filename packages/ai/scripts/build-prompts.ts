/**
 * Embeds `prompts/*.md` into `src/prompts.generated.ts`, so prompts load the
 * same way in Node, Vitest and the Next.js bundle without a Markdown loader.
 * Run with `pnpm --filter @habai/ai prompts`. A unit test fails when the
 * generated file is stale.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderGenerated } from "./prompt-files.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
writeFileSync(join(root, "src", "prompts.generated.ts"), renderGenerated(join(root, "prompts")));
console.log("wrote src/prompts.generated.ts");

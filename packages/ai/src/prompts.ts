import type { PassId } from "@habai/schema";
import { PROMPT_SOURCES } from "./prompts.generated";

/** One versioned prompt, as embedded from `prompts/<id>.md`. */
export interface PromptSource {
  id: string;
  version: string;
  /** The pass schema the prompt's output must match. */
  schema: string;
  system: string;
  /** User message template with `{{name}}` placeholders. */
  user: string;
}

/** A prompt with its placeholders filled in. */
export interface RenderedPrompt {
  id: PassId;
  version: string;
  system: string;
  user: string;
}

/** Looks up a prompt by pass id. */
export function getPrompt(id: PassId): PromptSource {
  const prompt = PROMPT_SOURCES.find((p) => p.id === id);
  if (!prompt) throw new Error(`No prompt for ${id}`);
  return prompt;
}

/**
 * Fills `{{name}}` placeholders. Throws if a placeholder has no value or a
 * value has no placeholder, so a template and its caller cannot drift apart.
 */
export function renderPrompt(id: PassId, vars: Record<string, string | number>): RenderedPrompt {
  const prompt = getPrompt(id);
  const used = new Set<string>();
  const user = prompt.user.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = vars[name];
    if (value === undefined) throw new Error(`Prompt ${id} needs {{${name}}}`);
    used.add(name);
    return String(value);
  });
  const unused = Object.keys(vars).filter((k) => !used.has(k));
  if (unused.length > 0) throw new Error(`Prompt ${id} has no {{${unused.join("}}, {{")}}}`);
  return { id, version: prompt.version, system: prompt.system, user };
}

/**
 * The version string stamped into `meta.extractor.promptVersion`, for
 * example `pass-a@1.0.0+pass-b@1.0.0+pass-c@1.0.0`.
 */
export function promptVersionStamp(
  ids: readonly PassId[] = ["pass-a", "pass-b", "pass-c"],
): string {
  return ids.map((id) => `${id}@${getPrompt(id).version}`).join("+");
}

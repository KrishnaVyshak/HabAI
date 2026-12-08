import { passJsonSchema, type PassId } from "@habai/schema";
import type { OutputSchema } from "./types";

/**
 * Keywords that at least one structured-output mode rejects. Anthropic and
 * OpenAI strict mode do not accept numeric, string-length or array-length
 * constraints; Gemini ignores most of them. They are removed from the schema
 * sent to the model and enforced afterwards by the Zod schema.
 */
const STRIPPED = new Set([
  "$schema",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "pattern",
  "minItems",
  "maxItems",
  "default",
]);

/** Human-readable form of the stripped range keywords, kept in the description. */
function constraintNote(node: Record<string, unknown>): string | undefined {
  const parts: string[] = [];
  const min = node.minimum ?? node.exclusiveMinimum;
  const max = node.maximum ?? node.exclusiveMaximum;
  if (typeof min === "number" && typeof max === "number") parts.push(`range ${min} to ${max}`);
  else if (typeof min === "number") parts.push(`at least ${min}`);
  else if (typeof max === "number") parts.push(`at most ${max}`);
  if (node.minItems === node.maxItems && typeof node.minItems === "number") {
    parts.push(`exactly ${node.minItems} items`);
  } else if (typeof node.maxItems === "number") {
    parts.push(`at most ${node.maxItems} items`);
  }
  return parts.length > 0 ? parts.join(", ") : undefined;
}

/**
 * Converts a full JSON Schema into the subset every supported provider's
 * strict structured-output mode accepts.
 *
 * Throws if an object schema has a property that is not required or allows
 * extra properties, because OpenAI strict mode would reject it: model-facing
 * schemas must express optional values as `null`.
 */
export function toProviderSchema(schema: Record<string, unknown>): Record<string, unknown> {
  return clean(schema, "#") as Record<string, unknown>;
}

function clean(node: unknown, at: string): unknown {
  if (Array.isArray(node)) return node.map((n, i) => clean(n, `${at}/${i}`));
  if (typeof node !== "object" || node === null) return node;
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(src)) {
    if (STRIPPED.has(key)) continue;
    out[key] = key === "enum" || key === "required" ? value : clean(value, `${at}/${key}`);
  }
  const note = constraintNote(src);
  if (note) {
    out.description = typeof src.description === "string" ? `${src.description} (${note})` : note;
  }
  if (src.type === "object") {
    const props = Object.keys((src.properties as Record<string, unknown> | undefined) ?? {});
    const required = new Set((src.required as string[] | undefined) ?? []);
    const missing = props.filter((p) => !required.has(p));
    if (missing.length > 0) {
      throw new Error(`Schema object at ${at} has optional properties: ${missing.join(", ")}`);
    }
    if (src.additionalProperties !== false) {
      throw new Error(`Schema object at ${at} must set additionalProperties: false`);
    }
  }
  return out;
}

/** The provider-safe output schema for one extraction pass. */
export function passOutputSchema(pass: PassId): OutputSchema {
  return { name: pass.replace("-", "_"), schema: toProviderSchema(passJsonSchema(pass)) };
}

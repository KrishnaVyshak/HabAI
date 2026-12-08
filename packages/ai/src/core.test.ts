import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PASS_SCHEMAS, PassBResultSchema, type PassId } from "@habai/schema";
import { describe, expect, it } from "vitest";
import { renderGenerated } from "../scripts/prompt-files.ts";
import { parsePartialJson } from "./partial-json";
import { passOutputSchema, toProviderSchema } from "./provider-schema";
import { getPrompt, promptVersionStamp, renderPrompt } from "./prompts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PASSES = Object.keys(PASS_SCHEMAS) as PassId[];

/** Collects every key used anywhere in a JSON value. */
function keysOf(node: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => keysOf(n, out));
  else if (typeof node === "object" && node !== null) {
    for (const [k, v] of Object.entries(node)) {
      out.add(k);
      keysOf(v, out);
    }
  }
  return out;
}

describe("provider schemas", () => {
  it.each(PASSES)("%s converts to the strict subset", (pass) => {
    const { name, schema } = passOutputSchema(pass);
    expect(name).toMatch(/^[a-z0-9_]+$/);
    const keys = keysOf(schema);
    for (const banned of ["minimum", "maximum", "minItems", "maxItems", "minLength", "$schema"]) {
      expect(keys.has(banned), banned).toBe(false);
    }
    expect(keys.has("prefixItems")).toBe(false);
  });

  it("keeps stripped ranges as description text", () => {
    const schema = passOutputSchema("pass-b").schema as {
      properties: { walls: { items: { properties: { thickness: { description: string } } } } };
    };
    expect(schema.properties.walls.items.properties.thickness.description).toContain(
      "range 0.5 to 60",
    );
  });

  it("rejects optional properties, which OpenAI strict mode cannot express", () => {
    expect(() =>
      toProviderSchema({
        type: "object",
        properties: { a: { type: "string" }, b: { type: "string" } },
        required: ["a"],
        additionalProperties: false,
      }),
    ).toThrow(/optional properties: b/);
    expect(() => toProviderSchema({ type: "object", properties: {}, required: [] })).toThrow(
      /additionalProperties/,
    );
  });
});

describe("parsePartialJson", () => {
  const full = JSON.stringify({
    walls: [
      { id: "w1", a: [0, 0], b: [100, 0], thickness: 5 },
      { id: "w12", a: [100, 0], b: [100, 80.5], thickness: 5 },
    ],
    ok: true,
  });

  it("parses a complete document exactly", () => {
    expect(parsePartialJson(full)).toEqual(JSON.parse(full));
  });

  it("returns undefined for empty or whitespace input", () => {
    expect(parsePartialJson("")).toBeUndefined();
    expect(parsePartialJson("  \n")).toBeUndefined();
  });

  it("never yields a half-written string or number", () => {
    const cutId = full.indexOf('"w12"') + 3; // ...{"id":"w1
    const atId = parsePartialJson(full.slice(0, cutId)) as { walls: { id?: string }[] };
    expect(atId.walls[0]!.id).toBe("w1");
    expect(atId.walls[1]?.id).toBeUndefined();

    const cutNum = full.indexOf("80.5") + 3; // ...[100,80.
    const atNum = parsePartialJson(full.slice(0, cutNum)) as { walls: { b?: number[] }[] };
    expect(atNum.walls[1]!.b).toEqual([100]);
  });

  it("is monotonic: every prefix yields a value the full document extends", () => {
    let completeWalls = 0;
    for (let n = 1; n <= full.length; n++) {
      const value = parsePartialJson(full.slice(0, n)) as { walls?: unknown[] } | undefined;
      const valid = (value?.walls ?? []).filter(
        (w) =>
          PassBResultSchema.shape.walls.element.omit({ kind: true, confidence: true }).safeParse(w)
            .success,
      ).length;
      expect(valid).toBeGreaterThanOrEqual(completeWalls);
      completeWalls = valid;
    }
    expect(completeWalls).toBe(2);
  });

  it("handles escapes cut mid-sequence", () => {
    expect(parsePartialJson('{"a":"x\\')).toEqual({});
    expect(parsePartialJson('{"a":"x\\u00')).toEqual({});
    expect(parsePartialJson('{"a":"x\\"y","b')).toEqual({ a: 'x"y' });
  });
});

describe("prompts", () => {
  it("the generated module is up to date with prompts/*.md", () => {
    const committed = readFileSync(join(root, "src", "prompts.generated.ts"), "utf8");
    expect(committed.replace(/\r\n/g, "\n")).toBe(renderGenerated(join(root, "prompts")));
  });

  it.each(PASSES)("%s exists, is versioned and targets its own schema", (pass) => {
    const prompt = getPrompt(pass);
    expect(prompt.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(prompt.schema).toBe(pass);
    expect(prompt.system.length).toBeGreaterThan(200);
  });

  it("fills placeholders and refuses missing or unknown ones", () => {
    const r = renderPrompt("pass-a", { width: 1600, height: 900 });
    expect(r.user).toContain("1600 x 900");
    expect(r.user).not.toContain("{{");
    expect(() => renderPrompt("pass-a", { width: 1 })).toThrow(/needs \{\{height\}\}/);
    expect(() => renderPrompt("pass-a", { width: 1, height: 1, extra: 2 })).toThrow(/extra/);
  });

  it("stamps every pass version", () => {
    expect(promptVersionStamp()).toMatch(/^pass-a@[\d.]+\+pass-b@[\d.]+\+pass-c@[\d.]+$/);
  });
});

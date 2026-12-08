import { z } from "zod";
import { HABPLAN_VERSION, HabPlanSchema, type HabPlan } from "./schema";
import { validatePlan, type ValidationIssue } from "./validate";

/**
 * Migration hook. Each entry upgrades a plan from one version to the next.
 * Only version "1" exists today, so the table is empty; a version "2" adds
 * `{ from: "1", to: "2", up: (plan) => ... }` here.
 */
const MIGRATIONS: readonly {
  from: string;
  to: string;
  up: (plan: Record<string, unknown>) => Record<string, unknown>;
}[] = [];

/**
 * Upgrades raw plan JSON to the current {@link HABPLAN_VERSION}. Input that is
 * not an object, or has an unknown version, is returned unchanged so that the
 * schema reports it.
 */
export function migrate(input: unknown): unknown {
  if (typeof input !== "object" || input === null) return input;
  let plan = input as Record<string, unknown>;
  for (let guard = 0; guard <= MIGRATIONS.length; guard++) {
    if (plan.version === HABPLAN_VERSION) return plan;
    const step = MIGRATIONS.find((m) => m.from === plan.version);
    if (!step) return plan;
    plan = step.up(plan);
  }
  return plan;
}

/** Result of {@link parseHabPlan}. `plan` is set when the shape is valid. */
export interface ParseResult {
  plan?: HabPlan;
  issues: ValidationIssue[];
  /** True when there is a plan and no issue is an error. */
  ok: boolean;
}

/**
 * Migrates, shape-checks (Zod) and validates (geometry and sanity rules) a
 * plan. Never throws on bad input: problems come back as issues.
 */
export function parseHabPlan(input: unknown): ParseResult {
  const parsed = HabPlanSchema.safeParse(migrate(input));
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        code: "schema" as const,
        severity: "error" as const,
        message: issue.message,
        path: issue.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
      })),
    };
  }
  const issues = validatePlan(parsed.data);
  return { plan: parsed.data, issues, ok: issues.every((i) => i.severity !== "error") };
}

/**
 * JSON Schema (draft 2020-12) for the plan *input*, as sent to LLM
 * structured-output APIs. Defaults are optional in this form.
 */
export function habPlanJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(HabPlanSchema, { target: "draft-2020-12", io: "input" }) as Record<
    string,
    unknown
  >;
}

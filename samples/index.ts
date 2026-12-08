/**
 * @packageDocumentation
 * Sample plans that ship with HabAI. Each is hand-authored ground truth: the
 * viewer loads them with no AI involved, and golden geometry tests build them.
 */
import { parseHabPlan, type HabPlan } from "@habai/schema";
import oneBhk from "./1bhk/plan.habplan.json";
import twoBhk from "./2bhk/plan.habplan.json";
import threeBhkL from "./3bhk-l/plan.habplan.json";

/** Catalogue entry for a sample plan. */
export interface SampleInfo {
  id: string;
  title: string;
  description: string;
  /** Raw plan JSON, as stored on disk. */
  json: unknown;
}

/** All bundled samples, smallest first. */
export const SAMPLES: readonly SampleInfo[] = [
  {
    id: "1bhk",
    title: "1BHK apartment",
    description: "7 × 8 m: living, kitchen, bedroom, work area and bath.",
    json: oneBhk,
  },
  {
    id: "2bhk",
    title: "2BHK house",
    description: "10 × 10 m: living, dining, kitchen, two bedrooms, two baths.",
    json: twoBhk,
  },
  {
    id: "3bhk-l",
    title: "L-shaped 3BHK house",
    description: "15 × 15 m L-shape: three bedrooms, pooja, passage, French entry.",
    json: threeBhkL,
  },
];

/** Ids of the bundled samples. */
export const SAMPLE_IDS = SAMPLES.map((s) => s.id);

/**
 * Parses and validates a bundled sample. Throws if the sample does not
 * validate, which would be a bug in the shipped data.
 */
export function loadSample(id: string): HabPlan {
  const sample = SAMPLES.find((s) => s.id === id);
  if (!sample) throw new Error(`Unknown sample "${id}".`);
  const result = parseHabPlan(sample.json);
  if (!result.plan || !result.ok) {
    const first = result.issues.find((i) => i.severity === "error");
    throw new Error(`Sample "${id}" is invalid: ${first?.message ?? "unknown error"}`);
  }
  return result.plan;
}

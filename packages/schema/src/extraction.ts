import { z } from "zod";
import { OpeningKindSchema, WallKindSchema } from "./schema";

/**
 * What vision models are allowed to return (PLAN.md §6.2). Models never emit a
 * `HabPlan` or any mesh: each pass has its own small, strict schema, and
 * `plan-tools` turns the result into a `HabPlan` deterministically.
 *
 * Every coordinate here is in **normalized image units**: 0–1000 along the
 * image's longest side, origin at the top-left corner, y pointing down.
 *
 * The schemas are written for the strictest structured-output modes (OpenAI
 * strict, Anthropic `output_config.format`, Gemini `responseJsonSchema`):
 * every object property is required (optional values are `null`), there are
 * no tuples and no recursion. Range limits (`min`, `max`, `length`) are kept
 * for client-side validation; the provider schema strips them (see
 * `@habai/ai` `toProviderSchema`).
 */

/** Longest-side extent of the normalized coordinate space. */
export const NORMALIZED_EXTENT = 1000;

/** `[x, y]` in normalized image units. */
export const NPointSchema = z
  .array(
    z
      .number()
      .min(-50)
      .max(NORMALIZED_EXTENT + 50),
  )
  .length(2)
  .describe("[x, y] in normalized image units: 0-1000 on the longest side, origin top-left");
export type NPoint = [number, number];

const Confidence = z
  .number()
  .min(0)
  .max(1)
  .describe("0-1: how sure you are this element exists exactly as given");

/** Units the drawing's annotations are written in. */
export const PlanUnitsSchema = z.enum(["m", "cm", "mm", "ft-in", "unknown"]);
export type PlanUnits = z.infer<typeof PlanUnitsSchema>;

/** A printed dimension line: its two witness ends and its text. */
export const DimensionReadSchema = z.strictObject({
  text: z.string().describe("The annotation exactly as printed, e.g. 10'-6\" or 3200 or 3.20"),
  a: NPointSchema.describe("Start of the dimension line"),
  b: NPointSchema.describe("End of the dimension line"),
});
export type DimensionRead = z.infer<typeof DimensionReadSchema>;

/** A room label as read in Pass A. */
export const RoomReadSchema = z.strictObject({
  label: z.string().describe("The room name exactly as printed"),
  at: NPointSchema.describe("Centre of the label text"),
  sizeText: z
    .string()
    .nullable()
    .describe("Printed room size such as 10'-6\" x 12' or 3.0 x 3.6, or null"),
  areaText: z.string().nullable().describe("Printed area such as 120 sq ft or 11.2 m2, or null"),
});
export type RoomRead = z.infer<typeof RoomReadSchema>;

/** Pass A: a global read of the drawing. */
export const PassAResultSchema = z.strictObject({
  isFloorPlan: z.boolean().describe("False if the image is not an architectural floor plan"),
  storeyCount: z.int().min(0).max(10).describe("Number of distinct storey plans drawn"),
  units: PlanUnitsSchema,
  title: z.string().nullable().describe("Drawing title, or null"),
  bbox: z
    .strictObject({ min: NPointSchema, max: NPointSchema })
    .describe("Bounding box of the building outline, excluding title blocks and margins"),
  dimensions: z.array(DimensionReadSchema).max(80),
  scaleBar: z
    .strictObject({ text: z.string(), a: NPointSchema, b: NPointSchema })
    .nullable()
    .describe("A drawn scale bar: its printed length and its two ends, or null"),
  rooms: z.array(RoomReadSchema).max(60),
  notes: z.string().describe("Anything that will make geometry extraction hard, or empty"),
});
export type PassAResult = z.infer<typeof PassAResultSchema>;

/** A wall centreline in normalized units. */
export const RawWallSchema = z.strictObject({
  id: z.string().min(1).describe("Stable id such as w1, w2"),
  a: NPointSchema,
  b: NPointSchema,
  thickness: z.number().min(0.5).max(60).describe("Wall thickness in normalized units"),
  kind: WallKindSchema,
  confidence: Confidence,
});
export type RawWall = z.infer<typeof RawWallSchema>;

/** A door or window placed on a wall, in normalized units. */
export const RawOpeningSchema = z.strictObject({
  id: z.string().min(1).describe("Stable id such as d1, win1"),
  wallId: z.string().min(1).describe("Id of the wall the opening sits in"),
  kind: OpeningKindSchema,
  offset: z.number().min(0).describe("Distance from the wall's a end to the opening centre"),
  width: z.number().min(1).max(400).describe("Clear width of the opening along the wall"),
  swing: z
    .strictObject({
      hinge: z.enum(["a", "b"]).describe("Wall end the hinge is nearest to"),
      side: z
        .enum(["left", "right"])
        .describe("Side of the wall, looking from a to b, the leaf swings into"),
      inward: z.boolean(),
    })
    .nullable()
    .describe("Door swing from the drawn arc, or null for windows and openings without one"),
  confidence: Confidence,
});
export type RawOpening = z.infer<typeof RawOpeningSchema>;

/** A staircase run, in normalized units. */
export const RawStairSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(["straight", "L", "U", "spiral"]),
  path: z.array(NPointSchema).min(2).max(8).describe("Walking line from bottom to top"),
  width: z.number().min(1).max(200),
  direction: z.enum(["up", "down"]),
});
export type RawStair = z.infer<typeof RawStairSchema>;

/** A fixed fixture symbol (WC, sink, counter), in normalized units. */
export const RawFixtureSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.string().min(1).describe("Short kind such as wc, basin, shower, sink, counter, hob"),
  at: NPointSchema,
  rotation: z.number().describe("Degrees clockwise on the image"),
});
export type RawFixture = z.infer<typeof RawFixtureSchema>;

/** Pass B: geometry. */
export const PassBResultSchema = z.strictObject({
  walls: z.array(RawWallSchema).max(400),
  openings: z.array(RawOpeningSchema).max(200),
  stairs: z.array(RawStairSchema).max(10),
  fixtures: z.array(RawFixtureSchema).max(100),
});
export type PassBResult = z.infer<typeof PassBResultSchema>;

/** A room label with an id, as held in a {@link RawPlan}. */
export const RawRoomSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string(),
  at: NPointSchema,
  confidence: Confidence,
});
export type RawRoom = z.infer<typeof RawRoomSchema>;

/**
 * The model-facing plan: Pass A rooms plus Pass B geometry, still in
 * normalized units. Pass C patches this document; `plan-tools` converts it.
 */
export const RawPlanSchema = z.strictObject({
  walls: z.array(RawWallSchema),
  openings: z.array(RawOpeningSchema),
  rooms: z.array(RawRoomSchema),
  stairs: z.array(RawStairSchema),
  fixtures: z.array(RawFixtureSchema),
});
export type RawPlan = z.infer<typeof RawPlanSchema>;

/** One restricted JSON Patch operation, as a model may write it. */
export const RawPatchOpSchema = z.strictObject({
  op: z.enum(["add", "remove", "replace"]),
  path: z
    .string()
    .describe(
      "JSON Pointer into the plan, e.g. /walls/- to append, /walls/3 to replace or remove, /openings/2/offset",
    ),
  value: z
    .union([
      RawWallSchema,
      RawOpeningSchema,
      RawRoomSchema,
      NPointSchema,
      z.number(),
      z.string(),
      z.boolean(),
      z.null(),
    ])
    .describe("New value for add and replace; null for remove"),
});
export type RawPatchOp = z.infer<typeof RawPatchOpSchema>;

/** Pass C: self-critique as a patch on the {@link RawPlan}. */
export const PassCResultSchema = z.strictObject({
  done: z.boolean().describe("True when the overlay already matches the drawing"),
  issues: z
    .array(
      z.strictObject({
        message: z.string(),
        at: NPointSchema.nullable(),
      }),
    )
    .max(40),
  patch: z.array(RawPatchOpSchema).max(60),
});
export type PassCResult = z.infer<typeof PassCResultSchema>;

/** Every model-facing schema, by pass. */
export const PASS_SCHEMAS = {
  "pass-a": PassAResultSchema,
  "pass-b": PassBResultSchema,
  "pass-c": PassCResultSchema,
} as const;
export type PassId = keyof typeof PASS_SCHEMAS;

/**
 * JSON Schema (draft 2020-12) of one pass's output, with every constraint
 * kept. Provider adapters strip the keywords their structured-output mode
 * does not accept; the full Zod schema validates the result afterwards.
 */
export function passJsonSchema(pass: PassId): Record<string, unknown> {
  return z.toJSONSchema(PASS_SCHEMAS[pass], { target: "draft-2020-12", io: "output" }) as Record<
    string,
    unknown
  >;
}

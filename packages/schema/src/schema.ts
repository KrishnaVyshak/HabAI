import { z } from "zod";

/**
 * The HabPlan contract (PLAN.md §5). Units are metres after calibration. Plan
 * `(x, y)` maps to 3D `(x, z)` with Y up. Everything AI-derived carries
 * `confidence` (0–1) and `source`.
 */

/** Current schema version. Bump together with a migration in `migrate.ts`. */
export const HABPLAN_VERSION = "1" as const;

/** A 2D point `[x, y]` in plan metres. */
export const Vec2Schema = z.tuple([z.number(), z.number()]);
export type Vec2 = z.infer<typeof Vec2Schema>;

const Id = z.string().min(1);
const Confidence = z.number().min(0).max(1);

/** Where an element came from. */
export const SourceSchema = z.enum(["ai", "cv", "user", "derived"]);
export type Source = z.infer<typeof SourceSchema>;

/** A catalog material id, for example `"plaster-white"`. */
export const MaterialRefSchema = z.string().min(1);
export type MaterialRef = z.infer<typeof MaterialRefSchema>;

/** Every room type the engine and the AI agree on, including regional ones. */
export const ROOM_TYPES = [
  "living",
  "dining",
  "kitchen",
  "bedroom",
  "master-bedroom",
  "bathroom",
  "toilet",
  "utility",
  "store",
  "balcony",
  "sit-out",
  "porch",
  "pooja",
  "study",
  "garage",
  "courtyard",
  "corridor",
  "staircase",
  "other",
] as const;
export const RoomTypeSchema = z.enum(ROOM_TYPES);
export type RoomType = z.infer<typeof RoomTypeSchema>;

export const WallKindSchema = z.enum(["exterior", "interior", "partition", "parapet", "compound"]);
export type WallKind = z.infer<typeof WallKindSchema>;

export const WallSchema = z.strictObject({
  id: Id,
  a: Vec2Schema,
  b: Vec2Schema,
  thickness: z.number().positive(),
  kind: WallKindSchema,
  /** Arc sagitta ratio. Reserved: the Phase 1 engine builds straight walls only. */
  bulge: z.number().optional(),
  /** Overrides the storey height (parapets, compound walls). */
  height: z.number().positive().optional(),
  material: MaterialRefSchema.optional(),
  confidence: Confidence,
  source: SourceSchema,
});
export type Wall = z.infer<typeof WallSchema>;

export const OpeningKindSchema = z.enum([
  "door",
  "window",
  "sliding",
  "french",
  "archway",
  "garage",
]);
export type OpeningKind = z.infer<typeof OpeningKindSchema>;

export const SwingSchema = z.strictObject({
  /** Which wall end the hinge is nearest to. */
  hinge: z.enum(["a", "b"]),
  /** Which side of the wall (looking from `a` to `b`) the leaf opens towards. */
  side: z.enum(["left", "right"]),
  inward: z.boolean(),
});
export type Swing = z.infer<typeof SwingSchema>;

export const OpeningSchema = z.strictObject({
  id: Id,
  wallId: Id,
  kind: OpeningKindSchema,
  /** Metres from `wall.a` to the opening centre, along the wall. */
  offset: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  /** Height of the bottom of the opening above the storey floor. */
  sill: z.number().min(0),
  swing: SwingSchema.optional(),
  confidence: Confidence,
  source: SourceSchema,
});
export type Opening = z.infer<typeof OpeningSchema>;

export const RoomSchema = z.strictObject({
  id: Id,
  label: z.string(),
  type: RoomTypeSchema,
  /** Explicit outline. Normally omitted: the polygon is derived from the wall graph. */
  polygon: z.array(Vec2Schema).min(3).optional(),
  /** A point inside the room (the label position on the plan), used to match a derived face. */
  at: Vec2Schema.optional(),
  floorMaterial: MaterialRefSchema.optional(),
  confidence: Confidence,
  source: SourceSchema,
});
export type Room = z.infer<typeof RoomSchema>;

export const StairSchema = z.strictObject({
  id: Id,
  kind: z.enum(["straight", "L", "U", "spiral"]),
  path: z.array(Vec2Schema).min(2),
  width: z.number().positive(),
  rise: z.number().positive(),
  direction: z.enum(["up", "down"]),
  toStorey: Id,
});
export type Stair = z.infer<typeof StairSchema>;

export const FixtureSchema = z.strictObject({
  id: Id,
  kind: z.string().min(1),
  at: Vec2Schema,
  rotation: z.number(),
  roomId: Id.optional(),
});
export type Fixture = z.infer<typeof FixtureSchema>;

export const StoreySchema = z.strictObject({
  id: Id,
  name: z.string(),
  elevation: z.number().default(0),
  height: z.number().positive().default(3.0),
  slabThickness: z.number().positive().default(0.15),
  walls: z.array(WallSchema),
  openings: z.array(OpeningSchema).default([]),
  rooms: z.array(RoomSchema).default([]),
  stairs: z.array(StairSchema).default([]),
  fixtures: z.array(FixtureSchema).default([]),
});
export type Storey = z.infer<typeof StoreySchema>;

export const ScaleMethodSchema = z.enum([
  "dimension",
  "scalebar",
  "room-area",
  "door-heuristic",
  "user",
  "default",
]);

export const MetaSchema = z.strictObject({
  title: z.string().optional(),
  source: z.strictObject({
    width: z.number().positive(),
    height: z.number().positive(),
    fileHash: z.string().optional(),
  }),
  scale: z.strictObject({
    pxPerMeter: z.number().positive(),
    method: ScaleMethodSchema,
    confidence: Confidence,
  }),
  /** Plan-up versus true north, in degrees clockwise. */
  northDeg: z.number().default(0),
  location: z
    .strictObject({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
    .optional(),
  extractor: z
    .strictObject({ provider: z.string(), model: z.string(), promptVersion: z.string() })
    .optional(),
});
export type Meta = z.infer<typeof MetaSchema>;

/** The whole plan. Parse with {@link parseHabPlan} rather than this schema directly. */
export const HabPlanSchema = z.strictObject({
  version: z.literal(HABPLAN_VERSION),
  meta: MetaSchema,
  storeys: z.array(StoreySchema).min(1),
});

/** A parsed plan, with defaults applied. */
export type HabPlan = z.infer<typeof HabPlanSchema>;
/** A plan as written by hand or by a model, before defaults are applied. */
export type HabPlanInput = z.input<typeof HabPlanSchema>;

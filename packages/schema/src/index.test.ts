import { describe, expect, it } from "vitest";
import {
  habPlanJsonSchema,
  migrate,
  parseHabPlan,
  roomTypeFromLabel,
  type HabPlan,
  type IssueCode,
} from "./index";
import { boxPlan, opening, room, wall } from "./test-fixtures";

/** Parses a plan that must have a valid shape, then returns its issue codes. */
function codesOf(input: unknown): IssueCode[] {
  return parseHabPlan(input).issues.map((i) => i.code);
}

function storeyOf(input: ReturnType<typeof boxPlan>) {
  return input.storeys[0]!;
}

describe("schema shape", () => {
  it("accepts a valid plan and applies defaults", () => {
    const result = parseHabPlan(boxPlan());
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
    const s = (result.plan as HabPlan).storeys[0]!;
    expect(s.height).toBe(3);
    expect(s.slabThickness).toBe(0.15);
    expect(s.elevation).toBe(0);
    expect(s.stairs).toEqual([]);
    expect(result.plan?.meta.northDeg).toBe(0);
  });

  it("rejects unknown keys, bad enums and out-of-range confidence", () => {
    const p = boxPlan();
    (storeyOf(p).walls[0] as unknown as Record<string, unknown>).colour = "red";
    expect(codesOf(p)).toContain("schema");

    const q = boxPlan();
    (storeyOf(q).rooms![0] as unknown as Record<string, unknown>).type = "ballroom";
    expect(parseHabPlan(q).ok).toBe(false);

    const r = boxPlan();
    storeyOf(r).walls[0]!.confidence = 1.5;
    expect(parseHabPlan(r).ok).toBe(false);
  });

  it("rejects an unknown version without throwing", () => {
    const result = parseHabPlan({ ...boxPlan(), version: "99" });
    expect(result.ok).toBe(false);
    expect(result.issues[0]?.path).toEqual(["version"]);
  });

  it("migrate leaves current-version plans and non-objects untouched", () => {
    const p = boxPlan();
    expect(migrate(p)).toBe(p);
    expect(migrate(null)).toBe(null);
  });
});

describe("JSON Schema export", () => {
  it("is draft 2020-12 and matches the checked-in file", async () => {
    const schema = habPlanJsonSchema();
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    await expect(JSON.stringify(schema, null, 2) + "\n").toMatchFileSnapshot(
      "../habplan.schema.json",
    );
  });
});

describe("validator: wall length", () => {
  it("flags zero-length walls as errors", () => {
    const p = boxPlan();
    storeyOf(p).walls.push(wall("w5", [1, 1], [1, 1.005]));
    const result = parseHabPlan(p);
    expect(result.ok).toBe(false);
    expect(result.issues.map((i) => i.code)).toContain("wall-zero-length");
  });
});

describe("validator: collinear overlap", () => {
  it("flags a duplicate wall", () => {
    const p = boxPlan();
    storeyOf(p).walls.push(wall("dup", [4, 0], [0, 0]));
    expect(codesOf(p)).toContain("wall-overlap");
  });

  it("flags a near-duplicate partial overlap", () => {
    const p = boxPlan();
    storeyOf(p).walls.push(wall("near", [1, 0.01], [3, 0.01]));
    expect(codesOf(p)).toContain("wall-overlap");
  });

  it("does not flag collinear walls that only touch end to end", () => {
    const p = boxPlan();
    const s = storeyOf(p);
    s.walls[0] = wall("w1", [0, 0], [2, 0]);
    s.walls.push(wall("w1b", [2, 0], [4, 0]));
    s.openings = [];
    expect(codesOf(p)).not.toContain("wall-overlap");
  });
});

describe("validator: wall graph gaps", () => {
  it("reports an unclosed corner with its location", () => {
    const p = boxPlan();
    storeyOf(p).walls[1] = wall("w2", [4, 0.4], [4, 3]);
    const gaps = parseHabPlan(p).issues.filter((i) => i.code === "wall-gap");
    expect(gaps.map((g) => g.at)).toEqual([
      [4, 0],
      [4, 0.4],
    ]);
    expect(gaps.every((g) => g.severity === "warning")).toBe(true);
    expect(gaps[1]?.message).toContain("0.40 m");
  });

  it("accepts T-junctions onto a wall's interior", () => {
    const p = boxPlan();
    storeyOf(p).walls.push(wall("t", [2, 0], [2, 3], { kind: "interior", thickness: 0.15 }));
    storeyOf(p).openings = [opening("d1", "w1", 1)];
    expect(codesOf(p)).not.toContain("wall-gap");
  });

  it("does not report free-standing compound walls", () => {
    const p = boxPlan();
    storeyOf(p).walls.push(wall("c", [-3, -3], [7, -3], { kind: "compound", height: 1.5 }));
    expect(codesOf(p)).not.toContain("wall-gap");
  });
});

describe("validator: openings", () => {
  it("flags an opening that runs past the wall end", () => {
    const p = boxPlan();
    storeyOf(p).openings = [opening("d1", "w1", 3.7)];
    expect(codesOf(p)).toContain("opening-outside-wall");
  });

  it("flags overlapping openings on one wall", () => {
    const p = boxPlan();
    storeyOf(p).openings = [
      opening("d1", "w1", 1.5),
      opening("win", "w1", 2.2, { kind: "window", sill: 0.9, height: 1.2 }),
    ];
    const result = parseHabPlan(p);
    expect(result.issues.map((i) => i.code)).toContain("opening-overlap");
    expect(result.ok).toBe(false);
  });

  it("allows openings that just touch", () => {
    const p = boxPlan();
    storeyOf(p).openings = [opening("d1", "w1", 1), opening("d2", "w1", 1.9)];
    expect(codesOf(p)).not.toContain("opening-overlap");
  });

  it("flags an unknown wall id and an opening taller than its wall", () => {
    const p = boxPlan();
    storeyOf(p).openings = [
      opening("d1", "nope", 1),
      opening("d2", "w2", 1.5, { sill: 1, height: 2.5 }),
    ];
    const codes = codesOf(p);
    expect(codes).toContain("opening-unknown-wall");
    expect(codes).toContain("opening-too-tall");
  });
});

describe("validator: room labels", () => {
  it.each([
    ["Living", "living"],
    ["HALL", "living"],
    ["M. Bed Room", "master-bedroom"],
    ["Bed Room 2", "bedroom"],
    ["Kit.", "kitchen"],
    ["W.C.", "toilet"],
    ["Wash room", "bathroom"],
    ["Sit-out", "sit-out"],
    ["Puja", "pooja"],
    ["Work Area", "utility"],
    ["Car porch", "porch"],
  ] as const)("maps %s to %s", (label, type) => {
    expect(roomTypeFromLabel(label)).toBe(type);
  });

  it("returns undefined for an unknown label", () => {
    expect(roomTypeFromLabel("Zzz")).toBeUndefined();
  });

  it("warns when the label contradicts the type", () => {
    const p = boxPlan();
    storeyOf(p).rooms = [room("r1", "Kitchen", "bedroom")];
    const issue = parseHabPlan(p).issues.find((i) => i.code === "room-label-mismatch");
    expect(issue?.severity).toBe("warning");
  });

  it("warns when an unknown label has type other, and accepts it when typed", () => {
    const p = boxPlan();
    storeyOf(p).rooms = [room("r1", "Zzz", "other")];
    expect(codesOf(p)).toContain("room-label-unknown");
    storeyOf(p).rooms = [room("r1", "Zzz", "study")];
    expect(codesOf(p)).toEqual([]);
  });
});

describe("validator: unit sanity (warnings only)", () => {
  it("warns on thickness, door width and ceiling height out of range", () => {
    const p = boxPlan();
    const s = storeyOf(p);
    s.walls[0]!.thickness = 0.8;
    s.openings = [opening("d1", "w1", 2, { width: 1.6 })];
    s.height = 5;
    const result = parseHabPlan(p);
    const codes = result.issues.map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining(["wall-thickness-range", "door-width-range", "ceiling-height-range"]),
    );
    expect(result.ok).toBe(true);
  });
});

describe("validator: ids", () => {
  it("flags ids reused across element kinds and storeys", () => {
    const p = boxPlan();
    storeyOf(p).rooms = [room("w1", "Living", "living")];
    expect(codesOf(p)).toContain("duplicate-id");
  });
});

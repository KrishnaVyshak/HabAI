import { cross, distance, distanceToSegment, dot, sub } from "./geometry";
import { roomTypeFromLabel } from "./room-label";
import type { HabPlan, Opening, Storey, Vec2, Wall } from "./schema";

/** Machine-readable issue codes. */
export type IssueCode =
  | "schema"
  | "duplicate-id"
  | "wall-zero-length"
  | "wall-overlap"
  | "wall-gap"
  | "opening-unknown-wall"
  | "opening-outside-wall"
  | "opening-overlap"
  | "opening-too-tall"
  | "room-label-unknown"
  | "room-label-mismatch"
  | "wall-thickness-range"
  | "door-width-range"
  | "ceiling-height-range";

/**
 * One problem found in a plan. Errors make a plan unbuildable; warnings are
 * shown to the user (for example as review highlights) but do not block.
 */
export interface ValidationIssue {
  code: IssueCode;
  severity: "error" | "warning";
  message: string;
  /** Path into the plan, for example `["storeys", 0, "walls", 3]`. */
  path: (string | number)[];
  /** Location on the plan in metres, when the issue has one. */
  at?: Vec2;
}

/** Tolerances, in metres. */
export const TOLERANCE = {
  /** Two points closer than this are the same point. */
  join: 0.02,
  /** Shorter than this is a zero-length wall. */
  minWallLength: 0.01,
  /** Overlaps and protrusions smaller than this are ignored. */
  overlap: 0.005,
} as const;

/** Sanity ranges that only produce warnings (CLAUDE.md, HabPlan contract). */
export const SANITY = {
  wallThickness: [0.05, 0.5],
  doorWidth: [0.6, 1.2],
  ceilingHeight: [2.2, 4.5],
} as const;

/** Wall kinds that may legitimately stand free, so loose ends are not gaps. */
const FREESTANDING_KINDS = new Set<Wall["kind"]>(["parapet", "compound"]);

function wallLength(w: Wall): number {
  return distance(w.a, w.b);
}

/** Effective wall height: its own override, or the storey height. */
export function wallHeight(wall: Wall, storey: Pick<Storey, "height">): number {
  return wall.height ?? storey.height;
}

function checkIds(
  storey: Storey,
  base: (string | number)[],
  seen: Map<string, string>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const groups = [
    ["walls", storey.walls],
    ["openings", storey.openings],
    ["rooms", storey.rooms],
    ["stairs", storey.stairs],
    ["fixtures", storey.fixtures],
  ] as const;
  for (const [key, items] of groups) {
    items.forEach((item, i) => {
      const previous = seen.get(item.id);
      if (previous !== undefined) {
        issues.push({
          code: "duplicate-id",
          severity: "error",
          message: `Id "${item.id}" is used more than once (first at ${previous}).`,
          path: [...base, key, i, "id"],
        });
      } else {
        seen.set(item.id, [...base, key, i].join("."));
      }
    });
  }
  return issues;
}

function checkWalls(storey: Storey, base: (string | number)[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { walls } = storey;

  walls.forEach((w, i) => {
    if (wallLength(w) < TOLERANCE.minWallLength) {
      issues.push({
        code: "wall-zero-length",
        severity: "error",
        message: `Wall ${w.id} has (near) zero length.`,
        path: [...base, "walls", i],
        at: w.a,
      });
    }
    const [tMin, tMax] = SANITY.wallThickness;
    if (w.thickness < tMin || w.thickness > tMax) {
      issues.push({
        code: "wall-thickness-range",
        severity: "warning",
        message: `Wall ${w.id} is ${w.thickness} m thick, outside the usual ${tMin}–${tMax} m.`,
        path: [...base, "walls", i, "thickness"],
        at: w.a,
      });
    }
  });

  // Collinear overlaps: parallel, on the same line, and sharing more than a sliver.
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i]!;
    const len = wallLength(w);
    if (len < TOLERANCE.minWallLength) continue;
    const u: Vec2 = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
    for (let j = i + 1; j < walls.length; j++) {
      const v = walls[j]!;
      if (wallLength(v) < TOLERANCE.minWallLength) continue;
      const offA = Math.abs(cross(u, sub(v.a, w.a)));
      const offB = Math.abs(cross(u, sub(v.b, w.a)));
      if (offA > TOLERANCE.join || offB > TOLERANCE.join) continue;
      const s0 = dot(u, sub(v.a, w.a));
      const s1 = dot(u, sub(v.b, w.a));
      const overlap = Math.min(len, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1));
      if (overlap > TOLERANCE.join) {
        issues.push({
          code: "wall-overlap",
          severity: "error",
          message: `Walls ${w.id} and ${v.id} overlap along ${overlap.toFixed(2)} m.`,
          path: [...base, "walls", j],
          at: v.a,
        });
      }
    }
  }

  // Loose ends: an endpoint that touches no other wall leaves the graph open.
  walls.forEach((w, i) => {
    if (FREESTANDING_KINDS.has(w.kind)) return;
    for (const end of ["a", "b"] as const) {
      const p = w[end];
      let touches = false;
      let nearest = Infinity;
      for (const v of walls) {
        if (v === w) continue;
        if (distanceToSegment(p, v.a, v.b) <= TOLERANCE.join) {
          touches = true;
          break;
        }
        nearest = Math.min(nearest, distanceToSegment(p, v.a, v.b));
      }
      if (!touches) {
        const hint = Number.isFinite(nearest)
          ? ` The nearest wall is ${nearest.toFixed(2)} m away.`
          : "";
        issues.push({
          code: "wall-gap",
          severity: "warning",
          message: `End ${end} of wall ${w.id} is not connected to another wall.${hint}`,
          path: [...base, "walls", i, end],
          at: p,
        });
      }
    }
  });

  return issues;
}

function checkOpenings(storey: Storey, base: (string | number)[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const wallsById = new Map(storey.walls.map((w) => [w.id, w]));
  const byWall = new Map<string, { opening: Opening; index: number }[]>();

  storey.openings.forEach((o, i) => {
    const path = [...base, "openings", i];
    const wall = wallsById.get(o.wallId);
    if (!wall) {
      issues.push({
        code: "opening-unknown-wall",
        severity: "error",
        message: `Opening ${o.id} refers to unknown wall "${o.wallId}".`,
        path: [...path, "wallId"],
      });
      return;
    }
    const len = wallLength(wall);
    const start = o.offset - o.width / 2;
    const end = o.offset + o.width / 2;
    const t = Math.max(0, Math.min(1, len > 0 ? o.offset / len : 0));
    const at: Vec2 = [
      wall.a[0] + (wall.b[0] - wall.a[0]) * t,
      wall.a[1] + (wall.b[1] - wall.a[1]) * t,
    ];
    if (start < -TOLERANCE.overlap || end > len + TOLERANCE.overlap) {
      issues.push({
        code: "opening-outside-wall",
        severity: "error",
        message: `Opening ${o.id} spans ${start.toFixed(2)}–${end.toFixed(2)} m but wall ${wall.id} is ${len.toFixed(2)} m long.`,
        path: [...path, "offset"],
        at,
      });
    }
    const top = o.sill + o.height;
    const h = wallHeight(wall, storey);
    if (top > h + TOLERANCE.overlap) {
      issues.push({
        code: "opening-too-tall",
        severity: "error",
        message: `Opening ${o.id} reaches ${top.toFixed(2)} m but wall ${wall.id} is ${h.toFixed(2)} m tall.`,
        path: [...path, "height"],
        at,
      });
    }
    if (o.kind === "door") {
      const [dMin, dMax] = SANITY.doorWidth;
      if (o.width < dMin || o.width > dMax) {
        issues.push({
          code: "door-width-range",
          severity: "warning",
          message: `Door ${o.id} is ${o.width} m wide, outside the usual ${dMin}–${dMax} m.`,
          path: [...path, "width"],
          at,
        });
      }
    }
    const list = byWall.get(wall.id) ?? [];
    list.push({ opening: o, index: i });
    byWall.set(wall.id, list);
  });

  for (const [wallId, list] of byWall) {
    const sorted = [...list].sort((p, q) => p.opening.offset - q.opening.offset);
    for (let k = 1; k < sorted.length; k++) {
      const prev = sorted[k - 1]!.opening;
      const cur = sorted[k]!;
      const gap = cur.opening.offset - cur.opening.width / 2 - (prev.offset + prev.width / 2);
      if (gap < -TOLERANCE.overlap) {
        issues.push({
          code: "opening-overlap",
          severity: "error",
          message: `Openings ${prev.id} and ${cur.opening.id} overlap by ${(-gap).toFixed(2)} m on wall ${wallId}.`,
          path: [...base, "openings", cur.index],
        });
      }
    }
  }
  return issues;
}

function checkRooms(storey: Storey, base: (string | number)[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  storey.rooms.forEach((r, i) => {
    const mapped = roomTypeFromLabel(r.label);
    if (mapped === undefined) {
      if (r.type !== "other") return;
      issues.push({
        code: "room-label-unknown",
        severity: "warning",
        message: `Room label "${r.label}" does not map to a known room type.`,
        path: [...base, "rooms", i, "label"],
        ...(r.at ? { at: r.at } : {}),
      });
      return;
    }
    const compatible =
      mapped === r.type ||
      (mapped === "bedroom" && r.type === "master-bedroom") ||
      (mapped === "bathroom" && r.type === "toilet") ||
      (mapped === "toilet" && r.type === "bathroom");
    if (!compatible) {
      issues.push({
        code: "room-label-mismatch",
        severity: "warning",
        message: `Room "${r.label}" reads as ${mapped} but has type ${r.type}.`,
        path: [...base, "rooms", i, "type"],
        ...(r.at ? { at: r.at } : {}),
      });
    }
  });
  return issues;
}

/**
 * Checks one storey beyond the Zod shape: wall lengths, overlaps and loose
 * ends, opening fit and overlap, room labels, and unit sanity ranges.
 */
export function validateStorey(
  storey: Storey,
  storeyIndex = 0,
  seenIds = new Map<string, string>(),
): ValidationIssue[] {
  const base = ["storeys", storeyIndex];
  const issues = [
    ...checkIds(storey, base, seenIds),
    ...checkWalls(storey, base),
    ...checkOpenings(storey, base),
    ...checkRooms(storey, base),
  ];
  const [hMin, hMax] = SANITY.ceilingHeight;
  if (storey.height < hMin || storey.height > hMax) {
    issues.push({
      code: "ceiling-height-range",
      severity: "warning",
      message: `Storey ${storey.id} is ${storey.height} m tall, outside the usual ${hMin}–${hMax} m.`,
      path: [...base, "height"],
    });
  }
  return issues;
}

/** Runs {@link validateStorey} on every storey. Ids must be unique across the plan. */
export function validatePlan(plan: HabPlan): ValidationIssue[] {
  const seen = new Map<string, string>();
  return plan.storeys.flatMap((s, i) => validateStorey(s, i, seen));
}

/** True when no issue is an error. */
export function isBuildable(issues: readonly ValidationIssue[]): boolean {
  return issues.every((i) => i.severity !== "error");
}

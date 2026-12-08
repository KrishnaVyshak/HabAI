import { wallHeight, type Opening, type Storey, type Vec2 } from "@habai/schema";
import type { WallFootprint } from "@habai/plan-tools";
import type { MeshBuilder } from "./mesh-data";

/** Frame (casing) width and depth margin, in metres. */
export const FRAME = { width: 0.06, proud: 0.01 } as const;
/** Door leaf thickness and how far it is drawn open, in degrees. */
export const LEAF = { thickness: 0.04, openDeg: 75 } as const;
/** Glass pane thickness. */
export const GLASS_THICKNESS = 0.012;
/** Walls start this far below the finished floor, so they sit on the slab. */
export const FLOOR_EPS = 0.005;

/** The builders a storey writes wall-related geometry into, one per material. */
export interface WallTargets {
  wall: MeshBuilder;
  frame: MeshBuilder;
  door: MeshBuilder;
  glass: MeshBuilder;
}

/** Clips a polygon to the half-plane `dot(p − origin, dir) · sign ≥ limit · sign`. */
function clipHalfPlane(
  poly: Vec2[],
  origin: Vec2,
  dir: Vec2,
  limit: number,
  keepAbove: boolean,
): Vec2[] {
  const s = (p: Vec2) => (p[0] - origin[0]) * dir[0] + (p[1] - origin[1]) * dir[1];
  const inside = (p: Vec2) => (keepAbove ? s(p) >= limit : s(p) <= limit);
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const pIn = inside(p);
    const qIn = inside(q);
    if (pIn) out.push(p);
    if (pIn !== qIn) {
      const t = (limit - s(p)) / (s(q) - s(p));
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** The part of `poly` between distances `s0` and `s1` along the wall. */
function slice(poly: Vec2[], fp: WallFootprint, s0: number, s1: number): Vec2[] {
  let out = poly;
  if (Number.isFinite(s0)) out = clipHalfPlane(out, fp.origin, fp.dir, s0, true);
  if (Number.isFinite(s1) && out.length > 0) out = clipHalfPlane(out, fp.origin, fp.dir, s1, false);
  return out.length >= 3 ? out : [];
}

/** A rectangle in plan: centred on the wall axis at distance `s` with along-wall size and across-wall offset range. */
function wallRect(fp: WallFootprint, s0: number, s1: number, n0: number, n1: number): Vec2[] {
  const n: Vec2 = [-fp.dir[1], fp.dir[0]];
  const at = (s: number, k: number): Vec2 => [
    fp.origin[0] + fp.dir[0] * s + n[0] * k,
    fp.origin[1] + fp.dir[1] * s + n[1] * k,
  ];
  return [at(s0, n0), at(s1, n0), at(s1, n1), at(s0, n1)];
}

/** A rectangle with one edge from `hinge` along unit `u` of length `len`, and depth `depth` along unit `v`. */
function leafRect(hinge: Vec2, u: Vec2, v: Vec2, len: number, depth: number): Vec2[] {
  const p = (a: number, b: number): Vec2 => [
    hinge[0] + u[0] * a + v[0] * b,
    hinge[1] + u[1] * a + v[1] * b,
  ];
  return [p(0, 0), p(len, 0), p(len, depth), p(0, depth)];
}

/** Frame, glazing and leaves for one opening. */
function buildOpeningFittings(fp: WallFootprint, o: Opening, y0: number, t: WallTargets): void {
  if (o.kind === "archway") return;
  const half = fp.wall.thickness / 2 + FRAME.proud;
  const lo = o.offset - o.width / 2;
  const hi = o.offset + o.width / 2;
  const bottom = y0 + o.sill;
  const top = bottom + o.height;
  const f = FRAME.width;

  // Casing: two jambs and a head, plus a sill board for windows.
  t.frame.prism(wallRect(fp, lo, lo + f, -half, half), bottom, top);
  t.frame.prism(wallRect(fp, hi - f, hi, -half, half), bottom, top);
  t.frame.prism(wallRect(fp, lo + f, hi - f, -half, half), top - f, top);
  const glazedBottom = o.sill > 0 ? bottom + f : bottom;
  if (o.sill > 0) t.frame.prism(wallRect(fp, lo + f, hi - f, -half, half), bottom, bottom + f);

  const clearLo = lo + f;
  const clearHi = hi - f;
  const clearTop = top - f;
  const g = GLASS_THICKNESS / 2;
  const n: Vec2 = [-fp.dir[1], fp.dir[0]];
  const alongDir = fp.dir;

  switch (o.kind) {
    case "window":
      t.glass.prism(wallRect(fp, clearLo, clearHi, -g, g), glazedBottom, clearTop);
      return;
    case "sliding": {
      // Two overlapping glazed panels on separate tracks, shown closed.
      const w = (clearHi - clearLo) * 0.52;
      const track = 0.03;
      t.frame.prism(
        wallRect(fp, clearLo, clearLo + w, -track - 0.02, -track + 0.02),
        glazedBottom,
        clearTop,
      );
      t.frame.prism(
        wallRect(fp, clearHi - w, clearHi, track - 0.02, track + 0.02),
        glazedBottom,
        clearTop,
      );
      t.glass.prism(
        wallRect(fp, clearLo + 0.04, clearLo + w - 0.04, -track - g, -track + g),
        glazedBottom + 0.04,
        clearTop - 0.04,
      );
      t.glass.prism(
        wallRect(fp, clearHi - w + 0.04, clearHi - 0.04, track - g, track + g),
        glazedBottom + 0.04,
        clearTop - 0.04,
      );
      return;
    }
    case "garage":
      // Shown open (rolled up); the frame marks the opening.
      return;
    case "door":
    case "french": {
      const swing = o.swing ?? { hinge: "a", side: "left", inward: true };
      const sideSign = swing.side === "left" ? 1 : -1;
      const sideN: Vec2 = [n[0] * sideSign, n[1] * sideSign];
      const theta = (LEAF.openDeg * Math.PI) / 180;
      const leaves =
        o.kind === "french"
          ? [
              { hingeS: clearLo, closedDir: alongDir, len: (clearHi - clearLo) / 2 },
              {
                hingeS: clearHi,
                closedDir: [-alongDir[0], -alongDir[1]] as Vec2,
                len: (clearHi - clearLo) / 2,
              },
            ]
          : [
              swing.hinge === "a"
                ? { hingeS: clearLo, closedDir: alongDir, len: clearHi - clearLo }
                : {
                    hingeS: clearHi,
                    closedDir: [-alongDir[0], -alongDir[1]] as Vec2,
                    len: clearHi - clearLo,
                  },
            ];
      for (const leaf of leaves) {
        // Hinge on the wall face of the side the leaf opens towards.
        const faceOffset = fp.wall.thickness / 2;
        const hinge: Vec2 = [
          fp.origin[0] + fp.dir[0] * leaf.hingeS + sideN[0] * faceOffset,
          fp.origin[1] + fp.dir[1] * leaf.hingeS + sideN[1] * faceOffset,
        ];
        const u: Vec2 = [
          leaf.closedDir[0] * Math.cos(theta) + sideN[0] * Math.sin(theta),
          leaf.closedDir[1] * Math.cos(theta) + sideN[1] * Math.sin(theta),
        ];
        // Leaf thickness: perpendicular to the leaf, on the side facing its closed position.
        const perpU: Vec2 = [-u[1], u[0]];
        const flip = perpU[0] * leaf.closedDir[0] + perpU[1] * leaf.closedDir[1] < 0 ? -1 : 1;
        const v: Vec2 = [perpU[0] * flip, perpU[1] * flip];
        const target = o.kind === "french" ? t.glass : t.door;
        target.prism(
          leafRect(hinge, u, v, leaf.len, LEAF.thickness),
          bottom + 0.01,
          clearTop - 0.005,
        );
      }
      return;
    }
  }
}

/**
 * Extrudes one wall. Each footprint segment is cut along the wall at every
 * opening: full-height pieces between openings, and below-sill and above-head
 * pieces inside them. No boolean operations are involved.
 */
export function buildWall(
  fp: WallFootprint,
  openings: readonly Opening[],
  storey: Storey,
  t: WallTargets,
): void {
  const y0 = storey.elevation - FLOOR_EPS;
  const top = storey.elevation + wallHeight(fp.wall, storey);
  const sorted = [...openings].sort((p, q) => p.offset - q.offset);

  for (const seg of fp.segments) {
    let cursor = -Infinity;
    for (const o of sorted) {
      const lo = o.offset - o.width / 2;
      const hi = o.offset + o.width / 2;
      t.wall.prism(slice(seg.polygon, fp, cursor, lo), y0, top);
      const span = slice(seg.polygon, fp, lo, hi);
      if (span.length > 0) {
        if (o.sill > 0) t.wall.prism(span, y0, storey.elevation + o.sill);
        t.wall.prism(span, storey.elevation + o.sill + o.height, top);
      }
      cursor = hi;
    }
    t.wall.prism(slice(seg.polygon, fp, cursor, Infinity), y0, top);
  }
  for (const o of sorted) buildOpeningFittings(fp, o, storey.elevation, t);
}

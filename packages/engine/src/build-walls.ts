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

/**
 * A rectangle spanned from `origin` by `a0..a1` along unit `u` and `b0..b1`
 * along unit `v`.
 */
function rect(
  origin: Vec2,
  u: Vec2,
  v: Vec2,
  a0: number,
  a1: number,
  b0: number,
  b1: number,
): Vec2[] {
  const p = (a: number, b: number): Vec2 => [
    origin[0] + u[0] * a + v[0] * b,
    origin[1] + u[1] * a + v[1] * b,
  ];
  return [p(a0, b0), p(a1, b0), p(a1, b1), p(a0, b1)];
}

/** Width of the stiles and rails around a glazed panel. */
const PANEL_STILE = 0.05;

/**
 * A glazed panel (sliding panel or French leaf): a frame of two stiles and two
 * rails with a glass pane in its middle plane. The panel spans `0..len` along
 * `u` and `0..depth` along `v` from `origin`, between heights `yb` and `yt`.
 */
function glazedPanel(
  t: WallTargets,
  origin: Vec2,
  u: Vec2,
  v: Vec2,
  len: number,
  depth: number,
  yb: number,
  yt: number,
): void {
  const s = PANEL_STILE;
  t.frame.prism(rect(origin, u, v, 0, s, 0, depth), yb, yt);
  t.frame.prism(rect(origin, u, v, len - s, len, 0, depth), yb, yt);
  t.frame.prism(rect(origin, u, v, s, len - s, 0, depth), yb, yb + s);
  t.frame.prism(rect(origin, u, v, s, len - s, 0, depth), yt - s, yt);
  const mid = depth / 2;
  const g = GLASS_THICKNESS / 2;
  t.glass.prism(rect(origin, u, v, s, len - s, mid - g, mid + g), yb + s, yt - s);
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
  const n: Vec2 = [-fp.dir[1], fp.dir[0]];
  const along = fp.dir;
  const back: Vec2 = [-along[0], -along[1]];

  // Casing: two jambs and a head, plus a sill board when the opening is raised.
  t.frame.prism(rect(fp.origin, along, n, lo, lo + f, -half, half), bottom, top);
  t.frame.prism(rect(fp.origin, along, n, hi - f, hi, -half, half), bottom, top);
  t.frame.prism(rect(fp.origin, along, n, lo + f, hi - f, -half, half), top - f, top);
  if (o.sill > 0)
    t.frame.prism(rect(fp.origin, along, n, lo + f, hi - f, -half, half), bottom, bottom + f);

  const clearLo = lo + f;
  const clearHi = hi - f;
  const clearBottom = o.sill > 0 ? bottom + f : bottom;
  const clearTop = top - f;
  const g = GLASS_THICKNESS / 2;

  switch (o.kind) {
    case "window":
      t.glass.prism(rect(fp.origin, along, n, clearLo, clearHi, -g, g), clearBottom, clearTop);
      return;
    case "sliding": {
      // Two glazed panels on parallel tracks, overlapping at the middle, shown closed.
      const w = (clearHi - clearLo) * 0.52;
      const depth = 0.04;
      const at = (s: number, k: number): Vec2 => [
        fp.origin[0] + along[0] * s + n[0] * k,
        fp.origin[1] + along[1] * s + n[1] * k,
      ];
      glazedPanel(t, at(clearLo, -depth - 0.005), along, n, w, depth, clearBottom, clearTop);
      glazedPanel(t, at(clearHi - w, 0.005), along, n, w, depth, clearBottom, clearTop);
      return;
    }
    case "garage":
      // Shown open (rolled up); the casing marks the opening.
      return;
    case "door":
    case "french": {
      // `inward` is implied by `side`: the leaf opens towards that side of the wall.
      const swing = o.swing ?? { hinge: "a", side: "left", inward: true };
      const sideSign = swing.side === "left" ? 1 : -1;
      const sideN: Vec2 = [n[0] * sideSign, n[1] * sideSign];
      const theta = (LEAF.openDeg * Math.PI) / 180;
      const clear = clearHi - clearLo;
      const leaves =
        o.kind === "french"
          ? [
              { hingeS: clearLo, closedDir: along, len: clear / 2 },
              { hingeS: clearHi, closedDir: back, len: clear / 2 },
            ]
          : [
              swing.hinge === "a"
                ? { hingeS: clearLo, closedDir: along, len: clear }
                : { hingeS: clearHi, closedDir: back, len: clear },
            ];
      for (const leaf of leaves) {
        // Hinge on the wall face of the side the leaf opens towards.
        const faceOffset = fp.wall.thickness / 2;
        const hinge: Vec2 = [
          fp.origin[0] + along[0] * leaf.hingeS + sideN[0] * faceOffset,
          fp.origin[1] + along[1] * leaf.hingeS + sideN[1] * faceOffset,
        ];
        const u: Vec2 = [
          leaf.closedDir[0] * Math.cos(theta) + sideN[0] * Math.sin(theta),
          leaf.closedDir[1] * Math.cos(theta) + sideN[1] * Math.sin(theta),
        ];
        // Leaf thickness: perpendicular to the leaf, on the side facing its closed position.
        const perpU: Vec2 = [-u[1], u[0]];
        const flip = perpU[0] * leaf.closedDir[0] + perpU[1] * leaf.closedDir[1] < 0 ? -1 : 1;
        const v: Vec2 = [perpU[0] * flip, perpU[1] * flip];
        const yb = bottom + 0.01;
        const yt = clearTop - 0.005;
        if (o.kind === "french") glazedPanel(t, hinge, u, v, leaf.len, LEAF.thickness, yb, yt);
        else t.door.prism(rect(hinge, u, v, 0, leaf.len, 0, LEAF.thickness), yb, yt);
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
  // Split every piece's side faces at all sill and head heights of this wall.
  const levels = [
    ...new Set(
      sorted.flatMap((o) => [storey.elevation + o.sill, storey.elevation + o.sill + o.height]),
    ),
  ].sort((a, b) => a - b);

  const along = (p: Vec2) => (p[0] - fp.origin[0]) * fp.dir[0] + (p[1] - fp.origin[1]) * fp.dir[1];
  const cuts = sorted.flatMap((o) => [o.offset - o.width / 2, o.offset + o.width / 2]);
  const eps = 1e-7;

  for (const seg of fp.segments) {
    const ss = seg.polygon.map(along);
    const sMin = Math.min(...ss);
    const sMax = Math.max(...ss);
    /** True where this wall segment has material at distance `s` and height `y`. */
    const solidAt = (s: number, y: number) =>
      s > sMin &&
      s < sMax &&
      !sorted.some((o) => {
        const lo = o.offset - o.width / 2;
        const hi = o.offset + o.width / 2;
        const sill = storey.elevation + o.sill;
        // Openings at floor level have no sill piece: they cut down to the slab.
        const bottom = o.sill > 0 ? sill : -Infinity;
        return s > lo && s < hi && y > bottom && y < sill + o.height;
      });
    /** A side band on a cut plane is hidden when the piece across the plane is solid there. */
    const hidden = (p: Vec2, q: Vec2, ya: number, yb: number) => {
      const sp = along(p);
      if (Math.abs(sp - along(q)) > eps || !cuts.some((c) => Math.abs(c - sp) <= eps)) return false;
      // Outward normal of a counter-clockwise edge is its right-hand normal.
      const outward = Math.sign((q[1] - p[1]) * fp.dir[0] - (q[0] - p[0]) * fp.dir[1]);
      return solidAt(sp + outward * 1e-4, (ya + yb) / 2);
    };
    const piece = (poly: Vec2[], ya: number, yb: number) =>
      t.wall.prism(poly, ya, yb, { levels, hidden, solid: false });

    // All pieces of one segment form a single closed solid.
    t.wall.beginSolid();
    let cursor = -Infinity;
    for (const o of sorted) {
      const lo = o.offset - o.width / 2;
      const hi = o.offset + o.width / 2;
      piece(slice(seg.polygon, fp, cursor, lo), y0, top);
      const span = slice(seg.polygon, fp, lo, hi);
      if (span.length > 0) {
        if (o.sill > 0) piece(span, y0, storey.elevation + o.sill);
        piece(span, storey.elevation + o.sill + o.height, top);
      }
      cursor = hi;
    }
    piece(slice(seg.polygon, fp, cursor, Infinity), y0, top);
    t.wall.endSolid();
  }
  for (const o of sorted) buildOpeningFittings(fp, o, storey.elevation, t);
}

import type { Vec2 } from "@habai/schema";

/** Minimal 2D vector maths on `[x, y]` tuples (plan metres). */

export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
export const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
export const cross = (a: Vec2, b: Vec2): number => a[0] * b[1] - a[1] * b[0];
export const len = (a: Vec2): number => Math.hypot(a[0], a[1]);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const normalize = (a: Vec2): Vec2 => {
  const l = len(a);
  return l === 0 ? [0, 0] : [a[0] / l, a[1] / l];
};
/** Rotates by +90° (towards +y from +x). */
export const perp = (a: Vec2): Vec2 => [-a[1], a[0]];

/** Shoelace signed area. Positive for counter-clockwise in a y-up frame. */
export function signedArea(poly: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

/** Even-odd point-in-polygon test. Points on the boundary may go either way. */
export function pointInPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Intersection of the lines `p + s·u` and `q + t·v`. Returns `undefined` when
 * they are parallel (within `eps` on the unit-direction cross product).
 */
export function intersectLines(p: Vec2, u: Vec2, q: Vec2, v: Vec2, eps = 1e-9): Vec2 | undefined {
  const d = cross(u, v);
  if (Math.abs(d) < eps * len(u) * len(v)) return undefined;
  const s = cross(sub(q, p), v) / d;
  return add(p, scale(u, s));
}

/** Parameter of `p` projected on segment `a`–`b` (0 at a, 1 at b), and its distance from the segment's line. */
export function projectOnSegment(p: Vec2, a: Vec2, b: Vec2): { t: number; distance: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : dot(sub(p, a), ab) / l2;
  const c = add(a, scale(ab, Math.max(0, Math.min(1, t))));
  return { t, distance: dist(p, c) };
}

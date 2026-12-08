import type { Vec2 } from "@habai/schema";
import { ShapeUtils, Vector2 } from "three";

/** A 3D point `[x, y, z]`, Y up. Plan `(x, y)` maps to `(x, z)`. */
export type Vec3 = [number, number, number];

/** Index range of one closed solid inside a {@link MeshData}. */
export interface SolidRange {
  start: number;
  count: number;
}

/**
 * Plain geometry buffers, independent of WebGL. The engine turns these into
 * three.js BufferGeometry; tests inspect them directly.
 */
export interface MeshData {
  positions: number[];
  normals: number[];
  /** UVs in world metres, so textures keep real-world scale. */
  uvs: number[];
  indices: number[];
  /** Index ranges of closed solids (wall pieces, frames), for watertightness checks. */
  solids: SolidRange[];
}

export function emptyMesh(): MeshData {
  return { positions: [], normals: [], uvs: [], indices: [], solids: [] };
}

function signedArea2(poly: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

/** Appends geometry to a {@link MeshData}, keeping triangle winding consistent with each face normal. */
export class MeshBuilder {
  readonly data: MeshData;
  private solidStart = -1;

  constructor(data: MeshData = emptyMesh()) {
    this.data = data;
  }

  private vertex(p: Vec3, n: Vec3, uv: Vec2): number {
    const d = this.data;
    d.positions.push(p[0], p[1], p[2]);
    d.normals.push(n[0], n[1], n[2]);
    d.uvs.push(uv[0], uv[1]);
    return d.positions.length / 3 - 1;
  }

  /** Pushes triangle (i, j, k), swapping two corners if its winding disagrees with `n`. */
  private triangle(i: number, j: number, k: number, n: Vec3): void {
    const P = this.data.positions;
    const a = [P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!];
    const b = [P[3 * j]!, P[3 * j + 1]!, P[3 * j + 2]!];
    const c = [P[3 * k]!, P[3 * k + 1]!, P[3 * k + 2]!];
    const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
    const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
    const cx = u[1]! * v[2]! - u[2]! * v[1]!;
    const cy = u[2]! * v[0]! - u[0]! * v[2]!;
    const cz = u[0]! * v[1]! - u[1]! * v[0]!;
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) this.data.indices.push(i, j, k);
    else this.data.indices.push(i, k, j);
  }

  /** Marks the start of a closed solid. */
  beginSolid(): void {
    this.solidStart = this.data.indices.length;
  }

  /** Marks the end of the solid started by {@link beginSolid}. */
  endSolid(): void {
    const start = this.solidStart;
    if (start >= 0 && this.data.indices.length > start) {
      this.data.solids.push({ start, count: this.data.indices.length - start });
    }
    this.solidStart = -1;
  }

  /** A planar quad `a b c d` (in order around its edge) facing `n`. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, uv: [Vec2, Vec2, Vec2, Vec2]): void {
    const i = this.vertex(a, n, uv[0]);
    const j = this.vertex(b, n, uv[1]);
    const k = this.vertex(c, n, uv[2]);
    const l = this.vertex(d, n, uv[3]);
    this.triangle(i, j, k, n);
    this.triangle(i, k, l, n);
  }

  /**
   * A horizontal polygon at height `y`, with optional holes, facing up or down.
   * Triangulated with earcut (three's ShapeUtils).
   */
  cap(outline: readonly Vec2[], holes: readonly (readonly Vec2[])[], y: number, up: boolean): void {
    const n: Vec3 = up ? [0, 1, 0] : [0, -1, 0];
    const contour = outline.map((p) => new Vector2(p[0], p[1]));
    const holeVecs = holes.map((h) => h.map((p) => new Vector2(p[0], p[1])));
    const tris = ShapeUtils.triangulateShape(contour, holeVecs);
    const all = [...outline, ...holes.flat()];
    const base = all.map((p) => this.vertex([p[0], y, p[1]], n, [p[0], p[1]]));
    for (const [i, j, k] of tris) this.triangle(base[i!]!, base[j!]!, base[k!]!, n);
  }

  /**
   * A vertical prism over a simple polygon, from `y0` to `y1`: top, bottom and
   * one band of quads per edge. Watertight when the polygon is simple and no
   * side band is hidden.
   *
   * Options for wall pieces:
   * - `levels`: extra heights at which side faces are split, so that touching
   *   pieces share vertices along their common edges.
   * - `hidden(p, q, ya, yb)`: return true to skip a side band that lies flush
   *   against a neighbouring piece. Hidden faces would only add shadow-map
   *   acne along the joint.
   * - `solid`: record the prism as its own closed solid (default true). Pass
   *   false when the caller groups several pieces into one solid.
   */
  prism(
    polygon: readonly Vec2[],
    y0: number,
    y1: number,
    options: {
      levels?: readonly number[];
      hidden?: (p: Vec2, q: Vec2, ya: number, yb: number) => boolean;
      solid?: boolean;
    } = {},
  ): void {
    if (y1 - y0 <= 1e-6 || polygon.length < 3) return;
    const { levels = [], hidden, solid = true } = options;
    const poly = signedArea2(polygon) < 0 ? [...polygon].reverse() : [...polygon];
    const ys = [y0, ...levels.filter((y) => y > y0 + 1e-6 && y < y1 - 1e-6), y1];
    if (solid) this.beginSolid();
    this.cap(poly, [], y1, true);
    this.cap(poly, [], y0, false);
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      const dx = q[0] - p[0];
      const dy = q[1] - p[1];
      const l = Math.hypot(dx, dy);
      if (l < 1e-9) continue;
      // Counter-clockwise polygon: the outward normal is the right-hand normal.
      const n: Vec3 = [dy / l, 0, -dx / l];
      const u0 = (p[0] * dx + p[1] * dy) / l;
      const u1 = u0 + l;
      for (let k = 1; k < ys.length; k++) {
        const ya = ys[k - 1]!;
        const yb = ys[k]!;
        if (hidden?.(p, q, ya, yb)) continue;
        this.quad([p[0], ya, p[1]], [q[0], ya, q[1]], [q[0], yb, q[1]], [p[0], yb, p[1]], n, [
          [u0, ya],
          [u1, ya],
          [u1, yb],
          [u0, yb],
        ]);
      }
    }
    if (solid) this.endSolid();
  }
}

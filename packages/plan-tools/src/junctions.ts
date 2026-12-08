import type { Vec2, Wall } from "@habai/schema";
import { add, dist, intersectLines, perp, scale, signedArea, sub } from "./vec";
import { edgeDirection, type GraphEdge, type WallGraph } from "./wall-graph";

/**
 * Miter limit: a corner further than this many wall thicknesses from its node
 * is replaced by square ends (very acute angles would otherwise spike).
 */
export const MITER_LIMIT = 4;

/** Offset corners of one edge where it meets a node. */
export interface EdgeEndCorners {
  /** Corner on the +90° side of the edge's outgoing direction. */
  plus: Vec2;
  /** Corner on the −90° side. */
  minus: Vec2;
}

const key = (edgeId: number, nodeId: number) => `${edgeId}:${nodeId}`;

/**
 * Computes the mitered corners at every edge end. At each node the incident
 * edges are taken in angular order, and each neighbouring pair shares the
 * intersection of their facing offset lines (the wall faces). Parallel pairs
 * and corners beyond {@link MITER_LIMIT} fall back to square ends.
 */
export function computeEdgeCorners(graph: WallGraph): Map<string, EdgeEndCorners> {
  const corners = new Map<string, EdgeEndCorners>();
  for (const node of graph.nodes) {
    const k = node.edges.length;
    const dirs = node.edges.map((id) => edgeDirection(graph, graph.edges[id]!, node.id));
    const half = node.edges.map((id) => graph.edges[id]!.thickness / 2);
    const square = (i: number, side: 1 | -1): Vec2 =>
      add(node.p, scale(perp(dirs[i]!), side * half[i]!));
    const ends: EdgeEndCorners[] = node.edges.map((_, i) => ({
      plus: square(i, 1),
      minus: square(i, -1),
    }));

    if (k > 1) {
      for (let i = 0; i < k; i++) {
        const j = (i + 1) % k;
        const di = dirs[i]!;
        const dj = dirs[j]!;
        const x = intersectLines(square(i, 1), di, square(j, -1), dj, 1e-6);
        if (x && dist(x, node.p) <= MITER_LIMIT * Math.max(half[i]!, half[j]!) * 2) {
          ends[i]!.plus = x;
          ends[j]!.minus = x;
        }
      }
    }
    node.edges.forEach((id, i) => corners.set(key(id, node.id), ends[i]!));
  }
  return corners;
}

/** A solid piece of a wall between two break nodes, before openings are cut. */
export interface WallSegment {
  /** Distance along the wall (from `wall.a`) of the segment's start and end nodes. */
  s0: number;
  s1: number;
  /** Footprint polygon, counter-clockwise (positive signed area), in plan metres. */
  polygon: Vec2[];
}

/** Everything the engine needs to extrude one wall. */
export interface WallFootprint {
  wall: Wall;
  length: number;
  /** `wall.a`. Distances along the wall are measured from here. */
  origin: Vec2;
  /** Unit direction from `a` to `b`. */
  dir: Vec2;
  segments: WallSegment[];
}

function dedupe(poly: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of poly) {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > 1e-9) out.push(p);
  }
  if (out.length > 1 && dist(out[0]!, out[out.length - 1]!) <= 1e-9) out.pop();
  return out;
}

/**
 * Builds mitered footprints for every wall in the graph. A wall breaks into
 * separate segments at its ends and wherever another wall is the continuous
 * one (an X-crossing). Where no wall is continuous through a junction, each
 * wall end also includes the node centre, so the walls tile the junction with
 * no gap and no overlap. Where one wall is continuous, the others stop flush
 * on its faces.
 */
export function computeWallFootprints(graph: WallGraph): WallFootprint[] {
  const corners = computeEdgeCorners(graph);
  const byWall = new Map<string, GraphEdge[]>();
  for (const e of graph.edges) {
    const list = byWall.get(e.wallId) ?? [];
    list.push(e);
    byWall.set(e.wallId, list);
  }

  const result: WallFootprint[] = [];
  for (const [wallId, wallEdges] of byWall) {
    const wall = graph.walls.get(wallId)!;
    const length = dist(wall.a, wall.b);
    const dir: Vec2 = scale(sub(wall.b, wall.a), 1 / length);
    const sorted = [...wallEdges].sort((x, y) => x.s0 - y.s0);

    const runs: GraphEdge[][] = [];
    let run: GraphEdge[] = [];
    for (const e of sorted) {
      run.push(e);
      const node = graph.nodes[e.to]!;
      if (node.continuous !== wallId) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length > 0) runs.push(run);

    const segments = runs.map((r): WallSegment => {
      const first = r[0]!;
      const last = r[r.length - 1]!;
      const start = graph.nodes[first.from]!;
      const end = graph.nodes[last.to]!;
      const cs = corners.get(key(first.id, start.id))!;
      const ce = corners.get(key(last.id, end.id))!;
      const centre = (n: typeof start) =>
        n.continuous === undefined && n.edges.length > 1 ? [n.p] : [];
      // Start: outgoing = +dir, so `minus` is the right side. End: outgoing = −dir, so `plus` is the right side.
      let polygon = dedupe([
        cs.minus,
        ce.plus,
        ...centre(end),
        ce.minus,
        cs.plus,
        ...centre(start),
      ]);
      if (signedArea(polygon) < 0) polygon = polygon.reverse();
      return { s0: first.s0, s1: last.s1, polygon };
    });
    result.push({ wall, length, origin: wall.a, dir, segments });
  }
  return result;
}

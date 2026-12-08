import { TOLERANCE, type Vec2, type Wall } from "@habai/schema";
import { add, cross, dist, projectOnSegment, scale, sub } from "./vec";

/** A junction or wall end. */
export interface GraphNode {
  id: number;
  p: Vec2;
  /** Ids of walls that start or end at this node. */
  ends: string[];
  /** Ids of walls that pass through this node (it lies inside them). */
  through: string[];
  /**
   * The wall built as one continuous piece across this node, if any. Other
   * walls meeting here stop at its faces. Set when at least one wall passes
   * through; ties go to the thickest wall, then the smallest id.
   */
  continuous?: string;
  /** Incident edge ids, sorted by the angle of their outgoing direction. */
  edges: number[];
}

/** A piece of one wall between two consecutive nodes along it. */
export interface GraphEdge {
  id: number;
  wallId: string;
  from: number;
  to: number;
  thickness: number;
  /** Distance along the wall (from `wall.a`) of the `from` and `to` nodes, in metres. */
  s0: number;
  s1: number;
}

/** Planar graph of wall centrelines, split at every junction and crossing. */
export interface WallGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Walls used to build the graph (zero-length walls are left out). */
  walls: Map<string, Wall>;
}

/** Outgoing unit direction of `edge` when leaving `nodeId`. */
export function edgeDirection(graph: WallGraph, edge: GraphEdge, nodeId: number): Vec2 {
  const a = graph.nodes[edge.from]!.p;
  const b = graph.nodes[edge.to]!.p;
  const d = edge.from === nodeId ? sub(b, a) : sub(a, b);
  const l = Math.hypot(d[0], d[1]);
  return [d[0] / l, d[1] / l];
}

/** The node at the other end of `edge`. */
export function otherNode(edge: GraphEdge, nodeId: number): number {
  return edge.from === nodeId ? edge.to : edge.from;
}

/**
 * Builds the wall graph. Wall endpoints closer than `tol` merge into one node.
 * An endpoint lying on another wall's interior splits that wall (a T-junction),
 * and two walls crossing in their interiors are both split (an X-junction).
 */
export function buildWallGraph(walls: readonly Wall[], tol: number = TOLERANCE.join): WallGraph {
  const usable = walls.filter((w) => dist(w.a, w.b) >= TOLERANCE.minWallLength);
  const nodes: GraphNode[] = [];

  const nodeAt = (p: Vec2): GraphNode => {
    const found = nodes.find((n) => dist(n.p, p) <= tol);
    if (found) return found;
    const n: GraphNode = { id: nodes.length, p, ends: [], through: [], edges: [] };
    nodes.push(n);
    return n;
  };

  // Endpoints first, so junction nodes sit exactly on wall ends.
  for (const w of usable) {
    nodeAt(w.a).ends.push(w.id);
    nodeAt(w.b).ends.push(w.id);
  }

  // Split parameters (0–1 along each wall).
  const splits = new Map<string, number[]>(usable.map((w) => [w.id, [0, 1]]));
  for (const w of usable) {
    const ts = splits.get(w.id)!;
    const L = dist(w.a, w.b);
    const inner = (t: number) => t * L > tol && (1 - t) * L > tol;
    for (const v of usable) {
      if (v === w) continue;
      for (const p of [v.a, v.b]) {
        const { t, distance } = projectOnSegment(p, w.a, w.b);
        if (distance <= tol && inner(t)) ts.push(t);
      }
      // Proper crossing of two interiors.
      const u = sub(w.b, w.a);
      const vv = sub(v.b, v.a);
      const d = cross(u, vv);
      if (Math.abs(d) > 1e-12) {
        const t = cross(sub(v.a, w.a), vv) / d;
        const s = cross(sub(v.a, w.a), u) / d;
        const Lv = dist(v.a, v.b);
        if (inner(t) && s * Lv > tol && (1 - s) * Lv > tol) ts.push(t);
      }
    }
  }

  const edges: GraphEdge[] = [];
  for (const w of usable) {
    const L = dist(w.a, w.b);
    const ts = [...new Set(splits.get(w.id)!)].sort((x, y) => x - y);
    const chain: { node: GraphNode; s: number }[] = [];
    for (const t of ts) {
      const node = nodeAt(add(w.a, scale(sub(w.b, w.a), t)));
      if (chain.length > 0 && chain[chain.length - 1]!.node === node) continue;
      chain.push({ node, s: t * L });
    }
    for (let i = 0; i < chain.length; i++) {
      const { node } = chain[i]!;
      if (
        i > 0 &&
        i < chain.length - 1 &&
        !node.through.includes(w.id) &&
        !node.ends.includes(w.id)
      ) {
        node.through.push(w.id);
      }
      if (i === 0) continue;
      const prev = chain[i - 1]!;
      edges.push({
        id: edges.length,
        wallId: w.id,
        from: prev.node.id,
        to: node.id,
        thickness: w.thickness,
        s0: prev.s,
        s1: chain[i]!.s,
      });
    }
  }

  const wallMap = new Map(usable.map((w) => [w.id, w]));
  const graph: WallGraph = { nodes, edges, walls: wallMap };

  for (const e of edges) {
    nodes[e.from]!.edges.push(e.id);
    nodes[e.to]!.edges.push(e.id);
  }
  for (const n of nodes) {
    const angle = (id: number) => {
      const d = edgeDirection(graph, edges[id]!, n.id);
      return Math.atan2(d[1], d[0]);
    };
    n.edges.sort((x, y) => angle(x) - angle(y) || x - y);
    if (n.through.length > 0) {
      const pick = [...n.through].sort((x, y) => {
        const tx = wallMap.get(x)!.thickness;
        const ty = wallMap.get(y)!.thickness;
        return ty - tx || (x < y ? -1 : x > y ? 1 : 0);
      })[0];
      if (pick !== undefined) n.continuous = pick;
    }
  }
  return graph;
}

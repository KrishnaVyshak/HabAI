import type { Room, RoomType, Storey, Vec2 } from "@habai/schema";
import {
  add,
  cross,
  dist,
  dot,
  intersectLines,
  perp,
  pointInPolygon,
  scale,
  signedArea,
  sub,
} from "./vec";
import { buildWallGraph, otherNode, type WallGraph } from "./wall-graph";

/** A closed cycle of the wall graph. */
export interface Face {
  /** Centreline polygon. Interior faces are counter-clockwise (positive area). */
  polygon: Vec2[];
  /** Thickness of the wall along each polygon edge (`polygon[i]` → `polygon[i + 1]`). */
  thickness: number[];
  /** Signed centreline area. Negative for the outer boundary of a connected group of walls. */
  area: number;
}

/**
 * Finds every face of the planar wall graph. Dangling walls are pruned first.
 * Walking each half-edge and always taking the next edge clockwise from the
 * one we arrived on traces interior faces counter-clockwise; the outer
 * boundary of each connected group comes out clockwise.
 */
export function findFaces(graph: WallGraph): Face[] {
  const degree = graph.nodes.map((n) => n.edges.length);
  const alive = new Set(graph.edges.map((e) => e.id));
  // Prune dangling edges until none remain (stubs never bound a room).
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of alive) {
      const e = graph.edges[id]!;
      if (degree[e.from]! <= 1 || degree[e.to]! <= 1) {
        alive.delete(id);
        degree[e.from]!--;
        degree[e.to]!--;
        changed = true;
      }
    }
  }

  const visited = new Set<string>();
  const faces: Face[] = [];
  for (const id of alive) {
    for (const start of [graph.edges[id]!.from, graph.edges[id]!.to]) {
      if (visited.has(`${id}:${start}`)) continue;
      const polygon: Vec2[] = [];
      const thickness: number[] = [];
      let edgeId = id;
      let at = start;
      for (let guard = 0; guard <= 4 * graph.edges.length; guard++) {
        const k = `${edgeId}:${at}`;
        if (visited.has(k)) break;
        visited.add(k);
        const edge = graph.edges[edgeId]!;
        polygon.push(graph.nodes[at]!.p);
        thickness.push(edge.thickness);
        const next = otherNode(edge, at);
        const around = graph.nodes[next]!.edges.filter((e) => alive.has(e));
        const idx = around.indexOf(edgeId);
        edgeId = around[(idx - 1 + around.length) % around.length]!;
        at = next;
      }
      faces.push({ polygon, thickness, area: signedArea(polygon) });
    }
  }
  return faces;
}

/**
 * Offsets every edge of a polygon to its left by half of that edge's wall
 * thickness and joins the offset lines. For an interior (counter-clockwise)
 * face this gives the room's clear floor outline; for an outer boundary
 * (clockwise) it gives the building's outside face.
 */
export function offsetFace(face: Pick<Face, "polygon" | "thickness">): Vec2[] {
  const { polygon, thickness } = face;
  const n = polygon.length;
  const lines = polygon.map((p, i) => {
    const q = polygon[(i + 1) % n]!;
    const d = sub(q, p);
    const l = Math.hypot(d[0], d[1]);
    const u: Vec2 = [d[0] / l, d[1] / l];
    return {
      p: add(p, scale(perp(u), thickness[i]! / 2)),
      u,
      end: add(q, scale(perp(u), thickness[i]! / 2)),
    };
  });
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n]!;
    const cur = lines[i]!;
    const x = intersectLines(prev.p, prev.u, cur.p, cur.u, 1e-9);
    if (x) {
      out.push(x);
    } else if (dist(prev.end, cur.p) > 1e-9) {
      // Collinear edges of different thickness: a small step.
      out.push(prev.end, cur.p);
    } else if (dot(prev.u, cur.u) > 0) {
      // Collinear continuation with equal thickness: no vertex needed.
      continue;
    }
  }
  return out;
}

/** Room derivation problems. They are warnings: the plan still builds. */
export interface RoomIssue {
  code: "room-no-face" | "room-shared-face" | "face-unlabelled";
  message: string;
  roomId?: string;
  at?: Vec2;
}

/** A floor area: a labelled room, or an enclosed face no room claims. */
export interface DerivedRoom {
  /** The matching `Room` id, or undefined for an unlabelled enclosed face. */
  roomId?: string;
  label: string;
  type: RoomType;
  /** Clear floor outline (inside the wall faces), counter-clockwise. */
  outline: Vec2[];
  /** Outlines of islands inside the room (free-standing wall loops), clockwise. */
  holes: Vec2[][];
  /** Net floor area in m² (outline minus holes). */
  area: number;
  /** Centreline face, or the room's explicit polygon. */
  centreline: Vec2[];
}

/** The rooms and slab outline of one storey. */
export interface StoreyLayout {
  rooms: DerivedRoom[];
  /** Outside faces of each top-level group of walls, counter-clockwise. The slab follows these. */
  footprints: Vec2[][];
  issues: RoomIssue[];
}

function ccw(poly: Vec2[]): Vec2[] {
  return signedArea(poly) < 0 ? [...poly].reverse() : poly;
}

function centroid(poly: readonly Vec2[]): Vec2 {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const c = cross(p, q);
    a += c;
    cx += (p[0] + q[0]) * c;
    cy += (p[1] + q[1]) * c;
  }
  return a === 0 ? poly[0]! : [cx / (3 * a), cy / (3 * a)];
}

/**
 * Derives room floor outlines from the wall graph and matches them to the
 * storey's rooms. A room with an explicit `polygon` uses it as its outline. A
 * room with an `at` point claims the smallest face that contains it. Faces
 * left unclaimed become unlabelled rooms of type `other`.
 */
export function deriveRooms(
  storey: Pick<Storey, "walls" | "rooms">,
  graph = buildWallGraph(storey.walls),
): StoreyLayout {
  const faces = findFaces(graph);
  const interior = faces.filter((f) => f.area > 1e-9);
  const outer = faces.filter((f) => f.area < -1e-9);
  const issues: RoomIssue[] = [];

  // Outer boundaries inside an interior face are islands (holes); the rest are top-level footprints.
  const holesOf = new Map<Face, Vec2[][]>();
  const footprints: Vec2[][] = [];
  for (const o of outer) {
    const probe = o.polygon[0]!;
    const host = interior
      .filter(
        (f) => !f.polygon.some((p) => dist(p, probe) < 1e-9) && pointInPolygon(probe, f.polygon),
      )
      .sort((x, y) => x.area - y.area)[0];
    const outline = offsetFace(o);
    if (host) {
      const list = holesOf.get(host) ?? [];
      list.push([...ccw(outline)].reverse());
      holesOf.set(host, list);
    } else {
      footprints.push(ccw(outline));
    }
  }

  const claimed = new Map<Face, Room>();
  const rooms: DerivedRoom[] = [];
  const smallestFaceAt = (p: Vec2) =>
    interior.filter((f) => pointInPolygon(p, f.polygon)).sort((x, y) => x.area - y.area)[0];

  for (const room of storey.rooms) {
    if (room.polygon) {
      const outline = ccw(room.polygon);
      const face = smallestFaceAt(centroid(outline));
      if (face) claimed.set(face, room);
      rooms.push({
        roomId: room.id,
        label: room.label,
        type: room.type,
        outline,
        holes: [],
        area: signedArea(outline),
        centreline: outline,
      });
      continue;
    }
    const face = room.at ? smallestFaceAt(room.at) : undefined;
    if (!face) {
      issues.push({
        code: "room-no-face",
        message: room.at
          ? `Room "${room.label}" is not inside any enclosed area of the wall graph.`
          : `Room "${room.label}" has neither a polygon nor an "at" point to locate it.`,
        roomId: room.id,
        ...(room.at ? { at: room.at } : {}),
      });
      continue;
    }
    const prior = claimed.get(face);
    if (prior) {
      issues.push({
        code: "room-shared-face",
        message: `Rooms "${prior.label}" and "${room.label}" fall in the same enclosed area; a wall may be missing.`,
        roomId: room.id,
        ...(room.at ? { at: room.at } : {}),
      });
      continue;
    }
    claimed.set(face, room);
  }

  for (const face of interior) {
    const room = claimed.get(face);
    if (room?.polygon) continue;
    const outline = ccw(offsetFace(face));
    const holes = holesOf.get(face) ?? [];
    const area = signedArea(outline) + holes.reduce((s, h) => s + signedArea(h), 0);
    if (!room) {
      issues.push({
        code: "face-unlabelled",
        message: `An enclosed area of ${area.toFixed(2)} m² has no room label.`,
        at: centroid(face.polygon),
      });
    }
    rooms.push({
      ...(room ? { roomId: room.id } : {}),
      label: room?.label ?? "",
      type: room?.type ?? "other",
      outline,
      holes,
      area,
      centreline: face.polygon,
    });
  }

  return { rooms, footprints, issues };
}

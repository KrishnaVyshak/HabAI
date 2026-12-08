import { loadSample, SAMPLES } from "@habai/samples";
import { buildWallGraph, computeWallFootprints, deriveRooms, signedArea } from "@habai/plan-tools";
import { parseHabPlan, wallHeight } from "@habai/schema";
import { describe, expect, it } from "vitest";
import { buildHouse, type MaterialKey } from "./build-house";
import { FLOOR_EPS } from "./build-walls";
import type { MeshData } from "./mesh-data";

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

/** Welded position key, so per-face vertex copies count as one point. */
function vkey(P: number[], i: number): string {
  return `${round(P[3 * i]!, 5)},${round(P[3 * i + 1]!, 5)},${round(P[3 * i + 2]!, 5)}`;
}

/**
 * Checks every solid is closed and consistently oriented: each directed edge
 * appears exactly once and its reverse exactly once. Returns the failures.
 */
function openEdges(mesh: MeshData): string[] {
  const failures: string[] = [];
  mesh.solids.forEach((solid, s) => {
    const counts = new Map<string, number>();
    for (let t = solid.start; t < solid.start + solid.count; t += 3) {
      const tri = [0, 1, 2].map((k) => vkey(mesh.positions, mesh.indices[t + k]!));
      for (let k = 0; k < 3; k++) {
        const e = `${tri[k]}>${tri[(k + 1) % 3]}`;
        counts.set(e, (counts.get(e) ?? 0) + 1);
      }
    }
    for (const [e, n] of counts) {
      const [a, b] = e.split(">");
      const back = counts.get(`${b}>${a}`) ?? 0;
      // Collinear cap vertices may split an edge on one side only; allow that by
      // checking the edge is matched by its reverse or lies on a matched longer edge.
      if (n !== 1 || back !== 1) failures.push(`solid ${s}: ${e} ×${n}, reverse ×${back}`);
    }
  });
  return failures;
}

/** Signed volume by the divergence theorem. Positive when normals face outward. */
function volume(mesh: MeshData, solid?: { start: number; count: number }): number {
  const P = mesh.positions;
  const I = mesh.indices;
  const start = solid?.start ?? 0;
  const end = solid ? solid.start + solid.count : I.length;
  let v = 0;
  for (let t = start; t < end; t += 3) {
    const [a, b, c] = [I[t]!, I[t + 1]!, I[t + 2]!];
    const ax = P[3 * a]!,
      ay = P[3 * a + 1]!,
      az = P[3 * a + 2]!;
    const bx = P[3 * b]!,
      by = P[3 * b + 1]!,
      bz = P[3 * b + 2]!;
    const cx = P[3 * c]!,
      cy = P[3 * c + 1]!,
      cz = P[3 * c + 2]!;
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}

describe.each(SAMPLES.map((s) => s.id))("golden geometry: %s", (id) => {
  const plan = loadSample(id);
  const storey = plan.storeys[0]!;
  const model = buildHouse(plan);
  const sm = model.storeys[0]!;

  it("validates with no errors and no warnings", () => {
    expect(parseHabPlan(SAMPLES.find((s) => s.id === id)!.json).issues).toEqual([]);
  });

  it("derives one floor per labelled room, with no derivation issues", () => {
    expect(sm.layout.issues).toEqual([]);
    expect(sm.layout.rooms.map((r) => r.roomId).sort()).toEqual(
      storey.rooms.map((r) => r.id).sort(),
    );
    expect(sm.layout.footprints).toHaveLength(1);
  });

  it("tiles the slab exactly with wall footprints and room floors", () => {
    const wallArea = computeWallFootprints(buildWallGraph(storey.walls))
      .flatMap((f) => f.segments)
      .reduce((s, seg) => s + signedArea(seg.polygon), 0);
    const slab = signedArea(sm.layout.footprints[0]!);
    const rooms = sm.layout.rooms.reduce((s, r) => s + r.area, 0);
    expect(wallArea).toBeCloseTo(slab - rooms, 6);
  });

  it("has watertight, outward-facing solids for walls, fittings and slab", () => {
    for (const key of ["wall", "frame", "door", "glass", "slab"] as MaterialKey[]) {
      const mesh = sm.meshes[key];
      if (!mesh) continue;
      expect(openEdges(mesh), key).toEqual([]);
      for (const solid of mesh.solids) expect(volume(mesh, solid)).toBeGreaterThan(0);
    }
  });

  it("cuts every opening exactly: wall volume = footprints × height − openings", () => {
    const footprints = computeWallFootprints(buildWallGraph(storey.walls));
    const wallsById = new Map(storey.walls.map((w) => [w.id, w]));
    let expected = 0;
    for (const fp of footprints) {
      const area = fp.segments.reduce((s, seg) => s + signedArea(seg.polygon), 0);
      expected += area * (wallHeight(fp.wall, storey) + FLOOR_EPS);
    }
    for (const o of storey.openings) {
      // Openings at floor level also cut the strip of wall that sits below the finished floor.
      const cutHeight = o.height + (o.sill === 0 ? FLOOR_EPS : 0);
      expected -= o.width * cutHeight * wallsById.get(o.wallId)!.thickness;
    }
    expect(volume(sm.meshes.wall!)).toBeCloseTo(expected, 6);
  });

  it("puts floors at the storey elevation and ceilings at its height, facing the room", () => {
    const check = (mesh: MeshData | undefined, y: number, ny: number) => {
      if (!mesh) return;
      for (let i = 1; i < mesh.positions.length; i += 3)
        expect(mesh.positions[i]).toBeCloseTo(y, 9);
      for (let i = 1; i < mesh.normals.length; i += 3) expect(mesh.normals[i]).toBe(ny);
    };
    check(sm.meshes["floor-wood"], storey.elevation, 1);
    check(sm.meshes["floor-tile"], storey.elevation, 1);
    check(sm.meshes.ceiling, storey.elevation + storey.height, -1);
    const floorArea = (["floor-wood", "floor-tile", "floor-stone"] as const).reduce(
      (s, k) => s + (sm.meshes[k] ? Math.abs(capArea(sm.meshes[k])) : 0),
      0,
    );
    // Every room here has a ceiling (none is open to the sky).
    expect(Math.abs(capArea(sm.meshes.ceiling!))).toBeCloseTo(
      sm.layout.rooms.reduce((s, r) => s + r.area, 0),
      6,
    );
    expect(floorArea).toBeCloseTo(
      sm.layout.rooms.reduce((s, r) => s + r.area, 0),
      6,
    );
  });

  it("is deterministic", () => {
    expect(buildHouse(loadSample(id))).toEqual(model);
  });

  it("matches the golden summary", () => {
    const summary = {
      bounds: {
        min: model.bounds.min.map((v) => round(v)),
        max: model.bounds.max.map((v) => round(v)),
      },
      vertices: Object.fromEntries(
        Object.entries(sm.meshes).map(([k, m]) => [k, m.positions.length / 3]),
      ),
      triangles: Object.fromEntries(
        Object.entries(sm.meshes).map(([k, m]) => [k, m.indices.length / 3]),
      ),
      solids: Object.fromEntries(Object.entries(sm.meshes).map(([k, m]) => [k, m.solids.length])),
      rooms: Object.fromEntries(sm.layout.rooms.map((r) => [r.roomId, round(r.area)])),
      totalRoomArea: round(sm.layout.rooms.reduce((s, r) => s + r.area, 0)),
      slabArea: round(signedArea(sm.layout.footprints[0]!)),
    };
    expect(summary).toMatchSnapshot();
  });
});

/** Total area of a horizontal mesh (floors, ceilings), from its triangles. */
function capArea(mesh: MeshData): number {
  const P = mesh.positions;
  const I = mesh.indices;
  let a = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [i, j, k] = [I[t]!, I[t + 1]!, I[t + 2]!];
    const ux = P[3 * j]! - P[3 * i]!;
    const uz = P[3 * j + 2]! - P[3 * i + 2]!;
    const vx = P[3 * k]! - P[3 * i]!;
    const vz = P[3 * k + 2]! - P[3 * i + 2]!;
    a += Math.abs(ux * vz - uz * vx) / 2;
  }
  return a;
}

describe("room derivation on samples", () => {
  it("matches hand-computed net areas for the 1BHK", () => {
    const plan = loadSample("1bhk");
    const layout = deriveRooms(plan.storeys[0]!);
    const area = (id: string) => layout.rooms.find((r) => r.roomId === id)!.area;
    // Living: x 0.115–4.125, y 0.115–4.425.
    expect(area("r-living")).toBeCloseTo((4.125 - 0.115) * (4.425 - 0.115), 9);
    // Bath: x 4.275–6.885, y 6.0575–7.885.
    expect(area("r-bath")).toBeCloseTo((6.885 - 4.275) * (7.885 - 6.0575), 9);
  });
});

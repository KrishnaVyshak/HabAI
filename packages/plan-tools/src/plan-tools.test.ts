import type { Room, Vec2, Wall } from "@habai/schema";
import { describe, expect, it } from "vitest";
import {
  buildWallGraph,
  computeWallFootprints,
  deriveRooms,
  findFaces,
  pointInPolygon,
  signedArea,
} from "./index";

function wall(id: string, a: Vec2, b: Vec2, thickness = 0.2): Wall {
  return { id, a, b, thickness, kind: "exterior", confidence: 1, source: "user" };
}
function room(id: string, at: Vec2, type: Room["type"] = "living"): Room {
  return { id, label: id, type, at, confidence: 1, source: "user" };
}

/** A 4 × 3 m box of 0.2 m walls. */
const box = (): Wall[] => [
  wall("n", [0, 0], [4, 0]),
  wall("e", [4, 0], [4, 3]),
  wall("s", [4, 3], [0, 3]),
  wall("w", [0, 3], [0, 0]),
];

const wallArea = (walls: Wall[]) =>
  computeWallFootprints(buildWallGraph(walls))
    .flatMap((f) => f.segments)
    .reduce((s, seg) => s + signedArea(seg.polygon), 0);

describe("wall graph", () => {
  it("merges shared corners into single nodes", () => {
    const g = buildWallGraph(box());
    expect(g.nodes).toHaveLength(4);
    expect(g.edges).toHaveLength(4);
    expect(g.nodes.every((n) => n.edges.length === 2 && n.continuous === undefined)).toBe(true);
  });

  it("merges endpoints within tolerance", () => {
    const walls = box();
    walls[1] = wall("e", [4.01, 0.005], [4, 3]);
    expect(buildWallGraph(walls).nodes).toHaveLength(4);
  });

  it("splits a wall at a T-junction and marks it continuous there", () => {
    const g = buildWallGraph([...box(), wall("t", [2, 0], [2, 3], 0.15)]);
    expect(g.nodes).toHaveLength(6);
    expect(g.edges).toHaveLength(7);
    const tNode = g.nodes.find((n) => n.p[0] === 2 && n.p[1] === 0)!;
    expect(tNode.through).toEqual(["n"]);
    expect(tNode.continuous).toBe("n");
    expect(tNode.edges).toHaveLength(3);
  });

  it("splits both walls at an X-crossing and picks the thicker as continuous", () => {
    const g = buildWallGraph([wall("x", [0, 1], [4, 1], 0.15), wall("y", [2, 0], [2, 2], 0.2)]);
    const cross = g.nodes.find((n) => n.p[0] === 2 && n.p[1] === 1)!;
    expect(cross.edges).toHaveLength(4);
    expect(cross.through.sort()).toEqual(["x", "y"]);
    expect(cross.continuous).toBe("y");
  });

  it("drops zero-length walls", () => {
    expect(buildWallGraph([...box(), wall("z", [1, 1], [1, 1])]).walls.has("z")).toBe(false);
  });
});

describe("junction footprints", () => {
  it("miters an L corner to the outer and inner face corners", () => {
    const fp = computeWallFootprints(buildWallGraph(box()));
    const north = fp.find((f) => f.wall.id === "n")!;
    expect(north.segments).toHaveLength(1);
    const poly = north.segments[0]!.polygon;
    for (const corner of [
      [-0.1, -0.1],
      [4.1, -0.1],
      [3.9, 0.1],
      [0.1, 0.1],
    ] as Vec2[]) {
      expect(
        poly.some((p) => Math.abs(p[0] - corner[0]) < 1e-9 && Math.abs(p[1] - corner[1]) < 1e-9),
      ).toBe(true);
    }
  });

  it("tiles a closed box exactly: wall area = outer area − inner area", () => {
    expect(wallArea(box())).toBeCloseTo(4.2 * 3.2 - 3.8 * 2.8, 9);
  });

  it("stops a T stem flush on the continuous wall's face", () => {
    const walls = [...box(), wall("t", [2, 0], [2, 3], 0.15)];
    const stem = computeWallFootprints(buildWallGraph(walls)).find((f) => f.wall.id === "t")!;
    const ys = stem.segments[0]!.polygon.map((p) => p[1]).sort((a, b) => a - b);
    expect(ys[0]).toBeCloseTo(0.1, 9);
    expect(ys[ys.length - 1]).toBeCloseTo(2.9, 9);
    // No overlap with the continuous walls and no gap.
    expect(wallArea(walls)).toBeCloseTo(4.2 * 3.2 - 3.8 * 2.8 + 0.15 * 2.8, 9);
  });

  it("builds the non-continuous wall of an X-crossing in two pieces", () => {
    const walls = [...box(), wall("x", [0, 1.5], [4, 1.5], 0.15), wall("y", [2, 0], [2, 3], 0.15)];
    const fp = computeWallFootprints(buildWallGraph(walls));
    const pieces = fp.map((f) => [f.wall.id, f.segments.length]);
    expect(pieces).toContainEqual(["x", 1]); // equal thickness: smaller id is continuous
    expect(pieces).toContainEqual(["y", 2]);
    expect(wallArea(walls)).toBeCloseTo(
      4.2 * 3.2 - 3.8 * 2.8 + 0.15 * 2.8 + 0.15 * (3.8 - 0.15),
      9,
    );
  });

  it("tiles a junction of three walls with mixed thickness", () => {
    // An L-shaped outline whose re-entrant corner also takes an interior wall.
    const walls = [
      wall("a", [0, 0], [6, 0], 0.23),
      wall("b", [6, 0], [6, 3], 0.23),
      wall("c", [6, 3], [3, 3], 0.23),
      wall("d", [3, 3], [3, 6], 0.23),
      wall("e", [3, 6], [0, 6], 0.23),
      wall("f", [0, 6], [0, 0], 0.23),
      wall("i", [0, 3], [3, 3], 0.15),
    ];
    const layout = deriveRooms({ walls, rooms: [] });
    const slab = layout.footprints.reduce((s, p) => s + signedArea(p), 0);
    const net = layout.rooms.reduce((s, r) => s + r.area, 0);
    expect(wallArea(walls)).toBeCloseTo(slab - net, 9);
  });

  it("caps a free end square", () => {
    const fp = computeWallFootprints(buildWallGraph([wall("solo", [0, 0], [2, 0])]));
    expect(signedArea(fp[0]!.segments[0]!.polygon)).toBeCloseTo(0.4, 9);
  });
});

describe("room derivation", () => {
  it("finds one interior face and one outer boundary for a box", () => {
    const faces = findFaces(buildWallGraph(box()));
    expect(faces.map((f) => Math.sign(f.area)).sort()).toEqual([-1, 1]);
  });

  it("derives the clear floor outline inside the wall faces", () => {
    const layout = deriveRooms({ walls: box(), rooms: [room("r", [2, 1.5])] });
    expect(layout.rooms).toHaveLength(1);
    expect(layout.rooms[0]!.roomId).toBe("r");
    expect(layout.rooms[0]!.area).toBeCloseTo(3.8 * 2.8, 9);
    expect(signedArea(layout.footprints[0]!)).toBeCloseTo(4.2 * 3.2, 9);
    expect(layout.issues).toEqual([]);
  });

  it("splits a box into two rooms with a partition and matches labels by containment", () => {
    const walls = [...box(), wall("t", [2, 0], [2, 3], 0.15)];
    const layout = deriveRooms({
      walls,
      rooms: [room("left", [1, 1.5]), room("right", [3, 1.5], "kitchen")],
    });
    const byId = new Map(layout.rooms.map((r) => [r.roomId, r]));
    expect(byId.get("left")!.area).toBeCloseTo((2 - 0.075 - 0.1) * 2.8, 9);
    expect(byId.get("right")!.type).toBe("kitchen");
    expect(pointInPolygon([1, 1.5], byId.get("left")!.outline)).toBe(true);
  });

  it("ignores dangling stubs when finding faces", () => {
    const walls = [...box(), wall("stub", [2, 0], [2, 1], 0.1)];
    const layout = deriveRooms({ walls, rooms: [room("r", [3, 2])] });
    expect(layout.rooms).toHaveLength(1);
  });

  it("reports rooms with no face, shared faces and unlabelled faces", () => {
    const walls = [...box(), wall("t", [2, 0], [2, 3], 0.15)];
    const layout = deriveRooms({
      walls,
      rooms: [
        room("a", [1, 1]),
        room("b", [1, 2]),
        room("c", [9, 9]),
        { ...room("d", [0, 0]), at: undefined },
      ],
    });
    const codes = layout.issues.map((i) => i.code).sort();
    expect(codes).toEqual(["face-unlabelled", "room-no-face", "room-no-face", "room-shared-face"]);
    expect(layout.rooms.find((r) => r.roomId === undefined)?.type).toBe("other");
  });

  it("uses an explicit room polygon as given", () => {
    const poly: Vec2[] = [
      [0.1, 0.1],
      [3.9, 0.1],
      [3.9, 2.9],
      [0.1, 2.9],
    ];
    const layout = deriveRooms({
      walls: box(),
      rooms: [{ ...room("r", [0, 0]), at: undefined, polygon: poly }],
    });
    expect(layout.rooms).toHaveLength(1);
    expect(layout.rooms[0]!.area).toBeCloseTo(3.8 * 2.8, 9);
  });

  it("turns a free-standing wall loop inside a room into a hole", () => {
    const island = [
      wall("i1", [1.5, 1], [2.5, 1], 0.1),
      wall("i2", [2.5, 1], [2.5, 2], 0.1),
      wall("i3", [2.5, 2], [1.5, 2], 0.1),
      wall("i4", [1.5, 2], [1.5, 1], 0.1),
    ];
    const layout = deriveRooms({ walls: [...box(), ...island], rooms: [room("r", [0.5, 0.5])] });
    const r = layout.rooms.find((x) => x.roomId === "r")!;
    expect(r.holes).toHaveLength(1);
    expect(r.area).toBeCloseTo(3.8 * 2.8 - 1.1 * 1.1, 9);
    expect(layout.footprints).toHaveLength(1);
  });
});

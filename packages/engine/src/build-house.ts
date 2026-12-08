import type { HabPlan, RoomType, Storey } from "@habai/schema";
import {
  buildWallGraph,
  computeWallFootprints,
  deriveRooms,
  type StoreyLayout,
} from "@habai/plan-tools";
import { buildWall, FLOOR_EPS } from "./build-walls";
import { MeshBuilder, type MeshData, type Vec3 } from "./mesh-data";

/**
 * Material slots. Phase 1 uses flat procedural colours per slot; Phase 3 maps
 * them to PBR catalog materials.
 */
export const MATERIAL_KEYS = [
  "wall",
  "frame",
  "door",
  "glass",
  "floor-wood",
  "floor-tile",
  "floor-stone",
  "ceiling",
  "slab",
] as const;
export type MaterialKey = (typeof MATERIAL_KEYS)[number];

/** Default floor finish per room type. */
export function floorMaterialFor(type: RoomType): MaterialKey {
  switch (type) {
    case "kitchen":
    case "bathroom":
    case "toilet":
    case "utility":
    case "store":
    case "corridor":
    case "staircase":
    case "pooja":
      return "floor-tile";
    case "balcony":
    case "sit-out":
    case "porch":
    case "garage":
    case "courtyard":
      return "floor-stone";
    default:
      return "floor-wood";
  }
}

/** Room types left open to the sky (no ceiling). */
const OPEN_TO_SKY = new Set<RoomType>(["courtyard"]);

/** Geometry of one storey, merged per material. */
export interface StoreyModel {
  storeyId: string;
  meshes: Partial<Record<MaterialKey, MeshData>>;
  layout: StoreyLayout;
}

/** Axis-aligned bounds in 3D metres. */
export interface Bounds {
  min: Vec3;
  max: Vec3;
}

/** The deterministic output of {@link buildHouse}. */
export interface HouseModel {
  storeys: StoreyModel[];
  bounds: Bounds;
}

function buildStorey(storey: Storey): StoreyModel {
  const builders = new Map<MaterialKey, MeshBuilder>();
  const get = (k: MaterialKey) => {
    let b = builders.get(k);
    if (!b) {
      b = new MeshBuilder();
      builders.set(k, b);
    }
    return b;
  };

  const graph = buildWallGraph(storey.walls);
  const layout = deriveRooms(storey, graph);
  const footprints = computeWallFootprints(graph);
  const openingsByWall = new Map<string, Storey["openings"]>();
  for (const o of storey.openings) {
    const list = openingsByWall.get(o.wallId) ?? [];
    list.push(o);
    openingsByWall.set(o.wallId, list);
  }
  const targets = {
    wall: get("wall"),
    frame: get("frame"),
    door: get("door"),
    glass: get("glass"),
  };
  // Stable order: walls as listed in the plan.
  const order = new Map(storey.walls.map((w, i) => [w.id, i]));
  footprints.sort((a, b) => order.get(a.wall.id)! - order.get(b.wall.id)!);
  for (const fp of footprints) buildWall(fp, openingsByWall.get(fp.wall.id) ?? [], storey, targets);

  for (const room of layout.rooms) {
    get(floorMaterialFor(room.type)).cap(room.outline, room.holes, storey.elevation, true);
    if (!OPEN_TO_SKY.has(room.type)) {
      get("ceiling").cap(room.outline, room.holes, storey.elevation + storey.height, false);
    }
  }
  const slabTop = storey.elevation - FLOOR_EPS;
  for (const outline of layout.footprints) {
    get("slab").prism(outline, slabTop - storey.slabThickness, slabTop);
  }

  const meshes: Partial<Record<MaterialKey, MeshData>> = {};
  for (const key of MATERIAL_KEYS) {
    const b = builders.get(key);
    if (b && b.data.indices.length > 0) meshes[key] = b.data;
  }
  return { storeyId: storey.id, meshes, layout };
}

function boundsOf(storeys: StoreyModel[]): Bounds {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const s of storeys) {
    for (const m of Object.values(s.meshes)) {
      const P = m.positions;
      for (let i = 0; i < P.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const v = P[i + k]!;
          if (v < min[k]!) min[k] = v;
          if (v > max[k]!) max[k] = v;
        }
      }
    }
  }
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min, max };
}

/**
 * Builds the whole house from a parsed plan. Pure and deterministic: the same
 * plan always yields the same buffers, with no WebGL involved.
 */
export function buildHouse(plan: HabPlan): HouseModel {
  const storeys = plan.storeys.map(buildStorey);
  return { storeys, bounds: boundsOf(storeys) };
}

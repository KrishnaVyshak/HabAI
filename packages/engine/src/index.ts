/**
 * @packageDocumentation
 * Framework-agnostic three.js engine that builds a 3D house from a HabPlan.
 *
 * `buildHouse` is the pure geometry step (no WebGL, used by tests).
 * `HabEngine` renders it with an orbit camera, sun and shadows.
 */

export {
  HabEngine,
  type EngineInfo,
  type HabEngineOptions,
  type SunAngles,
  type ViewPreset,
} from "./engine";
export {
  buildHouse,
  floorMaterialFor,
  MATERIAL_KEYS,
  type Bounds,
  type HouseModel,
  type MaterialKey,
  type StoreyModel,
} from "./build-house";
export type { MeshData, SolidRange, Vec3 } from "./mesh-data";

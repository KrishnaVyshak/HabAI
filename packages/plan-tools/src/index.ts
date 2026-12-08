/**
 * @packageDocumentation
 * Deterministic plan geometry: the wall graph, mitered wall footprints (the
 * engine's junction input) and room derivation by face-finding.
 */

export {
  buildWallGraph,
  edgeDirection,
  otherNode,
  type GraphEdge,
  type GraphNode,
  type WallGraph,
} from "./wall-graph";
export {
  computeEdgeCorners,
  computeWallFootprints,
  MITER_LIMIT,
  type EdgeEndCorners,
  type WallFootprint,
  type WallSegment,
} from "./junctions";
export {
  deriveRooms,
  findFaces,
  offsetFace,
  type DerivedRoom,
  type Face,
  type RoomIssue,
  type StoreyLayout,
} from "./rooms";
export { pointInPolygon, signedArea } from "./vec";

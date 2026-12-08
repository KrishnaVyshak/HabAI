import type { HabPlanInput, Opening, Room, Wall } from "./schema";

/** Test helpers: a 4 × 3 m single room, plus factories for elements. */

export function wall(
  id: string,
  a: [number, number],
  b: [number, number],
  extra: Partial<Wall> = {},
): Wall {
  return { id, a, b, thickness: 0.2, kind: "exterior", confidence: 1, source: "user", ...extra };
}

export function opening(
  id: string,
  wallId: string,
  offset: number,
  extra: Partial<Opening> = {},
): Opening {
  return {
    id,
    wallId,
    kind: "door",
    offset,
    width: 0.9,
    height: 2.1,
    sill: 0,
    confidence: 1,
    source: "user",
    ...extra,
  };
}

export function room(
  id: string,
  label: string,
  type: Room["type"],
  extra: Partial<Room> = {},
): Room {
  return { id, label, type, confidence: 1, source: "user", ...extra };
}

/** A closed 4 × 3 m box with one door, valid with no issues. */
export function boxPlan(): HabPlanInput {
  return {
    version: "1",
    meta: {
      source: { width: 1000, height: 750 },
      scale: { pxPerMeter: 250, method: "user", confidence: 1 },
    },
    storeys: [
      {
        id: "s0",
        name: "Ground",
        walls: [
          wall("w1", [0, 0], [4, 0]),
          wall("w2", [4, 0], [4, 3]),
          wall("w3", [4, 3], [0, 3]),
          wall("w4", [0, 3], [0, 0]),
        ],
        openings: [opening("d1", "w1", 2)],
        rooms: [room("r1", "Living", "living", { at: [2, 1.5] })],
      },
    ],
  };
}

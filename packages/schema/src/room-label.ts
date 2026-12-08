import type { RoomType } from "./schema";

/**
 * Label synonyms, checked in order. Each pattern is matched against a
 * normalized label (lower case, punctuation and digits replaced by spaces).
 * More specific patterns come first, so "master bed" wins over "bed".
 */
const LABEL_PATTERNS: readonly (readonly [RegExp, RoomType])[] = [
  [/\b(master|m)\s*(bed\s*room|bedroom|bed|br)\b|\bmbr\b/, "master-bedroom"],
  [/\b(bed\s*room|bedroom|bed|br)\b/, "bedroom"],
  [/\b(living|lounge|hall|drawing|family)\b/, "living"],
  [/\b(dining|dinning)\b/, "dining"],
  [/\b(kitchen|kit|pantry)\b/, "kitchen"],
  [/\b(toilet|wc|w c|powder)\b/, "toilet"],
  [/\b(bath\s*room|bathroom|bath|wash\s*room|ensuite|en suite)\b/, "bathroom"],
  [/\b(utility|work\s*area|laundry|wash)\b/, "utility"],
  [/\b(store|storage|closet|wardrobe|dress|walk in)\b/, "store"],
  [/\b(balcony|deck|terrace)\b/, "balcony"],
  [/\b(sit\s*out|sitout|verandah|veranda)\b/, "sit-out"],
  [/\b(porch|entrance|foyer|entry)\b/, "porch"],
  [/\b(pooja|puja|prayer|mandir)\b/, "pooja"],
  [/\b(study|office|library|den)\b/, "study"],
  [/\b(garage|car\s*park|parking|carport)\b/, "garage"],
  [/\b(courtyard|nadumuttam|open to sky|ots)\b/, "courtyard"],
  [/\b(corridor|passage|lobby|hallway)\b/, "corridor"],
  [/\b(stair|staircase|stairs)\b/, "staircase"],
];

/**
 * Maps a free-text room label (as printed on a plan) to a {@link RoomType}.
 * Returns `undefined` when no known synonym matches.
 *
 * @example roomTypeFromLabel("M. Bed Room 1") // "master-bedroom"
 */
export function roomTypeFromLabel(label: string): RoomType | undefined {
  const normalized = label
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
  for (const [pattern, type] of LABEL_PATTERNS) {
    if (pattern.test(normalized)) return type;
  }
  return undefined;
}

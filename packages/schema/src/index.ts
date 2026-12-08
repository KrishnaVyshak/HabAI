/**
 * @packageDocumentation
 * The HabPlan contract: Zod schema and types, a migration hook, a JSON Schema
 * export for LLM structured output, and validators that go beyond the shape.
 */

export * from "./schema";
export { roomTypeFromLabel } from "./room-label";
export {
  validatePlan,
  validateStorey,
  isBuildable,
  wallHeight,
  TOLERANCE,
  SANITY,
  type IssueCode,
  type ValidationIssue,
} from "./validate";
export { migrate, parseHabPlan, habPlanJsonSchema, type ParseResult } from "./parse";
export * from "./extraction";

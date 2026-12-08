import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@habai/plan-tools", () => {
  it("resolves as a workspace package", () => {
    expect(PACKAGE_NAME).toBe("@habai/plan-tools");
  });
});

import { defineConfig } from "vitest/config";

/**
 * Root Vitest config. Each workspace package is its own project, so `pnpm test`
 * runs every package's unit tests in one process. Playwright e2e tests live in
 * apps/web/e2e and are run separately with `pnpm test:e2e`.
 */
export default defineConfig({
  test: {
    projects: ["packages/*"],
  },
});

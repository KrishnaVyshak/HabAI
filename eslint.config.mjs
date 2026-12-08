// Root ESLint config: covers the framework-agnostic packages and root scripts.
// apps/web has its own config (eslint-config-next) and is linted from there.
import js from "@eslint/js";
import prettier from "eslint-config-prettier/flat";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "node_modules.stale/**",
    "**/dist/**",
    "**/.turbo/**",
    "**/coverage/**",
    "apps/**",
  ]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  prettier,
]);

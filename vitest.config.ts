import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "tests/e2e/**", "**/dist_app/**"],
    testTimeout: 15000,
  },
});

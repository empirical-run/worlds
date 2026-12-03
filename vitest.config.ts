import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["services/*/smoke/*.test.ts", "packages/*/src/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    sequence: { concurrent: false },
  },
});

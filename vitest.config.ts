import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
    },
  },
  test: {
    environment: "node",
    coverage: {
      include: ["utils/calculations.ts", "utils/backup.ts"],
      thresholds: {
        branches: 90,
        lines: 90,
        statements: 90,
      },
    },
  },
});

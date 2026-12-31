import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // The test files share one database, so they take turns.
  test: { include: ["tests/**/*.test.ts"], fileParallelism: false },
});

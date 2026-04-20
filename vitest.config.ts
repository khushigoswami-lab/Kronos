import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    // jsdom for component tests that touch the DOM; node tests stay on
    // `node --test` via `npm run test:node` so we don't fork the existing
    // suite. Pick up *.test.{ts,tsx} and *.spec.{ts,tsx} under src/.
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", ".next", "tests/**"],
    css: false,
  },
});

import react from "@vitejs/plugin-react";
import path from "node:path";

// Settings shared by every Vitest entry point (vitest.config.ts projects and the
// standalone native-PostgreSQL config vitest.auth-live.config.ts).
export const sharedPlugins = [react()];

export const sharedResolve = {
  alias: {
    "@": path.resolve(__dirname, "./src"),
  },
};

export const sharedTest: { globals: true; css: false; exclude: string[] } = {
  globals: true,
  css: false,
  exclude: ["node_modules", ".next", "tests/**"],
};

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Utility scripts (CommonJS)
    "scripts/**",
    // CommonJS mirror for the prod Docker runner stage (no devDependencies there)
    "prisma/seed-modules.cjs",
    // Test files
    "tests/**",
    // Parallel-workflow worktrees (each contains a full repo clone)
    ".worktrees/**",
    // Claude settings + internal agent worktree cache
    ".claude/**",
    // Local build/dev caches (gitignored; not source code)
    ".cache/**",
    // Compiled worker output (separate subproject; gitignored)
    "worker/dist/**",
    // Vendored ffmpeg.wasm runtime (third-party, not our code to lint)
    "public/ffmpeg/**",
  ]),
  // Custom rule overrides
  // `files` must match eslint-config-next's own glob so the "react" /
  // "react-hooks" plugins it registers are in scope here — flat config
  // only resolves rules against plugins registered for the same file set.
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      "@typescript-eslint/no-unused-vars": "warn",
      "@typescript-eslint/no-explicit-any": "warn",
      "react/no-unescaped-entities": "warn",
      "prefer-const": "warn",
      // Allow setState in effects for intentional patterns like hydration handling
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);

export default eslintConfig;

import { defineConfig } from "vitest/config";
import { sharedPlugins, sharedResolve, sharedTest } from "./vitest.shared";

// Three projects (Vitest 4 replaced environmentMatchGlobs with `projects`):
//
//   node - every pure .ts test (default; no DOM, slim setup)      -> `npm run test:unit`
//   dom  - every .tsx test + the .ts tests listed in DOM_TS_FILES  -> `npm run test:unit`
//   db   - tests that only run against an owned PostgreSQL        -> `npm run test:db`
//
// Classification rule: a new .ts test belongs in `node`. If it fails there with
// "document/window is not defined", add it to DOM_TS_FILES (never to hide a failure).
// A file may still pin its own environment with a `// @vitest-environment` docblock.
// The standalone native-DB config (vitest.auth-live.config.ts) is unchanged in behaviour.

// .ts tests that need a browser-like environment (verified by running them under node).
const DOM_TS_FILES: string[] = [
  "src/app/layouts/__tests__/open-draft-preview-window.test.ts",
  "src/app/layouts/hooks/__tests__/useLayoutLibrary.context.test.ts",
  "src/app/layouts/hooks/__tests__/useLayoutLibrary.duplicate.test.ts",
  "src/app/layouts/hooks/__tests__/useLayoutLibrary.save-contract.test.ts",
  "src/app/layouts/hooks/__tests__/useUndoRedo.test.ts",
  "src/hooks/useAdminAnalytics.test.ts",
  "src/hooks/usePptAutoGenerate.test.ts",
  "src/hooks/usePptGenerationJob.test.ts",
  "src/hooks/useZohoPayments.test.ts",
];

// Tests that skip unless a PostgreSQL fixture URL env var is set. They never run in the
// default unit run (CI has no DB); run them with `npm run test:db` plus the fixture env
// var(s) the file documents, or by path: `npx vitest run <file>` still works.
const DB_TEST_FILES: string[] = [
  "src/**/*.{pg,postgres,integration}.test.ts",
  // Not named *.pg/*.postgres but gated only on a DB fixture URL (describe.skipIf(!url)).
  "src/app/api/uploads/layout-asset/__tests__/route.test.ts",
  "src/app/api/ppt/preview-slide/*/__tests__/route.test.ts",
  "src/lib/__tests__/schema-chapter-active-layout.test.ts",
  "src/app/api/internal/payments/reconcile/route.loopback.test.ts",
];

const TS_TESTS = ["src/**/*.{test,spec}.ts", "worker/src/**/*.test.ts"];

export default defineConfig({
  plugins: sharedPlugins,
  resolve: sharedResolve,
  test: {
    projects: [
      {
        extends: true,
        test: {
          ...sharedTest,
          name: "node",
          environment: "node",
          setupFiles: ["./vitest.setup.node.ts"],
          include: TS_TESTS,
          exclude: [...sharedTest.exclude, ...DOM_TS_FILES, ...DB_TEST_FILES],
        },
      },
      {
        extends: true,
        test: {
          ...sharedTest,
          name: "dom",
          environment: "jsdom",
          setupFiles: ["./vitest.setup.ts"],
          include: ["src/**/*.{test,spec}.tsx", ...DOM_TS_FILES],
          exclude: [...sharedTest.exclude, ...DB_TEST_FILES],
        },
      },
      {
        // Same environment + setup as before the split (jsdom + vitest.setup.ts) so the
        // DB-gated suites behave exactly as they always did when a fixture DB is provided.
        extends: true,
        test: {
          ...sharedTest,
          name: "db",
          environment: "jsdom",
          setupFiles: ["./vitest.setup.ts"],
          include: DB_TEST_FILES,
        },
      },
    ],
  },
});

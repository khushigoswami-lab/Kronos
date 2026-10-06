// @vitest-environment node
//
// The root vitest runs the worker's code against the ROOT node_modules: CI installs only the
// root (`npm ci` at the repo root, no worker/node_modules), while the worker image installs
// worker/package-lock.json. A package that both trees provide therefore has to be the exact
// version the worker ships, or CI tests a library that production does not run.
//
// MR !370: the root had cron-parser 5.10.0 while the worker ships 4.9.0. v5 has no
// `parseExpression`, so every cron-mode evaluateSchedules() test failed in CI with
// "parseExpression is not a function" (15 failures) while the production worker was fine;
// a host with worker/node_modules installed resolved 4.9.0 and passed.
import { describe, test, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const WORKER_SRC = join(REPO_ROOT, "worker", "src");

type LockPackages = Record<string, { version?: string }>;

function lockPackages(lockFile: string): LockPackages {
  return JSON.parse(readFileSync(join(REPO_ROOT, lockFile), "utf8")).packages as LockPackages;
}

/** Bare package names imported by the worker's production code (tests excluded). */
function workerProductionImports(dir: string = WORKER_SRC, found: Set<string> = new Set()): Set<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") workerProductionImports(full, found);
      continue;
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".test.ts") || entry.name.endsWith(".d.ts")) continue;
    const source = readFileSync(full, "utf8");
    for (const match of source.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*)["']([^"'.][^"']*)["']/g)) {
      const specifier = match[1];
      if (specifier.startsWith("node:")) continue;
      const parts = specifier.split("/");
      found.add(specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]);
    }
  }
  return found;
}

describe("the root test runner resolves the worker's dependencies at the versions the worker ships", () => {
  const root = lockPackages("package-lock.json");
  const worker = lockPackages("worker/package-lock.json");
  const shared = [...workerProductionImports()]
    .filter((name) => root[`node_modules/${name}`]?.version && worker[`node_modules/${name}`]?.version)
    .sort();

  test("cron-parser (scheduler.ts) is among the packages checked, so the guard cannot pass vacuously", () => {
    expect(shared).toContain("cron-parser");
  });

  test.each(shared)("%s: root package-lock.json locks the version worker/package-lock.json ships", (name) => {
    expect(root[`node_modules/${name}`].version).toBe(worker[`node_modules/${name}`].version);
  });
});

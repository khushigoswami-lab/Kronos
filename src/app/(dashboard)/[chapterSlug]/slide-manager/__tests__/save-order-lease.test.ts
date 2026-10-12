import { afterEach, describe, expect, it, vi } from "vitest";

// Exercise the browser spec's scheduling guard offline. No browser callback,
// adapter action, lease acquisition or network request is executed.
const scheduling = vi.hoisted(() => ({ beforeAll: undefined as (() => Promise<void>) | undefined }));
vi.mock("@playwright/test", () => ({
  test: Object.assign(vi.fn(), { beforeAll: (guard: () => Promise<void>) => { scheduling.beforeAll = guard; } }),
  expect: vi.fn(),
}));
vi.mock("node:fs", () => ({
  // Simulate only the published tool being installed, as on the controller.
  existsSync: (path: string) => path === "G:/Projects/GoGreen/artifacts/ppt-tuesday-20261013/tools/staging_lease.py",
  readFileSync: vi.fn(() => { throw new Error("No staging credentials may be read in this offline test"); }),
}));
vi.mock("node:url", () => ({
  // A module with no adapter export: the guard must reach adapter validation,
  // then refuse it. Importing it performs no external actions.
  pathToFileURL: () => ({ href: "node:path" }),
}));

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); scheduling.beforeAll = undefined; });

async function loadGuard(commit: string) {
  vi.stubEnv("B1_STAGING_CHAPTER_ID", "test-chapter");
  vi.stubEnv("B1_STAGING_CHAPTER_SLUG", "test-chapter");
  vi.stubEnv("B1_STAGING_EXPECTED_COMMIT", commit);
  vi.stubEnv("B1_STAGING_LEASE_ADAPTER", "offline-invalid-adapter");
  await import("./save-order.playwright");
  return scheduling.beforeAll!;
}

describe("02A/02B offline browser lease guard", () => {
  it("finds the published central tool and reaches adapter validation", async () => {
    const guard = await loadGuard("a".repeat(40));
    await expect(guard()).rejects.toThrow("Missing central lease validation adapter.");
  });

  it("still refuses scheduling without an exact served commit", async () => {
    const guard = await loadGuard("a".repeat(8));
    await expect(guard()).rejects.toThrow("ORC scheduling, central staging_lease.py, validation adapter, chapter and exact served commit are required.");
  });
});

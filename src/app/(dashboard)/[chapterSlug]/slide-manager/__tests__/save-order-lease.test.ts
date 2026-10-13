import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, readFileSync, writeFileSync, unlinkSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { openPlainProof, STAGING_ORIGIN, type ProofInput } from "./plain-proof-binding";

// The actual browser guard and binding run offline with real local files.
const scheduling = vi.hoisted(() => ({ guard: undefined as (() => Promise<void>) | undefined }));
vi.mock("@playwright/test", () => ({
  test: Object.assign(vi.fn(), { beforeAll: (guard: () => Promise<void>) => { scheduling.guard = guard; }, afterAll: vi.fn() }),
  expect: vi.fn(),
}));
const directory = resolve("artifacts/ppt-tuesday-20261013/daytime/B1/offline-ownership");
const ownershipPath = resolve(directory, "active.json");
let input: ProofInput;
let record: Record<string, unknown>;
let proof: ReturnType<typeof openPlainProof> | undefined;
function publish() {
  writeFileSync(ownershipPath, JSON.stringify(record));
  input.ownershipSha256 = createHash("sha256").update(readFileSync(ownershipPath)).digest("hex");
}
beforeEach(() => {
  mkdirSync(directory, { recursive: true });
  input = { ownershipPath, ownershipSha256: "", proofId: "offline-B1-round1", chapterId: "fixture-chapter", chapterSlug: "fixture", expectedCommit: "a".repeat(40) };
  record = { lane: "B1", proofId: input.proofId, chapterId: input.chapterId, chapterSlug: input.chapterSlug, fullHead: input.expectedCommit,
    origin: STAGING_ORIGIN, owner: "ORC", exclusive: true, mergeExcluded: true,
    issuedAt: new Date(Date.now() - 1000).toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString() };
  publish();
});
afterEach(() => {
  proof?.close(); proof = undefined;
  rmSync(directory, { recursive: true, force: true });
  vi.unstubAllEnvs(); vi.resetModules();
});
describe("B1 concrete plain-proof ownership", () => {
  it("accepts exact admission and served version, excludes concurrent runs and closes", async () => {
    proof = openPlainProof(input);
    await proof.assertServed(async () => ({ status: "ok", db: "connected", version: input.expectedCommit }));
    await proof.assertServed(async () => ({ status: "ok", db: "connected", version: input.expectedCommit.slice(0, 8) }));
    expect(() => openPlainProof(input)).toThrow();
    proof.close();
    expect(() => proof!.assertLocal()).toThrow("closed");
  });
  it("refuses missing admission", () => {
    unlinkSync(ownershipPath);
    expect(() => openPlainProof(input)).toThrow();
  });
  it.each(["lane", "proofId", "chapterId", "chapterSlug", "fullHead", "origin", "owner", "exclusive", "mergeExcluded"])("refuses mismatched %s", field => {
    record[field] = typeof record[field] === "boolean" ? false : "mismatch";
    publish();
    expect(() => openPlainProof(input)).toThrow("identity mismatch");
  });
  it.each(["expired", "future", "invalid"])("refuses %s admission", kind => {
    if (kind === "expired") record.expiresAt = new Date(Date.now() - 1).toISOString();
    if (kind === "future") record.issuedAt = new Date(Date.now() + 1000).toISOString();
    if (kind === "invalid") record.expiresAt = "invalid";
    publish();
    expect(() => openPlainProof(input)).toThrow("expired or invalid");
  });
  it("refuses unpinned bytes and abbreviated full head", () => {
    expect(() => openPlainProof({ ...input, ownershipSha256: "f".repeat(64) })).toThrow("pin mismatch");
    expect(() => openPlainProof({ ...input, expectedCommit: "a".repeat(8) })).toThrow("full head");
  });
  it("refuses expiry during proof", () => {
    proof = openPlainProof(input);
    vi.spyOn(Date, "now").mockReturnValue(Date.parse(String(record.expiresAt)) + 1);
    try { expect(() => proof!.assertLocal()).toThrow("expired"); } finally { vi.restoreAllMocks(); }
  });
  it("refuses replacement with identical bytes", () => {
    proof = openPlainProof(input);
    renameSync(ownershipPath, ownershipPath + ".old");
    writeFileSync(ownershipPath, readFileSync(ownershipPath + ".old"));
    expect(() => proof!.assertLocal()).toThrow("replaced");
  });
  it("refuses changed admission after opening", () => {
    proof = openPlainProof(input);
    record.proofId = "another-run"; publish();
    expect(() => proof!.assertLocal()).toThrow("pin mismatch");
  });
  it("refuses replaced running ownership without removing the replacement", () => {
    proof = openPlainProof(input);
    writeFileSync(ownershipPath + ".B1-running", "another-run");
    expect(() => proof!.assertLocal()).toThrow("running ownership replaced");
    expect(() => proof!.close()).toThrow("running ownership replaced");
    proof = undefined;
  });
  it("refuses served-version drift, unknown, unhealthy and replacement during check", async () => {
    proof = openPlainProof(input);
    for (const version of ["b".repeat(40), "unknown", "a".repeat(7)]) {
      await expect(proof.assertServed(async () => ({ status: "ok", db: "connected", version }))).rejects.toThrow("served version");
    }
    await expect(proof.assertServed(async () => ({ status: "error", db: "connected", version: input.expectedCommit }))).rejects.toThrow("unhealthy");
    await expect(proof.assertServed(async () => {
      record.proofId = "replaced-during-health"; publish();
      return { status: "ok", db: "connected", version: input.expectedCommit };
    })).rejects.toThrow("pin mismatch");
  });
  it("actual browser guard cannot be bypassed by a no-op adapter or missing ownership", async () => {
    vi.stubEnv("B1_STAGING_CHAPTER_ID", input.chapterId);
    vi.stubEnv("B1_STAGING_CHAPTER_SLUG", input.chapterSlug);
    vi.stubEnv("B1_STAGING_EXPECTED_COMMIT", input.expectedCommit);
    vi.stubEnv("B1_STAGING_LEASE_ADAPTER", "node:path");
    vi.stubEnv("B1_PROOF_OWNERSHIP_PATH", "");
    await import("./save-order.playwright");
    await expect(scheduling.guard!()).rejects.toThrow("pinned ownership");
  });
});

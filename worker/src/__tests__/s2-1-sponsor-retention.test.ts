import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { SponsorFailureRetention } from "../../../src/lib/import/s2-1-sponsor-retention";

const week = 7 * 24 * 60 * 60 * 1000;
const jobId = "11111111-1111-4111-8111-111111111111";
let root: string;
afterEach(() => { vi.useRealTimers(); });

describe.skipIf(process.platform !== "linux")("S2.1 server-only failed sponsor payload retention (real Linux filesystem)", () => {
  beforeAll(async () => {
    // CI checkouts may have deliberately writable ancestors. Exercise the same
    // secure temporary-root boundary used by production without weakening it.
    // Leave the unique fixture directory intact as local execution evidence.
    root = await mkdtemp(resolve(tmpdir(), "s21-retention-test-"));
  });
  it("saves exact UTF-8 HTML privately with a hash and seven-day deadline", async () => {
    const directory = resolve(root, randomUUID());
    const store = new SponsorFailureRetention(directory);
    const html = "<!-- SPONSOR REPORT --><table>Fake résumé</table>";
    const before = Date.now();
    const capture = await store.retain(jobId, html);
    const names = await readdir(directory);
    expect(names).toEqual([capture.captureId + ".html"]);
    expect(await readFile(resolve(directory, names[0]), "utf8")).toBe(html);
    expect(capture.sha256).toBe(createHash("sha256").update(html).digest("hex"));
    expect(capture.bytes).toBe(Buffer.byteLength(html));
    expect(Date.parse(capture.expiresAt)).toBeGreaterThanOrEqual(before + week);
    expect(Date.parse(capture.expiresAt)).toBeLessThanOrEqual(Date.now() + week);
    if (process.platform !== "win32") {
      expect((await stat(directory)).mode & 0o777).toBe(0o700);
      expect((await stat(resolve(directory, names[0]))).mode & 0o777).toBe(0o600);
    }
  });

  it("deletes at seven days without needing another request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-14T00:00:00Z"));
    const directory = resolve(root, randomUUID());
    const store = new SponsorFailureRetention(directory);
    await store.retain(jobId, "<table>Fake Member</table>");
    await vi.advanceTimersByTimeAsync(week - 1);
    expect(await readdir(directory)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    // Filesystem work dispatched by the timer completes asynchronously.
    await vi.waitFor(async () => expect(await readdir(directory)).toEqual([]));
  });

  it("cleans expired files after restart while preserving unrelated and unexpired files", async () => {
    const directory = resolve(root, randomUUID());
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const now = Date.now();
    const suffix = `-${jobId}-${"a".repeat(64)}.html`;
    await writeFile(resolve(directory, `${now - 1}${suffix}`), "expired fake payload");
    await writeFile(resolve(directory, `${now + week}${suffix}`), "fresh fake payload");
    await writeFile(resolve(directory, "existing-evidence.html"), "preserve");
    const store = new SponsorFailureRetention(directory);
    await store.sweep();
    expect((await readdir(directory)).sort()).toEqual([`${now + week}${suffix}`, "existing-evidence.html"].sort());
  });

  it("rejects a job identifier that could escape the retention directory", async () => {
    const store = new SponsorFailureRetention(resolve(root, randomUUID()));
    await expect(store.retain("../escape", "fake html")).rejects.toThrow(/job/i);
  });

  it("fails closed when the retention directory is a file", async () => {
    await mkdir(root, { recursive: true });
    const directory = resolve(root, randomUUID());
    await writeFile(directory, "existing evidence");
    const store = new SponsorFailureRetention(directory);
    await expect(store.retain(jobId, "fake html")).rejects.toThrow();
    expect(await readFile(directory, "utf8")).toBe("existing evidence");
  });
});

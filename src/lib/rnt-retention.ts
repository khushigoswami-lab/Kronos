/** App-owned R&T output retention. Audit rows are read-only authority.
 * Runs at startup and every minute, at most 200 rows per tick. Keyset pages
 * advance past missing/failed files; audit history must never starve later rows.
 * One sweep fixes its expiry cutoff so concurrent uploads cannot extend it.
 * With N expired successful rows, a healthy full sweep takes at most
 * (ceil(N / 200) + 1) minutes. A newly expired file can wait one such sweep
 * plus its position in the next sweep; normal <=200-row sweeps lag <=2 min.
 * Downtime/storage/DB failures extend retention; they never authorize deletion
 * of unexpired files. No schema, external service or public cron route needed.
 */
import path from "node:path";
import { lstat, realpath, unlink } from "node:fs/promises";
import { prisma } from "@/lib/prisma";

export const RNT_RETENTION_INTERVAL_MS = 60_000;
export const RNT_RETENTION_BATCH_SIZE = 200;
const TTL_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Result = { removed: number; missing: number; failed: number };
let timer: ReturnType<typeof setInterval> | undefined;
let initial: ReturnType<typeof setTimeout> | undefined;
let running: Promise<Result> | undefined;
let stopping = false;
let cursor: string | undefined;
let sweepCutoff: Date | undefined;
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";

async function safeDirectory(directory: string): Promise<boolean> {
  const stat = await lstat(directory);
  return !stat.isSymbolicLink() && stat.isDirectory() && await realpath(directory) === directory;
}

async function sweepPage(): Promise<Result> {
  const result = { removed: 0, missing: 0, failed: 0 };
  const now = Date.now();
  sweepCutoff ??= new Date(now - TTL_MS);
  const rows = await prisma.rntUploadLog.findMany({
    where: { createdAt: { lte: sweepCutoff }, downloadId: { not: null } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: RNT_RETENTION_BATCH_SIZE,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: { id: true, downloadId: true, createdAt: true },
  });
  const uploads = path.join(process.cwd(), "uploads");
  const root = path.join(uploads, "rnt-swap");
  try {
    if (stopping) return result;
    // Check both path components, not just the leaf. Do not follow shared-volume
    // symlinks/junctions or any differently resolved root.
    if (!await safeDirectory(uploads) || !await safeDirectory(root)) return result;
    for (const row of rows.slice(0, RNT_RETENTION_BATCH_SIZE)) {
      if (stopping) break;
      const id = row.downloadId;
      const age = now - row.createdAt.getTime();
      // App upload uses the same UUID for row id and immutable output basename.
      // Unknown/legacy/foreign mappings cannot authorize shared-volume deletion.
      if (!id || !UUID.test(id) || row.id !== id || !Number.isFinite(age) || age < TTL_MS) continue;
      const file = path.join(root, `${id}.pptx`);
      try {
        const stat = await lstat(file);
        if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1 || await realpath(file) !== file) continue;
        // Recheck containment immediately before mutation. This process is the
        // sole writer; UUID files are never replaced/reused by uploads.
        if (stopping || !await safeDirectory(uploads) || !await safeDirectory(root)) break;
        if (stopping) break;
        await unlink(file);
        result.removed++;
      } catch (error) {
        if (missing(error)) result.missing++; else result.failed++;
      }
    }
  } catch (error) {
    if (!missing(error)) result.failed++;
  } finally {
    if (rows.length === RNT_RETENTION_BATCH_SIZE) cursor = rows[rows.length - 1].id;
    else { cursor = undefined; sweepCutoff = undefined; }
  }
  return result;
}

/** The mutex also covers manual/internal callers; there is no HTTP endpoint. */
export async function cleanupExpiredRntOutputs(): Promise<Result> {
  if (running || stopping) return { removed: 0, missing: 0, failed: 0 };
  running = sweepPage();
  try { return await running; } finally { running = undefined; }
}

function tick() {
  void cleanupExpiredRntOutputs().then(result => {
    if (result.failed) console.warn("R&T retention: output cleanup failures", { count: result.failed });
  }).catch(() => {
    // Fixed, bounded metadata only: never log member names, paths or DB errors.
    console.warn("R&T retention: cleanup page failed; retry on next interval");
  });
}

function onShutdown() { void stopRntRetention(); }

export function startRntRetention(): void {
  if (timer) return;
  stopping = false;
  initial = setTimeout(tick, 0);
  timer = setInterval(tick, RNT_RETENTION_INTERVAL_MS);
  initial.unref(); timer.unref();
  process.once("SIGTERM", onShutdown);
  process.once("SIGINT", onShutdown);
}

/** Stop admission, cancel future ticks, drain an admitted operation. Next owns exit. */
export async function stopRntRetention(): Promise<void> {
  stopping = true;
  if (initial) clearTimeout(initial);
  if (timer) clearInterval(timer);
  initial = undefined; timer = undefined;
  process.removeListener("SIGTERM", onShutdown);
  process.removeListener("SIGINT", onShutdown);
  // tick already handles the page failure; shutdown must not create another
  // rejected promise when a DB/filesystem operation fails while draining.
  await running?.catch(() => undefined);
}

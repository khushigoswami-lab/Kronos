import { createHash } from "node:crypto";
import { readFileSync, lstatSync, writeFileSync, unlinkSync } from "node:fs";
import { isAbsolute } from "node:path";

export const STAGING_ORIGIN = "https://staging.letsdoitsmartly.com";
export type ProofInput = { ownershipPath: string; ownershipSha256: string; proofId: string; chapterId: string; chapterSlug: string; expectedCommit: string };
type Ownership = { lane: string; proofId: string; chapterId: string; chapterSlug: string; fullHead: string; origin: string; owner: string; exclusive: boolean; mergeExcluded: boolean; issuedAt: string; expiresAt: string };
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** B1 only. ORC admits one proof, pins this file's bytes and excludes merges.
 * This is a local controller contract; it neither acquires a remote lease nor
 * claims to fence operators outside ORC's supervision. No adapter is loaded. */
export function openPlainProof(input: ProofInput) {
  input = { ...input }; // Later caller changes cannot repin a live run.
  if (!isAbsolute(input.ownershipPath) || !/^[a-f0-9]{64}$/.test(input.ownershipSha256) ||
      !/^[a-f0-9]{40}$/.test(input.expectedCommit) || !input.proofId || !input.chapterId || !input.chapterSlug) {
    throw new Error("B1 requires pinned ownership, proof ID, chapter identity and full head");
  }
  const original = lstatSync(input.ownershipPath);
  const validate = () => {
    const current = lstatSync(input.ownershipPath);
    if (!current.isFile() || current.isSymbolicLink() || current.dev !== original.dev ||
        current.ino !== original.ino || current.birthtimeMs !== original.birthtimeMs) throw new Error("B1 ownership replaced");
    const bytes = readFileSync(input.ownershipPath);
    if (hash(bytes) !== input.ownershipSha256) throw new Error("B1 ownership pin mismatch");
    const record = JSON.parse(bytes.toString("utf8")) as Ownership;
    if (record.lane !== "B1" || record.proofId !== input.proofId || record.chapterId !== input.chapterId ||
        record.chapterSlug !== input.chapterSlug || record.fullHead !== input.expectedCommit ||
        record.origin !== STAGING_ORIGIN || record.owner !== "ORC" || record.exclusive !== true || record.mergeExcluded !== true) {
      throw new Error("B1 ownership identity mismatch or nonexclusive admission");
    }
    const now = Date.now(), issued = Date.parse(record.issuedAt), expires = Date.parse(record.expiresAt);
    if (!Number.isFinite(issued) || !Number.isFinite(expires) || issued > now || expires <= now || issued >= expires) {
      throw new Error("B1 ownership expired or invalid interval");
    }
  };
  validate();
  // Reject a concurrent second browser, even if it presents the same admission.
  const runningPath = input.ownershipPath + ".B1-running";
  const runningBytes = JSON.stringify({ proofId: input.proofId, pid: process.pid });
  writeFileSync(runningPath, runningBytes, { flag: "wx" });
  const runningStat = lstatSync(runningPath);
  let closed = false;
  const assertLocal = () => {
    if (closed) throw new Error("B1 proof closed");
    validate();
    const current = lstatSync(runningPath);
    if (current.ino !== runningStat.ino || current.birthtimeMs !== runningStat.birthtimeMs ||
        readFileSync(runningPath, "utf8") !== runningBytes) throw new Error("B1 running ownership replaced");
  };
  return {
    assertLocal,
    async assertServed(getHealth: () => Promise<{ status: string; db: string; version: string }>) {
      assertLocal();
      const health = await getHealth();
      assertLocal();
      // Deployment tags are full SHA or the standard 8-character image tag.
      // ORC pins that unique short tag to fullHead in the admission receipt.
      if (health.status !== "ok" || health.db !== "connected" ||
          (health.version !== input.expectedCommit && health.version !== input.expectedCommit.slice(0, 8))) {
        throw new Error("B1 served version mismatch or unhealthy staging");
      }
    },
    close() {
      if (closed) return;
      // Never remove another process's replacement marker.
      const current = lstatSync(runningPath);
      if (current.ino !== runningStat.ino || current.birthtimeMs !== runningStat.birthtimeMs ||
          readFileSync(runningPath, "utf8") !== runningBytes) throw new Error("B1 running ownership replaced");
      unlinkSync(runningPath);
      closed = true;
    },
  };
}

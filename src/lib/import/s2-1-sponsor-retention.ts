import { createHash } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { lstat, mkdir, open, readdir, unlink, type FileHandle } from "node:fs/promises";
import process from "node:process";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const STARTUP_RETRY_MS = 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAPTURE_FILE = /^(\d{13})-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[0-9a-f]{64}\.html$/i;

export type SponsorFailureCapture = {
  status: "saved";
  captureId: string;
  sha256: string;
  bytes: number;
  expiresAt: string;
};

/** Node-only private storage, outside public/uploads and all HTTP serving paths. */
export class SponsorFailureRetention {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sweeping: Promise<void> | undefined;
  private started = false;
  private stopped = false;

  constructor(private readonly directory: string) {
    if (typeof window !== "undefined") throw new Error("Sponsor capture is server-only");
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    void this.sweep().catch(() => {
      console.error("S2.1 sponsor capture startup sweep failed");
      this.schedule(STARTUP_RETRY_MS);
    });
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private schedule(delay = SWEEP_INTERVAL_MS) {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.sweep().catch(() => {
        // Never log the HTML, names, file paths or arbitrary filesystem errors.
        console.error("S2.1 sponsor capture expiry sweep failed");
        this.schedule();
      });
    }, Math.max(1, delay));
    this.timer.unref?.();
  }

  async sweep(): Promise<void> {
    if (this.sweeping) return this.sweeping;
    this.sweeping = this.sweepFiles().finally(() => { this.sweeping = undefined; });
    return this.sweeping;
  }

  private verifyDirectory(stat: Stats, privateRoot: boolean) {
    const uid = process.getuid?.();
    if (uid === undefined || !stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Invalid sponsor capture directory");
    if (privateRoot) {
      if (stat.uid !== uid || (stat.mode & 0o777) !== 0o700) throw new Error("Sponsor capture root is not private and owned");
    } else {
      const trustedOwner = stat.uid === 0 || stat.uid === uid;
      // A root-owned sticky /tmp is safe for our owned child, like mkdtemp.
      const stickyRoot = stat.uid === 0 && Boolean(stat.mode & 0o1000);
      if (!trustedOwner || ((stat.mode & 0o022) !== 0 && !stickyRoot)) throw new Error("Unsafe sponsor capture ancestor");
    }
  }

  /** Open each component relative to a pinned parent, never following a symlink.
   * All subsequent file operations address the pinned inode through procfs.
   * This is Linux-only: other platforms fail closed instead of guessing ACLs.
   */
  private async withDirectory<T>(create: boolean, apply: (directory: FileHandle) => Promise<T>): Promise<T | undefined> {
    if (process.platform !== "linux" || !constants.O_DIRECTORY || !constants.O_NOFOLLOW || !posix.isAbsolute(this.directory)) {
      throw new Error("Secure sponsor retention requires Linux directory descriptors");
    }
    const parts = posix.normalize(this.directory).split("/").filter(Boolean);
    if (!parts.length) throw new Error("Invalid sponsor capture root");
    const flags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
    let handle = await open("/", flags);
    try {
      this.verifyDirectory(await handle.stat(), false);
      for (let index = 0; index < parts.length; index++) {
        const childPath = `/proc/self/fd/${handle.fd}/${parts[index]}`;
        const final = index === parts.length - 1;
        if (final && create) {
          await mkdir(childPath, { mode: 0o700 }).catch(error => {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
          });
        }
        const child = await open(childPath, flags).catch(error => {
          // Only traversal may treat a missing capture root as an empty sweep.
          // Errors from the file-processing callback must retain their meaning.
          if (!create && (error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
          throw error;
        });
        if (!child) return undefined;
        try { this.verifyDirectory(await child.stat(), final); }
        catch (error) { await child.close(); throw error; }
        const parent = handle;
        handle = child;
        await parent.close();
      }
      return await apply(handle);
    } finally { await handle.close(); }
  }

  private async sweepDirectory(directory: FileHandle) {
    this.verifyDirectory(await directory.stat(), true);
    let nextSweep = SWEEP_INTERVAL_MS;
    const base = `/proc/self/fd/${directory.fd}`;
    for (const name of await readdir(base)) {
      const match = CAPTURE_FILE.exec(name);
      if (!match) continue;
      const file = `${base}/${name}`;
      try {
        const stat = await lstat(file);
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
        const remaining = Number(match[1]) - Date.now();
        if (remaining <= 0) await unlink(file);
        else nextSweep = Math.min(nextSweep, remaining);
      } catch (error) {
        // Another sweep can remove this entry after readdir or lstat. Continue
        // so later expired files and earlier live deadlines are still visited.
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    return nextSweep;
  }

  private async sweepFiles() {
    const nextSweep = await this.withDirectory(false, directory => this.sweepDirectory(directory)) ?? SWEEP_INTERVAL_MS;
    this.schedule(nextSweep);
  }

  async retain(jobId: string, html: string): Promise<SponsorFailureCapture> {
    if (!UUID.test(jobId)) throw new Error("Invalid sponsor capture job ID");
    const sha256 = createHash("sha256").update(html, "utf8").digest("hex");
    const expiry = Date.now() + SEVEN_DAYS_MS;
    const captureId = `${expiry}-${jobId}-${sha256}`;
    await this.withDirectory(true, async directory => {
      await this.sweepDirectory(directory);
      this.verifyDirectory(await directory.stat(), true);
      const file = await open(`/proc/self/fd/${directory.fd}/${captureId}.html`,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      try { await file.writeFile(html, { encoding: "utf8" }); }
      finally { await file.close(); }
      this.schedule(await this.sweepDirectory(directory));
    });
    return { status: "saved", captureId, sha256, bytes: Buffer.byteLength(html, "utf8"), expiresAt: new Date(expiry).toISOString() };
  }
}

const retention = new SponsorFailureRetention(join(tmpdir(), "gogreen-s2-1-sponsor-failures"));
// Recover expiry scheduling after an app restart, even when no further fetches arrive.
if (process.platform === "linux") retention.start();

export async function retainFailedSponsorHtml(jobId: string, html: string): Promise<SponsorFailureCapture> {
  return retention.retain(jobId, html);
}

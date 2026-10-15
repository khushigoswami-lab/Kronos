import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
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

  constructor(private readonly directory: string) {
    if (typeof window !== "undefined") throw new Error("Sponsor capture is server-only");
  }

  private schedule(delay = SWEEP_INTERVAL_MS) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sweep().catch(() => {
      // Never log the HTML, names, file paths or arbitrary filesystem errors.
      console.error("S2.1 sponsor capture expiry sweep failed");
      this.schedule();
    }), Math.max(1, delay));
    this.timer.unref?.();
  }

  async sweep(): Promise<void> {
    if (this.sweeping) return this.sweeping;
    this.sweeping = this.sweepFiles().finally(() => { this.sweeping = undefined; });
    return this.sweeping;
  }

  private async sweepFiles() {
    let nextSweep = SWEEP_INTERVAL_MS;
    try {
      const directoryStat = await lstat(this.directory);
      if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink()) {
        throw new Error("Invalid sponsor capture directory");
      }
      for (const name of await readdir(this.directory)) {
        const match = CAPTURE_FILE.exec(name);
        if (!match) continue;
        const file = join(this.directory, name);
        const fileStat = await lstat(file);
        if (!fileStat.isFile() || fileStat.isSymbolicLink()) continue;
        const remaining = Number(match[1]) - Date.now();
        if (remaining <= 0) await unlink(file);
        else nextSweep = Math.min(nextSweep, remaining);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    this.schedule(nextSweep);
  }

  async retain(jobId: string, html: string): Promise<SponsorFailureCapture> {
    if (!UUID.test(jobId)) throw new Error("Invalid sponsor capture job ID");
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await this.sweep(); // Also validates that the private directory is not a symlink.
    const sha256 = createHash("sha256").update(html, "utf8").digest("hex");
    const expiry = Date.now() + SEVEN_DAYS_MS;
    const captureId = `${expiry}-${jobId}-${sha256}`;
    await writeFile(join(this.directory, captureId + ".html"), html, { encoding: "utf8", mode: 0o600, flag: "wx" });
    await this.sweep(); // Schedule deletion at the earliest capture's deadline.
    return { status: "saved", captureId, sha256, bytes: Buffer.byteLength(html, "utf8"), expiresAt: new Date(expiry).toISOString() };
  }
}

const retention = new SponsorFailureRetention(join(tmpdir(), "gogreen-s2-1-sponsor-failures"));
// Recover expiry scheduling after an app restart, even when no further fetches arrive.
void retention.sweep().catch(() => {
  console.error("S2.1 sponsor capture startup sweep failed");
});

export async function retainFailedSponsorHtml(jobId: string, html: string): Promise<SponsorFailureCapture> {
  return retention.retain(jobId, html);
}

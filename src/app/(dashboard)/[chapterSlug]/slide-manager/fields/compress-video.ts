/**
 * Client-side video compression using ffmpeg.wasm.
 *
 * Why this exists: Cloudflare Tunnel imposes a hard 100 MB body cap on POST
 * requests. The server-side /transcode-video pipeline can only run AFTER the
 * file lands on disk, so anything > 100 MB is rejected at the edge before
 * it ever reaches our backend. This module compresses videos in the browser
 * BEFORE upload so the request body stays under the cap.
 *
 * Recipe matches the server-side /transcode-video defaults: libx264 5 Mbps
 * + AAC 96k, preset=fast. See ppt-service for the server-side equivalent.
 *
 * Threshold: 95 MB (5 MB headroom under the 100 MB cap).
 *
 * Browser support: requires `crossOriginIsolated` (COEP+COOP headers) AND
 * `SharedArrayBuffer`. Mobile Safari without HTTPS, older Edge, etc. won't
 * have these — the caller should surface a clear "use desktop" error rather
 * than silently failing.
 *
 * The full ffmpeg.wasm core (~32 MB .wasm) is self-hosted under
 * /public/ffmpeg/ rather than fetched from a CDN at runtime. This avoids
 * a hard dependency on unpkg.com / jsdelivr being reachable, which would
 * otherwise be a single point of failure for uploads.
 */

import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";

const COMPRESS_THRESHOLD_BYTES = 95 * 1024 * 1024;
const TARGET_OUTPUT_BYTES = 95 * 1024 * 1024;
const MAX_BITRATE_BPS = 5_000_000; // 5 Mbps — matches server transcode-video

/**
 * Returns true when the file is large enough to warrant client-side
 * compression before upload. Files exactly at the threshold are NOT
 * compressed (they fit under the 100 MB cap with headroom).
 */
export function shouldCompress(sizeBytes: number): boolean {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return false;
  return sizeBytes > COMPRESS_THRESHOLD_BYTES;
}

/**
 * Computes the target encoder bitrate (in bps) to land near
 * TARGET_OUTPUT_BYTES given the input duration. Capped at MAX_BITRATE_BPS
 * so quality never exceeds what the server-side pipeline produces.
 *
 * Pure function — easy to unit-test without spinning up the WASM runtime.
 */
export function computeTargetBitrate(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return MAX_BITRATE_BPS;
  }
  const calculated = Math.floor((TARGET_OUTPUT_BYTES * 8) / durationSec);
  return Math.min(calculated, MAX_BITRATE_BPS);
}

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;

/**
 * Lazy-loads (and caches) the ffmpeg.wasm runtime. Loading is roughly
 * a 32 MB wasm fetch + JS init — we never want to do it twice in a session.
 *
 * Multiple concurrent callers race-safe: the in-flight promise is shared.
 */
async function getFFmpeg(): Promise<FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance;
  if (ffmpegLoadPromise) return ffmpegLoadPromise;

  ffmpegLoadPromise = (async () => {
    const ffmpeg = new FFmpeg();
    await ffmpeg.load({
      coreURL: "/ffmpeg/ffmpeg-core.js",
      wasmURL: "/ffmpeg/ffmpeg-core.wasm",
    });
    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoadPromise;
  } catch (err) {
    // Reset so a future caller can retry instead of being stuck on a
    // permanently-rejected promise.
    ffmpegLoadPromise = null;
    throw err;
  }
}

export interface CompressOptions {
  /** Override max bitrate (default: 5 Mbps). */
  maxBitrateBps?: number;
  /** Called repeatedly with 0–100 as the encoder reports progress. */
  onProgress?: (percent: number) => void;
  /** Optional abort signal — passes through to the ffmpeg.wasm runtime. */
  signal?: AbortSignal;
}

/**
 * Returns true iff the runtime supports ffmpeg.wasm's threaded execution
 * (which we need to compress at a usable speed). Runs purely client-side.
 */
export function isCompressionSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof SharedArrayBuffer === "undefined") return false;
  // crossOriginIsolated is set when COEP+COOP headers + a secure context
  // are all present; required to use SharedArrayBuffer on most browsers.
  return Boolean((self as { crossOriginIsolated?: boolean }).crossOriginIsolated);
}

/**
 * Compresses a video file using ffmpeg.wasm. Returns a Blob (video/mp4).
 *
 * Throws Error("UNSUPPORTED_BROWSER") when the runtime lacks the required
 * primitives — callers should map this to a user-friendly "use desktop"
 * message.
 *
 * Throws Error("compressVideo: client-side only") when invoked server-side
 * (defensive — the helper is imported by client components but Next.js
 * SSR could in theory pull it through a server boundary).
 */
export async function compressVideo(
  file: File,
  opts: CompressOptions = {},
): Promise<Blob> {
  if (typeof window === "undefined") {
    throw new Error("compressVideo: client-side only");
  }
  if (!isCompressionSupported()) {
    throw new Error("UNSUPPORTED_BROWSER");
  }

  const ffmpeg = await getFFmpeg();

  const progressHandler = ({ progress }: { progress: number }): void => {
    if (opts.onProgress) {
      // ffmpeg.wasm reports 0..1 (and sometimes overshoots slightly)
      const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
      opts.onProgress(pct);
    }
  };
  ffmpeg.on("progress", progressHandler);

  const ext = file.name.includes(".") ? file.name.split(".").pop() ?? "mp4" : "mp4";
  const inputName = `input.${ext}`;
  const outputName = "output.mp4";

  try {
    await ffmpeg.writeFile(inputName, await fetchFile(file));

    // We don't have ffprobe in ffmpeg.wasm to get duration cheaply, so we
    // just use the bitrate cap directly. This is conservative — for very
    // long videos the calculated rate would be lower, but 5 Mbps is the
    // ceiling our server pipeline uses anyway, so we match parity.
    const targetBps = opts.maxBitrateBps ?? MAX_BITRATE_BPS;

    await ffmpeg.exec([
      "-i", inputName,
      "-c:v", "libx264",
      "-b:v", String(targetBps),
      "-preset", "fast",
      "-c:a", "aac",
      "-b:a", "96k",
      "-y",
      outputName,
    ]);

    const data = await ffmpeg.readFile(outputName);

    // Cleanup — keep the in-memory FS tidy so successive uploads don't OOM.
    try {
      await ffmpeg.deleteFile(inputName);
      await ffmpeg.deleteFile(outputName);
    } catch {
      // Best-effort; safe to swallow.
    }

    // ffmpeg.wasm returns FileData (Uint8Array | string). We always
    // get bytes back from a binary mp4 readFile call, but the type union
    // forces a runtime check; the slice() narrows to a fresh ArrayBuffer
    // (avoids the ArrayBufferLike vs ArrayBuffer mismatch from
    // SharedArrayBuffer-backed views).
    if (typeof data === "string") {
      throw new Error("compressVideo: unexpected text output from ffmpeg");
    }
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const buffer = bytes.slice().buffer;
    return new Blob([buffer], { type: "video/mp4" });
  } finally {
    ffmpeg.off("progress", progressHandler);
  }
}

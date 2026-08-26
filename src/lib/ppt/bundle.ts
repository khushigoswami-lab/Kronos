/**
 * Shared helpers for external-pptx slide bundling.
 *
 * When a meeting has `template: external_pptx` slides whose config carries a
 * `pptx_path` upload, the generated main deck needs a companion `presentations/`
 * folder so the baked-in relative hyperlinks resolve at slideshow time. These
 * helpers are used by both `/api/ppt/generate-bundle` (manual ppt-builder
 * generate) and `/api/ppt/auto-generate` (one-click chapter auto-fill).
 */

import path from "path";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import archiver from "archiver";

import type { PptExternalAttachment } from "./jobs/types";

type SlideConfig = Record<string, unknown>;

/**
 * Scan a `generate-full`-shaped payload for slides whose `config.pptx_path`
 * is an `/uploads/...` URL. Bake `pptx_rel_target` into each matched slide so
 * the python-side builder writes a relative hyperlink, and return a
 * slide-id → absolute-source-path map for the zip bundler.
 *
 * Mutates `body.slides[*].pptx_rel_target` in place.
 */
export function prepareExternalPptxPayload(body: unknown): Record<string, string> {
  const externalMap: Record<string, string> = {};
  if (!body || typeof body !== "object") return externalMap;
  const slides = (body as Record<string, unknown>).slides;
  if (!slides || typeof slides !== "object") return externalMap;

  for (const [slideId, cfgUnknown] of Object.entries(slides as Record<string, unknown>)) {
    if (!cfgUnknown || typeof cfgUnknown !== "object") continue;
    const cfg = cfgUnknown as SlideConfig;
    const pptxPath = cfg.pptx_path;
    if (typeof pptxPath !== "string" || !pptxPath.startsWith("/uploads/")) continue;

    // Slide ids already match ^[a-zA-Z0-9_-]+$, so they're safe filenames and
    // both the python hyperlink target and the zip member name agree on the
    // same string.
    const slug = slideId;
    cfg.pptx_rel_target = `./presentations/${slug}.pptx`;
    externalMap[slug] = path.join(process.cwd(), "public", pptxPath);
  }

  return externalMap;
}

/** stat.size if the file exists, else null — used for bundle-size estimation. */
async function fileSize(p: string): Promise<number | null> {
  try {
    const s = await stat(p);
    return s.size;
  } catch {
    return null;
  }
}

/**
 * Stream a bundle response for a generated meeting deck.
 *
 * - No external slides (or all sources missing): plain `.pptx` download.
 * - External slides present: zip with `main.pptx` + `presentations/<slug>.pptx`.
 *
 * Uses `archiver` with streaming through `Readable.toWeb` so large
 * (hundreds-of-MB) member decks don't get buffered into memory.
 */
export async function buildBundleResponse(
  filename: string,
  mainBuf: Buffer,
  externalMap: Record<string, string>,
): Promise<Response> {
  // Filter to only entries whose source file exists on disk, stat-ing each so
  // we can emit a total-size estimate for the client's progress bar. Missing
  // files leave a dangling link in the main deck but don't abort the bundle.
  const resolved: Record<string, { absPath: string; size: number }> = {};
  let totalSourceBytes = mainBuf.byteLength;
  for (const [slug, absPath] of Object.entries(externalMap)) {
    const size = await fileSize(absPath);
    if (size !== null) {
      resolved[slug] = { absPath, size };
      totalSourceBytes += size;
    } else {
      console.warn(
        `[ppt-bundle] external pptx missing at ${absPath} — main deck will have a dangling link for slide ${slug}`,
      );
    }
  }

  if (Object.keys(resolved).length === 0) {
    return new Response(mainBuf as unknown as BodyInit, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(mainBuf.byteLength),
      },
    });
  }

  // Estimate the final zip size for the client progress bar. pptx files are
  // already zip containers internally, so zlib level 6 usually achieves
  // single-digit-percent compression over the raw source total. Plus ~300
  // bytes of zip central-directory overhead per entry. The client uses this
  // as `X-Expected-Bytes` to render a %; a small over/under is fine — the
  // bar just gets slightly off near 100%.
  const estimatedBundleBytes =
    totalSourceBytes + (Object.keys(resolved).length + 1) * 300;

  const archive = archiver("zip", { zlib: { level: 6 } });
  archive.on("warning", (err) => console.warn("[ppt-bundle] archive warning:", err));

  // Wire archiver → Web ReadableStream via its own events. `Readable.toWeb(archive)`
  // turns out to be flaky in this runtime: the conversion closes the web stream
  // controller before archiver has finished emitting, producing
  // "Invalid state: Controller is already closed" + a ResponseAborted at the
  // client. Driving the web stream from archiver events directly avoids the
  // conversion-layer lifecycle mismatch and handles client-abort cleanly.
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      archive.on("data", (chunk: Buffer) => {
        if (closed) return;
        try {
          controller.enqueue(new Uint8Array(chunk));
        } catch {
          closed = true;
          archive.destroy();
        }
      });
      archive.on("end", () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch { /* already closed by cancel() */ }
      });
      archive.on("error", (err: Error) => {
        if (closed) return;
        closed = true;
        console.error("[ppt-bundle] archive error:", err);
        try {
          controller.error(err);
        } catch { /* already closed */ }
      });

      archive.append(mainBuf, { name: "main.pptx" });
      for (const [slug, info] of Object.entries(resolved)) {
        archive.append(createReadStream(info.absPath), { name: `presentations/${slug}.pptx` });
      }
      archive.finalize().catch((err) => {
        if (closed) return;
        closed = true;
        console.error("[ppt-bundle] finalize error:", err);
        try { controller.error(err); } catch { /* already closed */ }
      });
    },
    cancel() {
      closed = true;
      archive.destroy();
    },
  });

  const zipName = filename.replace(/\.pptx$/, ".zip");
  return new Response(stream as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${zipName}"`,
      "X-Expected-Bytes": String(estimatedBundleBytes),
    },
  });
}

/** Collect stable metadata for external PPTX files before job submission. */
export async function collectExternalAttachments(
  externalMap: Record<string, string>,
): Promise<PptExternalAttachment[]> {
  const entries = Object.entries(externalMap).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );

  return Promise.all(
    entries.map(async ([slug, sourcePath]) => {
      if (!/^[A-Za-z0-9_-]+$/.test(slug)) {
        throw new Error(`Unsafe external PPT slide key: ${slug}`);
      }
      if (path.extname(sourcePath).toLowerCase() !== ".pptx") {
        throw new Error(`External PPT must be a .pptx file: ${slug}`);
      }

      const info = await stat(sourcePath, { bigint: true });
      if (!info.isFile()) {
        throw new Error(`External PPT is not a file: ${slug}`);
      }
      if (info.size < BigInt(0) || info.size > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error(`External PPT size is not a safe integer: ${slug}`);
      }

      return {
        memberName: `presentations/${slug}.pptx`,
        sourcePath,
        size: Number(info.size),
        mtimeNs: info.mtimeNs.toString(),
      };
    }),
  );
}

/** Recursively rewrite `/uploads/...` and `/member-photos/...` string values
 *  to absolute filesystem paths.
 *
 *  - `/uploads/(members|profile|slide-content)/...` are legacy uploads under
 *    /app/public/uploads/ (member_photos / profile_uploads / slide_content
 *    volumes). These need the `public/` prefix added.
 *  - `/uploads/...` (anything else, typically `/uploads/<chapterUuid>/<memberUuid>/...`)
 *    are MediaPreviewCard / public-profile uploads written to UPLOAD_DIR
 *    (=/app/uploads in prod). The same uploads_data volume is mounted
 *    read-only at /app/uploads inside the ppt-service container, so
 *    process.cwd() + the URL is the right path.
 *  - `/member-photos/...` are legacy aliases for the member_photos volume.
 *
 *  Self-correcting: production meeting_data.json was previously poisoned with
 *  absolute container paths (e.g. `/app/uploads/members/foo.jpg`,
 *  `/app/public/uploads/profile/logo.png`) by the buggy resolver in commit
 *  e3579e33. The POISONED_PUBLIC_RE branch strips the leading /app or
 *  /app/public so old saved configs keep working.
 *
 *  Must stay in sync with `resolvePhotoPath` in src/lib/ppt/types.ts and
 *  `resolveAssetPaths` in src/app/api/ppt/route.ts. */
const POISONED_PUBLIC_RE =
  /^(?:\/app(?:\/public)?)?\/uploads\/(members|profile|slide-content)\//;

export function resolveAssetPathsDeep(value: unknown): unknown {
  if (typeof value === "string") {
    if (POISONED_PUBLIC_RE.test(value)) {
      // Strip any leading /app or /app/public prefix so the result is
      // process.cwd()/public/uploads/<sub>/... regardless of input form.
      const rel = value.replace(/^\/app(?:\/public)?/, "");
      return path.join(process.cwd(), "public", rel);
    }
    if (value.startsWith("/uploads/")) {
      // Non-public-volume /uploads/<chapterUuid>/<memberUuid>/... → uploads_data
      return path.join(process.cwd(), value);
    }
    if (value.startsWith("/member-photos/")) {
      return path.join(process.cwd(), "public", value);
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(resolveAssetPathsDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveAssetPathsDeep(v);
    }
    return out;
  }
  return value;
}

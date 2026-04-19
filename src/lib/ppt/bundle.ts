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
import { access } from "fs/promises";
import archiver from "archiver";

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

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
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
  // Filter to only entries whose source file exists on disk. Missing files
  // leave a dangling link in the main deck but don't abort the bundle.
  const resolved: Record<string, string> = {};
  for (const [slug, absPath] of Object.entries(externalMap)) {
    if (await fileExists(absPath)) {
      resolved[slug] = absPath;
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
      },
    });
  }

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
      for (const [slug, absPath] of Object.entries(resolved)) {
        archive.append(createReadStream(absPath), { name: `presentations/${slug}.pptx` });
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
    },
  });
}

/** Recursively rewrite `/uploads/...` and `/member-photos/...` string values
 *  to absolute filesystem paths (matches `resolveAssetPaths` in
 *  `/api/ppt/route.ts` and `/api/ppt/auto-generate/route.ts`). */
export function resolveAssetPathsDeep(value: unknown): unknown {
  if (typeof value === "string") {
    if (value.startsWith("/uploads/") || value.startsWith("/member-photos/")) {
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

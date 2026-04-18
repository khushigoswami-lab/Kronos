/**
 * POST /api/ppt/generate-bundle
 *
 * Same payload as `POST /api/ppt?action=generate-full`, but the response is a
 * zip bundle containing the generated main.pptx plus each external-pptx slide's
 * linked member deck under `presentations/<slide_id>.pptx`. That structure is
 * what the python-side `build_external_pptx_slide` bakes into relative
 * hyperlinks, so the MC can unzip and run one slideshow that chains into each
 * member's own deck on click.
 *
 * If no slides carry an external pptx upload, the response falls back to a
 * plain .pptx (identical UX to the existing generate-full download).
 */

import path from "path";
import { createReadStream } from "fs";
import { access } from "fs/promises";
import { Readable } from "stream";
import { NextRequest, NextResponse } from "next/server";
import archiver from "archiver";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

// Route must stream large zip responses; bump the default timeout ceiling so
// ppt-service render + large member decks don't cut off mid-bundle.
export const runtime = "nodejs";
export const maxDuration = 300;

type SlideConfig = Record<string, unknown>;

/**
 * Find every slide whose config has a `pptx_path` pointing at an upload,
 * bake a relative hyperlink target into its config, and return a slug → source
 * map so the bundler knows which files to zip.
 *
 * Mutates `body.slides[*].pptx_rel_target` in place. Returns an empty map if
 * nothing qualifies (caller falls back to the plain-pptx path).
 */
function prepareExternalPptxPayload(body: unknown): Record<string, string> {
  const externalMap: Record<string, string> = {};
  if (!body || typeof body !== "object") return externalMap;
  const slides = (body as Record<string, unknown>).slides;
  if (!slides || typeof slides !== "object") return externalMap;

  for (const [slideId, cfgUnknown] of Object.entries(slides as Record<string, unknown>)) {
    if (!cfgUnknown || typeof cfgUnknown !== "object") continue;
    const cfg = cfgUnknown as SlideConfig;
    const pptxPath = cfg.pptx_path;
    if (typeof pptxPath !== "string" || !pptxPath.startsWith("/uploads/")) continue;

    // slide ids are already filesystem-safe (^[a-zA-Z0-9_-]+$) — use them as-is
    // so the python side and the zip bundler agree on the same filename.
    const slug = slideId;
    cfg.pptx_rel_target = `./presentations/${slug}.pptx`;
    externalMap[slug] = path.join(process.cwd(), "public", pptxPath);
  }

  return externalMap;
}

/** Convert /uploads/... and /member-photos/... URL strings to absolute filesystem
 *  paths (matching the behavior of the existing /api/ppt?action=generate-full
 *  proxy — so the ppt-service can read them). */
function resolveAssetPaths(value: unknown): unknown {
  if (typeof value === "string") {
    if (value.startsWith("/uploads/") || value.startsWith("/member-photos/")) {
      return path.join(process.cwd(), "public", value);
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(resolveAssetPaths);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveAssetPaths(v);
    }
    return out;
  }
  return value;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Identify external pptx slides before resolveAssetPaths rewrites pptx_path.
  const externalMap = prepareExternalPptxPayload(body);

  // Resolve /uploads/* and /member-photos/* into absolute filesystem paths for ppt-service
  body = resolveAssetPaths(body);

  // Forward to ppt-service /generate-full (same backend endpoint as the regular flow)
  const genRes = await fetch(`${PPT_SERVICE_URL}/generate-full`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!genRes.ok) {
    const text = await genRes.text().catch(() => "");
    return NextResponse.json(
      { error: `ppt-service returned ${genRes.status}`, detail: text.slice(0, 500) },
      { status: 502 },
    );
  }

  const gen = (await genRes.json()) as { filename?: string; error?: string };
  if (gen.error) {
    return NextResponse.json({ error: gen.error }, { status: 500 });
  }
  const filename = gen.filename;
  if (typeof filename !== "string" || !filename.endsWith(".pptx")) {
    return NextResponse.json({ error: "ppt-service did not return a .pptx filename" }, { status: 502 });
  }

  const mainRes = await fetch(`${PPT_SERVICE_URL}/static/downloads/${filename}`);
  if (!mainRes.ok) {
    return NextResponse.json(
      { error: `Failed to fetch generated pptx (${mainRes.status})` },
      { status: 502 },
    );
  }
  const mainBuf = Buffer.from(await mainRes.arrayBuffer());

  // No external links -> single .pptx, same UX as the legacy download.
  if (Object.keys(externalMap).length === 0) {
    return new NextResponse(mainBuf as unknown as BodyInit, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  // Assemble zip by streaming through archiver.
  const archive = archiver("zip", { zlib: { level: 6 } });
  archive.on("warning", (err) => console.warn("[generate-bundle] archive warning:", err));
  archive.on("error", (err) => console.error("[generate-bundle] archive error:", err));

  archive.append(mainBuf, { name: "main.pptx" });

  for (const [slug, absPath] of Object.entries(externalMap)) {
    if (await fileExists(absPath)) {
      archive.append(createReadStream(absPath), { name: `presentations/${slug}.pptx` });
    } else {
      console.warn(
        `[generate-bundle] external pptx missing at ${absPath} — main deck will have a dangling link for slide ${slug}`,
      );
    }
  }

  archive.finalize();

  const zipName = filename.replace(/\.pptx$/, ".zip");
  const webStream = Readable.toWeb(archive as unknown as Readable);

  return new NextResponse(webStream as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${zipName}"`,
    },
  });
}

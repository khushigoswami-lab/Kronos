/**
 * POST /api/ppt/generate-bundle
 *
 * Same payload as `POST /api/ppt?action=generate-full`, but the response is a
 * zip bundle containing the generated main.pptx plus each external-pptx slide's
 * linked member deck under `presentations/<slide_id>.pptx`. If no slides carry
 * an external pptx upload, the response falls back to a plain .pptx (identical
 * UX to the existing generate-full download).
 *
 * Bundle assembly lives in `src/lib/ppt/bundle.ts` and is shared with
 * `/api/ppt/auto-generate`.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  buildBundleResponse,
  prepareExternalPptxPayload,
  resolveAssetPathsDeep,
} from "@/lib/ppt/bundle";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Bake relative hyperlinks into external_pptx slides and collect the
  // slug → absolute-source-path map for the bundler.
  const externalMap = prepareExternalPptxPayload(body);

  // After that mutation, rewrite /uploads/... → absolute filesystem paths
  // so ppt-service can open them.
  body = resolveAssetPathsDeep(body);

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

  return buildBundleResponse(filename, mainBuf, externalMap);
}

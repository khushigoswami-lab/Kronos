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
import { prisma } from "@/lib/prisma";
import { buildEnabledDict } from "@/lib/ppt/build-enabled-dict";
import {
  slideHasMissingRequiredAsset,
  isInterleaveOnlySlide,
} from "@/lib/ppt/slide-asset-check";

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

  // Enrich body.enabled against the SlideDefinition catalog before forwarding
  // (Task C10 follow-up). Stale meeting-data.json from the manual /ppt-builder
  // ships `enabled: {}`, which Python's should_render_slide treats as legacy
  // "render-all" — disabled SlideDefinition rows leak through. By populating
  // every catalog slide_id with its persisted isEnabled, we force Python into
  // strict mode AND tell it explicitly which slides to skip.
  //
  // We swallow DB errors here so a broken Prisma connection doesn't break the
  // generate path — the ppt-service legacy fallback in should_render_slide()
  // remains as deep defense.
  try {
    const chapter = await prisma.chapter.findFirst({
      where: { status: "ACTIVE" },
      select: { id: true },
    });
    if (chapter) {
      const slideDefs = await prisma.slideDefinition.findMany({
        where: { chapterId: chapter.id },
        select: { slideKey: true, isEnabled: true, templateKey: true, config: true },
      });
      if (body && typeof body === "object" && !Array.isArray(body)) {
        // M12 (C25/C26): flip image_slide / video DATA_DRIVEN slides to
        // disabled when their config has no uploaded asset. Body's `slides`
        // map (from the /ppt-builder UI) wins over saved config.
        const bodySlides =
          ((body as Record<string, unknown>).slides as Record<string, unknown> | undefined) ?? {};
        const effectiveDefs = slideDefs.map((def) => {
          const liveSlide = bodySlides[def.slideKey];
          const cfg =
            liveSlide && typeof liveSlide === "object" && !Array.isArray(liveSlide) &&
            Object.keys(liveSlide as Record<string, unknown>).length > 0
              ? liveSlide
              : def.config;
          const skipFromDeck =
            slideHasMissingRequiredAsset(def.slideKey, def.templateKey, cfg)
            || isInterleaveOnlySlide(def.slideKey, def.templateKey);
          return { slideKey: def.slideKey, isEnabled: def.isEnabled && !skipFromDeck };
        });
        (body as Record<string, unknown>).enabled = buildEnabledDict(
          effectiveDefs,
          (body as Record<string, unknown>).enabled,
        );
      }
    }
  } catch (e) {
    console.warn("[generate-bundle] enabled-dict enrichment skipped:", e);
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

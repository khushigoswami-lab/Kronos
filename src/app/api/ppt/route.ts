import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildEnabledDict } from "@/lib/ppt/build-enabled-dict";
import { applyDiamondClubPayloadVisibility } from "@/lib/ppt/diamond-club-visibility";
import {
  slideHasMissingRequiredAsset,
  isInterleaveOnlySlide,
} from "@/lib/ppt/slide-asset-check";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

/**
 * Enrich body.enabled against the chapter's SlideDefinition catalog (Task C10
 * follow-up). The manual /ppt-builder UI POSTs to this generic pass-through
 * route with `enabled: {}` from a stale meeting-data.json — Python's
 * should_render_slide treats an empty dict as legacy "render-all" so disabled
 * slides leak. Filling the dict with every catalog slide_id forces Python
 * into strict mode AND tells it explicitly which slides to skip.
 *
 * Single-chapter deployment, so we look up the active chapter the same way
 * /api/ppt/auto-generate does. DB errors fall through silently — the
 * ppt-service legacy fallback in should_render_slide() remains as deep defense.
 */
async function enrichEnabledDict(body: unknown): Promise<unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  try {
    const chapter = await prisma.chapter.findFirst({
      where: { status: "ACTIVE" },
      select: { id: true },
    });
    if (!chapter) return body;
    const slideDefs = await prisma.slideDefinition.findMany({
      where: { chapterId: chapter.id },
      select: { slideKey: true, isEnabled: true, templateKey: true, config: true },
    });
    // M12 (C25/C26): flip image_slide / video DATA_DRIVEN slides to disabled
    // when their config carries no uploaded asset. The body's `slides` map
    // (populated by the /ppt-builder UI) wins over saved config when present —
    // mirror that precedence here so a freshly-uploaded image flows through.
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
      return {
        slideKey: def.slideKey,
        isEnabled: applyDiamondClubPayloadVisibility(
          def.slideKey,
          def.isEnabled && !skipFromDeck,
          liveSlide,
        ),
      };
    });
    (body as Record<string, unknown>).enabled = buildEnabledDict(
      effectiveDefs,
      (body as Record<string, unknown>).enabled,
    );
  } catch (e) {
    console.warn("[/api/ppt] enabled-dict enrichment skipped:", e);
  }
  return body;
}

/**
 * Recursively walk a JSON payload and convert any /uploads/... or
 * /member-photos/... URL strings to absolute filesystem paths so the
 * ppt-service can open them. Matches by value prefix, not by field name —
 * so schema-driven fields like video_path, content_image, etc. are handled
 * without needing to maintain a whitelist.
 *
 * Three URL conventions resolve to different mount points:
 *   /uploads/(members|profile|slide-content)/...
 *                         → process.cwd() + /public + the URL
 *                         (member_photos / profile_uploads / slide_content volumes,
 *                          mounted under /app/public/uploads/)
 *   /uploads/...          → process.cwd() + the URL
 *                         (uploads_data volume mounted at /app/uploads/, used by
 *                          the chapter-scoped public-profile upload flow)
 *   /member-photos/...    → process.cwd() + /public + the URL
 *                         (legacy alias for member_photos volume)
 *
 * Self-correcting: production meeting_data.json was previously poisoned with
 * absolute container paths (e.g. /app/uploads/members/foo.jpg,
 * /app/public/uploads/profile/logo.png) by the buggy resolver in e3579e33.
 * The POISONED_PUBLIC_RE branch strips the leading /app or /app/public so
 * old saved configs keep working without manual cleanup. Must stay in sync
 * with resolveAssetPathsDeep in src/lib/ppt/bundle.ts.
 */
const POISONED_PUBLIC_RE =
  /^(?:\/app(?:\/public)?)?\/uploads\/(members|profile|slide-content)\//;

function resolveAssetPaths(value: unknown): unknown {
  if (typeof value === "string") {
    if (POISONED_PUBLIC_RE.test(value)) {
      const rel = value.replace(/^\/app(?:\/public)?/, "");
      return path.join(process.cwd(), "public", rel);
    }
    if (value.startsWith("/uploads/")) {
      return path.join(process.cwd(), value);
    }
    if (value.startsWith("/member-photos/")) {
      return path.join(process.cwd(), "public", value);
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveAssetPaths(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveAssetPaths(v);
    }
    return out;
  }
  return value;
}

// GET /api/ppt?action=templates|meeting-config|meeting-data|names
export async function GET(request: NextRequest) {
  const action = request.nextUrl.searchParams.get("action");

  const endpointMap: Record<string, string> = {
    templates: "/templates",
    "meeting-config": "/meeting-config",
    "meeting-data": "/meeting-data",
    names: "/quick-add/names",
  };

  const endpoint = endpointMap[action ?? ""];
  if (!endpoint) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const res = await fetch(`${PPT_SERVICE_URL}${endpoint}`);
  const data = await res.json();
  return NextResponse.json(data);
}

// POST /api/ppt?action=save|generate|generate-full|upload
export async function POST(request: NextRequest) {
  const action = request.nextUrl.searchParams.get("action");

  if (action === "upload" || action === "countdown-video") {
    const formData = await request.formData();
    const endpoint = action === "countdown-video" ? "/countdown-video" : "/upload";
    const res = await fetch(`${PPT_SERVICE_URL}${endpoint}`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    return NextResponse.json(data);
  }

  const endpointMap: Record<string, string> = {
    save: "/meeting-data",
    generate: "/generate",
    "generate-full": "/generate-full",
  };

  const endpoint = endpointMap[action ?? ""];
  if (!endpoint) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  let body = await request.json();

  // Enrich body.enabled with the SlideDefinition catalog so disabled slides
  // are explicitly false (closes the C10 manual-builder leak). Applies to all
  // three actions: save persists meeting-data.json, generate/generate-full
  // forward to ppt-service. Doing this before resolveAssetPaths is fine —
  // enrichment only touches body.enabled, not asset URLs.
  if (
    action === "save" ||
    action === "generate" ||
    action === "generate-full"
  ) {
    body = await enrichEnabledDict(body);
  }

  // Resolve public photo URLs to absolute filesystem paths before forwarding to Flask
  if (action === "generate-full" || action === "generate") {
    body = resolveAssetPaths(body);
  }

  const res = await fetch(`${PPT_SERVICE_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return NextResponse.json(data);
}

import path from "path";
import { NextRequest, NextResponse } from "next/server";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

/**
 * Recursively walk a JSON payload and convert any /uploads/... or
 * /member-photos/... URL strings to absolute filesystem paths so the
 * ppt-service can open them. Matches by value prefix, not by field name —
 * so schema-driven fields like video_path, content_image, etc. are handled
 * without needing to maintain a whitelist.
 *
 * The two URL conventions resolve to different mount points (see
 * src/lib/ppt/types.ts for full notes):
 *   /uploads/...        → process.cwd() + the URL              (uploads_data volume)
 *   /member-photos/...  → process.cwd() + /public + the URL    (member_photos volume)
 */
function resolveAssetPaths(value: unknown): unknown {
  if (typeof value === "string") {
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

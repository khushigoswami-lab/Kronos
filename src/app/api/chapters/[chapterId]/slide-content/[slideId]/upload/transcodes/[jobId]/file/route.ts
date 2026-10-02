import { NextRequest, NextResponse } from "next/server";
import { resolvePrivateSlideTranscode } from "../route";

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ||
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string; slideId: string; jobId: string }> },
) {
  const owned = await resolvePrivateSlideTranscode(request, params);
  if ("error" in owned) return owned.error;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(
      `${PPT_SERVICE_URL}/transcode-video/${encodeURIComponent(owned.jobId)}/file?path=${encodeURIComponent(owned.sourcePath)}`,
      { cache: "no-store", signal: controller.signal },
    );
    if (response.status === 404 || response.status === 409) {
      return NextResponse.json({ error: "Transcode derivative not ready" }, { status: 409 });
    }
    if (!response.ok || !response.body) {
      return NextResponse.json({ error: "Transcode derivative unavailable" }, { status: 502 });
    }
    const headers = new Headers({
      "Content-Type": response.headers.get("content-type") || "video/mp4",
      "Cache-Control": "private, no-store",
    });
    const contentLength = response.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    return new NextResponse(response.body, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: "Transcode derivative unavailable" }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}

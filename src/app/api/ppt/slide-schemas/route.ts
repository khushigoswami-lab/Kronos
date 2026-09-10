import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createSchemasCache } from "@/lib/ppt/slide-schemas-cache";

const PPT_SERVICE_URL =
  process.env.PPT_SERVICE_URL ??
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");

const cache = createSchemasCache({
  fetcher: () => fetch(`${PPT_SERVICE_URL}/slide-schemas`, { cache: "no-store" }),
  ttlMs: 5 * 60 * 1000,
});

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const data = await cache.get();
    return NextResponse.json(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    const body = msg === "upstream_error" ? "Upstream error" : "Upstream unreachable";
    return new NextResponse(body, { status: 502 });
  }
}

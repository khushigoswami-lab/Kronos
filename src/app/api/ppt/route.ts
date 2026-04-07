import { NextRequest, NextResponse } from "next/server";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL || "http://127.0.0.1:5051";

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

  const body = await request.json();
  const res = await fetch(`${PPT_SERVICE_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return NextResponse.json(data);
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  presentationInterludesSchema,
} from "@/lib/ppt/presentation-interludes";
import {
  getPresentationInterludesSettings,
  PresentationInterludesSettingsError,
  savePresentationInterludesWithRetry,
} from "@/lib/ppt/presentation-interludes-settings";
import { authorizePptChapterAction, pptAuthErrorResponse } from "@/lib/ppt/jobs/authorization";

type RouteParams = { params: Promise<{ chapterId: string }> };

const putSchema = z.object({
  configuration: presentationInterludesSchema,
  ifMatch: z.string().regex(/^[a-f0-9]{64}$/, "ifMatch must be a SHA-256 revision"),
}).strict();

type PptGate =
  | { ok: true }
  | { ok: false; response: NextResponse };

async function authorize(chapterId: string, capability: "ppt.read" | "ppt.edit"): Promise<PptGate> {
  const authorization = await authorizePptChapterAction(await auth(), chapterId, capability);
  return authorization.ok
    ? { ok: true }
    : { ok: false, response: pptAuthErrorResponse(authorization) };
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const gate = await authorize(chapterId, "ppt.read");
    if (!gate.ok) return gate.response;

    return NextResponse.json(await getPresentationInterludesSettings(chapterId));
  } catch (error) {
    if (error instanceof PresentationInterludesSettingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[GET presentation-interludes] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const gate = await authorize(chapterId, "ppt.edit");
    if (!gate.ok) return gate.response;

    const parsed = putSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
    }

    return NextResponse.json(await savePresentationInterludesWithRetry(
      chapterId,
      parsed.data.configuration,
      parsed.data.ifMatch,
    ));
  } catch (error) {
    if (error instanceof PresentationInterludesSettingsError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[PUT presentation-interludes] failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

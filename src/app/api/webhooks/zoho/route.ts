import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/zoho/webhook-signature";
import { configuredProvider } from "@/lib/billing/zoho-settlement";
export async function POST(request: NextRequest) {
  if (Number(request.headers.get("content-length")) > 1_000_000) return NextResponse.json({ error: "Body too large" }, { status: 413 });
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > 1_000_000) return NextResponse.json({ error: "Body too large" }, { status: 413 });
  const verified = verifyWebhookSignature(raw, request.headers.get("x-zoho-webhook-signature"), process.env.ZOHO_WEBHOOK_SIGNING_KEY);
  if (!verified.valid) return NextResponse.json({ error: "Invalid webhook signature" }, { status: verified.status });
  let payload: { event_id?: unknown };
  try { payload = JSON.parse(raw.toString("utf8")); } catch { return NextResponse.json({ error: "Invalid payload" }, { status: 400 }); }
  const environment = configuredProvider().environment;
  const rawBodySha256 = createHash("sha256").update(raw).digest("hex");
  const providerEventId = typeof payload?.event_id === "string" && payload.event_id.trim() ? payload.event_id : null;
  // Either unique key is an idempotency boundary. Preserve the first signed raw delivery.
  await prisma.paymentWebhookEvent.createMany({ data: [{ provider: "zoho", environment, providerEventId, rawBodySha256, rawBody: raw }], skipDuplicates: true });
  return NextResponse.json({ accepted: true }, { status: 202 });
}

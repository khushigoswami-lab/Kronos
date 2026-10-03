import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { inspectAndSettle, recoverProviderSession } from "@/lib/billing/zoho-settlement";
import { z } from "zod";
import { PurchaseError } from "@/lib/billing/purchase-service";
export const maxDuration = 240;
export async function POST(request: NextRequest) {
  const expected = process.env.PAYMENTS_RECONCILE_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!expected || !supplied || Buffer.byteLength(expected) !== Buffer.byteLength(supplied) || !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rawInput = await request.text();
  if (rawInput.trim()) {
    try {
      const input = z.object({ referenceId: z.string().min(1), providerSessionId: z.string().min(1).max(200) }).strict().parse(JSON.parse(rawInput));
      await recoverProviderSession(prisma, input.referenceId, input.providerSessionId);
      return NextResponse.json({ referenceId: input.referenceId, ...(await inspectAndSettle(prisma, input.referenceId)) });
    } catch (error) { return NextResponse.json({ error: "Session recovery could not establish an authoritative binding" }, { status: error instanceof PurchaseError ? error.status : error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 503 }); }
  }
  const orders = await prisma.pendingCheckout.findMany({ where: { status: { in: ["pending", "processing", "paid_review", "creating_session", "session_review"] }, quoteId: { not: null } }, orderBy: { updatedAt: "asc" }, take: 100 });
  const results = [];
  const deadline = Date.now() + 180_000;
  for (const order of orders) {
    if (Date.now() >= deadline) break;
    try { results.push({ referenceId: order.referenceId, ...(await inspectAndSettle(prisma, order.referenceId)) }); }
    catch { results.push({ referenceId: order.referenceId, state: "RETRY" }); }
    await prisma.pendingCheckout.update({ where: { referenceId: order.referenceId }, data: { updatedAt: new Date() } });
  }
  const inbox = await prisma.paymentWebhookEvent.findMany({ where: { status: { in: ["RECEIVED", "RETRY"] } }, orderBy: [{ status: "asc" }, { receivedAt: "asc" }], take: 100 });
  for (const event of inbox) {
    if (Date.now() >= deadline) break;
    // Events are signals only. The scheduled sweep fetches authoritative session/payment facts.
    const data = JSON.parse(Buffer.from(event.rawBody).toString("utf8"));
    const ids = new Set<string>();
    function collect(value: unknown, depth = 0) {
      if (!value || typeof value !== "object" || depth > 8) return;
      for (const [key, nested] of Object.entries(value)) {
        if (["payments_session_id", "payment_id", "reference_number"].includes(key) && typeof nested === "string") ids.add(nested);
        else if (nested && typeof nested === "object") collect(nested, depth + 1);
      }
    }
    collect(data);
    const order = ids.size ? await prisma.pendingCheckout.findFirst({ where: { OR: [{ referenceId: { in: [...ids] } }, { paymentsSessionId: { in: [...ids] } }, { paymentId: { in: [...ids] } }] } }) : null;
    if (order) {
      try {
        const result = await inspectAndSettle(prisma, order.referenceId);
        await prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { checkoutReferenceId: order.referenceId, status: result.state === "PENDING" ? "RETRY" : "PROCESSED", processedAt: result.state === "PENDING" ? null : new Date(), sanitizedProviderFacts: { state: result.state } } });
      } catch { await prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { status: "RETRY" } }); }
    } else await prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { status: "RETRY" } });
  }
  return NextResponse.json({ results, inboxCount: inbox.length });
}

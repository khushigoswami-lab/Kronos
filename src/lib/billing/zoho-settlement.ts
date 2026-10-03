import { Prisma, type PrismaClient, type PendingCheckout } from "@prisma/client";
import { zohoClient } from "@/lib/zoho";
import { PurchaseError, settlePurchase, type ProviderBinding } from "./purchase-service";
import { safePaymentReturnPath } from "./payment-return-path";

export function configuredProvider(): ProviderBinding {
  const accountId = process.env.ZOHO_ACCOUNT_ID;
  const environment = process.env.ZOHO_ENVIRONMENT ?? (process.env.NEXT_PUBLIC_ZOHO_TEST_MODE === "true" ? "sandbox" : "live");
  const apiBase = process.env.ZOHO_API_BASE ?? "https://payments.zoho.in/api/v1";
  if (!accountId || !["live", "sandbox"].includes(environment) || !apiBase.startsWith("https://")) throw new PurchaseError(503, "Payment provider configuration is incomplete");
  return { provider: "zoho", environment, accountId, apiBase };
}
type Payload = { providerSessionAttempt?: { startedAt: string; recovery: string; reason?: string; candidateSessionId?: string }; providerBinding: ProviderBinding; hostedCheckoutUrl?: string; purchase: { lines: { key: string }[]; request: { purchaseContext: string } } };
function checkBinding(order: PendingCheckout) {
  const binding = (order.payload as unknown as Payload).providerBinding;
  const configured = configuredProvider();
  if (!binding || binding.provider !== configured.provider || binding.accountId !== configured.accountId || binding.environment !== configured.environment || binding.apiBase !== configured.apiBase) throw new PurchaseError(409, "Order provider configuration requires reconciliation");
  return binding;
}
async function sessionReview(db: PrismaClient, referenceId: string, reason: string, candidateSessionId?: string) {
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "referenceId" FROM "PendingCheckout" WHERE "referenceId" = ${referenceId} FOR UPDATE`;
    const current = await tx.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
    if (current.paymentsSessionId || ["completed", "paid_review", "failed"].includes(current.status)) return;
    const payload = current.payload as unknown as Payload;
    await tx.pendingCheckout.update({ where: { referenceId }, data: { status: "session_review", payload: { ...payload, providerSessionAttempt: { ...payload.providerSessionAttempt, startedAt: payload.providerSessionAttempt?.startedAt ?? current.updatedAt.toISOString(), recovery: "MANUAL_RECONCILIATION_REQUIRED", reason, ...(candidateSessionId ? { candidateSessionId } : {}) } } as unknown as Prisma.InputJsonValue } });
  });
  return { state: "SESSION_REVIEW" as const, recovery: "MANUAL_RECONCILIATION_REQUIRED" as const };
}
function assertSessionBinding(order: PendingCheckout, session: Awaited<ReturnType<typeof zohoClient.getPaymentSession>>, sessionId: string) {
  const hosted = session?.configurations?.hosted_checkout_parameters;
  if (!session || session.payments_session_id !== sessionId || session.reference_number !== order.referenceId || hosted?.udf2 !== order.chapterId || hosted?.email?.trim().toLowerCase() !== order.customerEmail.toLowerCase() || session.currency !== order.currency || new Prisma.Decimal(session.amount ?? -1).mul(100).toNumber() !== new Prisma.Decimal(order.totalAmount).mul(100).toNumber()) throw new PurchaseError(409, "Provider session binding mismatch");
}
/** Operator supplies a provider-observed ID; authoritative retrieval, never the input alone, establishes the binding. */
export async function recoverProviderSession(db: PrismaClient, referenceId: string, providerSessionId: string) {
  const order = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
  if (order.status === "paid_review") throw new PurchaseError(409, "Collected conflict requires separately audited operator resolution");
  const binding = checkBinding(order);
  if (!providerSessionId.trim() || (order.paymentsSessionId && order.paymentsSessionId !== providerSessionId)) throw new PurchaseError(409, "Order already bound to another provider session");
  if (!order.paymentsSessionId && !["creating_session", "session_review"].includes(order.status)) throw new PurchaseError(409, "Order is not awaiting session recovery");
  const session = await zohoClient.getPaymentSession(providerSessionId, binding.accountId);
  assertSessionBinding(order, session, providerSessionId);
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "referenceId" FROM "PendingCheckout" WHERE "referenceId" = ${referenceId} FOR UPDATE`;
    const current = await tx.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
    if (current.status === "paid_review") throw new PurchaseError(409, "Collected conflict requires separately audited operator resolution");
    if (current.paymentsSessionId === providerSessionId) return;
    if (current.paymentsSessionId || !["creating_session", "session_review"].includes(current.status)) throw new PurchaseError(409, "Session recovery state changed");
    const payload = current.payload as unknown as Payload;
    await tx.pendingCheckout.update({ where: { referenceId }, data: { paymentsSessionId: providerSessionId, status: "pending", payload: { ...payload, providerSessionAttempt: { ...payload.providerSessionAttempt, startedAt: payload.providerSessionAttempt?.startedAt ?? current.createdAt.toISOString(), recovery: "AUTHORITATIVE_SESSION_BOUND", candidateSessionId: providerSessionId } } as unknown as Prisma.InputJsonValue } });
  });
}
export async function issueProviderSession(db: PrismaClient, referenceId: string, origin: string) {
  let order = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
  if (Number(order.totalAmount) === 0) {
    const result = await settlePurchase(db, referenceId);
    return { referenceId, state: result.state, amount: 0, currency: order.currency };
  }
  const binding = checkBinding(order);
  const payload = order.payload as unknown as Payload;
  if (order.paymentsSessionId) return { referenceId, state: order.status, hostedCheckoutUrl: order.status === "pending" ? payload.hostedCheckoutUrl : undefined, amount: Number(order.totalAmount), currency: order.currency };
  if (["creating_session", "session_review"].includes(order.status)) return { referenceId, ...(await sessionReview(db, referenceId, "UNKNOWN_CREATION_OUTCOME")), amount: Number(order.totalAmount), currency: order.currency };
  const attempt = { startedAt: new Date().toISOString(), recovery: "CREATION_IN_FLIGHT" };
  const claimed = await db.pendingCheckout.updateMany({ where: { referenceId, status: "pending", paymentsSessionId: null }, data: { status: "creating_session", payload: { ...payload, providerSessionAttempt: attempt } as unknown as Prisma.InputJsonValue } });
  if (claimed.count !== 1) return { referenceId, state: "PENDING", amount: Number(order.totalAmount), currency: order.currency };
  let candidateSessionId: string | undefined;
  try {
    const chapter = await db.chapter.findUniqueOrThrow({ where: { id: order.chapterId }, select: { slug: true } });
    const retry = safePaymentReturnPath(payload.purchase.request.purchaseContext === "signup" ? "/onboarding/purchase" : `/${chapter.slug}/billing`);
    const result = await zohoClient.createPaymentSession({ accountId: binding.accountId, amount: Number(order.totalAmount), currency: order.currency, description: `Chapter purchase ${referenceId}`, referenceNumber: referenceId, maxRetryCount: 3, metaData: [{ key: "checkoutReferenceId", value: referenceId }, { key: "chapterId", value: order.chapterId }], hostedCheckout: { allowed_payment_methods: ["card", "upi", "net_banking"], hosted_checkout_parameters: { email: order.customerEmail, description: "Chapter modules and services", success_url: `${origin}/onboarding/payment/return`, failure_url: `${origin}/onboarding/payment/return`, udf1: referenceId, udf2: order.chapterId, udf3: retry } } });
    candidateSessionId = typeof result.paymentsSessionId === "string" ? result.paymentsSessionId : undefined;
    if (!candidateSessionId || !result.accessKey || new Prisma.Decimal(result.sessionAmount).mul(100).toNumber() !== new Prisma.Decimal(order.totalAmount).mul(100).toNumber()) throw new PurchaseError(409, "Provider session requires reconciliation");
    const hostedBase = process.env.ZOHO_HOSTED_CHECKOUT_BASE ?? "https://payments.zoho.in/hostedcheckout/";
    if (!/^https:\/\/[a-z0-9.-]*zoho\.(in|com)\//.test(hostedBase)) throw new PurchaseError(503, "Invalid hosted checkout configuration");
    const hostedCheckoutUrl = `${hostedBase.replace(/\/$/, "")}/${encodeURIComponent(result.accessKey)}`;
    await db.pendingCheckout.updateMany({ where: { referenceId, paymentsSessionId: null, status: { in: ["creating_session", "session_review"] } }, data: { status: "pending", paymentsSessionId: candidateSessionId, payload: { ...payload, providerSessionAttempt: { ...attempt, recovery: "SESSION_CREATED" }, hostedCheckoutUrl } as unknown as Prisma.InputJsonValue } });
    order = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
    if (order.paymentsSessionId !== candidateSessionId) return { referenceId, state: "SESSION_REVIEW", recovery: "MANUAL_RECONCILIATION_REQUIRED", amount: Number(order.totalAmount), currency: order.currency };
    return { referenceId, state: order.status, hostedCheckoutUrl: order.status === "pending" ? hostedCheckoutUrl : undefined, amount: Number(order.totalAmount), currency: order.currency };
  } catch {
    return { referenceId, ...(await sessionReview(db, referenceId, "UNKNOWN_CREATION_OUTCOME", candidateSessionId)), amount: Number(order.totalAmount), currency: order.currency };
  }
}

/** Session retrieval establishes payment membership, reference and customer. Payment retrieval establishes terminal collection. */
export async function inspectAndSettle(db: PrismaClient, referenceId: string) {
  let order = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
  if (Number(order.totalAmount) === 0) return settlePurchase(db, referenceId);
  const binding = checkBinding(order);
  if (!order.paymentsSessionId) {
    const candidate = (order.payload as unknown as Payload).providerSessionAttempt?.candidateSessionId;
    if (candidate && ["creating_session", "session_review"].includes(order.status)) {
      try { await recoverProviderSession(db, referenceId, candidate); order = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } }); }
      catch { return sessionReview(db, referenceId, "CANDIDATE_SESSION_UNVERIFIED", candidate); }
    }
    if (!order.paymentsSessionId) return ["creating_session", "session_review"].includes(order.status) ? sessionReview(db, referenceId, "UNKNOWN_CREATION_OUTCOME") : { state: "PENDING" as const };
  }
  const session = await zohoClient.getPaymentSession(order.paymentsSessionId, binding.accountId);
  if (!session) return { state: "PENDING" as const };
  assertSessionBinding(order, session, order.paymentsSessionId);
  let result: { state: string } = { state: "PENDING" };
  for (const attempt of Array.isArray(session.payments) ? session.payments : []) {
    if (typeof attempt.payment_id !== "string") continue;
    const payment = await zohoClient.getPayment(attempt.payment_id, binding.accountId);
    if (!payment) continue;
    if (payment.payment_id !== attempt.payment_id || (payment.payments_session_id && payment.payments_session_id !== order.paymentsSessionId)) throw new PurchaseError(409, "Provider payment binding mismatch");
    const status = payment.status === "succeeded" ? "succeeded" : payment.status === "failed" ? "failed" : payment.status === "in_progress" ? "in_progress" : "unknown";
    if (status === "succeeded" && (!Number.isSafeInteger(payment.date) || payment.date <= 0)) throw new PurchaseError(409, "Provider processed date requires reconciliation");
    result = await settlePurchase(db, referenceId, { provider: "zoho", environment: binding.environment, providerPaymentId: payment.payment_id, providerSessionId: order.paymentsSessionId, status, amountPaise: new Prisma.Decimal(payment.amount ?? -1).mul(100).toNumber(), currency: payment.currency, chapterId: order.chapterId, customerEmail: order.customerEmail, ...(payment.date ? { processedAt: new Date(payment.date) } : {}) });
  }
  if (session.status === "failed" && result.state === "PENDING") {
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "referenceId" FROM "PendingCheckout" WHERE "referenceId" = ${referenceId} FOR UPDATE`;
      const latest = await tx.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
      if (["completed", "paid_review"].includes(latest.status)) return;
      await tx.pendingCheckout.update({ where: { referenceId }, data: { status: "failed" } });
      await tx.voucherReservation.updateMany({ where: { pendingCheckoutReferenceId: referenceId, status: "RESERVED" }, data: { status: "RELEASED", releasedAt: new Date() } });
      await tx.pendingOnboarding.updateMany({ where: { pendingCheckoutReferenceId: referenceId, status: "PENDING" }, data: { pendingCheckoutReferenceId: null } });
    });
    return { state: "FAILED" };
  }
  return result;
}

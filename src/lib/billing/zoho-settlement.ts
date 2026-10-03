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
type Payload = { providerBinding: ProviderBinding; hostedCheckoutUrl?: string; purchase: { lines: { key: string }[]; request: { purchaseContext: string } } };
function checkBinding(order: PendingCheckout) {
  const binding = (order.payload as unknown as Payload).providerBinding;
  const configured = configuredProvider();
  if (!binding || binding.provider !== configured.provider || binding.accountId !== configured.accountId || binding.environment !== configured.environment || binding.apiBase !== configured.apiBase) throw new PurchaseError(409, "Order provider configuration requires reconciliation");
  return binding;
}
export async function issueProviderSession(db: PrismaClient, referenceId: string, origin: string) {
  let order = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
  if (Number(order.totalAmount) === 0) {
    const result = await settlePurchase(db, referenceId);
    return { referenceId, state: result.state, amount: 0, currency: order.currency };
  }
  const binding = checkBinding(order);
  const payload = order.payload as unknown as Payload;
  if (order.paymentsSessionId) return { referenceId, state: order.status, hostedCheckoutUrl: payload.hostedCheckoutUrl, amount: Number(order.totalAmount), currency: order.currency };
  const claimed = await db.pendingCheckout.updateMany({ where: { referenceId, status: "pending", paymentsSessionId: null }, data: { status: "creating_session" } });
  if (claimed.count !== 1) return { referenceId, state: order.status, amount: Number(order.totalAmount), currency: order.currency };
  const chapter = await db.chapter.findUniqueOrThrow({ where: { id: order.chapterId }, select: { slug: true } });
  const retry = safePaymentReturnPath(payload.purchase.request.purchaseContext === "signup" ? "/onboarding/purchase" : `/${chapter.slug}/billing`);
  const result = await zohoClient.createPaymentSession({ accountId: binding.accountId, amount: Number(order.totalAmount), currency: order.currency, description: `Chapter purchase ${referenceId}`, referenceNumber: referenceId, maxRetryCount: 3, metaData: [{ key: "checkoutReferenceId", value: referenceId }, { key: "chapterId", value: order.chapterId }], hostedCheckout: { allowed_payment_methods: ["card", "upi", "net_banking"], hosted_checkout_parameters: { email: order.customerEmail, description: "Chapter modules and services", success_url: `${origin}/onboarding/payment/return`, failure_url: `${origin}/onboarding/payment/return`, udf1: referenceId, udf2: order.chapterId, udf3: retry } } });
  if (!result.accessKey || new Prisma.Decimal(result.sessionAmount).mul(100).toNumber() !== new Prisma.Decimal(order.totalAmount).mul(100).toNumber()) throw new PurchaseError(409, "Provider session requires reconciliation");
  const hostedBase = process.env.ZOHO_HOSTED_CHECKOUT_BASE ?? "https://payments.zoho.in/hostedcheckout/";
  if (!/^https:\/\/[a-z0-9.-]*zoho\.(in|com)\//.test(hostedBase)) throw new PurchaseError(503, "Invalid hosted checkout configuration");
  const hostedCheckoutUrl = `${hostedBase.replace(/\/$/, "")}/${encodeURIComponent(result.accessKey)}`;
  order = await db.pendingCheckout.update({ where: { referenceId }, data: { status: "pending", paymentsSessionId: result.paymentsSessionId, payload: { ...payload, hostedCheckoutUrl } as unknown as Prisma.InputJsonValue } });
  return { referenceId, state: order.status, hostedCheckoutUrl, amount: Number(order.totalAmount), currency: order.currency };
}

/** Session retrieval establishes payment membership, reference and customer. Payment retrieval establishes terminal collection. */
export async function inspectAndSettle(db: PrismaClient, referenceId: string) {
  const order = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
  if (Number(order.totalAmount) === 0) return settlePurchase(db, referenceId);
  const binding = checkBinding(order);
  if (!order.paymentsSessionId) return { state: "PENDING" as const };
  const session = await zohoClient.getPaymentSession(order.paymentsSessionId, binding.accountId);
  if (!session) return { state: "PENDING" as const };
  const hosted = session.configurations?.hosted_checkout_parameters;
  if (session.payments_session_id !== order.paymentsSessionId || session.reference_number !== referenceId || hosted?.udf2 !== order.chapterId || hosted?.email?.trim().toLowerCase() !== order.customerEmail.toLowerCase() || session.currency !== order.currency || new Prisma.Decimal(session.amount ?? -1).mul(100).toNumber() !== new Prisma.Decimal(order.totalAmount).mul(100).toNumber()) throw new PurchaseError(409, "Provider session binding mismatch");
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

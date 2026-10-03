import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ getPaymentSession: vi.fn(), getPayment: vi.fn(), createPaymentSession: vi.fn(), settlePurchase: vi.fn() }));
vi.mock("@/lib/zoho", () => ({ zohoClient: mock }));
vi.mock("../purchase-service", async original => ({ ...(await original<object>()), settlePurchase: mock.settlePurchase }));
import { inspectAndSettle } from "../zoho-settlement";
const order = { referenceId: "order-1", chapterId: "chapter-1", customerEmail: "buyer@example.test", totalAmount: "1", currency: "INR", paymentsSessionId: "session-1", payload: { providerBinding: { accountId: "merchant-1", apiBase: "https://payments.zoho.in/api/v1", environment: "sandbox", provider: "zoho" } } };
const db = { pendingCheckout: { findUniqueOrThrow: vi.fn().mockResolvedValue(order) } };
const session = { payments_session_id: "session-1", reference_number: "order-1", amount: "1", currency: "INR", configurations: { hosted_checkout_parameters: { udf2: "chapter-1", email: "buyer@example.test" } }, payments: [{ payment_id: "payment-1" }] };
describe("Zoho authoritative binding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ZOHO_ACCOUNT_ID", "merchant-1"); vi.stubEnv("ZOHO_ENVIRONMENT", "sandbox"); vi.stubEnv("ZOHO_API_BASE", "https://payments.zoho.in/api/v1");
    db.pendingCheckout.findUniqueOrThrow.mockResolvedValue(order);
    mock.getPaymentSession.mockResolvedValue(session);
    mock.getPayment.mockResolvedValue({ payment_id: "payment-1", amount: "1.00", currency: "INR", status: "succeeded", date: 1791000000000 });
    mock.settlePurchase.mockResolvedValue({ state: "COMPLETED" });
  });
  it("fetches payment membership and forwards only documented terminal status", async () => {
    await expect(inspectAndSettle(db as never, "order-1")).resolves.toEqual({ state: "COMPLETED" });
    expect(mock.getPayment).toHaveBeenCalledWith("payment-1", "merchant-1");
    expect(mock.settlePurchase).toHaveBeenCalledWith(db, "order-1", expect.objectContaining({ status: "succeeded", amountPaise: 100, customerEmail: "buyer@example.test" }));
  });
  it.each(["reference_number", "payments_session_id", "currency", "amount"])("rejects wrong session %s before settlement", async field => {
    mock.getPaymentSession.mockResolvedValue({ ...session, [field]: field === "amount" ? "2" : "foreign" });
    await expect(inspectAndSettle(db as never, "order-1")).rejects.toMatchObject({ status: 409 });
    expect(mock.settlePurchase).not.toHaveBeenCalled();
  });
  it("rejects merchant/environment drift and leaves timeout pending", async () => {
    vi.stubEnv("ZOHO_ACCOUNT_ID", "other");
    await expect(inspectAndSettle(db as never, "order-1")).rejects.toMatchObject({ status: 409 });
    expect(mock.getPaymentSession).not.toHaveBeenCalled();
    vi.stubEnv("ZOHO_ACCOUNT_ID", "merchant-1"); mock.getPaymentSession.mockResolvedValue(null);
    await expect(inspectAndSettle(db as never, "order-1")).resolves.toEqual({ state: "PENDING" });
    expect(mock.settlePurchase).not.toHaveBeenCalled();
  });
});

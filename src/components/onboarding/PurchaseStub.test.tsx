import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const update = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("chapterId=chapter-1") }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ update }) }));
import { PurchaseStub } from "./PurchaseStub";
const catalog = [
  { key: "ppt", name: "Presentation", description: "Decks", pricePerMemberPerTenure: 15000, billingModel: "PER_MEMBER_PER_TENURE", purchasableAtSignup: true, purchaseState: "AVAILABLE" },
  { key: "ppt-setup-service", name: "PPT Setup", description: "Support", pricePerMemberPerTenure: 0, oneTimePricePaise: 500000, billingModel: "ONE_TIME_PER_CHAPTER", purchasableAtSignup: true, purchaseState: "AVAILABLE" },
];
const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
describe("server-quoted purchase UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("public/modules")) return response({ data: catalog, chapterSeatCeiling: 60 });
      if (String(url).endsWith("/quote")) return response({ data: { id: "quote-1", totalPaise: 123, expiresAt: new Date(Date.now() + 600000).toISOString(), lines: [{ key: "ppt", name: "Presentation", kind: "RECURRING", payablePaise: 123, remainingDays: 151, tenureDays: 182, endExclusiveDate: "2027-04-01" }] } });
      if (String(url).endsWith("create-order")) return response({ success: true, data: { referenceId: "order-1", state: "pending" } });
      if (String(url).endsWith("verify")) return response({ success: false, data: { state: "PENDING" } });
      throw new Error(`Unexpected fetch ${url} ${init?.method}`);
    });
  });
  it("auto-selects Setup Fee when PPT is selected, while keeping it a selectable option", async () => {
    render(<QueryClientProvider client={new QueryClient()}><PurchaseStub /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByText("Total: ₹1.23")).toBeInTheDocument());
    const setupCheckbox = screen.getByRole("checkbox", { name: /Setup Fee/ });
    expect(setupCheckbox).toBeChecked();
    expect(screen.getByText(/151\/182 days/)).toBeInTheDocument();

    // User can deselect Setup Fee as a selectable option
    fireEvent.click(setupCheckbox);
    expect(setupCheckbox).not.toBeChecked();
  });
  it("sends only quote/idempotency to create-order and never claims pending activation", async () => {
    render(<QueryClientProvider client={new QueryClient()}><PurchaseStub /></QueryClientProvider>);
    const button = await screen.findByRole("button", { name: "Continue to payment" });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await screen.findByRole("button", { name: "Check existing payment" });
    const call = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith("create-order"));
    expect(Object.keys(JSON.parse(call![1]!.body as string)).sort()).toEqual(["idempotencyKey", "quoteId"]);
    expect(screen.queryByText("Purchase confirmed")).not.toBeInTheDocument();
  });
  it("shows actionable session review and checks the same order without creating another charge", async () => {
    const ordinary = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => String(url).endsWith("verify") ? response({ success: false, data: { state: "SESSION_REVIEW" } }) : ordinary(url, init));
    render(<QueryClientProvider client={new QueryClient()}><PurchaseStub /></QueryClientProvider>);
    const button = await screen.findByRole("button", { name: "Continue to payment" });
    await waitFor(() => expect(button).not.toBeDisabled()); fireEvent.click(button);
    await screen.findByText(/payment session needs operator reconciliation/);
    fireEvent.click(screen.getByRole("button", { name: "Check existing payment" }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("verify"))).toHaveLength(2));
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("create-order"))).toHaveLength(1);
    expect(screen.queryByText("Purchase confirmed")).not.toBeInTheDocument();
  });
});

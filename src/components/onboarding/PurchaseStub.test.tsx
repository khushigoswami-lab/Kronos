import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("chapterId=test-chapter-id"),
}));

vi.mock("next-auth/react", () => ({
  signIn: vi.fn().mockResolvedValue({ ok: true }),
}));

import { PurchaseStub } from "./PurchaseStub";
import { formatCurrency } from "@/lib/utils";

function mockModulesFetch(chapterSeatCeiling: number | null = 24) {
  return vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const urlString = String(url);
    if (urlString.includes("/api/public/modules")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                key: "traffic-lights",
                name: "Traffic Light",
                description: "Weekly red/amber/green performance scoring for every member.",
                pricePerMemberPerTenure: 20,
                currency: "INR",
                purchasableAtSignup: true,
                subFeatures: ["Evolution", "Scoring System", "Members"],
              },
              {
                key: "ppt",
                name: "PPT Suite",
                description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
                pricePerMemberPerTenure: 30,
                currency: "INR",
                purchasableAtSignup: false,
                subFeatures: ["Seating Arrangement", "Layouts"],
              },
            ],
            chapterSeatCeiling,
            activeModuleKeys: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }
    if (urlString.includes("/api/public/signup/activate")) {
      return Promise.resolve(
        new Response(JSON.stringify({ data: { subscribedModules: [] } }), { status: 200 })
      );
    }
    return Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 200 }));
  });
}

describe("PurchaseStub", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders buyable Traffic Light and locked PPT with buy-after-login copy", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getAllByText("Traffic Light")[0]).toBeInTheDocument());
    expect(screen.getAllByText("PPT Suite")[0]).toBeInTheDocument();
    expect(
      screen.getByText("Weekly red/amber/green performance scoring for every member.")
    ).toBeInTheDocument();
    expect(screen.getByText("Evolution")).toBeInTheDocument();
    expect(screen.getByText(/Available after login/i)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /ppt suite/i })).not.toBeInTheDocument();
  });

  it("shows Skip & Continue button when nothing is selected", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getAllByText("Traffic Light")[0]).toBeInTheDocument());

    // Uncheck Traffic Light (PPT is locked, not selectable)
    fireEvent.click(screen.getByRole("checkbox", { name: /traffic light/i }));
    expect(screen.getByRole("button", { name: /Skip & Continue/i })).toBeInTheDocument();
  });

  it("shows Proceed to Zoho Payment when modules are selected", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getAllByText("Traffic Light")[0]).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /Proceed to Zoho Payment/i })).toBeInTheDocument();
  });

  it("shows an explicit empty state when no modules are available", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const urlString = String(url);
      if (urlString.includes("/api/public/modules")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ data: [], chapterSeatCeiling: null }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    });

    render(<PurchaseStub />);

    await waitFor(() =>
      expect(screen.getByText("No modules available to purchase.")).toBeInTheDocument()
    );
  });

  it("applies TEST1RS voucher and updates payment button to 1 INR", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getAllByText("Traffic Light")[0]).toBeInTheDocument());

    const voucherInput = await screen.findByPlaceholderText(/Enter voucher/i);
    const applyButton = screen.getByRole("button", { name: /^Apply$/i });

    fireEvent.change(voucherInput, { target: { value: "TEST1RS" } });
    expect(voucherInput).toHaveValue("TEST1RS");
    fireEvent.click(applyButton);

    await waitFor(() => {
      expect(screen.getByText(/Voucher Active/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/1-month Traffic Lights trial for ₹1/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Proceed to Zoho Payment/i })
    ).toHaveTextContent(/1(\.00)?/);
  });

  it("applies dynamic percentage voucher from API and updates payment calculation", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const urlString = String(url);
      if (urlString.includes("/api/public/modules")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: [
                {
                  key: "traffic-lights",
                  name: "Traffic Light",
                  description: "Weekly red/amber/green performance scoring.",
                  pricePerMemberPerTenure: 10,
                  currency: "INR",
                  purchasableAtSignup: true,
                  subFeatures: [],
                },
              ],
              chapterSeatCeiling: 10, // 10 * 10 = ₹100 total
              activeModuleKeys: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (urlString.includes("/api/public/vouchers/validate")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                code: "PROMO50",
                discountType: "PERCENTAGE",
                discountValue: 50,
                description: "Half Price Special Promotion",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 200 }));
    });

    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getAllByText("Traffic Light")[0]).toBeInTheDocument());

    const voucherInput = await screen.findByPlaceholderText(/Enter voucher/i);
    const applyButton = screen.getByRole("button", { name: /^Apply$/i });

    fireEvent.change(voucherInput, { target: { value: "PROMO50" } });
    expect(voucherInput).toHaveValue("PROMO50");
    fireEvent.click(applyButton);

    await waitFor(() => {
      expect(screen.getByText(/Voucher Active/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Half Price Special Promotion/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Proceed to Zoho Payment/i })
    ).toHaveTextContent(/50(\.00)?/);
  });
});


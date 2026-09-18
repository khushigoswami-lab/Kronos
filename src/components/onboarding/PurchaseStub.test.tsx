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
                subFeatures: ["Evolution", "Scoring System", "Members"],
              },
              {
                key: "ppt",
                name: "PPT Suite",
                description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
                pricePerMemberPerTenure: 30,
                currency: "INR",
                subFeatures: ["Seating Arrangement", "Layouts"],
              },
            ],
            chapterSeatCeiling,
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

  it("renders each plan as a card with its plain-language subtitle, sub-features, and price", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getAllByText("Traffic Light")[0]).toBeInTheDocument());
    expect(screen.getAllByText("PPT Suite")[0]).toBeInTheDocument();
    expect(
      screen.getByText("Weekly red/amber/green performance scoring for every member.")
    ).toBeInTheDocument();
    expect(screen.getByText("Evolution")).toBeInTheDocument();
    expect(screen.getByText("Seating Arrangement")).toBeInTheDocument();
  });

  it("shows Skip & Continue button when nothing is selected", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getAllByText("Traffic Light")[0]).toBeInTheDocument());

    // Uncheck both modules to verify skip button appears when nothing is selected
    fireEvent.click(screen.getByRole("checkbox", { name: /traffic light/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /ppt suite/i }));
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

    const voucherInput = screen.getByPlaceholderText(/Enter voucher/i);
    const applyButton = screen.getByRole("button", { name: /^Apply$/i });

    fireEvent.change(voucherInput, { target: { value: "TEST1RS" } });
    fireEvent.click(applyButton);

    await waitFor(() => {
      expect(screen.getByText(/Voucher Active/i)).toBeInTheDocument();
      expect(screen.getByText(/Special Offer: All modules for ₹1.00 total!/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Proceed to Zoho Payment \(₹1\.00\)/i })).toBeInTheDocument();
    });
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
                  subFeatures: [],
                },
              ],
              chapterSeatCeiling: 10, // 10 * 10 = ₹100 total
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

    const voucherInput = screen.getByPlaceholderText(/Enter voucher/i);
    const applyButton = screen.getByRole("button", { name: /^Apply$/i });

    fireEvent.change(voucherInput, { target: { value: "PROMO50" } });
    fireEvent.click(applyButton);

    await waitFor(() => {
      expect(screen.getByText(/Voucher Active/i)).toBeInTheDocument();
      expect(screen.getByText(/Half Price Special Promotion/i)).toBeInTheDocument();
      // Total ₹100 - 50% = ₹50.00
      expect(screen.getByRole("button", { name: /Proceed to Zoho Payment \(₹50\.00\)/i })).toBeInTheDocument();
    });
  });
});


import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("chapterId=test-chapter-id"),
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
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());
    expect(screen.getByText("PPT Suite")).toBeInTheDocument();
    expect(
      screen.getByText("Weekly red/amber/green performance scoring for every member.")
    ).toBeInTheDocument();
    expect(screen.getByText("Evolution")).toBeInTheDocument();
    expect(screen.getByText("Seating Arrangement")).toBeInTheDocument();
  });

  it("shows the no-payment reassurance banner above the cards", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());
    expect(screen.getByText(/free right now/i)).toBeInTheDocument();
  });

  it("shows a live estimated cost total that updates as plans are selected (Finding 1)", async () => {
    mockModulesFetch(24);
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    expect(screen.getByText(/estimated at 24 members/i)).toBeInTheDocument();
    expect(screen.getByTestId("purchase-total")).toHaveTextContent(formatCurrency(0, "INR"));

    fireEvent.click(screen.getByRole("checkbox", { name: /traffic light/i }));
    expect(screen.getByTestId("purchase-total")).toHaveTextContent(formatCurrency(480, "INR"));

    fireEvent.click(screen.getByRole("checkbox", { name: /ppt suite/i }));
    expect(screen.getByTestId("purchase-total")).toHaveTextContent(formatCurrency(1200, "INR"));
  });

  it("allows selecting more than one plan at once and labels the primary CTA without commerce language (Finding 2)", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("checkbox", { name: /traffic light/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /ppt suite/i }));

    expect(
      screen.getByRole("button", { name: /activate 2 selected modules/i })
    ).toBeInTheDocument();
  });

  it("disables the primary CTA with nothing selected and offers a separate explicit Skip action (Finding 4)", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /activate.*selected modules/i })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /skip for now.*add modules later from billing/i })
    ).toBeEnabled();
  });

  it("gives each plan card an accessible name including its price and subtitle, and announces submit status via a live region (Finding 5)", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    const checkbox = screen.getByRole("checkbox", { name: /traffic light/i });
    expect(checkbox.getAttribute("aria-labelledby")).toBeTruthy();
    expect(checkbox.getAttribute("aria-describedby")).toBeTruthy();

    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: /activate 1 selected module/i }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/activating/i)
    );
    await waitFor(() =>
      expect(screen.getByText("Account activated")).toBeInTheDocument()
    );
  });

  it("includes the plain-language subtitle id alongside the features id in aria-describedby", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    const checkbox = screen.getByRole("checkbox", { name: /traffic light/i });
    const describedBy = checkbox.getAttribute("aria-describedby") ?? "";
    const ids = describedBy.split(" ").filter(Boolean);

    expect(ids).toHaveLength(2);
    const [subtitleId, featuresId] = ids;
    expect(document.getElementById(subtitleId)).toHaveTextContent(
      "Weekly red/amber/green performance scoring for every member."
    );
    expect(document.getElementById(featuresId)).toHaveTextContent("Evolution");
  });

  it("shows Setup My Site after activation instead of Go to login", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    fireEvent.click(
      screen.getByRole("button", { name: /skip for now.*add modules later from billing/i })
    );

    await waitFor(() =>
      expect(screen.getByText("Account activated")).toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: "Setup My Site" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go to login" })).not.toBeInTheDocument();
  });

  it("shows an explicit empty state when no modules are available, only after the fetch resolves", async () => {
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

    expect(screen.queryByText(/no modules available yet/i)).not.toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByText(/no modules available yet — contact support/i)).toBeInTheDocument()
    );
  });
});

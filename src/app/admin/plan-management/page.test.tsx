import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminPlanManagementPage from "./page";
import { SessionProvider } from "next-auth/react";
import { ChapterProvider } from "@/contexts/ChapterContext";

function renderWithClient(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<SessionProvider session={null}><ChapterProvider><QueryClientProvider client={queryClient}>{ui}</QueryClientProvider></ChapterProvider></SessionProvider>);
}

describe("AdminPlanManagementPage", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "mod-1",
              key: "traffic-lights",
              name: "Traffic Lights",
              description: null,
              pricePerMemberPerTenure: 20,
              currency: "INR",
              status: "ACTIVE",
              displayOrder: 1,
              subFeatures: [{ id: "sf-1", moduleId: "mod-1", name: "Evolution", displayOrder: 0, isActive: true }],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
  });

  it("renders the module list with its sub-features", async () => {
    renderWithClient(<AdminPlanManagementPage />);
    await waitFor(() => expect(screen.getByText("Traffic Lights")).toBeInTheDocument());
    expect(screen.getByText("Evolution")).toBeInTheDocument();
  });

  it("shows an Add Plan button", async () => {
    renderWithClient(<AdminPlanManagementPage />);
    await waitFor(() => expect(screen.getByText("Traffic Lights")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /add plan/i })).toBeInTheDocument();
  });
});

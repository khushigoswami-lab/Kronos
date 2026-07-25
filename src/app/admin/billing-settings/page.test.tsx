import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminBillingSettingsPage from "./page";

vi.mock("@/hooks/useBillingSettings", () => ({
  useBillingSettings: () => ({
    data: {
      data: {
        id: "singleton",
        tenureMonths: 6,
        gracePeriodDays: 2,
        updatedAt: "2026-01-01T00:00:00.000Z",
        updatedBy: null,
      },
    },
    isLoading: false,
    error: null,
  }),
  useUpdateBillingSettings: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("AdminBillingSettingsPage", () => {
  it("renders the current grace period and tenure length", () => {
    renderWithClient(<AdminBillingSettingsPage />);
    expect(screen.getByDisplayValue("2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("6")).toBeInTheDocument();
  });
});

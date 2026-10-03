import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { RenewButton } from "./RenewButton";

vi.mock("@/components/onboarding/PurchaseStub", () => ({
  PurchaseStub: ({ chapterIdOverride, purchaseContext }: { chapterIdOverride: string; purchaseContext: string }) => (
    <output data-testid="purchase-stub">{`${chapterIdOverride}:${purchaseContext}`}</output>
  ),
}));

describe("RenewButton", () => {
  it("opens the renewal purchase flow bound to its chapter", () => {
    render(<RenewButton chapterId="chapter-1" />);
    fireEvent.click(screen.getByRole("button", { name: /choose modules to renew/i }));
    expect(screen.getByTestId("purchase-stub")).toHaveTextContent("chapter-1:renewal");
  });
});

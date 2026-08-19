import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReviewDecisionDialog } from "./ReviewDecisionDialog";

describe("ReviewDecisionDialog", () => {
  it("tells the member their name was approved", () => {
    render(
      <ReviewDecisionDialog
        decision={{
          id: "sub-1",
          status: "APPROVED",
          rejectReason: null,
          reviewedAt: "2026-08-18T10:00:00.000Z",
        }}
        onAcknowledge={() => {}}
      />,
    );

    expect(screen.getByRole("alertdialog")).toHaveTextContent("Your name has been approved");
  });

  it("tells the member their name was rejected and why", () => {
    const onAcknowledge = vi.fn();
    render(
      <ReviewDecisionDialog
        decision={{
          id: "sub-2",
          status: "REJECTED",
          rejectReason: "Please match the BNI roster name",
          reviewedAt: "2026-08-18T10:00:00.000Z",
        }}
        onAcknowledge={onAcknowledge}
      />,
    );

    expect(screen.getByRole("alertdialog")).toHaveTextContent("Your name has been rejected");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Please match the BNI roster name");

    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onAcknowledge).toHaveBeenCalledOnce();
  });
});

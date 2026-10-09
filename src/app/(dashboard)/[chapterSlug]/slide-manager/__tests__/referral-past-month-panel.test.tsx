import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mutateAsyncMock = vi.fn().mockResolvedValue({});
vi.mock("@/hooks/useSlideDefinitions", () => ({
  useUpdateSlide: () => ({
    mutateAsync: mutateAsyncMock,
    isPending: false,
  }),
}));

vi.mock("@/hooks/useSlideSchemas", () => ({
  useSchemaForSlide: () => ({
    schema: null,
    isLoading: false,
    error: null,
  }),
}));

import { SlideContentPanel } from "../SlideContentPanel";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

function makeReferralSlide(config: Record<string, unknown> = {}): SlideDefinition {
  return {
    id: "slide-referrals-58",
    chapterId: "ch-1",
    slideKey: "slide_58_referral_last_month",
    label: "Referral Passed Last Month",
    slideType: "RULES_BASED",
    section: "VP Report",
    templateKey: "stats",
    displayOrder: 58,
    isEnabled: true,
    isCustom: false,
    masterLayoutId: null,
    config,
  };
}

describe("SlideContentPanel — Referral Passed Last Month (Auto-Fetch vs Manual)", () => {
  it("renders Auto-Fetch and Manual options for slide_58_referral_last_month", () => {
    render(
      <SlideContentPanel
        slide={makeReferralSlide()}
        chapterId="ch-1"
        open={true}
        onOpenChange={() => {}}
      />
    );

    expect(screen.getByText(/Data Source Mode/i)).toBeInTheDocument();
    expect(screen.getByText(/^Auto-Fetch$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Manual$/i)).toBeInTheDocument();
    expect(screen.getByText(/Auto-Fetch is active/i)).toBeInTheDocument();
  });

  it("switches to Manual mode and allows entering manual referrals count", async () => {
    const onSaved = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <SlideContentPanel
        slide={makeReferralSlide()}
        chapterId="ch-1"
        open={true}
        onOpenChange={onOpenChange}
        onSaved={onSaved}
      />
    );

    const manualBtn = screen.getByRole("button", { name: /Manual Enter custom referral numbers/i });
    fireEvent.click(manualBtn);

    const input = screen.getByLabelText(/Manual Referrals Count \*/i);
    expect(input).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "245" } });

    const saveBtn = screen.getByRole("button", { name: /^Save$/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledWith({
        slideId: "slide-referrals-58",
        config: expect.objectContaining({
          fetchMode: "manual",
          value: "245",
        }),
      });
      expect(onSaved).toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(screen.getByText(/^Saved /)).toBeInTheDocument();
    });
  });
});

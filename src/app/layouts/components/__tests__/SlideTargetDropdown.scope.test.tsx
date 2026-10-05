import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SlideTargetDropdown } from "../SlideTargetDropdown";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

function buildSlide(
  slideKey: string,
  slideType: SlideDefinition["slideType"],
  templateKey: string,
  displayOrder: number,
): SlideDefinition {
  return {
    id: `id-${slideKey}`,
    chapterId: "chapter-test-01",
    slideKey,
    label: `Slide ${slideKey}`,
    slideType,
    section: "Meeting Agenda",
    templateKey,
    displayOrder,
    isEnabled: true,
    isCustom: false,
    config: {},
    masterLayoutId: null,
    appliedLayoutSnapshot: null,
    updatedAt: null,
    updatedBy: null,
  };
}

const testSlides: SlideDefinition[] = [
  buildSlide("welcome", "STATIC", "welcome", 1),
  buildSlide("president", "DESIGNATION", "president", 2),
  buildSlide("silverclub", "RULES_BASED", "silverclub", 3),
  buildSlide("weekly", "DATA_DRIVEN", "weekly", 4),
  buildSlide("adv_static_weekly", "STATIC", "weekly_presentation", 5),
];

describe("SlideTargetDropdown scope predicates", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("selects MEMBER_SLIDES preset with non-STATIC slides only, excluding adversarial STATIC weekly_presentation", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SlideTargetDropdown
        slides={testSlides}
        selection={{ scope: "CUSTOM", selectedSlideKeys: [] }}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: /target:/i }));
    expect(screen.getByText("Member Presentations (3)")).toBeInTheDocument();

    const memberCheckbox = screen.getByRole("checkbox", { name: /member presentations/i });
    await user.click(memberCheckbox);

    expect(onChange).toHaveBeenCalledTimes(1);
    const result = onChange.mock.calls[0][0];

    expect(result.scope).toBe("MEMBER_SLIDES");
    expect(result.selectedSlideKeys).toEqual(["president", "silverclub", "weekly"]);

    expect(result.selectedSlideKeys).not.toContain("adv_static_weekly");
    expect(result.selectedSlideKeys).not.toContain("welcome");
    expect(result.selectedSlideKeys).toContain("president");
    expect(result.selectedSlideKeys).toContain("silverclub");
    expect(result.selectedSlideKeys).toContain("weekly");
  });

  it("selects STATIC_SLIDES preset with STATIC slides only, including adversarial STATIC and excluding DESIGNATION/RULES_BASED", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SlideTargetDropdown
        slides={testSlides}
        selection={{ scope: "CUSTOM", selectedSlideKeys: [] }}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: /target:/i }));
    expect(screen.getByText("Title & Agenda (2)")).toBeInTheDocument();

    const staticCheckbox = screen.getByRole("checkbox", { name: /title & agenda/i });
    await user.click(staticCheckbox);

    expect(onChange).toHaveBeenCalledTimes(1);
    const result = onChange.mock.calls[0][0];

    expect(result.scope).toBe("STATIC_SLIDES");
    expect(result.selectedSlideKeys).toEqual(["welcome", "adv_static_weekly"]);

    expect(result.selectedSlideKeys).not.toContain("president");
    expect(result.selectedSlideKeys).not.toContain("silverclub");
    expect(result.selectedSlideKeys).not.toContain("weekly");
    expect(result.selectedSlideKeys).toContain("welcome");
    expect(result.selectedSlideKeys).toContain("adv_static_weekly");
  });

  it("keeps a sole individually selected compatible slide in CUSTOM scope", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const weeklyOnly = [buildSlide("weekly", "DATA_DRIVEN", "weekly_presentation", 1)];

    render(
      <SlideTargetDropdown
        slides={weeklyOnly}
        selection={{ scope: "CUSTOM", selectedSlideKeys: [] }}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: /target:/i }));
    await user.click(screen.getByRole("checkbox", { name: /slide weekly/i }));

    expect(onChange).toHaveBeenCalledWith({
      scope: "CUSTOM",
      selectedSlideKeys: ["weekly"],
    });
  });

  it("performs callback selection only with zero chapter or API network requests", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const onChange = vi.fn();

    render(
      <SlideTargetDropdown
        slides={testSlides}
        selection={{
          scope: "MEMBER_SLIDES",
          selectedSlideKeys: ["president", "silverclub", "weekly"],
        }}
        onChange={onChange}
      />,
    );

    expect(screen.getByText("Member Presentations (3)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /target:/i }));
    const staticCheckbox = screen.getByRole("checkbox", { name: /title & agenda/i });
    await user.click(staticCheckbox);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      scope: "STATIC_SLIDES",
      selectedSlideKeys: ["welcome", "adv_static_weekly"],
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

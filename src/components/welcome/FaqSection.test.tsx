import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FaqSection } from "./FaqSection";

describe("FaqSection", () => {
  it("renders a #faq section with all 5 questions and answers", () => {
    const { container } = render(<FaqSection />);
    expect(container.querySelector("#faq")).not.toBeNull();

    expect(screen.getByText("How much does it cost?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Traffic Light Scoring is ₹20/member per 6 months, Presentation Suite is ₹25/member per 6 months, and Reports is ₹5/member per 6 months.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("How long does setup take?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Setup typically takes a few days, not same-day — most chapters finish between Monday and Thursday, ahead of their weekly meeting.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("Do members need to install anything?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "No — members fill in their profile and photo through a link, no app or account required for them.",
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Can we start with just one module and add more later?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Yes — each module is independent, so you can start with what you need and add the others anytime.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("Is our chapter's data private to us?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Yes — each chapter's members, scores, and reports are isolated from other chapters. The platform's super admin can access any chapter's data for support purposes.",
      ),
    ).toBeInTheDocument();
  });
});

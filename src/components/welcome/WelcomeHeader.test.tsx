import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { WelcomeHeader } from "./WelcomeHeader";

describe("WelcomeHeader", () => {
  it("shows a BNI badge and 'Chapter Management' wordmark, not Kronos", () => {
    render(<WelcomeHeader />);
    expect(screen.getByText("BNI")).toBeInTheDocument();
    expect(screen.getByText("Chapter Management")).toBeInTheDocument();
    expect(screen.queryByText("Kronos")).not.toBeInTheDocument();
  });

  it("links the nav to FAQ'S -> #faq instead of Modules -> #modules", () => {
    render(<WelcomeHeader />);
    const faqLink = screen.getByRole("link", { name: "FAQ'S" });
    expect(faqLink).toHaveAttribute("href", "#faq");
    expect(screen.queryByRole("link", { name: "Modules" })).not.toBeInTheDocument();
  });

  it("keeps the How it works nav link unchanged", () => {
    render(<WelcomeHeader />);
    const howItWorksLink = screen.getByRole("link", { name: "How it works" });
    expect(howItWorksLink).toHaveAttribute("href", "#how-it-works");
  });
});

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import WelcomePage from "../page";

describe("WelcomePage", () => {
  it("links the primary CTA to /signup", () => {
    render(<WelcomePage />);
    const cta = screen.getByRole("link", { name: "Get Started" });
    expect(cta).toHaveAttribute("href", "/signup");
  });

  it("links the secondary CTA to the existing /login page", () => {
    render(<WelcomePage />);
    const loginLink = screen.getByRole("link", {
      name: /already have an account/i,
    });
    expect(loginLink).toHaveAttribute("href", "/login");
  });

  it("renders a card for every purchasable module", () => {
    render(<WelcomePage />);
    const moduleNames = [
      "Scoring & Attendance",
      "Profile Reviews",
      "Meeting Operations",
      "Seating Arrangement",
      "Slide Manager",
      "Layout Builder",
      "Presentation Suite",
    ];
    for (const name of moduleNames) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });
});

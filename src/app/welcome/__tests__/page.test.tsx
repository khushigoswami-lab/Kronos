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

  it("links the closing CTA to /signup", () => {
    render(<WelcomePage />);
    const cta = screen.getByRole("link", { name: "Start Your Chapter" });
    expect(cta).toHaveAttribute("href", "/signup");
  });

  it("offers a dark/light theme toggle", () => {
    render(<WelcomePage />);
    expect(
      screen.getByRole("button", { name: /switch to (dark|light) mode/i })
    ).toBeInTheDocument();
  });

  it("renders the how-it-works process section", () => {
    render(<WelcomePage />);
    expect(
      screen.getByRole("heading", { name: /how the week runs/i })
    ).toBeInTheDocument();
  });

  it("renders a card for every module, free or paid", () => {
    render(<WelcomePage />);
    const moduleNames = [
      "Traffic Light Scoring",
      "Attendance",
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

  it("marks only scoring and the presentation modules as paid — everything else is free", () => {
    render(<WelcomePage />);
    // Free: Attendance, Profile Reviews, Meeting Operations, Seating Arrangement
    expect(screen.getAllByText("Free")).toHaveLength(4);
    // Paid: Traffic Light Scoring, Slide Manager, Layout Builder, Presentation Suite
    expect(screen.getAllByText("/ member / 6 mo")).toHaveLength(4);
  });
});

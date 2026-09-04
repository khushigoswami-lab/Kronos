import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/welcome/ModuleShowcase", () => ({
  ModuleShowcase: () => <section id="modules">Modules stub</section>,
}));

import LandingPage from "./page";

describe("Public landing at /", () => {
  it("links the primary CTA to /signup", () => {
    render(<LandingPage />);
    const cta = screen.getByRole("link", { name: "Get Started" });
    expect(cta).toHaveAttribute("href", "/signup");
  });

  it("links a prominent hero Login CTA to the existing /login page", () => {
    render(<LandingPage />);
    const loginLinks = screen.getAllByRole("link", { name: /^Log in$/i });
    expect(loginLinks.length).toBeGreaterThan(0);
    for (const link of loginLinks) {
      expect(link).toHaveAttribute("href", "/login");
    }
  });

  it("renders About, Features, Benefits, and Contact sections", () => {
    const { container } = render(<LandingPage />);
    expect(container.querySelector("#about")).toBeInTheDocument();
    expect(container.querySelector("#features")).toBeInTheDocument();
    expect(container.querySelector("#benefits")).toBeInTheDocument();
    expect(container.querySelector("#contact")).toBeInTheDocument();
  });

  it("offers a dark/light theme toggle", () => {
    render(<LandingPage />);
    expect(
      screen.getByRole("button", { name: /switch to (dark|light) mode/i }),
    ).toBeInTheDocument();
  });

  it("has no Wednesday text anywhere on the page", () => {
    const { container } = render(<LandingPage />);
    expect(container.textContent).not.toMatch(/Wednesday/);
  });

  it("shows the footer copyright line", () => {
    render(<LandingPage />);
    expect(
      screen.getByText(`© ${new Date().getFullYear()} Chapter Management.`),
    ).toBeInTheDocument();
  });

  it("displays Powered by TechnoDoc branding with logo linking to technodoc.in", () => {
    render(<LandingPage />);
    const poweredBy = screen.getAllByText(/Powered by TechnoDoc/i);
    expect(poweredBy.length).toBeGreaterThan(0);
    const logoLinks = screen.getAllByRole("link", { name: /TechnoDoc/i });
    expect(logoLinks.length).toBeGreaterThan(0);
    expect(logoLinks[0]).toHaveAttribute("href", "https://technodoc.in");
  });

  it("renders Terms & Conditions floating in the footer area", () => {
    render(<LandingPage />);
    const termsHeadings = screen.getAllByText(/Terms & Conditions/i);
    expect(termsHeadings.length).toBeGreaterThan(0);
    expect(screen.getByText(/Training Included:/i)).toBeInTheDocument();
    expect(screen.getByText(/Meeting Setup Support:/i)).toBeInTheDocument();
  });
});

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// ModuleShowcase is now an async server component (Task 9) that queries
// Prisma directly. @testing-library/react's client renderer can't resolve an
// async component's suspended state in jsdom, so this whole-page test stubs
// it out; module content/pricing is covered by ModuleShowcase.test.tsx.
vi.mock("@/components/welcome/ModuleShowcase", () => ({
  ModuleShowcase: () => <section id="modules">Modules stub</section>,
}));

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

  it("renders the modules section", () => {
    // Module cards, pricing, and free/paid labeling are fetched live from
    // Prisma (Task 9) and covered by ModuleShowcase.test.tsx; this only
    // confirms WelcomePage still mounts the section.
    const { container } = render(<WelcomePage />);
    expect(container.querySelector("#modules")).toBeInTheDocument();
  });
});

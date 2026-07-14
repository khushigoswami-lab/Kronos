import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// ModuleShowcase is now an async server component (Task 9): it queries Prisma
// directly and can only be safely exercised end-to-end via Next.js's RSC
// render pipeline (see ModuleShowcase.test.tsx, which awaits it directly).
// @testing-library/react's `render()` uses the plain client React renderer,
// which cannot resolve an async component's suspended state in jsdom, so for
// this whole-page test we stub it out with a synchronous placeholder and
// leave its own data-fetching + rendering behavior to ModuleShowcase.test.tsx.
vi.mock("@/components/welcome/ModuleShowcase", () => ({
  ModuleShowcase: () => <section id="modules">Modules stub</section>,
}));

import WelcomePage from "./page";

describe("WelcomePage", () => {
  it("has no Kronos or Wednesday text anywhere on the page", () => {
    const { container } = render(<WelcomePage />);
    expect(container.textContent).not.toMatch(/Kronos/);
    expect(container.textContent).not.toMatch(/Wednesday/);
  });

  it("shows the generic closing CTA copy", () => {
    render(<WelcomePage />);
    expect(
      screen.getByText(
        "Set up scoring, seating, and slide decks the same way real BNI chapters run their meetings.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the generic footer copyright line", () => {
    render(<WelcomePage />);
    expect(
      screen.getByText(`© ${new Date().getFullYear()} BNI Chapter Management.`),
    ).toBeInTheDocument();
  });

  it("footer 'Product' column links to #faq labeled FAQ'S, not #modules labeled Modules", () => {
    render(<WelcomePage />);
    // Task 7 already added a header nav link labeled "FAQ'S" (href="#faq"),
    // so this page legitimately renders two such links (header nav + footer).
    const faqLinks = screen.getAllByRole("link", { name: "FAQ'S" });
    expect(faqLinks.length).toBeGreaterThan(0);
    for (const link of faqLinks) {
      expect(link).toHaveAttribute("href", "#faq");
    }
    expect(screen.queryByRole("link", { name: "Modules" })).not.toBeInTheDocument();
  });
});

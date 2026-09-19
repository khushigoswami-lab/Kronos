import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PublicHeader } from "../PublicHeader";
import { PublicFooter } from "../PublicFooter";

// Mock next-themes for ThemeToggle inside PublicHeader
vi.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "light",
    resolvedTheme: "light",
    setTheme: vi.fn(),
  }),
}));

describe("PublicHeader", () => {
  it("renders chapter name, traffic lights subtitle, and branding images", () => {
    render(<PublicHeader chapterName="BNI Titans" token="titans-token" slug="titans" />);

    expect(screen.getByText("BNI Titans")).toBeInTheDocument();
    expect(screen.getByText("Traffic Lights Scoreboard")).toBeInTheDocument();

    const chapterLogo = screen.getByAltText("BNI Titans Logo");
    expect(chapterLogo).toBeInTheDocument();
    expect(chapterLogo).toHaveAttribute("src", "/images/chapter-logo.png");

    const technoDocLogo = screen.getByAltText("TechnoDoc Solutions");
    expect(technoDocLogo).toBeInTheDocument();
    expect(technoDocLogo).toHaveAttribute("src", "/images/TechnoDoc-Logo.png");
    expect(screen.getByText("Powered by")).toBeInTheDocument();
  });

  it("links to the chapter scoreboard", () => {
    render(<PublicHeader chapterName="BNI Titans" token="titans-token" slug="titans" />);

    const link = screen.getByTitle("Back to BNI Titans Scoreboard");
    expect(link).toHaveAttribute("href", "/public/titans");
  });
});

describe("PublicFooter", () => {
  it("renders 'own your chapter' CTA and TechnoDoc branding", () => {
    render(<PublicFooter />);

    expect(
      screen.getByText("Want this automated scoreboard for your own chapter?"),
    ).toBeInTheDocument();

    const ctaLink = screen.getByRole("link", { name: /Set up your chapter/i });
    expect(ctaLink).toHaveAttribute("href", "/signup");

    expect(screen.getByText(/Powered by TechnoDoc Solutions/i)).toBeInTheDocument();

    const technoDocLogo = screen.getByAltText("TechnoDoc Solutions");
    expect(technoDocLogo).toBeInTheDocument();
    expect(technoDocLogo).toHaveAttribute("src", "/images/TechnoDoc-Logo.png");
  });
});

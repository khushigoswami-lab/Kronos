import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PublicHeader } from "../PublicHeader";
import { PublicFooter } from "../PublicFooter";
import { ChapterPublicLogo } from "../ChapterPublicLogo";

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
    render(
      <PublicHeader
        chapterName="BNI Titans"
        token="titans-token"
        slug="titans"
        chapterLogoUrl="/uploads/layouts/ch-1/titans.png"
      />,
    );

    expect(screen.getByText("Titans")).toBeInTheDocument();
    expect(screen.getByText("Traffic Lights Scoreboard")).toBeInTheDocument();

    const chapterLogo = screen.getByAltText("Titans logo");
    expect(chapterLogo).toHaveAttribute("src", "/uploads/layouts/ch-1/titans.png");

    const technoDocLogo = screen.getByAltText("TechnoDoc Solutions");
    expect(technoDocLogo).toBeInTheDocument();
    expect(technoDocLogo).toHaveAttribute("src", "/images/TechnoDoc-Logo.png");
    expect(screen.getByText("Powered by")).toBeInTheDocument();
  });

  it("uses Kronos LT19 logo only when provided for reference chapter", () => {
    render(
      <PublicHeader
        chapterName="BNI Kronos"
        token="kronos"
        slug="kronos"
        chapterLogoUrl="/images/chapter-logo.png"
      />,
    );

    expect(screen.getByAltText("Kronos logo")).toHaveAttribute(
      "src",
      "/images/chapter-logo.png",
    );
  });

  it("links to the chapter scoreboard", () => {
    render(<PublicHeader chapterName="BNI Titans" token="titans-token" slug="titans" />);

    const link = screen.getByTitle("Back to Titans Scoreboard");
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

describe("ChapterPublicLogo", () => {
  it("renders the supplied LT20 profile mark without replacing the chapter label", () => {
    render(
      <ChapterPublicLogo
        chapterName="BNI Kronos"
        logoUrl="/images/kronos-lt20.jpeg"
      />,
    );

    expect(screen.getByAltText("Kronos logo")).toHaveAttribute(
      "src",
      "/images/kronos-lt20.jpeg",
    );
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeckWarnings } from "../DeckWarnings";

describe("DeckWarnings", () => {
  it("names each omitted slide and reason without counting a champion advisory as an omission", () => {
    render(<DeckWarnings warnings={[
      { code: "SLIDE_OMITTED", slideKey: "broken", label: "Test Broken Slide", reason: "Its layout is missing." },
      { code: "ATTACHMENT_MISSING", slideKey: "linked", label: "Test Linked Deck", reason: "Its linked PowerPoint file is missing." },
      { code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "champions", configuredCap: 1, requiredPages: 3 },
    ]} />);
    expect(screen.getByText(/2 slides were left out/i)).toBeInTheDocument();
    expect(screen.getByText("Test Broken Slide")).toBeInTheDocument();
    expect(screen.getByText("Test Linked Deck")).toBeInTheDocument();
    expect(screen.getByText(/Its layout is missing\./)).toBeInTheDocument();
    expect(screen.getByText(/Champion recognition will include all 3 required pages/)).toBeInTheDocument();
  });
  it("an advisory-only deck never claims a slide was left out", () => {
    render(<DeckWarnings warnings={[{ code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "champions", configuredCap: 1, requiredPages: 2 }]} />);
    expect(screen.queryByText(/left out/i)).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/include all 2/);
  });
  it("unknown warnings remain readable without exposing paths or tracebacks", () => {
    render(<DeckWarnings warnings={[
      { code: "FUTURE_WARNING", label: "Test Future Slide", slideKey: "future" },
      { code: "SLIDE_OMITTED", label: "Test Slide", slideKey: "test", reason: "Traceback /app/uploads/private-member.jpg" },
    ]} />);
    expect(screen.getByText("Test Future Slide")).toBeInTheDocument();
    expect(screen.getByRole("alert")).not.toHaveTextContent(/Traceback|\/app\/|private-member/);
  });
  it("renders nothing without warnings", () => {
    const { container } = render(<DeckWarnings warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("names the skipped slide and the report cutoff date", () => {
    render(<DeckWarnings warnings={[
      { code: "SLIDE_SKIPPED_MISSING_MEDIA", slideKey: "weekly_pres", label: "Weekly Presentation", reason: "Its required media is missing.", cutoffDate: "2026-08-26" },
    ]} />);
    expect(screen.getByText("Weekly Presentation")).toBeInTheDocument();
    expect(screen.getByText(/Its required media is missing\./)).toBeInTheDocument();
    expect(screen.getByText(/Report cutoff: 2026-08-26/)).toBeInTheDocument();
  });
  it("displays report cutoff date passed as prop when not on individual warning", () => {
    render(<DeckWarnings cutoffDate="Wed 26 Aug 2026" warnings={[
      { code: "SLIDE_OMITTED", slideKey: "slide_1", label: "Custom Slide", reason: "The slide could not be included." },
    ]} />);
    expect(screen.getByText("Custom Slide")).toBeInTheDocument();
    expect(screen.getByText(/Report cutoff: Wed 26 Aug 2026/)).toBeInTheDocument();
  });
});

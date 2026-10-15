import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeckWarnings } from "../DeckWarnings";
import { parsePptJobStatus } from "@/lib/ppt/jobs/types";

describe("DeckWarnings", () => {
  it.each([
    "The membership tenure could not be shown because its area is occupied.",
    "The existing membership tenure does not match the current member tenure.",
  ])("retains the member, reason and actual cutoff for tenure advisories: %s", (reason) => {
    render(<DeckWarnings cutoffDate="2026-08-26" warnings={[
      { code: "MEMBERSHIP_TENURE_BLOCKED", slideKey: "member", label: "Fictional Member", reason,
        cutoffDate: "2026-08-25T16:00:00.000Z" },
    ]} />);
    expect(screen.getByText("Fictional Member")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(reason);
    expect(screen.getByText("Report cutoff: 2026-08-25T16:00:00.000Z")).toBeInTheDocument();
    expect(screen.getByRole("alert")).not.toHaveTextContent(/Left Out|Report cutoff: 2026-08-26/);
  });
  it("counts only omissions alongside retained tenure and presentation pages", () => {
    render(<DeckWarnings cutoffDate="2026-08-25T16:00:00.000Z" warnings={[
      { code: "SLIDE_OMITTED", slideKey: "broken", label: "Broken Slide", reason: "Its layout is missing." },
      { code: "ATTACHMENT_MISSING", slideKey: "linked", label: "Linked Deck", reason: "No presentation uploaded." },
      { code: "MEMBERSHIP_TENURE_BLOCKED", slideKey: "member", label: "Fictional Member",
        reason: "The existing membership tenure does not match the current member tenure." },
    ]} />);
    expect(screen.getByText("1 Slide Was Left Out")).toBeInTheDocument();
    expect(screen.getAllByText("Report cutoff: 2026-08-25T16:00:00.000Z")).toHaveLength(3);
    expect(screen.getByRole("alert")).toHaveTextContent("No presentation uploaded.");
    expect(screen.getByRole("alert")).toHaveTextContent("The existing membership tenure does not match the current member tenure.");
  });
  it("renders parsed public omissions with their own cutoff taking precedence over the prop", () => {
    const status = parsePptJobStatus({
      jobId: "11111111-1111-4111-8111-111111111111", chapterId: "fixture", status: "READY", phase: "ready", queuePosition: null,
      slidesCount: 1, slideKeys: ["neighbor"], filename: "deck.zip", artifactSize: 12, etag: "etag",
      createdAt: "2026-08-26T00:00:00Z", startedAt: null, completedAt: "2026-08-26T00:00:01Z", expiresAt: "2026-08-27T00:00:01Z", error: null,
      warnings: [
        { code: "SLIDE_SKIPPED_MISSING_MEDIA", slideKey: "test_image", label: "Test Image", reason: "Its required media is missing.", cutoffDate: "2026-08-25T16:00:00.000Z" },
        { code: "ATTACHMENT_MISSING", slideKey: "copied", label: "Copied Deck", reason: "Its linked PowerPoint file is missing.", cutoffDate: "2026-08-25T16:00:00.000Z" },
      ],
    });
    render(<DeckWarnings warnings={status.warnings} cutoffDate="2026-08-26" />);
    expect(screen.getByText("Test Image")).toBeInTheDocument();
    expect(screen.getByText("Copied Deck")).toBeInTheDocument();
    expect(screen.getAllByText("Report cutoff: 2026-08-25T16:00:00.000Z")).toHaveLength(2);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Report cutoff: 2026-08-26");
  });
  it.each(["/app/uploads/private-member.jpg", "C:\\private\\member.jpg", "\\\\server\\private\\member.jpg", "Traceback private-member", "2026-08-25T16:00:00Z /private/member.jpg"])("redacts private cutoff text at both UI inputs (%s)", (cutoffDate) => {
    render(<DeckWarnings cutoffDate={cutoffDate} warnings={[
      { code: "SLIDE_SKIPPED_MISSING_MEDIA", slideKey: "image", label: "Test Image", reason: "Its required media is missing.", cutoffDate },
      { code: "ATTACHMENT_MISSING", slideKey: "linked", label: "Test Linked Deck", reason: "Its linked PowerPoint file is missing." },
    ]} />);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/Report cutoff|private|Traceback|uploads|server/);
    expect(screen.getByText("Test Image")).toBeInTheDocument();
    expect(screen.getByText("Test Linked Deck")).toBeInTheDocument();
  });
  it("names each omitted slide and reason without counting a champion advisory as an omission", () => {
    render(<DeckWarnings warnings={[
      { code: "SLIDE_OMITTED", slideKey: "broken", label: "Test Broken Slide", reason: "Its layout is missing." },
      { code: "ATTACHMENT_MISSING", slideKey: "linked", label: "Test Linked Deck", reason: "Its linked PowerPoint file is missing." },
      { code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "champions", configuredCap: 1, requiredPages: 3 },
    ]} />);
    expect(screen.getByText(/1 slide was left out/i)).toBeInTheDocument();
    expect(screen.getByText("Test Broken Slide")).toBeInTheDocument();
    expect(screen.getByText("Test Linked Deck")).toBeInTheDocument();
    expect(screen.getByText(/Its layout is missing\./)).toBeInTheDocument();
    expect(screen.getByText(/Its linked PowerPoint file is missing\./)).toBeInTheDocument();
    expect(screen.getByText(/Champion recognition will include all 3 required pages/)).toBeInTheDocument();
  });
  it("an advisory-only deck never claims a slide was left out", () => {
    render(<DeckWarnings warnings={[{ code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "champions", configuredCap: 1, requiredPages: 2 }]} />);
    expect(screen.queryByText(/left out/i)).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/include all 2/);
  });
  it("a retained empty presentation shows its label and reason without claiming omission", () => {
    render(<DeckWarnings warnings={[{ code: "ATTACHMENT_MISSING", slideKey: "empty", label: "Education (Power Slot)", reason: "No presentation uploaded." }]} />);
    expect(screen.queryByText(/left out/i)).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Education (Power Slot): No presentation uploaded.");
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

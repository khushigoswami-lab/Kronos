import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TrafficLightsPage from "./page";

const fixture = vi.hoisted(() => ({ chapter: {
  id: "k62-chapter", name: "Synthetic chapter", slug: "qa-test", meetingDay: "THURSDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "18:00",
}, fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: fixture.chapter.id, selectedChapter: fixture.chapter }) }));
vi.mock("@/hooks/useDataRange", () => ({ useDataRange: () => ({ data: undefined }) }));
vi.mock("@/hooks/useTrafficLights", () => ({ useTrafficLights: () => ({ data: undefined, isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("@/hooks/usePeriodTransition", () => ({ usePeriodTransition: () => ({ previousPeriod: null, shouldShow: false, dismiss: vi.fn() }) }));
vi.mock("@/components/bni-automation", () => ({ AutofetchBadge: () => null }));
vi.mock("@/components/dashboard/TrafficLightsTable", () => ({ TrafficLightsTable: () => null }));
vi.mock("@/components/dashboard/SummaryCards", () => ({ SummaryCards: () => null }));
vi.mock("@/components/dashboard/TrafficLightsHeaderStats", () => ({ TrafficLightsHeaderStats: () => null }));

describe("K62 Traffic Lights share with the restricted LT chapter record", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fixture.fetch);
    fixture.fetch.mockImplementation(async (url: string) => url.endsWith("/public-scoreboard-share")
      ? Response.json({ data: { chapterName: "Synthetic chapter", publicPath: "/public/qa-test", publicPin: "4821" } })
      : Response.json({ error: "Forbidden" }, { status: 403 }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("loads the narrow share endpoint and includes its PIN without chapter.settings", async () => {
    render(<TrafficLightsPage />);
    await waitFor(() => expect(fixture.fetch).toHaveBeenCalledWith("/api/chapters/k62-chapter/public-scoreboard-share"));
    fireEvent.click(screen.getByRole("button", { name: /Share/ }));
    const preview = await screen.findByLabelText<HTMLTextAreaElement>("Message preview");
    await waitFor(() => expect(preview.value).toContain("PIN to view: 4821"));
    expect(preview.value).toContain(`${window.location.origin}/public/qa-test`);
    expect(fixture.fetch.mock.calls.every(([url]) => url.endsWith("/public-scoreboard-share"))).toBe(true);
  });

  it("omits the PIN line when the narrow endpoint returns no configured PIN", async () => {
    fixture.fetch.mockImplementation(async () => Response.json({ data: { chapterName: "Synthetic chapter", publicPath: "/public/qa-test", publicPin: null } }));
    render(<TrafficLightsPage />);
    await waitFor(() => expect(fixture.fetch).toHaveBeenCalledWith("/api/chapters/k62-chapter/public-scoreboard-share"));
    fireEvent.click(screen.getByRole("button", { name: /Share/ }));
    const preview = await screen.findByLabelText<HTMLTextAreaElement>("Message preview");
    await waitFor(() => expect(preview.value).toContain("/public/qa-test"));
    expect(preview.value).not.toContain("PIN to view");
  });
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import SeatingPage from "@/app/(dashboard)/[chapterSlug]/seating/page";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { role: "SUPER_ADMIN", designations: [] } } }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter", isLoading: false }) }));
afterEach(() => vi.unstubAllGlobals());

function mount(differs = true, dropped = true, noOrder = false) {
  const member = { id: "test-active", firstName: "Test", lastName: "Active", status: "ACTIVE" };
  const draft = { id: "draft", chapterId: "chapter", status: "DRAFT", monthLabel: "Test October", publishedAt: null, updatedAt: "2026-10-02T10:00:00.000Z", assignments: [{ seatNumber: 4, assignmentType: "FREE", member, role: null, isVisitorAnchor: false }] };
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.endsWith("/seating")) return Response.json({ draft: noOrder ? null : draft, published: noOrder ? null : { ...draft, id: "published", status: "PUBLISHED" }, deckImpact: { source: noOrder ? "ACTIVE_MEMBERS" : "PUBLISHED", orderId: noOrder ? null : "published", droppedSeats: dropped ? [{ seatNumber: 15, memberId: "test-inactive" }] : [], unseatedActiveMemberIds: dropped || noOrder ? ["test-active"] : [], draftDiffersFromPublished: differs } });
    if (url.includes("layout-defaults")) return Response.json({ data: { ltSeats: 3, innerPerSide: 2, middlePerSide: 0, outerPerSide: 1 } });
    if (url.includes("/members?")) return Response.json({ data: [member], pagination: { totalPages: 1 } });
    return Response.json({ data: [] });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><SeatingPage /></QueryClientProvider>);
}

describe("06B page warnings", () => {
  it("also warns about unseated ACTIVE members before the first seating draft exists", async () => {
    mount(false, false, true);
    expect(await screen.findByText(/1 ACTIVE member.*unseated/i)).toBeVisible();
  });
  it("shows server-computed dropped-seat and unseated-active warnings", async () => {
    mount();
    expect(await screen.findByText(/1 seated member.*dropped from the deck/i)).toBeVisible();
    expect(screen.getByText(/1 ACTIVE member.*unseated/i)).toBeVisible();
    expect(screen.getByText(/PUBLISHED.*seat.*15/i)).toBeVisible();
  });
  it("shows the published/draft warning only in draft view", async () => {
    mount();
    expect(await screen.findByText(/deck uses PUBLISHED, you are looking at DRAFT/i)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "View published" }));
    expect(screen.queryByText(/deck uses PUBLISHED, you are looking at DRAFT/i)).not.toBeInTheDocument();
    expect(screen.getByText(/1 seated member.*dropped from the deck/i)).toBeVisible();
  });
  it("does not warn when published and draft assignments match and there are no omissions", async () => {
    mount(false, false);
    await screen.findByRole("button", { name: "Seat 004: Test Active" });
    expect(screen.queryByText(/dropped from the deck|ACTIVE member.*unseated|deck uses PUBLISHED/i)).not.toBeInTheDocument();
  });
});

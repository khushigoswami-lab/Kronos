import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionContext } from "next-auth/react";
import MembersPage from "../page";

const { context, session } = vi.hoisted(() => ({
  context: { selectedChapterId: "chapter-a", isSuperAdmin: false },
  session: { data: { expires: "2099-01-01T00:00:00Z", user: {
    id: "local-admin", role: "CHAPTER_ADMIN" as const, chapterId: "chapter-a", chapterSlug: "test",
    firstName: "Test", lastName: "Admin", planKeys: [] as string[], renewalLockoutAt: null, permissionRevision: "fixture",
  } }, status: "authenticated" as const, update: vi.fn().mockResolvedValue(null) },
}));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => context }));
vi.mock("@/components/members/MemberConnectionsDialog", () => ({ MemberConnectionsDialog: () => null }));

// Actual GET response contract after both first-create and repeat-reuse imports.
const hintResponse = { review: [], spellingHints: [
  { name: "John Patell", memberId: "created-report-identity", candidates: ["John Patel"] },
] };
let response = hintResponse as { review: { name: string; candidates: string[] }[]; spellingHints: typeof hintResponse.spellingHints };
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = () => <QueryClientProvider client={client}><SessionContext.Provider value={session}><MembersPage /></SessionContext.Provider></QueryClientProvider>;
  const view = render(page());
  return { client, rerender: () => view.rerender(page()) };
}
describe("BNI review and informational spelling hints", () => {
  beforeEach(() => {
    context.selectedChapterId = "chapter-a";
    session.data.user.chapterId = "chapter-a";
    response = structuredClone(hintResponse);
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (options?.method && options.method !== "GET") throw new Error("Hints must not send mutations");
      if (String(url).endsWith("?bniReview=1")) return Response.json(response);
      return Response.json({ data: [{ id: "waiting", firstName: "John", lastName: "Patel", status: "ACTIVE",
        email: "john@example.test", joinDate: "2026-10-01" }], pagination: { page: 1, limit: 25, total: 1, totalPages: 1 } });
    }));
  });
  it("renders first-fetch and repeat-fetch hint-only responses without unresolved warnings or actions", async () => {
    const { client } = mount();
    for (let fetchNumber = 0; fetchNumber < 2; fetchNumber++) {
      if (fetchNumber) await act(async () => { await client.invalidateQueries({ queryKey: ["member-bni-review"] }); });
      const hints = await screen.findByRole("region", { name: "BNI spelling hints" });
      expect(within(hints).getByText("John Patell")).toBeInTheDocument();
      expect(hints).toHaveTextContent("John Patel");
      expect(hints).toHaveTextContent(/informational/i);
      expect(within(hints).queryByRole("button")).not.toBeInTheDocument();
      expect(within(hints).queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "BNI names needing review" })).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Add Member/ })).toBeEnabled();
    }
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("?bniReview=1"))).toHaveLength(2);
  });
  it("renders hints separately from unresolved names", async () => {
    response.review = [{ name: "Ambiguous Name", candidates: ["Stored Name"] }];
    mount();
    const unresolved = await screen.findByRole("region", { name: "BNI names needing review" });
    const hints = await screen.findByRole("region", { name: "BNI spelling hints" });
    expect(unresolved).toHaveTextContent("Ambiguous Name");
    expect(unresolved).not.toHaveTextContent("John Patell");
    expect(hints).not.toHaveTextContent("Ambiguous Name");
  });
  it("drops previous chapter hints when the selected chapter changes", async () => {
    const { rerender } = mount();
    await screen.findByRole("region", { name: "BNI spelling hints" });
    context.selectedChapterId = "chapter-b";
    session.data.user.chapterId = "chapter-b";
    response = { review: [], spellingHints: [] };
    rerender();
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/chapters/chapter-b/members?bniReview=1"));
    expect(screen.queryByText("John Patell")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "BNI spelling hints" })).not.toBeInTheDocument();
  });
  it("does not fetch or show admin hints for a different chapter's admin", async () => {
    session.data.user.chapterId = "chapter-b";
    mount();
    await screen.findByText("John Patel");
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("?bniReview=1"))).toBe(false);
    expect(screen.queryByText("John Patell")).not.toBeInTheDocument();
  });
});

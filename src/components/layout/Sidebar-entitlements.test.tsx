import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
const state = vi.hoisted(() => ({ user: {} as any, chapter: {} as any, response: {} as any }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: state.user } }) }));
vi.mock("next/navigation", () => ({ usePathname: () => `/${state.chapter.slug}/members`, useParams: () => ({ chapterSlug: state.chapter.slug }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapter: state.chapter, selectedChapterId: state.chapter.id }) }));
vi.mock("./ChapterSelector", () => ({ ChapterSelector: () => null }));
vi.mock("./ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("./UserMenu", () => ({ UserMenu: () => null }));
import { Sidebar } from "./Sidebar";
beforeEach(() => {
  state.user = { role: "CHAPTER_ADMIN", chapterId: "chapter-a", chapterSlug: "chapter-a", planKeys: ["ppt"], allowedPages: [], designations: [] };
  state.chapter = { id: "chapter-a", slug: "chapter-a", isReferenceChapter: false };
  state.response = { planKeys: [], modules: [] };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: state.response }) })));
});
describe("live module sidebar", () => {
  it.each([[], ["/showrunner", "/slide-manager"], ["/showrunner", "/settings"]])("hides Settings for a Showrunner-only member with pages %j", async (...allowedPages) => {
    state.user.role = "LT_MEMBER";
    state.user.designations = ["showrunner"];
    state.user.allowedPages = allowedPages;
    state.response = { planKeys: ["ppt"], modules: [] };
    render(<Sidebar />);
    expect(await screen.findByRole("link", { name: "Showrunner" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("hides Settings for a Showrunner who also holds extended-lt", async () => {
    state.user.role = "LT_MEMBER";
    state.user.designations = ["showrunner", "extended-lt"];
    state.user.allowedPages = ["/showrunner"];
    state.response = { planKeys: ["ppt"], modules: [] };
    render(<Sidebar />);
    expect(await screen.findByRole("link", { name: "Showrunner" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("shows Assignments and Profile Reviews for Showrunner even with limited allowedPages", async () => {
    state.user.role = "LT_MEMBER";
    state.user.designations = ["showrunner"];
    state.user.allowedPages = ["/showrunner"];
    state.user.planKeys = ["ppt"];
    state.response = { planKeys: ["ppt"], modules: [] };
    render(<Sidebar />);
    expect(await screen.findByRole("link", { name: "Assignments" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Profile Reviews" })).toBeInTheDocument();
  });

  it("treats a fetched empty entitlement list as authoritative rather than restoring stale JWT keys", async () => {
    render(<Sidebar />);
    await waitFor(() => expect(screen.queryByRole("link", { name: "Slide Manager" })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Billing" })).toHaveAttribute("href", "/chapter-a/billing");
  });
  it("keeps billing available to operators when a module expires or a page mapping names that module", async () => {
    state.user.pagePlanMap = { "/billing": "ppt" };
    state.user.planKeys = [];
    render(<Sidebar />);
    expect(await screen.findByRole("link", { name: "Billing" })).toBeInTheDocument();
  });
  it("does not turn a reference chapter into a role or operator permission bypass", async () => {
    state.chapter.isReferenceChapter = true;
    state.user.role = "LT_MEMBER"; state.user.allowedPages = ["/members"];
    state.response = { planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE", provenance: "REFERENCE" }] };
    render(<Sidebar />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "PPT Builder" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Billing" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Showrunner" })).not.toBeInTheDocument();
  });
  it("does not infer module grants from a familiar chapter slug", async () => {
    state.chapter.slug = "kronos"; state.user.chapterSlug = "kronos"; state.user.planKeys = [];
    render(<Sidebar />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Slide Manager" })).not.toBeInTheDocument();
  });
  it("uses the actual reference module grant when previewing a page marked Off", async () => {
    state.user.planKeys = ["ppt"]; state.user.pagePlanMap = { "/traffic-lights": "off", "/slide-manager": "off" };
    state.response = { planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE", provenance: "REFERENCE" }] };
    render(<Sidebar />);
    expect(await screen.findByRole("link", { name: "Slide Manager" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Traffic Lights" })).not.toBeInTheDocument();
  });
  it("does not carry another chapter's fetched grants into a new chapter view", async () => {
    state.response = { planKeys: ["ppt"], modules: [] };
    const view = render(<Sidebar />); await screen.findByRole("link", { name: "Slide Manager" });
    state.chapter = { id: "chapter-b", slug: "chapter-b", isReferenceChapter: false }; state.response = { planKeys: [], modules: [] };
    view.rerender(<Sidebar />);
    await waitFor(() => expect(screen.queryByRole("link", { name: "Slide Manager" })).not.toBeInTheDocument());
  });
});

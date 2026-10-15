import { act, render, screen, waitFor } from "@testing-library/react";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Role = "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER";
const h = vi.hoisted(() => ({
  session: { user: {
    id: "s55-admin", role: "SUPER_ADMIN" as Role,
    chapterId: "retired-id" as string | null, chapterSlug: "test-kronos" as string | null,
    planKeys: ["traffic-lights", "ppt"], allowedPages: [] as string[],
    pagePlanMap: {} as Record<string, string | null>,
  } },
  pathname: "/traffic-lights",
  replace: vi.fn(), update: vi.fn(),
  user: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), raw: vi.fn(),
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({
  data: h.session, status: "authenticated", update: h.update,
}) }));
vi.mock("next/navigation", () => ({
  useParams: () => {
    const parts = h.pathname.split("/");
    return parts.length > 2 ? { chapterSlug: parts[1] } : {};
  },
  usePathname: () => h.pathname,
  useRouter: () => ({ replace: h.replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth", () => ({ auth: async () => h.session }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  user: { findUnique: h.user },
  chapter: { findUnique: h.findUnique, findFirst: h.findFirst },
  $queryRaw: h.raw,
} }));
// The landing API's live chapter access boundary has its own contract suite.
// Simulate that boundary without opening a database; CA/LT only have their home.
vi.mock("@/lib/chapter-api-access", () => ({
  assertChapterRouteAccess: async (actor: { role: Role; chapterId: string | null }, chapterId: string) =>
    actor.role === "SUPER_ADMIN" || actor.chapterId === chapterId
      ? { chapter: { id: chapterId } }
      : NextResponse.json({ error: "Forbidden" }, { status: 403 }),
}));
import { authConfig } from "../auth.config";
import { ChapterProvider, useChapterContext } from "@/contexts/ChapterContext";
import TrafficLightsPage from "@/app/traffic-lights/page";
import { GET } from "@/app/api/chapters/resolve-landing/route";

function chapter(id: string, slug: string, name: string, status = "ACTIVE") {
  return { id, slug, name, status, membershipFee: 0, currency: "INR", timezone: "Asia/Kolkata",
    meetingDay: "WEDNESDAY", settings: {}, createdAt: "2026-10-13", updatedAt: "2026-10-13",
    _count: { members: 0, users: 0 } };
}
const kronos = chapter("kronos-id", "kronos", "Kronos");
const zenith = chapter("zenith-id", "zenith", "Zenith");
const retired = chapter("retired-id", "test-kronos", "Test Kronos", "INACTIVE");
const retired2 = chapter("retired2-id", "kronos1", "Kronos1", "INACTIVE");
let chapters = [kronos, zenith, retired, retired2];
const origin = "http://localhost:30555";
const query = "?period=2026-10&search=A%26B&next=%2F%2Fexample.invalid";
const authorize = (path: string, user: typeof h.session.user | null = h.session.user) =>
  authConfig.callbacks!.authorized!({
    auth: user ? { user } : null,
    request: new NextRequest(new URL(path, origin)),
  } as never);

async function followMiddleware(start: string) {
  const hops = [start];
  for (let count = 0; count < 5; count++) {
    const result = await authorize(hops[hops.length - 1]);
    if (result === true) return hops;
    expect(result).toBeInstanceOf(Response);
    const location = (result as Response).headers.get("location");
    expect(location).not.toBeNull();
    const target = new URL(location!);
    expect(target.origin).toBe(origin);
    const next = target.pathname + target.search;
    expect(hops).not.toContain(next);
    hops.push(next);
  }
  throw new Error(`Middleware did not reach a page: ${hops.join(" -> ")}`);
}
function enter(path: string) {
  const url = new URL(path, origin);
  h.pathname = url.pathname;
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}
function Selection() {
  const context = useChapterContext();
  return <output aria-label="Resolved chapter">{context.selectedChapter?.slug ?? "none"}</output>;
}

beforeEach(() => {
  vi.resetAllMocks();
  chapters = [kronos, zenith, retired, retired2];
  h.session = { user: { id: "s55-admin", role: "SUPER_ADMIN", chapterId: retired.id,
    chapterSlug: retired.slug, planKeys: ["traffic-lights", "ppt"], allowedPages: [], pagePlanMap: {} } };
  sessionStorage.clear();
  enter("/traffic-lights");
  h.user.mockImplementation(async () => ({ ...h.session.user, status: "ACTIVE", activationPending: false }));
  h.findUnique.mockImplementation(async ({ where }: { where: { id?: string; slug?: string } }) =>
    chapters.find((candidate) => where.id ? candidate.id === where.id : candidate.slug === where.slug) ?? null);
  h.findFirst.mockImplementation(async () => chapters.filter((candidate) => candidate.status === "ACTIVE")
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))[0] ?? null);
  h.raw.mockImplementation(async ({ values }: { values: unknown[] }) => [{
    id: "s55-merge-link", sourceChapterId: values[0], canonicalChapterId: kronos.id,
    evidenceManifestSha256: "a".repeat(64), identityMethod: "EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION",
    sourceMemberCount: 2, matchedMemberCount: 2, unmatchedMemberCount: 0,
    createdByUserId: "s55-fixture-owner", createdAt: new Date("2026-10-13"),
    canonicalChapterSlug: kronos.slug, canonicalChapterStatus: "ACTIVE", chainedTargetLinkId: null,
  }]);
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, origin);
    if (url.origin !== origin) throw new Error("Only local test transport is allowed");
    if (url.pathname === "/api/chapters/resolve-landing") return GET(new NextRequest(url));
    const identifier = decodeURIComponent(url.pathname.slice("/api/chapters/".length));
    const found = chapters.find((candidate) => candidate.id === identifier || candidate.slug === identifier);
    return found ? Response.json({ data: found }) : Response.json({ error: "Chapter not found" }, { status: 404 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("S5.5 actual middleware dispatch", () => {
  it.each(["/", "/dashboard"])("%s sends every Super Admin session default to validated landing", async (path) => {
    for (const slug of ["kronos", "test-kronos", null]) {
      h.session.user.chapterSlug = slug;
      const result = await authorize(path + query);
      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(307);
      expect((result as Response).headers.get("location")).toBe(origin + "/traffic-lights" + query);
    }
  });
  it.each(["kronos", "test-kronos", null])("allows bare traffic-lights resolver for session slug %s", async (slug) => {
    h.session.user.chapterSlug = slug;
    expect(await authorize("/traffic-lights" + query)).toBe(true);
  });
  it("preserves the existing bare-route behavior for other Super Admin pages", async () => {
    const result = await authorize("/slide-manager");
    expect((result as Response).headers.get("location")).toBe(origin + "/test-kronos/slide-manager");
  });
  it("applies page Off after the bare landing resolves an active chapter", async () => {
    h.session.user.chapterSlug = null;
    h.session.user.pagePlanMap = { "/traffic-lights": "off" };
    expect(await followMiddleware("/traffic-lights" + query)).toEqual(["/traffic-lights" + query]);
    enter("/traffic-lights" + query);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights" + query));
    expect(await followMiddleware("/kronos/traffic-lights" + query)).toEqual([
      "/kronos/traffic-lights" + query, "/kronos/members",
    ]);
  });
  it.each(["/traffic-lights", "/dashboard", "/admin/chapters", "/kronos/traffic-lights"])("keeps %s protected when logged out", async (path) => {
    expect(await authorize(path, null)).toBe(false);
  });
  it("keeps private APIs unauthorized while preserving auth/public callback boundaries", async () => {
    const denied = await authorize("/api/chapters/resolve-landing", null);
    expect((denied as Response).status).toBe(401);
    await expect((denied as Response).json()).resolves.toEqual({ error: "Unauthorized" });
    expect(await authorize("/login", null)).toBe(true);
    expect(await authorize("/profile/test-kronos", null)).toBe(true);
    expect(await authorize("/api/auth/session", null)).toBe(false);
  });
});

describe("S5.5 local login redirect chain through real chapter resolution", () => {
  it.each(["/", "/dashboard", "/traffic-lights"])("retired default from %s reaches first active Traffic Lights without a loop", async (start) => {
    const hops = await followMiddleware(start + query);
    expect(hops[hops.length - 1]).toBe("/traffic-lights" + query);
    enter(hops[hops.length - 1]);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights" + query));
    expect(await followMiddleware("/kronos/traffic-lights" + query)).toEqual(["/kronos/traffic-lights" + query]);
    expect(sessionStorage.getItem("selectedChapterId:s55-admin")).toBe(kronos.id);
  });
  it.each(["/", "/dashboard", "/traffic-lights"])("active default from %s stays active instead of taking alphabetical fallback", async (start) => {
    h.session.user.chapterId = zenith.id;
    h.session.user.chapterSlug = zenith.slug;
    const hops = await followMiddleware(start);
    expect(hops[hops.length - 1]).toBe("/traffic-lights");
    enter(hops[hops.length - 1]);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/zenith/traffic-lights"));
    expect(h.findFirst).not.toHaveBeenCalled();
    expect(await authorize("/zenith/traffic-lights")).toBe(true);
  });
  it.each(["kronos", "test-kronos", null])("remembered active selection wins over session slug %s", async (slug) => {
    h.session.user.chapterSlug = slug;
    sessionStorage.setItem("selectedChapterId:s55-admin", zenith.id);
    const hops = await followMiddleware("/");
    expect(hops).toEqual(["/", "/traffic-lights"]);
    enter(hops[1]);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/zenith/traffic-lights"));
    expect(await authorize("/zenith/traffic-lights")).toBe(true);
  });
  it("a missing session chapter reaches first active through the real API", async () => {
    h.session.user.chapterId = null;
    h.session.user.chapterSlug = null;
    expect(await followMiddleware("/")).toEqual(["/", "/traffic-lights"]);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights"));
  });
  it("no active chapter finishes at usable administration without a loop", async () => {
    chapters = [retired, retired2];
    sessionStorage.setItem("selectedChapterId:s55-admin", retired.id);
    expect(await followMiddleware("/")).toEqual(["/", "/traffic-lights"]);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/admin/chapters"));
    expect(await authorize("/admin/chapters")).toBe(true);
    expect(sessionStorage.getItem("selectedChapterId:s55-admin")).toBeNull();
  });
  it.each([
    ["/test-kronos/traffic-lights", "/kronos/traffic-lights"],
    ["/kronos1/members", "/kronos/members"],
  ])("direct legacy URL %s keeps its page/query/hash after provenance resolution", async (source, target) => {
    expect(await authorize(source + query)).toBe(true);
    enter(source + query + "#details");
    render(<ChapterProvider><Selection /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith(target + query + "#details"));
    expect(screen.getByLabelText("Resolved chapter")).toHaveTextContent("none");
    expect(await authorize(target + query)).toBe(true);
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"] as const)("%s root and bare routes keep their own chapter despite foreign remembered selection", async (role) => {
    h.session.user.role = role;
    h.session.user.chapterId = kronos.id;
    h.session.user.chapterSlug = kronos.slug;
    sessionStorage.setItem("selectedChapterId:s55-admin", zenith.id);
    for (const start of ["/", "/dashboard", "/traffic-lights"]) {
      expect(await followMiddleware(start)).toEqual([start, "/kronos/traffic-lights"]);
    }
    enter("/traffic-lights");
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights"));
    expect(h.findFirst).not.toHaveBeenCalled();
    expect(await authorize("/admin/chapters")).toBe(false);
  });
  it("LT login retains its allowed-page default and redirects denied Traffic Lights there", async () => {
    h.session.user.role = "LT_MEMBER";
    h.session.user.chapterId = kronos.id;
    h.session.user.chapterSlug = kronos.slug;
    h.session.user.allowedPages = ["/members"];
    expect(await followMiddleware("/")).toEqual(["/", "/kronos/members"]);
    expect(await followMiddleware("/traffic-lights")).toEqual(["/traffic-lights", "/kronos/traffic-lights", "/kronos/members"]);
  });
  it("keeps CA plan access and billing recovery boundaries on the resolved chapter", async () => {
    h.session.user.role = "CHAPTER_ADMIN";
    h.session.user.chapterId = kronos.id;
    h.session.user.chapterSlug = kronos.slug;
    h.session.user.planKeys = [];
    expect(await followMiddleware("/")).toEqual(["/", "/kronos/traffic-lights", "/kronos/members"]);
    expect(await authorize("/kronos/billing")).toBe(true);
    expect(await followMiddleware("/zenith/members")).toEqual(["/zenith/members", "/kronos/members"]);
  });
  it("a late retired default response cannot overwrite a newer direct active selection", async () => {
    let resolve!: (response: Response) => void;
    const late = new Promise<Response>((done) => { resolve = done; });
    const originalFetch = fetch;
    vi.stubGlobal("fetch", vi.fn((input: string, init?: RequestInit) =>
      input.startsWith("/api/chapters/resolve-landing?chapterId=") ? late : originalFetch(input, init)));
    expect(await followMiddleware("/")).toEqual(["/", "/traffic-lights"]);
    const view = render(<ChapterProvider><TrafficLightsPage /><Selection /></ChapterProvider>);
    enter("/zenith/traffic-lights");
    view.rerender(<ChapterProvider><Selection /></ChapterProvider>);
    await waitFor(() => expect(screen.getByLabelText("Resolved chapter")).toHaveTextContent("zenith"));
    await act(async () => resolve(Response.json({ data: kronos })));
    expect(screen.getByLabelText("Resolved chapter")).toHaveTextContent("zenith");
    expect(h.replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("selectedChapterId:s55-admin")).toBe(zenith.id);
  });
});

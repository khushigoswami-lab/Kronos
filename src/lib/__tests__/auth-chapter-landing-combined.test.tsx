import { render, screen, waitFor } from "@testing-library/react";
import { NextRequest, NextResponse } from "next/server";
import type { DefaultSession, NextAuthConfig, Session } from "next-auth";
import type { CredentialsConfig } from "next-auth/providers/credentials";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Role = "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER";
type MemberRecord = { id: string; chapterId: string; status: "ACTIVE" | "INACTIVE" };
const h = vi.hoisted(() => ({
  config: null as NextAuthConfig | null,
  actor: {
    id: "combined-actor", role: "LT_MEMBER" as Role, status: "ACTIVE",
    activationPending: false, chapterId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", memberId: null as string | null,
    firstName: "Combined", lastName: "Fixture", email: "fixture@example.invalid",
    passwordHash: "fixture-hash", allowedPages: [] as string[], updatedAt: new Date(0),
  },
  session: null as Session | null,
  pathname: "/traffic-lights", replace: vi.fn(), update: vi.fn(),
  user: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(),
  entitlements: vi.fn(), seat: vi.fn(), access: vi.fn(), grant: vi.fn(), raw: vi.fn(), routeAccess: vi.fn(),
  pageMap: {} as Record<string, string | null>, member: vi.fn(), userUpdate: vi.fn(),
  designations: vi.fn(),
  currentMember: null as MemberRecord | null,
}));

vi.mock("next-auth", () => ({ default: (config: NextAuthConfig) => {
  h.config = config;
  return { handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: async () => h.session };
} }));
vi.mock("next-auth/providers/credentials", () => ({ default: (config: unknown) => config }));
vi.mock("next-auth/react", () => ({ useSession: () => ({
  data: h.session, status: "authenticated", update: h.update,
}) }));
vi.mock("next/navigation", () => ({
  useParams: () => h.pathname.split("/").length > 2 ? { chapterSlug: h.pathname.split("/")[1] } : {},
  usePathname: () => h.pathname,
  useRouter: () => ({ replace: h.replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The route consumes the session produced by the actual Node auth callbacks.
vi.mock("@/lib/auth", () => ({ auth: async () => h.session }));
vi.mock("@/lib/auth-utils", () => ({
  requireNextAuthSecret: () => "fixture-secret", verifyPassword: async () => true,
  verifyAutoLoginToken: () => true,
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  user: { findUnique: h.user, update: h.userUpdate },
  member: { findFirst: h.member },
  chapter: { findUnique: h.findUnique, findFirst: h.findFirst, findMany: vi.fn(async () => []) },
  chapterDesignation: { findMany: h.designations },
  userChapterAccess: { findUnique: h.grant },
  $queryRaw: h.raw,
} }));
vi.mock("@/lib/chapter-access", () => ({ userCanAccessChapter: h.access }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: h.entitlements }));
vi.mock("@/lib/seat-limit", () => ({ checkChapterSeatLimit: h.seat }));
vi.mock("@/lib/page-plan-map", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/page-plan-map")>(),
  getPagePlanMap: async () => h.pageMap,
}));
// Live route authorization has independent tests using its real helpers.
vi.mock("@/lib/chapter-api-access", () => ({
  assertChapterRouteAccess: h.routeAccess,
}));

import { updateLtUserSchema } from "@/lib/validations/lt-user";
import { ChapterProvider, useChapterContext } from "@/contexts/ChapterContext";
import TrafficLightsPage from "@/app/traffic-lights/page";
import { GET } from "@/app/api/chapters/resolve-landing/route";
import { canGeneratePpt } from "@/lib/authorization/ppt-generate-access";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";

const kronos = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", slug: "kronos", name: "Kronos", status: "ACTIVE", updatedAt: new Date(0), pptSetupCompletedAt: new Date(0) };
const retired = { ...kronos, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", slug: "test-kronos", name: "Test Kronos", status: "INACTIVE" };
const orphan = { ...retired, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", slug: "retired-no-alias" };
const remembered = { ...kronos, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", slug: "remembered-active", name: "Z Remembered" };
const chapters = [kronos, retired, orphan, remembered];
const origin = "http://localhost";
function Selection() {
  const context = useChapterContext();
  return <output aria-label="Active chapter">{context.selectedChapter?.slug ?? "none"}</output>;
}
function requireAppSession(session: Session | DefaultSession): asserts session is Session {
  if (!session.user || !("id" in session.user) || !("role" in session.user) || !("chapterSlug" in session.user)) {
    throw new Error("The actual auth callback must publish an application session");
  }
}
async function login() {
  const config = h.config!;
  const provider = config.providers[0] as CredentialsConfig;
  const user = await provider.authorize({ email: h.actor.email, password: "fixture-password" }, new Request(origin));
  expect(user).not.toBeNull();
  const token = await config.callbacks!.jwt!({ token: {}, user } as never);
  expect(token).not.toBeNull();
  const session = await config.callbacks!.session!({ session: { user: {}, expires: "2099-01-01" }, token } as never);
  requireAppSession(session);
  h.session = session;
  return session;
}
async function authorize(path: string) {
  return h.config!.callbacks!.authorized!({ auth: h.session, request: new NextRequest(origin + path) } as never);
}

beforeAll(async () => { await vi.importActual("@/lib/auth"); });
beforeEach(() => {
  vi.clearAllMocks();
  h.actor = { ...h.actor, role: "LT_MEMBER", status: "ACTIVE", activationPending: false, chapterId: kronos.id, memberId: null, allowedPages: [] };
  h.pageMap = {};
  h.session = null;
  h.currentMember = null;
  h.pathname = "/traffic-lights";
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  h.user.mockImplementation(async () => ({
    ...h.actor,
    chapter: chapters.find(chapter => chapter.id === h.actor.chapterId),
    // auth.ts selects the current relation on JWT refresh; memberId alone
    // must never manufacture the pptMemberActive claim.
    member: h.currentMember?.id === h.actor.memberId ? h.currentMember : null,
  }));
  h.userUpdate.mockImplementation(async () => h.actor);
  h.designations.mockResolvedValue([]);
  h.member.mockImplementation(async ({ where }: { where: MemberRecord }) =>
    h.currentMember?.id === where.id && h.currentMember.chapterId === where.chapterId &&
      h.currentMember.status === where.status ? h.currentMember : null);
  h.findUnique.mockImplementation(async ({ where }: { where: { id?: string; slug?: string } }) =>
    chapters.find((chapter) => where.id ? where.id === chapter.id : where.slug === chapter.slug) ?? null);
  h.findFirst.mockResolvedValue(kronos);
  h.access.mockImplementation(async (_id: string, _role: string, chapterId: string) => chapterId === h.actor.chapterId);
  h.grant.mockResolvedValue(null);
  h.raw.mockResolvedValue([]);
  h.routeAccess.mockImplementation(async (actor: typeof h.actor, chapterId: string) =>
    actor.role === "SUPER_ADMIN" || actor.chapterId === chapterId
      ? { chapter: { id: chapterId } }
      : NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  h.entitlements.mockResolvedValue({ planKeys: ["ppt", "traffic-lights"], modules: [], serviceKeys: [], services: [], renewalDate: null });
  h.seat.mockResolvedValue({ seatLimitExceeded: false, seatWarningActive: false, daysRemaining: null, graceLimit: 0, activeMemberCount: 1, seatCeiling: 100 });
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, origin);
    if (url.origin !== origin) throw new Error("Only in-memory local test transport is allowed");
    if (url.pathname === "/api/chapters/resolve-landing") return GET(new NextRequest(url));
    const identifier = decodeURIComponent(url.pathname.slice("/api/chapters/".length));
    const found = chapters.find((chapter) => chapter.slug === identifier || chapter.id === identifier);
    return found ? Response.json({ data: found }) : Response.json({ error: "Chapter not found" }, { status: 404 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("combined S4.4 / S5.5 real callback and chapter dispatch", () => {
  it("keeps the resolved Super Admin route chapter for an Off fallback under a retired JWT", async () => {
    h.actor.role = "SUPER_ADMIN";
    h.actor.chapterId = orphan.id;
    h.pageMap = { "/traffic-lights": "off" };
    await login();
    expect((await authorize("/remembered-active/traffic-lights") as Response).headers.get("location"))
      .toBe(origin + "/remembered-active/members");
    expect(await authorize("/remembered-active/members")).toBe(true);
  });

  it.each([
    { name: "remembered active selection", stored: remembered.id, slug: "remembered-active", page: "members" },
    { name: "retired selection without alias", stored: orphan.id, slug: "kronos", page: "members" },
    { name: "retired JWT without stored selection", stored: null, slug: "kronos", page: "members" },
    { name: "members also Off", stored: remembered.id, slug: "remembered-active", page: "billing" },
    { name: "no active chapter", stored: orphan.id, slug: null, page: null },
  ])("resolves the Super Admin chapter before an Off landing fallback: $name", async ({ stored, slug, page }) => {
    h.actor.role = "SUPER_ADMIN";
    h.actor.chapterId = orphan.id;
    h.pageMap = { "/traffic-lights": "off", ...(page === "billing" ? { "/members": "off", "/billing": "off" } : {}) };
    if (stored) sessionStorage.setItem("selectedChapterId:combined-actor", stored);
    if (!slug) h.findFirst.mockResolvedValue(null);
    const session = await login();
    expect(session.user.chapterSlug).toBe("retired-no-alias");
    expect((await authorize("/") as Response).headers.get("location")).toBe(origin + "/traffic-lights");
    // This exact middleware intercept must admit the real chapter dispatcher.
    expect(await authorize("/traffic-lights")).toBe(true);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    const target = slug ? `/${slug}/traffic-lights` : "/admin/chapters";
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith(target));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    if (slug) {
      const fallback = await authorize(target) as Response;
      expect(fallback.headers.get("location")).toBe(`${origin}/${slug}/${page}`);
      // Follow the fallback under the SAME stale JWT: it must terminate.
      expect(await authorize(`/${slug}/${page}`)).toBe(true);
    } else {
      expect(await authorize(target)).toBe(true);
    }
    expect(h.raw).not.toHaveBeenCalled();
  });

  it.each(["showrunner", " /showrunner/ "])("keeps unchanged legacy grant %j consistent through credentials, JWT, UI and live PPT authorization", async (grant) => {
    h.actor.memberId = "linked-active-member";
    h.currentMember = { id: h.actor.memberId, chapterId: kronos.id, status: "ACTIVE" };
    h.actor.allowedPages = [grant];
    const storedPages = h.actor.allowedPages;
    const storedSnapshot = [...storedPages];
    h.entitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE", provenance: "PURCHASED", currentPeriodStart: new Date(0), currentPeriodEnd: new Date("2099-01-01") }], serviceKeys: [], services: [], renewalDate: null });
    const session = await login();
    expect(session.user.allowedPages).toEqual(["/showrunner"]);
    expect(session.user.designations).toEqual([]);
    expect(session.user.pptMemberActive).toBe(true);
    expect(canGeneratePpt(session.user)).toBe(true);
    expect(await authorizeChapterAction(session, kronos.id, "ppt.generate")).toMatchObject({ ok: true });
    expect(h.actor.allowedPages).toBe(storedPages);
    expect(storedPages).toEqual(storedSnapshot);
    // Login may record its timestamp, but may never repair stored grants.
    for (const [write] of h.userUpdate.mock.calls) expect(Object.keys(write.data)).toEqual(["lastLoginAt"]);

    // Stale UI claims cannot survive live account, member, grant or module revocation.
    h.actor.status = "INACTIVE";
    expect(await authorizeChapterAction(session, kronos.id, "ppt.generate")).toMatchObject({ ok: false, response: { status: 403 } });
    h.actor.status = "ACTIVE";
    h.actor.activationPending = true;
    expect((await authorizeChapterAction(session, kronos.id, "ppt.generate")).ok).toBe(false);
    h.actor.activationPending = false;
    h.member.mockResolvedValue(null);
    expect((await authorizeChapterAction(session, kronos.id, "ppt.generate")).ok).toBe(false);
    h.member.mockResolvedValue({ id: h.actor.memberId, chapterId: kronos.id, status: "ACTIVE" });
    h.actor.allowedPages = ["members"];
    expect((await authorizeChapterAction(session, kronos.id, "ppt.generate")).ok).toBe(false);
    h.actor.allowedPages = storedPages;
    h.entitlements.mockResolvedValue({ modules: [] });
    expect((await authorizeChapterAction(session, kronos.id, "ppt.generate")).ok).toBe(false);
  });

  it.each([
    { stored: ["showrunner/decks"], normalized: ["/showrunner/decks"] },
    { stored: ["members"], normalized: ["/members"] },
    { stored: [], normalized: [] },
  ])("does not promote legacy page list $stored to a PPT root grant", async ({ stored, normalized }) => {
    h.actor.memberId = "linked-active-member";
    h.currentMember = { id: h.actor.memberId, chapterId: kronos.id, status: "ACTIVE" };
    h.actor.allowedPages = stored;
    const session = await login();
    expect(session.user.allowedPages).toEqual(normalized);
    expect(session.user.pptMemberActive).toBe(true);
    expect(canGeneratePpt(session.user)).toBe(false);
    expect(await authorizeChapterAction(session, kronos.id, "ppt.generate")).toMatchObject({ ok: false, response: { status: 403 } });
    expect(h.actor.allowedPages).toEqual(stored);
    // [] still permits ordinary chapter navigation; descendants stay narrow.
    expect(await authorize(stored.length ? "/kronos" + normalized[0] : "/kronos/members")).toBe(true);
    if (stored[0] === "showrunner/decks") expect(await authorize("/kronos/showrunner")).not.toBe(true);
  });

  it.each([["roles"], ["dashboard"], ["showrunner%2fdecks"]])("keeps invalid-only stored grants %j denied without repairing the row", async (...stored) => {
    h.actor.memberId = "linked-active-member";
    h.currentMember = { id: h.actor.memberId, chapterId: kronos.id, status: "ACTIVE" };
    h.actor.allowedPages = stored;
    const provider = h.config!.providers[0] as CredentialsConfig;
    expect(await provider.authorize({ email: h.actor.email, password: "fixture-password" }, new Request(origin))).toBeNull();
    const token = await h.config!.callbacks!.jwt!({ token: { id: h.actor.id, chapterId: kronos.id, allowedPages: ["/showrunner"] } } as never);
    const session = await h.config!.callbacks!.session!({ session: { user: {}, expires: "2099-01-01" }, token } as never);
    expect(session.user).toBeUndefined();
    expect(canGeneratePpt({ role: "LT_MEMBER", memberId: h.actor.memberId, allowedPages: stored })).toBe(false);
    expect(await authorizeChapterAction({ user: { id: h.actor.id } }, kronos.id, "ppt.generate")).toMatchObject({ ok: false, response: { status: 403 } });
    expect(h.actor.allowedPages).toEqual(stored);
    expect(h.userUpdate).not.toHaveBeenCalled();
  });

  it("retains designation-backed PPT authority with explicit empty legacy pages and revokes it live", async () => {
    h.actor.memberId = "linked-active-member";
    h.currentMember = { id: h.actor.memberId, chapterId: kronos.id, status: "ACTIVE" };
    h.actor.allowedPages = [];
    h.designations.mockResolvedValue([{ updatedAt: new Date(0), roleDefinition: { slug: "showrunner", isActive: true, updatedAt: new Date(0) } }]);
    h.entitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE", provenance: "PURCHASED", currentPeriodStart: new Date(0), currentPeriodEnd: new Date("2099-01-01") }], serviceKeys: [], services: [], renewalDate: null });
    const session = await login();
    expect(session.user.pptMemberActive).toBe(true);
    expect(canGeneratePpt(session.user)).toBe(true);
    expect((await authorizeChapterAction(session, kronos.id, "ppt.generate")).ok).toBe(true);
    h.designations.mockResolvedValue([]);
    expect((await authorizeChapterAction(session, kronos.id, "ppt.generate")).ok).toBe(false);
    expect(h.actor.allowedPages).toEqual([]);
  });

  it.each([
    { name: "missing relation", member: null },
    { name: "inactive member", member: { id: "linked-active-member", chapterId: kronos.id, status: "INACTIVE" } },
    { name: "foreign chapter member", member: { id: "linked-active-member", chapterId: remembered.id, status: "ACTIVE" } },
  ] satisfies Array<{ name: string; member: MemberRecord | null }>)(
    "revokes stale PPT eligibility on actual JWT/session refresh: $name", async ({ member }) => {
      h.actor.memberId = "linked-active-member";
      h.currentMember = { id: h.actor.memberId, chapterId: kronos.id, status: "ACTIVE" };
      h.actor.allowedPages = ["showrunner"];
      h.entitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE", provenance: "PURCHASED", currentPeriodStart: new Date(0), currentPeriodEnd: new Date("2099-01-01") }], serviceKeys: [], services: [], renewalDate: null });
      const session = await login();
      expect(session.user.pptMemberActive).toBe(true);
      expect(canGeneratePpt(session.user)).toBe(true);
      expect((await authorizeChapterAction(session, kronos.id, "ppt.generate")).ok).toBe(true);

      h.currentMember = member;
      // Even the stale, formerly valid session loses server authority before
      // refresh; client updates cannot assert eligibility back into the JWT.
      expect(await authorizeChapterAction(session, kronos.id, "ppt.generate")).toMatchObject({ ok: false, response: { status: 403 } });
      const token = await h.config!.callbacks!.jwt!({
        token: { id: h.actor.id, chapterId: kronos.id, pptMemberActive: true },
        trigger: "update", session: { pptMemberActive: true },
      } as never);
      const refreshed = await h.config!.callbacks!.session!({ session: { user: {}, expires: "2099-01-01" }, token } as never);
      requireAppSession(refreshed);
      expect(refreshed.user.pptMemberActive).toBe(false);
      expect(canGeneratePpt(refreshed.user)).toBe(false);
      expect(refreshed.user.allowedPages).toEqual(["/showrunner"]);
    },
  );

  it("keeps an unknown-only LT role save denied at both login and existing-session refresh", async () => {
    const saved = updateLtUserSchema.parse({ allowedPages: ["/roles", "/upload", "/summary"] });
    expect(saved.allowedPages).toEqual(["/dashboard"]);
    h.actor.allowedPages = saved.allowedPages!;
    const provider = h.config!.providers[0] as CredentialsConfig;
    for (const credentials of [{ password: "fixture-password" }, { autoLoginToken: "fixture-token" }]) {
      expect(await provider.authorize({ email: h.actor.email, ...credentials }, new Request(origin))).toBeNull();
    }
    const token = await h.config!.callbacks!.jwt!({ token: { id: h.actor.id, allowedPages: ["/members"], chapterId: kronos.id } } as never);
    const session = await h.config!.callbacks!.session!({ session: { user: {}, expires: "2099-01-01" }, token } as never);
    expect(session.user).toBeUndefined();
    expect(await h.config!.callbacks!.authorized!({ auth: session, request: new NextRequest(origin + "/kronos/members") } as never)).toBe(false);
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"] as const)("avoids the retired-home redirect loop for %s with a live canonical grant, then revokes it", async (role) => {
    h.actor.role = role;
    h.actor.chapterId = retired.id;
    h.actor.allowedPages = ["showrunner"];
    h.grant.mockImplementation(async ({ where }: { where: { userId_chapterId: { chapterId: string } } }) =>
      where.userId_chapterId.chapterId === kronos.id ? { id: "canonical-grant", updatedAt: new Date(0) } : null);
    h.raw.mockResolvedValue([{
      id: "merge-link", sourceChapterId: retired.id, canonicalChapterId: kronos.id,
      evidenceManifestSha256: "a".repeat(64), identityMethod: "EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION",
      sourceMemberCount: 2, matchedMemberCount: 2, unmatchedMemberCount: 0,
      createdByUserId: "owner", createdAt: new Date(0), canonicalChapterSlug: "kronos",
      canonicalChapterStatus: "ACTIVE", chainedTargetLinkId: null,
    }]);
    const realAccess = await vi.importActual<typeof import("@/lib/chapter-access")>("@/lib/chapter-access");
    h.access.mockImplementation(realAccess.userCanAccessChapter);
    const realRouteAccess = await vi.importActual<typeof import("@/lib/chapter-api-access")>("@/lib/chapter-api-access");
    h.routeAccess.mockImplementation(realRouteAccess.assertChapterRouteAccess);
    h.findFirst.mockImplementation(async ({ where }: { where: { id?: string; slug?: string } }) =>
      [kronos, retired].find((chapter) => where.id ? where.id === chapter.id : where.slug === chapter.slug) ?? null);

    const session = await login();
    // Before the fix, auth pinned test-kronos while ChapterContext replaced it
    // with kronos, so middleware would send the browser back to test-kronos.
    expect(session.user.chapterSlug).toBe("kronos");
    expect(session.user.chapterId).toBe(kronos.id);
    expect((await authorize("/dashboard") as Response).headers.get("location")).toBe(origin + (role === "LT_MEMBER" ? "/kronos/showrunner" : "/kronos/traffic-lights"));
    for (const sourceSlug of ["test-kronos", "kronos1"]) {
      const response = await GET(new NextRequest(origin + `/api/chapters/resolve-landing?slug=${sourceSlug}`));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ data: { id: kronos.id, slug: "kronos" } });
      const redirect = await authorize(`/${sourceSlug}/showrunner?period=2026-10&search=A%26B`) as Response;
      expect(redirect.headers.get("location")).toBe(origin + "/kronos/showrunner?period=2026-10&search=A%26B");
    }
    h.pathname = "/kronos/showrunner";
    expect(await authorize(h.pathname)).toBe(true);
    const view = render(<ChapterProvider><Selection /></ChapterProvider>);
    await waitFor(() => expect(screen.getByLabelText("Active chapter")).toHaveTextContent("kronos"));
    expect(h.replace).not.toHaveBeenCalled();
    if (role === "LT_MEMBER") expect((await authorize("/kronos/members") as Response).headers.get("location")).toBe(origin + "/kronos/showrunner");

    // An already-issued browser JWT can retain the retired slug until polling.
    // ChapterContext must await a verified cookie/session update before replace.
    view.unmount();
    h.session = { ...session, user: { ...session.user, chapterId: retired.id, chapterSlug: retired.slug } };
    h.pathname = "/test-kronos/showrunner";
    window.history.replaceState(null, "", h.pathname + "?period=2026-10&search=A%26B#details");
    h.update.mockImplementation(async (data: { chapterId: string }) => {
      const token = await h.config!.callbacks!.jwt!({ token: { id: h.actor.id, chapterId: retired.id }, trigger: "update", session: data } as never);
      const updated = await h.config!.callbacks!.session!({ session: { user: {}, expires: "2099-01-01" }, token } as never);
      requireAppSession(updated);
      h.session = updated;
      return updated;
    });
    render(<ChapterProvider><Selection /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/showrunner?period=2026-10&search=A%26B#details"));
    expect(h.update).toHaveBeenCalledWith({ chapterId: kronos.id });
    expect(h.session.user.chapterSlug).toBe("kronos");
    expect(await authorize("/kronos/showrunner?period=2026-10")).toBe(true);

    h.grant.mockResolvedValue(null);
    const token = await h.config!.callbacks!.jwt!({ token: { id: h.actor.id, chapterId: kronos.id, chapterSlug: "kronos" } } as never);
    const refreshed = await h.config!.callbacks!.session!({ session: { user: {}, expires: "2099-01-01" }, token } as never);
    requireAppSession(refreshed);
    h.session = refreshed;
    expect(refreshed.user.chapterId).toBe(retired.id);
    expect((await GET(new NextRequest(origin + "/api/chapters/resolve-landing?slug=test-kronos"))).status).toBe(403);
    expect(await authorize("/kronos/showrunner")).not.toBe(true);
  });
  it("takes normalized stored LT pages through login, live claims, middleware and explicit own-chapter context", async () => {
    const saved = updateLtUserSchema.parse({ allowedPages: ["dashboard", "showrunner"] });
    expect(saved.allowedPages).toEqual(["/dashboard", "/showrunner"]);
    h.actor.allowedPages = saved.allowedPages!;
    sessionStorage.setItem("selectedChapterId:combined-actor", retired.id);
    const session = await login();
    expect(session.user.allowedPages).toEqual(["/showrunner"]);
    expect(session.user.chapterSlug).toBe("kronos");
    const dispatch = await authorize("/dashboard");
    expect(dispatch).toBeInstanceOf(Response);
    expect((dispatch as Response).headers.get("location")).toBe(origin + "/kronos/showrunner");
    h.pathname = "/kronos/showrunner";
    expect(await authorize(h.pathname)).toBe(true);
    render(<ChapterProvider><Selection /></ChapterProvider>);
    await waitFor(() => expect(screen.getByLabelText("Active chapter")).toHaveTextContent("kronos"));
    expect(h.findFirst).not.toHaveBeenCalled();
    expect((await authorize("/kronos/members") as Response).headers.get("location")).toBe(origin + "/kronos/showrunner");
    expect(await authorize("/admin/chapters")).toBe(false);

    // A later refresh must use the database grant rather than the old login claims.
    h.actor.allowedPages = ["members"];
    const token = await h.config!.callbacks!.jwt!({ token: { id: h.actor.id, allowedPages: ["/showrunner"], chapterId: kronos.id } } as never);
    const refreshed = await h.config!.callbacks!.session!({ session: { user: {}, expires: "2099-01-01" }, token } as never);
    requireAppSession(refreshed);
    h.session = refreshed;
    expect((await authorize("/kronos/showrunner") as Response).headers.get("location")).toBe(origin + "/kronos/members");
  });

  it("takes a real Super Admin login with a retired default through validated landing to active Kronos", async () => {
    h.actor.role = "SUPER_ADMIN";
    h.actor.chapterId = retired.id;
    sessionStorage.setItem("selectedChapterId:combined-actor", retired.id);
    const session = await login();
    expect(session.user.chapterSlug).toBe("test-kronos");
    const dispatch = await authorize("/dashboard");
    expect((dispatch as Response).headers.get("location")).toBe(origin + "/traffic-lights");
    expect(await authorize("/traffic-lights")).toBe(true);
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights"));
    expect(sessionStorage.getItem("selectedChapterId:combined-actor")).toBe(kronos.id);
    expect(await authorize("/kronos/traffic-lights")).toBe(true);
    expect(h.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "ACTIVE" }, orderBy: [{ name: "asc" }, { id: "asc" }] }));
  });

  it("keeps a real Chapter Admin login in its own chapter despite a foreign remembered selection", async () => {
    h.actor.role = "CHAPTER_ADMIN";
    sessionStorage.setItem("selectedChapterId:combined-actor", retired.id);
    await login();
    const dispatch = await authorize("/dashboard");
    expect((dispatch as Response).headers.get("location")).toBe(origin + "/kronos/traffic-lights");
    render(<ChapterProvider><TrafficLightsPage /></ChapterProvider>);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kronos/traffic-lights"));
    expect(h.findFirst).not.toHaveBeenCalled();
    expect(await authorize("/admin/chapters")).toBe(false);
  });
});

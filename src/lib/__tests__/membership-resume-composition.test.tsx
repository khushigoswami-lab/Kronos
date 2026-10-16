import type { ReactNode } from "react";
import { StrictMode } from "react";
import type { NextAuthConfig, Session } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Capture the actual server callbacks. Mock persistence and browser I/O, never
// the provider scope, Showrunner business callback, panel, or generation hooks.
const h = vi.hoisted(() => ({
  config: null as NextAuthConfig | null,
  headerOnly: false,
  session: null as Session | null,
  userRead: vi.fn(), chapterRead: vi.fn(), chapterWrite: vi.fn(),
  userWrite: vi.fn(), designations: vi.fn(), entitlements: vi.fn(),
  success: vi.fn(), error: vi.fn(),
}));
vi.mock("next-auth", () => ({
  default: (config: NextAuthConfig) => { h.config = config; return {}; },
  CredentialsSignin: class extends Error {},
}));
vi.mock("next-auth/providers/credentials", () => ({ default: (config: unknown) => config }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: h.session, status: "authenticated" }),
  SessionProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("next-themes", () => ({ ThemeProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
vi.mock("@/contexts/ChapterContext", () => ({
  ChapterProvider: ({ children }: { children: ReactNode }) => children,
  useChapterContext: () => ({ selectedChapterId: "chapter", selectedChapter: { id: "chapter", meetingDay: "THURSDAY" } }),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  user: { findUnique: h.userRead, update: h.userWrite },
  chapterDesignation: { findMany: h.designations },
  chapter: { findUnique: h.chapterRead, update: h.chapterWrite },
} }));
vi.mock("@/lib/auth-utils", () => ({ requireNextAuthSecret: () => "synthetic-test-only" }));
vi.mock("@/lib/chapter-access", () => ({ userCanAccessChapter: async () => true }));
vi.mock("@/lib/seat-limit", () => ({ checkChapterSeatLimit: async () => ({ seatLimitExceeded: false }) }));
vi.mock("@/lib/page-plan-map", () => ({ getPagePlanMap: async () => ({}) }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: h.entitlements }));
// Unrelated Showrunner panels have their own I/O; retain the real page, query
// hooks and mutation hook so any READY PATCH crosses the production callback.
vi.mock("@/components/showrunner/MeetingOverview", () => ({ MeetingOverview: () => null }));
vi.mock("@/components/showrunner/MeetingBuildPanel", () => ({ MeetingBuildPanel: () => null }));
vi.mock("@/components/showrunner/PresidentUpdatesPanel", () => ({ PresidentUpdatesPanel: () => null }));
vi.mock("@/hooks/usePptSequences", () => ({ usePptSequences: () => ({ sequences: [] }) }));
vi.mock("@/hooks/useThemePresets", () => ({ useThemePresets: () => ({ presets: [] }) }));

import "../auth";
import { Providers } from "@/app/providers";
import { PptDownloadHeaderButton } from "@/components/ppt/PptDownloadHeaderButton";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";
import ShowrunnerPage from "@/app/(dashboard)/[chapterSlug]/showrunner/page";
import { canGeneratePpt } from "@/lib/authorization/ppt-generate-access";
import { useMeetingBuilds } from "@/hooks/useShowrunner";

const OLD_JOB = "11111111-1111-4111-8111-111111111111";
const NEW_JOB = "22222222-2222-4222-8222-222222222222";
const STAMP = new Date("2026-10-15T09:00:00.000Z");
const KEY = "ppt-generation:chapter:2026-10-15";
let token: JWT;
let user: { id: string; role: string; status: string; chapterId: string; memberId: string | null;
  member: { chapterId: string; status: string } | null; allowedPages: string[]; updatedAt: Date };
let clients: QueryClient[];
let posts: string[];
let patches: { url: string; body: unknown }[];
let polls: AbortSignal[];
let admissions: AbortSignal[];
let denyLive: boolean;
let held: ReturnType<typeof deferred> | null;
let building: boolean;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
function ready(jobId = OLD_JOB) {
  return { jobId, chapterId: "chapter", status: "READY", phase: "ready",
    queuePosition: null, slidesCount: 2, slideKeys: ["a", "b"], filename: "fixture.zip",
    artifactSize: 123, etag: "fixture", createdAt: "2026-10-15T10:00:00.000Z",
    startedAt: "2026-10-15T10:00:01.000Z", completedAt: "2026-10-15T10:00:02.000Z",
    expiresAt: "2026-10-16T10:00:02.000Z", error: null,
    statusUrl: `/api/ppt/jobs/${jobId}?chapterId=chapter`,
    downloadUrl: `/api/ppt/jobs/${jobId}/download?chapterId=chapter` };
}
function retain() {
  const { jobId, chapterId, statusUrl, downloadUrl } = ready();
  const value = JSON.stringify({ jobId, chapterId, statusUrl, downloadUrl, meetingDate: "2026-10-15" });
  localStorage.setItem(KEY, value);
  return value;
}
async function refresh() {
  token = await h.config!.callbacks!.jwt!({ token, trigger: "update",
    // Attempts to supply client eligibility/revision must remain irrelevant.
    session: { pptMemberActive: true, permissionRevision: "client-injection" } } as never) as JWT;
  h.session = await h.config!.callbacks!.session!({ session: { user: {} }, token } as never) as Session;
}
function ObserveCache() {
  const client = useQueryClient();
  if (!clients.includes(client)) clients.push(client);
  const builds = useMeetingBuilds("chapter");
  return <><output data-testid="build-state">{builds.data?.data[0]?.status}</output>{h.headerOnly ? <PptDownloadHeaderButton /> : <ShowrunnerPage />}</>;
}
const tree = () => <StrictMode><Providers><ObserveCache /></Providers></StrictMode>;

beforeEach(async () => {
  h.headerOnly = false;
  vi.clearAllMocks(); localStorage.clear(); clients = []; posts = []; patches = []; polls = []; admissions = [];
  held = null; denyLive = false; building = true;
  user = { id: "lt", role: "LT_MEMBER", status: "ACTIVE", chapterId: "chapter",
    memberId: "member-a", member: { chapterId: "chapter", status: "ACTIVE" },
    allowedPages: ["showrunner"], updatedAt: STAMP };
  h.userRead.mockImplementation(async () => ({ ...user }));
  h.chapterRead.mockResolvedValue({ id: "chapter", slug: "fixture", status: "ACTIVE", updatedAt: STAMP, pptSetupCompletedAt: STAMP });
  h.designations.mockResolvedValue([]);
  h.entitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE", provenance: "ADMIN_GRANT",
    currentPeriodStart: STAMP, currentPeriodEnd: new Date("2026-11-15T00:00:00Z") }],
    serviceKeys: [], services: [], renewalDate: null });
  token = { id: "lt", chapterId: "chapter" } as JWT;
  await refresh();
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/bni-fetch/status")) return Response.json({});
    if (url.endsWith("/showrunner/summary")) return Response.json({ data: {}, canManage: true, isPresident: false });
    if (url.endsWith("/meeting-builds")) return Response.json({ data: [{ id: "new-11am-build", meetingDate: "2026-10-15",
      status: building ? "BUILDING" : "READY", startedBy: "lt", startedAt: "2026-10-15T11:00:00.000Z",
      readyBy: null, readyAt: null, reviewedBy: null, reviewedAt: null,
      createdAt: "2026-10-15T11:00:00.000Z", updatedAt: "2026-10-15T11:00:00.000Z" }], canManage: true, isPresident: false });
    if (url.includes("/meeting-builds/") && init?.method === "PATCH") {
      patches.push({ url, body: JSON.parse(String(init.body)) }); building = false;
      return Response.json({ data: { id: "new-11am-build", status: "READY" } });
    }
    if (url === "/api/ppt/auto-generate") {
      posts.push(String(init?.body));
      admissions.push(init!.signal as AbortSignal);
      const gate = held;
      if (gate) await gate.promise;
      // Deliberately return late even if aborted; the actual hook must reject it.
      return Response.json({ ...ready(NEW_JOB), deduplicated: false }, { status: 202 });
    }
    if (url.startsWith("/api/ppt/jobs/")) {
      polls.push(init!.signal as AbortSignal);
      if (denyLive && !canGeneratePpt(h.session!.user)) return Response.json({}, { status: 403 });
      const gate = held;
      if (gate) await gate.promise;
      return Response.json(ready());
    }
    throw new Error(`Unexpected offline request: ${url}`);
  });
});
afterEach(() => {
  cleanup();
  held?.resolve(); clients.forEach(client => client.clear());
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe("R1 actual JWT/session -> Providers -> Showrunner -> panel -> both generation hooks", () => {
  it.each(["resume", "submit"] as const)("aborts %s on live ACTIVE -> INACTIVE without designation or timestamp changes", async mode => {
    const pointer = mode === "resume" ? retain() : null;
    held = deferred(); denyLive = true;
    expect(h.session!.user.designations).toEqual([]);
    expect(h.session!.user.allowedPages).toEqual(["/showrunner"]);
    expect(canGeneratePpt(h.session!.user)).toBe(true);
    const view = render(tree());
    // The locked date is rendered as text; await query settlement via its label.
    await waitFor(() => expect(screen.getByTestId("deck-meeting-date-line")).toHaveTextContent("Thu 15 Oct 2026"));
    if (mode === "submit") fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
    await waitFor(() => expect(mode === "resume" ? polls.filter(s => !s.aborted).length : posts.length).toBe(1));
    const pendingSignal = mode === "resume" ? polls.find(s => !s.aborted)! : admissions[0];
    const oldClient = clients.at(-1)!;
    oldClient.setQueryData(["private-cache"], { marker: "old-actor" });
    const revision = h.session!.user.permissionRevision;
    user = { ...user, member: { chapterId: "chapter", status: "INACTIVE" } };
    await act(async () => { await refresh(); view.rerender(tree()); });
    expect(canGeneratePpt(h.session!.user)).toBe(false);
    expect(user.updatedAt).toBe(STAMP);
    expect(h.session!.user.permissionRevision).not.toBe(revision);
    expect(clients.at(-1)).not.toBe(oldClient);
    expect(oldClient.getQueryData(["private-cache"])).toBeUndefined();
    expect(clients.at(-1)!.getQueryData(["private-cache"])).toBeUndefined();
    expect(pendingSignal.aborted).toBe(true);
    await act(async () => { held!.resolve(); held = null; });
    if (mode === "resume") await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/access/i));
    expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).not.toBeInTheDocument();
    expect(patches).toEqual([]);
    expect(h.success).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBe(pointer);
    expect(h.chapterWrite).not.toHaveBeenCalled(); expect(h.userWrite).not.toHaveBeenCalled();
  });

  it("reactivates from live membership and replaces the denied cache without submitting or advancing a build", async () => {
    user.member!.status = "INACTIVE"; await refresh(); denyLive = true; const pointer = retain();
    const view = render(tree());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/access/i));
    const denied = clients.at(-1)!; const revision = h.session!.user.permissionRevision;
    user.member!.status = "ACTIVE";
    await act(async () => { await refresh(); view.rerender(tree()); });
    expect(canGeneratePpt(h.session!.user)).toBe(true);
    expect(h.session!.user.permissionRevision).not.toBe(revision);
    expect(clients.at(-1)).not.toBe(denied);
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(posts).toEqual([]); expect(patches).toEqual([]);
    expect(localStorage.getItem(KEY)).toBe(pointer);
  });

  it("replaces the member identity even when both live members are eligible and timestamps are unchanged", async () => {
    retain(); held = deferred(); const view = render(tree());
    await waitFor(() => expect(polls.filter(s => !s.aborted)).toHaveLength(1));
    const pendingSignal = polls.find(s => !s.aborted)!;
    const first = clients.at(-1)!; const revision = h.session!.user.permissionRevision;
    user.memberId = "member-b";
    await act(async () => { await refresh(); view.rerender(tree()); });
    expect(h.session!.user.memberId).toBe("member-b");
    expect(canGeneratePpt(h.session!.user)).toBe(true);
    expect(h.session!.user.permissionRevision).not.toBe(revision);
    expect(clients.at(-1)).not.toBe(first); expect(pendingSignal.aborted).toBe(true);
    await act(async () => { held!.resolve(); held = null; });
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(h.success).toHaveBeenCalledTimes(1);
    expect(posts).toEqual([]); expect(patches).toEqual([]);
  });

  it("keeps the pending lifecycle on an unchanged live membership refresh", async () => {
    retain(); held = deferred(); const view = render(tree());
    await waitFor(() => expect(polls.filter(s => !s.aborted)).toHaveLength(1));
    const pendingSignal = polls.find(s => !s.aborted)!;
    const first = clients.at(-1)!; const revision = h.session!.user.permissionRevision;
    await act(async () => { await refresh(); view.rerender(tree()); });
    expect(h.session!.user.permissionRevision).toBe(revision);
    expect(clients.at(-1)).toBe(first); expect(pendingSignal.aborted).toBe(false);
    await act(async () => { held!.resolve(); held = null; });
    await screen.findByRole("link", { name: "Download Deck (ZIP)" });
    expect(patches).toEqual([]); expect(h.success).toHaveBeenCalledTimes(1);
  });
});

describe("R2 real Showrunner business callback with panel and both generation hooks", () => {
  it("opens the 10:00:02 retained READY deck without advancing the same-date 11:00 BUILDING meeting", async () => {
    const pointer = retain(); held = deferred(); render(tree());
    await waitFor(() => expect(screen.getByTestId("build-state")).toHaveTextContent("BUILDING"));
    await act(async () => { held!.resolve(); held = null; });
    await waitFor(() => expect(h.success).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", ready().downloadUrl);
    expect(posts).toEqual([]); expect(patches).toEqual([]);
    expect(localStorage.getItem(KEY)).toBe(pointer);
  });

  it("advances the current BUILDING meeting exactly once after an explicit new generation", async () => {
    retain(); held = deferred(); render(tree());
    await waitFor(() => expect(screen.getByTestId("build-state")).toHaveTextContent("BUILDING"));
    await act(async () => { held!.resolve(); held = null; });
    await waitFor(() => expect(h.success).toHaveBeenCalledTimes(1));
    expect(posts).toEqual([]); expect(patches).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Auto Generate PPT" }));
    await waitFor(() => expect(h.success).toHaveBeenCalledTimes(2));
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0])).toMatchObject({ chapterId: "chapter", meetingDate: "15 October 2026" });
    expect(patches).toEqual([{ url: "/api/chapters/chapter/meeting-builds/new-11am-build", body: { status: "READY" } }]);
    expect(screen.getByRole("link", { name: "Download Deck (ZIP)" })).toHaveAttribute("href", ready(NEW_JOB).downloadUrl);
  });
});

describe("K443 header through actual membership revision and scoped Providers", () => {
  it.each(["resume", "submit"] as const)("revokes pending header %s without obsolete reads, success or business mutation", async mode => {
    h.headerOnly = true;
    if (mode === "resume") {
      const meetingDate = defaultMeetingDate(new Date(), { meetingDay: "THURSDAY" });
      const { jobId, chapterId, statusUrl, downloadUrl } = ready();
      localStorage.setItem(`ppt-generation:chapter:${meetingDate}`, JSON.stringify({ jobId, chapterId, statusUrl, downloadUrl, meetingDate }));
    }
    held = deferred();
    const view = render(tree());
    if (mode === "submit") {
      fireEvent.click(screen.getByTitle("Download Chapter Meeting PPT"));
      fireEvent.click(screen.getByRole("button", { name: "Download Deck (ZIP)" }));
    }
    await waitFor(() => expect(mode === "resume" ? polls.filter(signal => !signal.aborted).length : posts.length).toBe(1));
    const pending = mode === "resume" ? polls.find(signal => !signal.aborted)! : admissions[0];
    const oldClient = clients.at(-1)!;
    oldClient.setQueryData(["slide-definitions", "chapter"], { data: [], numberingStale: true });
    const invalidate = vi.spyOn(oldClient, "invalidateQueries");
    const revision = h.session!.user.permissionRevision;
    user.member!.status = "INACTIVE";
    await act(async () => { await refresh(); view.rerender(tree()); });
    expect(h.session!.user.permissionRevision).not.toBe(revision);
    expect(canGeneratePpt(h.session!.user)).toBe(false);
    expect(clients.at(-1)).not.toBe(oldClient);
    expect(oldClient.getQueryData(["slide-definitions", "chapter"])).toBeUndefined();
    expect(pending.aborted).toBe(true);
    await act(async () => { held!.resolve(); held = null; });
    expect(invalidate).not.toHaveBeenCalled();
    expect(screen.queryByTitle("Download Chapter Meeting PPT")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Download Deck (ZIP)" })).not.toBeInTheDocument();
    expect(h.success).not.toHaveBeenCalled();
    expect(patches).toEqual([]); expect(posts).toHaveLength(mode === "submit" ? 1 : 0);
    expect(h.chapterWrite).not.toHaveBeenCalled(); expect(h.userWrite).not.toHaveBeenCalled();
  });
});

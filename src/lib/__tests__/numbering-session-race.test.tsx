import type { ReactNode } from "react";
import type { NextAuthConfig, Session } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  config: null as NextAuthConfig | null,
  session: null as Session | null,
  transaction: vi.fn(), chapterRead: vi.fn(), chapterWrite: vi.fn(),
  userRead: vi.fn(), accessRead: vi.fn(), entitlements: vi.fn(), canAccess: vi.fn(),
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
vi.mock("@/contexts/ChapterContext", () => ({
  ChapterProvider: ({ children }: { children: ReactNode }) => children,
  useChapterContext: () => ({ selectedChapterId: "chapter" }),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: h.transaction,
  user: { findUnique: h.userRead },
  userChapterAccess: { findUnique: h.accessRead },
  chapterDesignation: { findMany: async () => [] },
  chapter: { findUnique: h.chapterRead, update: h.chapterWrite },
} }));
vi.mock("@/lib/auth-utils", () => ({ requireNextAuthSecret: () => "synthetic-only" }));
vi.mock("@/lib/chapter-access", () => ({
  userCanAccessChapter: h.canAccess, healSupportingChapterFromPrimary: async () => undefined,
}));
vi.mock("@/lib/seed-active-modules", () => ({ revokeUnpaidAddonModuleSubscriptions: async () => undefined }));
vi.mock("@/lib/seat-limit", () => ({ checkChapterSeatLimit: async () => ({ seatLimitExceeded: false }) }));
vi.mock("@/lib/page-plan-map", () => ({ getPagePlanMap: async () => ({}) }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: h.entitlements }));
vi.mock("@/lib/billing-settings", () => ({ getPlatformSettings: async () => ({ gracePeriodDays: 2 }) }));

import "../auth";
import { Providers } from "@/app/providers";
import { usePptGenerationJob } from "@/hooks/usePptGenerationJob";
import { cacheDeckNumberingIfNewer, recordDeckNumberingDefinitions, rejectDeckNumberingSelection, reserveDeckNumberingSelection } from "@/lib/ppt/jobs/numbering";

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const OLD_TIME = new Date("2026-10-14T00:00:00.000Z");
const NEW_TIME = new Date("2026-10-15T00:00:00.000Z");
let chapter: { id: string; slug: string; status: string; updatedAt: Date; pptSetupCompletedAt: Date; lastDeckNumbering: unknown };
let user: { id: string; role: string; status: string; chapterId: string; memberId: null; updatedAt: Date; allowedPages: string[] };
let token: JWT;
let grantTime: Date;
let signal: AbortSignal;
let releaseAdmission: () => void;
let reserved: Promise<void>;
let events: string[];

async function refresh() {
  token = await h.config!.callbacks!.jwt!({ token, trigger: "update", session: {} } as never) as JWT;
  h.session = await h.config!.callbacks!.session!({ session: { user: {} }, token } as never) as Session;
}
function Probe() {
  const { submit, progress } = usePptGenerationJob();
  return <>
    <button onClick={() => { void submit({ url: "/synthetic-admission", body: {}, storageKey: "race-job", chapterId: "chapter" }).catch(() => undefined); }}>Start</button>
    <span>{progress.phase}</span>
  </>;
}
const tree = () => <Providers><Probe /></Providers>;

beforeEach(async () => {
  vi.clearAllMocks(); localStorage.clear(); events = [];
  chapter = { id: "chapter", slug: "fixture", status: "ACTIVE", updatedAt: OLD_TIME,
    pptSetupCompletedAt: OLD_TIME, lastDeckNumbering: null };
  user = { id: "admin", role: "CHAPTER_ADMIN", status: "ACTIVE", chapterId: "chapter",
    memberId: null, updatedAt: OLD_TIME, allowedPages: [] };
  grantTime = OLD_TIME;
  h.userRead.mockImplementation(async () => user);
  h.canAccess.mockResolvedValue(true);
  h.accessRead.mockImplementation(async () => ({ updatedAt: grantTime }));
  h.entitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE", provenance: "ADMIN_GRANT",
    currentPeriodStart: OLD_TIME, currentPeriodEnd: new Date("2026-11-15T00:00:00Z") }],
    serviceKeys: [], services: [], renewalDate: null });
  h.chapterRead.mockImplementation(async ({ select }: { select?: Record<string, boolean> }) => {
    events.push("read");
    return select ? Object.fromEntries(Object.keys(select).filter(key => select[key])
      .map(key => [key, chapter[key as keyof typeof chapter]])) : { ...chapter };
  });
  // Model Prisma @updatedAt: an omitted timestamp advances; an explicit one is honored.
  h.chapterWrite.mockImplementation(async ({ data }) => {
    events.push("write");
    chapter = { ...chapter, ...data, updatedAt: data.updatedAt ?? NEW_TIME };
    return chapter;
  });
  let tail = Promise.resolve();
  h.transaction.mockImplementation(async callback => {
    const previous = tail;
    let unlock!: () => void;
    tail = new Promise<void>(resolve => { unlock = resolve; });
    try { return await callback({
      $queryRaw: async () => { await previous; events.push("lock"); return [{ id: "chapter" }]; },
      chapter: { findUnique: h.chapterRead, update: h.chapterWrite },
    }); } finally { unlock(); }
  });
  token = { id: "admin", chapterId: "chapter" } as JWT;
  await refresh(); events = [];
  let markReserved!: () => void;
  reserved = new Promise<void>(resolve => { markReserved = resolve; });
  const admission = new Promise<void>(resolve => { releaseAdmission = resolve; });
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    signal = init.signal as AbortSignal;
    await reserveDeckNumberingSelection("chapter"); markReserved();
    await admission;
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    return Response.json({ jobId: JOB_ID, chapterId: "chapter", status: "READY", phase: "ready",
      queuePosition: null, slidesCount: 0, slideKeys: [], filename: "fixture.zip", artifactSize: 123,
      etag: "fixture", createdAt: "2026-10-15T08:00:00.000Z", startedAt: null,
      completedAt: "2026-10-15T08:01:00.000Z", expiresAt: "2026-10-16T08:01:00.000Z",
      error: null, deduplicated: true,
      statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=chapter`,
      downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter` }, { status: 202 });
  });
});
afterEach(() => { releaseAdmission(); vi.unstubAllGlobals(); });

describe("K1.1 numbering writes through live JWT, scoped provider and actual pending job hook", () => {
  it("survives session refresh while admission is held and retains its resumable pointer", async () => {
    const view = render(tree());
    fireEvent.click(screen.getByText("Start")); await act(async () => { await reserved; });
    expect(localStorage.getItem("race-job")).toBeNull();
    const revision = h.session!.user.permissionRevision;
    await act(async () => { await refresh(); view.rerender(tree()); });
    expect(h.session!.user.permissionRevision).toBe(revision);
    expect(signal.aborted).toBe(false);
    expect(events.slice(0, 3)).toEqual(["lock", "read", "write"]);
    await act(async () => { releaseAdmission(); });
    await waitFor(() => expect(screen.getByText("done")).toBeVisible());
    expect(JSON.parse(localStorage.getItem("race-job")!)).toMatchObject({ jobId: JOB_ID });
  });

  it("preserves the revision for binding and publication as well as reservation", async () => {
    const revision = h.session!.user.permissionRevision;
    const selection = (await reserveDeckNumberingSelection("chapter"))!;
    await recordDeckNumberingDefinitions("chapter", JOB_ID, [], selection);
    await refresh(); expect(h.session!.user.permissionRevision).toBe(revision);
    await cacheDeckNumberingIfNewer({ chapterId: "chapter", jobId: JOB_ID, slideKeys: [], slidesCount: 0,
      generatedAt: "2026-10-15T08:01:00.000Z" }, { selection });
    await refresh(); expect(h.session!.user.permissionRevision).toBe(revision);
    expect(chapter.updatedAt).toEqual(OLD_TIME);
  });

  it.each(["chapter", "user", "access", "access revoked", "inactive", "entitlements"])("still aborts pending admission on a real %s permission revision", async source => {
    // Supporting-chapter grants must retain their own live revision too.
    if (source.startsWith("access")) { user.chapterId = "primary"; await refresh(); }
    const view = render(tree());
    fireEvent.click(screen.getByText("Start")); await act(async () => { await reserved; });
    const revision = h.session!.user.permissionRevision;
    if (source === "chapter") await h.chapterWrite({ data: { pptSetupCompletedAt: null } });
    if (source === "user") user = { ...user, allowedPages: ["/showrunner"], updatedAt: NEW_TIME };
    if (source === "access") grantTime = NEW_TIME;
    if (source === "access revoked") h.canAccess.mockResolvedValue(false);
    if (source === "inactive") user = { ...user, status: "INACTIVE", updatedAt: NEW_TIME };
    if (source === "entitlements") h.entitlements.mockResolvedValue({ planKeys: [], modules: [], services: [], serviceKeys: [], renewalDate: null });
    await act(async () => { await refresh(); view.rerender(tree()); });
    if (source === "inactive") expect(h.session?.user).toBeUndefined();
    else expect(h.session!.user.permissionRevision).not.toBe(revision);
    expect(signal.aborted).toBe(true);
    await act(async () => { releaseAdmission(); });
    expect(localStorage.getItem("race-job")).toBeNull();
  });

  it.each([true, false])("retains a real permission write across both chapter lock orders (numbering first: %s)", async numberingFirst => {
    const revision = h.session!.user.permissionRevision;
    const permissionWrite = () => h.transaction(async (tx: {
      $queryRaw: () => Promise<unknown>; chapter: { update: typeof h.chapterWrite };
    }) => {
      await tx.$queryRaw();
      await tx.chapter.update({ data: { pptSetupCompletedAt: null } });
    });
    if (numberingFirst) await Promise.all([reserveDeckNumberingSelection("chapter"), permissionWrite()]);
    else await Promise.all([permissionWrite(), reserveDeckNumberingSelection("chapter")]);
    expect(chapter.updatedAt).toEqual(NEW_TIME);
    await refresh();
    expect(h.session!.user.permissionRevision).not.toBe(revision);
    expect(h.session!.user.pptSetupCompleted).toBe(false);
  });

  it("uses the locked current timestamp rather than overwriting a preceding permission change", async () => {
    await h.chapterWrite({ data: { pptSetupCompletedAt: null } });
    await reserveDeckNumberingSelection("chapter");
    expect(chapter.updatedAt).toEqual(NEW_TIME);
    await refresh();
    expect(h.session!.user.pptSetupCompleted).toBe(false);
  });

  it("rejects only the matching unbound token and keeps its timestamp stable", async () => {
    const first = (await reserveDeckNumberingSelection("chapter"))!;
    const second = (await reserveDeckNumberingSelection("chapter"))!;
    expect(await rejectDeckNumberingSelection("chapter", first)).toBe(false);
    expect(await rejectDeckNumberingSelection("chapter", { ...second, token: JOB_ID })).toBe(false);
    expect(await rejectDeckNumberingSelection("chapter", second)).toBe(true);
    expect(await recordDeckNumberingDefinitions("chapter", JOB_ID, [], second)).toBe(false);
    await refresh(); expect(chapter.updatedAt).toEqual(OLD_TIME);
    const third = (await reserveDeckNumberingSelection("chapter"))!;
    await recordDeckNumberingDefinitions("chapter", JOB_ID, [], third);
    expect(await rejectDeckNumberingSelection("chapter", third)).toBe(false);
  });
});

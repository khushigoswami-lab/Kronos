import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: {
  user: { findUnique: vi.fn() }, chapter: { findUnique: vi.fn(), findFirst: vi.fn() },
  member: { findFirst: vi.fn() }, chapterDesignation: { findMany: vi.fn() },
  userChapterAccess: { findUnique: vi.fn() },
} }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
// Only simulate encrypted-storage I/O; keep the real route and authorization.
vi.mock("@/lib/public-pin", () => ({ decryptPin: () => "1234", preparePublicPinSettings: vi.fn() }));
import { GET } from "../chapters/[chapterId]/route";
import { GET as getScheduling } from "../chapters/[chapterId]/scheduling/route";
import { defaultMeetingDate } from "@/lib/ppt/default-meeting-date";

const chapterId = "11111111-1111-4111-8111-111111111111";
const stamp = new Date("2026-10-18T00:00:00Z");
const chapter = { id: chapterId, name: "K62 fixture", slug: "qa-test", status: "ACTIVE", updatedAt: stamp,
  users: [{ id: "k62-other-account", role: "CHAPTER_ADMIN", lastLoginAt: stamp }], settings: { privateAdminSetting: true, publicPin: "synthetic-encrypted-pin" },
  membershipFee: 123, whatsappTokenCiphertext: "synthetic-never-a-secret",
  meetingDay: "THURSDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "18:00", slipCutoffDayOffset: -1,
  tagline: "K62 synthetic chapter", isReferenceChapter: false, pptLayoutOption: "classic",
  preferredDeckType: "weekly", pptSetupCompletedAt: stamp,
  _count: { users: 1, members: 2 },
  activeMasterLayoutId: "k62-layout", activeLayoutSnapshot: { version: 1 },
};
const actors = [
  { name: "showrunner", role: "LT_MEMBER", slugs: ["showrunner"], restricted: true },
  { name: "showrunner+extended-lt", role: "LT_MEMBER", slugs: ["showrunner", "extended-lt"], restricted: true },
  { name: "restricted-grant LT", role: "LT_MEMBER", slugs: [], pages: ["/showrunner"], restricted: true },
  { name: "plain LT", role: "LT_MEMBER", slugs: [], restricted: true },
  { name: "Chapter Admin", role: "CHAPTER_ADMIN", slugs: [], restricted: false },
  { name: "Super Admin", role: "SUPER_ADMIN", slugs: [], restricted: false },
  { name: "anonymous", role: "LT_MEMBER", slugs: [], restricted: false },
  { name: "inactive user", role: "LT_MEMBER", slugs: ["showrunner"], restricted: true },
  { name: "revoked designation", role: "LT_MEMBER", slugs: [], restricted: true },
  { name: "inactive member", role: "LT_MEMBER", slugs: ["showrunner"], restricted: true },
  { name: "unlinked member", role: "LT_MEMBER", slugs: ["showrunner"], pages: ["/showrunner"], restricted: true },
] as const;

describe("K62 mixed chapter metadata response", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.chapter.findUnique.mockResolvedValue(chapter);
    mocks.db.chapter.findFirst.mockResolvedValue(chapter);
    mocks.db.userChapterAccess.findUnique.mockResolvedValue(null);
    mocks.db.member.findFirst.mockResolvedValue({ id: "k62-member", chapterId, status: "ACTIVE" });
  });
  for (const actor of actors) {
    it(`${actor.name}: GET /api/chapters/[chapterId] preserves presentation metadata without leaking management fields`, async () => {
      mocks.auth.mockResolvedValue(actor.name === "anonymous" ? null : { user: { id: "k62-actor", role: actor.role, chapterId } });
      mocks.db.user.findUnique.mockResolvedValue({ id: "k62-actor", role: actor.role, chapterId, memberId: actor.role === "LT_MEMBER" && actor.name !== "unlinked member" ? "k62-member" : null, status: actor.name === "inactive user" ? "INACTIVE" : "ACTIVE", activationPending: false, allowedPages: "pages" in actor ? actor.pages : [], updatedAt: stamp });
      if (actor.name === "inactive member") mocks.db.member.findFirst.mockResolvedValue(null);
      mocks.db.chapterDesignation.findMany.mockResolvedValue(actor.slugs.map(slug => ({ updatedAt: stamp, roleDefinition: { slug, isActive: true, updatedAt: stamp } })));
      const response = await GET(new NextRequest(`http://localhost/api/chapters/${chapterId}`), { params: Promise.resolve({ chapterId }) });
      expect(response.status).toBe(actor.name === "anonymous" ? 401 : actor.name === "inactive user" ? 403 : 200);
      if (response.status === 200) {
        const { data } = await response.json();
        // Fields consumed by ChapterContext, LayoutsEditor and meeting-date clients.
        expect(data).toMatchObject({ id: chapterId, name: "K62 fixture", slug: "qa-test", status: "ACTIVE",
          activeMasterLayoutId: "k62-layout", activeLayoutSnapshot: { version: 1 },
          meetingDay: "THURSDAY", timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "18:00" });
        expect(defaultMeetingDate(new Date("2026-10-18T10:00:00Z"), data)).toBe("2026-10-22");
        if (actor.restricted) {
          for (const key of ["users", "_count", "settings", "membershipFee", "whatsappTokenCiphertext", "slipCutoffDayOffset"]) expect(data).not.toHaveProperty(key);
        } else {
          expect(data.users).toEqual([{ id: "k62-other-account", role: "CHAPTER_ADMIN", lastLoginAt: stamp.toISOString() }]);
          expect(data.settings).toEqual({ privateAdminSetting: true, publicPin: "1234" });
        }
      }
      console.info("K62_ROUTE_RESULT " + JSON.stringify({ actor: actor.name, method: "GET", path: "/api/chapters/[chapterId]", status: response.status, variant: "presentation metadata projection", test: `${actor.name}: GET /api/chapters/[chapterId] preserves presentation metadata without leaking management fields` }));

      // The same live actor must never acquire settings access by losing ppt.edit.
      const scheduling = await getScheduling(new NextRequest(`http://localhost/api/chapters/${chapterId}/scheduling`), { params: Promise.resolve({ chapterId }) });
      expect(scheduling.status).toBe(actor.name === "anonymous" ? 401 : actor.restricted ? 403 : 200);
      if (scheduling.status === 200) expect(await scheduling.json()).toEqual({ data: { slipCutoffDayOffset: -1, slipCutoffTimeOfDay: "18:00" } });
      console.info("K62_ROUTE_RESULT " + JSON.stringify({ actor: actor.name, method: "GET", path: "/api/chapters/[chapterId]/scheduling", status: scheduling.status, test: `${actor.name}: scheduling requires explicit settings.manage` }));
    });
  }
});

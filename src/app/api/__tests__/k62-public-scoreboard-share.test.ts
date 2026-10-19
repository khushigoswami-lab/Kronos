import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { encryptPin } from "@/lib/public-pin";
import { buildPublicScoreboardShareMessage, fetchPublicScoreboardShare } from "@/lib/public-scoreboard-share";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), entitlements: vi.fn(), db: {
  user: { findUnique: vi.fn() }, chapter: { findUnique: vi.fn() },
  member: { findFirst: vi.fn() }, chapterDesignation: { findMany: vi.fn() },
  userChapterAccess: { findUnique: vi.fn() },
  platformSettings: { findUnique: vi.fn() },
} }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: mocks.entitlements }));

type Handler = (request: NextRequest, context: { params: Promise<{ chapterId: string }> }) => Promise<Response>;
const loaders = import.meta.glob<{ GET: Handler }>("../chapters/**/public-scoreboard-share/route.ts");
const chapterId = "11111111-1111-4111-8111-111111111111";
const stamp = new Date("2026-10-18T00:00:00Z");
const actor = { id: "k62-actor", role: "LT_MEMBER", chapterId, memberId: "k62-member", status: "ACTIVE", activationPending: false, allowedPages: [], updatedAt: stamp };
let chapter: Record<string, unknown>;

async function requestShare() {
  // Before implementation this assertion proves the narrowly scoped endpoint is absent.
  const load = loaders["../chapters/[chapterId]/public-scoreboard-share/route.ts"];
  expect(load).toBeTypeOf("function");
  return (await load()).GET(new NextRequest(`http://localhost/api/chapters/${chapterId}/public-scoreboard-share`), { params: Promise.resolve({ chapterId }) });
}

describe("K62 public scoreboard share uses live traffic-lights.read, never settings.manage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("APP_SECRET", "k62-synthetic-test-key-0123456789-abcdef");
    chapter = { id: chapterId, name: "Synthetic chapter", slug: "qa-test", status: "ACTIVE", updatedAt: stamp,
      settings: { publicPin: encryptPin("4821"), privateAdminSetting: true }, users: [{ id: "private-account" }], membershipFee: 123 };
    mocks.auth.mockResolvedValue({ user: { id: actor.id } });
    mocks.db.user.findUnique.mockResolvedValue(actor);
    mocks.db.chapter.findUnique.mockImplementation(async () => chapter);
    mocks.db.member.findFirst.mockResolvedValue({ id: actor.memberId, chapterId, status: "ACTIVE" });
    mocks.db.chapterDesignation.findMany.mockResolvedValue([]);
    mocks.db.userChapterAccess.findUnique.mockResolvedValue(null);
    mocks.db.platformSettings.findUnique.mockResolvedValue({ pagePlanMap: { "/traffic-lights": "traffic-lights" } });
    mocks.entitlements.mockResolvedValue({ modules: [{ key: "traffic-lights", state: "ACTIVE", provenance: "k62-fixture", currentPeriodStart: stamp, currentPeriodEnd: new Date("2099-11-01") }] });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  for (const name of ["plain LT", "showrunner", "showrunner+extended-lt", "restricted-grant LT", "revoked designation", "inactive member", "unlinked member", "Chapter Admin", "Super Admin"]) {
    it(`${name}: Traffic Lights access gets only share URL pieces and decrypted PIN in the share text`, async () => {
      mocks.db.user.findUnique.mockResolvedValue({ ...actor,
        role: name === "Chapter Admin" ? "CHAPTER_ADMIN" : name === "Super Admin" ? "SUPER_ADMIN" : "LT_MEMBER",
        allowedPages: name === "restricted-grant LT" ? ["/showrunner"] : [],
        memberId: name === "unlinked member" ? null : actor.memberId,
      });
      if (name === "inactive member") mocks.db.member.findFirst.mockResolvedValue(null);
      mocks.db.chapterDesignation.findMany.mockResolvedValue(name.startsWith("showrunner") ? [{ updatedAt: stamp, roleDefinition: { slug: "showrunner", isActive: true, updatedAt: stamp } }] : []);
      const response = await requestShare();
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      const expected = { chapterName: "Synthetic chapter", publicPath: "/public/qa-test", publicPin: "4821" };
      expect(await response.clone().json()).toEqual({ data: expected });
      expect(mocks.db.chapter.findUnique).toHaveBeenLastCalledWith({ where: { id: chapterId }, select: { name: true, slug: true, settings: true } });
      vi.stubGlobal("fetch", vi.fn(async (url: string) => {
        expect(url).toBe(`/api/chapters/${chapterId}/public-scoreboard-share`);
        return response;
      }));
      const data = await fetchPublicScoreboardShare(chapterId);
      expect(data).toEqual(expected);
      const text = buildPublicScoreboardShareMessage({ chapterName: data!.chapterName, publicUrl: `https://synthetic.invalid${data!.publicPath}`, publicPin: data!.publicPin });
      expect(text).toContain("PIN to view: 4821");
      expect(text).toContain("https://synthetic.invalid/public/qa-test");
      expect(text).not.toMatch(/privateAdminSetting|private-account|membershipFee/);
    });
  }

  it.each([{}, { publicPin: "" }, null])("a chapter with no configured PIN shares only the public link (%j)", async settings => {
    chapter.settings = settings;
    const response = await requestShare();
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data).toEqual({ chapterName: "Synthetic chapter", publicPath: "/public/qa-test", publicPin: null });
    expect(buildPublicScoreboardShareMessage({ chapterName: data.chapterName, publicUrl: data.publicPath, publicPin: data.publicPin })).not.toContain("PIN to view");
  });

  it("invalid PIN ciphertext fails closed without returning share fields", async () => {
    chapter.settings = { publicPin: "enc:gcm:invalid" };
    const response = await requestShare();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Public scoreboard share unavailable" });
  });

  it.each(["missing", "inactive"])("a %s chapter returns404 without share fields", async name => {
    mocks.db.chapter.findUnique.mockResolvedValue(name === "missing" ? null : { ...chapter, status: "INACTIVE" });
    const response = await requestShare();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Chapter not found" });
  });

  it.each(["anonymous", "other chapter", "inactive user", "unsupported role", "module unavailable"])("%s receives no share fields or PIN", async name => {
    if (name === "anonymous") mocks.auth.mockResolvedValue(null);
    if (name === "other chapter") mocks.db.user.findUnique.mockResolvedValue({ ...actor, chapterId: "foreign-chapter" });
    if (name === "inactive user") mocks.db.user.findUnique.mockResolvedValue({ ...actor, status: "INACTIVE" });
    if (name === "unsupported role") mocks.db.user.findUnique.mockResolvedValue({ ...actor, role: "MEMBER" });
    if (name === "module unavailable") mocks.entitlements.mockResolvedValue({ modules: [] });
    const response = await requestShare();
    expect(response.status).toBe(name === "anonymous" ? 401 : 403);
    const body = await response.json();
    expect(body).toMatchObject({ error: expect.any(String) });
    expect(body).not.toHaveProperty("data");
    expect(JSON.stringify(body)).not.toMatch(/4821|publicPin|publicPath|chapterName|privateAdminSetting/);
    expect(mocks.db.chapter.findUnique.mock.calls.every(([query]) => !query.select?.slug)).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => response));
    expect(await fetchPublicScoreboardShare(chapterId)).toBeNull();
  });
});

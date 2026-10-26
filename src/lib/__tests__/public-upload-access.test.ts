import { describe, beforeEach, afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findUnique: vi.fn(), findMany: vi.fn() }, member: { findFirst: vi.fn() }, memberProfile: { findFirst: vi.fn() }, profileSubmission: { findFirst: vi.fn() }, profileDraft: { findFirst: vi.fn() } } }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: vi.fn(async () => ({ ok: false })), authorizePlatformAction: vi.fn(async () => ({ ok: false })) }));
import { prisma } from "../prisma";
import { auth } from "@/lib/auth";
import { authorizeChapterAction, authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { mayReadUploadedMedia } from "../public-upload-access";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "../public-pin";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: "synthetic-a", settings: { publicPin: "1234" } } as never);
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([]);
  vi.mocked(prisma.member.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(null);
  vi.mocked(prisma.profileDraft.findFirst).mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());
const request = (id?: string) => new NextRequest("http://localhost/uploads/member.jpg", { headers: id ? { cookie: `${getPublicPinCookieName(id)}=${createSignedPublicPinCookie(id)}` } : {} });
it("refuses anonymous media before any member/profile query", async () => {
  expect(await mayReadUploadedMedia(request(), ["members", "synthetic.jpg"])).toBe(false);
  expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();
  expect(prisma.member.findFirst).not.toHaveBeenCalled();
});
it("binds canonical member media to the authorized chapter and member", async () => {
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "synthetic-member" } as never);
  expect(await mayReadUploadedMedia(request("synthetic-a"), ["synthetic-a", "synthetic-member", "photo.jpg"])).toBe(true);
  expect(prisma.member.findFirst).toHaveBeenCalledWith({ where: { id: "synthetic-member", chapterId: "synthetic-a" }, select: { id: true } });
});
it("legacy media lookup is scoped to authorized chapters and exact URLs", async () => {
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue(null);
  expect(await mayReadUploadedMedia(request("synthetic-a"), ["members", "foreign.jpg"])).toBe(false);
  expect(prisma.memberProfile.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ member: { chapterId: { in: ["synthetic-a"] } }, OR: expect.arrayContaining([{ memberPhotoUrl: "/uploads/members/foreign.jpg" }]) }) }));
});

const chapterA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", chapterB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
it("no-PIN canonical photos require the exact published URL and path chapter/member", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: {} } as never);
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue({ id: "synthetic-profile" } as never);
  expect(await mayReadUploadedMedia(request(), [chapterA, "synthetic-member", "photo-v1.png"])).toBe(true);
  expect(prisma.memberProfile.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { memberId: "synthetic-member", member: { chapterId: chapterA }, OR: expect.arrayContaining([{ memberPhotoUrl: `/uploads/${chapterA}/synthetic-member/photo-v1.png` }]) } }));
  expect(prisma.chapter.findMany).not.toHaveBeenCalled();
});
it("a foreign no-PIN profile reference cannot unlock a PIN-protected canonical path", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: { publicPin: "1234" } } as never);
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([{ id: chapterB, status: "ACTIVE", settings: {} }] as never);
  expect(await mayReadUploadedMedia(request(), [chapterA, "synthetic-member", "photo-v1.png"])).toBe(false);
  expect(prisma.chapter.findMany).not.toHaveBeenCalled();
  expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();
});
it("unowned canonical-looking paths cannot be opened through a legacy URL reference", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([{ id: chapterB, status: "ACTIVE", settings: {} }] as never);
  expect(await mayReadUploadedMedia(request(), [chapterA, "synthetic-member", "photo-v1.png"])).toBe(false);
  expect(prisma.chapter.findMany).not.toHaveBeenCalled();
});
it("legacy anonymous photos require exact published URLs in accessible active chapters", async () => {
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([{ id: chapterA, status: "ACTIVE", settings: {} }] as never);
  expect(await mayReadUploadedMedia(request(), ["members", "synthetic.jpg"])).toBe(true);
  expect(prisma.chapter.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { members: { some: { profile: { is: { OR: expect.arrayContaining([{ memberPhotoUrl: "/uploads/members/synthetic.jpg" }]) } } } } } }));
});
it.each([{ publicPin: "1234" }, { publicPin: "enc:gcm:bad:bad:bad" }, []])("mixed protected/malformed legacy references do not become public (%#)", async settings => {
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([{ id: chapterA, status: "ACTIVE", settings: {} }, { id: chapterB, status: "ACTIVE", settings }] as never);
  expect(await mayReadUploadedMedia(request(), ["members", "shared.jpg"])).toBe(false);
});
it("inactive canonical and legacy chapters do not become anonymously readable", async () => {
  const chapter = { id: chapterA, status: "INACTIVE", settings: {} };
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue(chapter as never);
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([chapter] as never);
  expect(await mayReadUploadedMedia(request(), [chapterA, "synthetic-member", "photo.jpg"])).toBe(false);
  expect(await mayReadUploadedMedia(request(), ["members", "photo.jpg"])).toBe(false);
});
it("unpublished canonical filenames and private upload roots never use the no-PIN path", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: {} } as never);
  expect(await mayReadUploadedMedia(request(), [chapterA, "synthetic-member", "unpublished.png"])).toBe(false);
  vi.clearAllMocks();
  for (const prefix of ["rnt-swap", "layouts"]) expect(await mayReadUploadedMedia(request(), [prefix, "private.pptx"])).toBe(false);
  expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  expect(prisma.chapter.findMany).not.toHaveBeenCalled();
});
it.each(["slide-content", "imports", "private"])("a copied profile URL cannot make non-legacy upload roots anonymous: %s", async prefix => {
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([{ id: chapterA, status: "ACTIVE", settings: {} }] as never);
  expect(await mayReadUploadedMedia(request(), [prefix, "foreign-private.mp4"])).toBe(false);
  expect(prisma.chapter.findMany).not.toHaveBeenCalled();
});
it.each(["imports", "private", "slide-content"])("an old signed cookie after PIN removal cannot grant private scope: %s", async prefix => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: {} } as never);
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue({ id: "referenced-profile" } as never);
  expect(await mayReadUploadedMedia(request(chapterA), [prefix, "private.png"])).toBe(false);
  expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();
});
it("an old signed cookie after PIN removal cannot expose unpublished canonical files", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: {} } as never);
  vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: "synthetic-member" } as never);
  expect(await mayReadUploadedMedia(request(chapterA), [chapterA, "synthetic-member", "unpublished.png"])).toBe(false);
  expect(prisma.member.findFirst).not.toHaveBeenCalled();
});
it("an old signed cookie cannot bypass all-owner checks on a shared flat legacy URL", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: {} } as never);
  vi.mocked(prisma.memberProfile.findFirst).mockResolvedValue({ id: "copied-reference" } as never);
  vi.mocked(prisma.chapter.findMany).mockResolvedValue([{ id: chapterA, status: "ACTIVE", settings: {} }, { id: chapterB, status: "ACTIVE", settings: { publicPin: "1234" } }] as never);
  expect(await mayReadUploadedMedia(request(chapterA), ["members", "shared.png"])).toBe(false);
  expect(prisma.memberProfile.findFirst).not.toHaveBeenCalled();
});

it("allows canonical media referenced in a pending profile submission", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: {} } as never);
  vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
    id: "sub-1",
    submittedData: { memberPhotoUrl: `/uploads/${chapterA}/synthetic-member/photo-v2.jpg` },
  } as never);
  expect(await mayReadUploadedMedia(request(), [chapterA, "synthetic-member", "photo-v2.jpg"])).toBe(true);
});

it("allows canonical media referenced in a member profile draft", async () => {
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: chapterA, status: "ACTIVE", settings: {} } as never);
  vi.mocked(prisma.profileDraft.findFirst).mockResolvedValue({
    id: "draft-1",
    draftData: { memberPhotoUrl: `/uploads/${chapterA}/synthetic-member/photo-v3.jpg` },
  } as never);
  expect(await mayReadUploadedMedia(request(), [chapterA, "synthetic-member", "photo-v3.jpg"])).toBe(true);
});

// Imported photos encode the owning member id in the filename; only logged-in chapter readers may read them.
const importedMember = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const importedPath = ["imported-photos", "batch1", `${importedMember}-0123456789abcdef.jpg`];
const sessionRequest = () => new NextRequest("http://localhost/uploads/imported-photos/batch1/x.jpg", { headers: { cookie: "authjs.session-token=synthetic-session" } });
describe("imported photos for logged-in chapter readers", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue({ user: { chapterId: "chapter-a" } } as never);
    vi.mocked(authorizePlatformAction).mockResolvedValue({ ok: false } as never);
    vi.mocked(authorizeChapterAction).mockImplementation((async (_session: unknown, id: string, action: string) => ({ ok: id === "chapter-a" && action === "member.read" })) as never);
  });
  afterEach(() => {
    vi.mocked(auth).mockReset().mockResolvedValue(null as never);
    vi.mocked(authorizePlatformAction).mockReset().mockResolvedValue({ ok: false } as never);
    vi.mocked(authorizeChapterAction).mockReset().mockResolvedValue({ ok: false } as never);
  });
  it("lets a session reader of the member's chapter read an old imported photo", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: importedMember } as never);
    expect(await mayReadUploadedMedia(sessionRequest(), importedPath)).toBe(true);
    expect(prisma.member.findFirst).toHaveBeenCalledWith({ where: { id: importedMember, chapterId: { in: ["chapter-a"] } }, select: { id: true } });
  });
  it("refuses when the member is not in the reader's chapter", async () => {
    expect(await mayReadUploadedMedia(sessionRequest(), importedPath)).toBe(false);
    expect(prisma.member.findFirst).toHaveBeenCalledWith({ where: { id: importedMember, chapterId: { in: ["chapter-a"] } }, select: { id: true } });
  });
  it("gives PIN-only visitors nothing", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: importedMember } as never);
    expect(await mayReadUploadedMedia(request("synthetic-a"), importedPath)).toBe(false);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
    expect(auth).not.toHaveBeenCalled();
  });
  it("never widens the session lookup with a PIN scope when both cookies are present", async () => {
    const pinCookie = `${getPublicPinCookieName("synthetic-x")}=${createSignedPublicPinCookie("synthetic-x")}`;
    const both = new NextRequest("http://localhost/uploads/imported-photos/batch1/x.jpg", { headers: { cookie: `${pinCookie}; authjs.session-token=synthetic-session` } });
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: "synthetic-x", settings: { publicPin: "1234" } } as never);
    // The member only exists in chapter X, so any lookup that includes the PIN scope would wrongly succeed.
    vi.mocked(prisma.member.findFirst).mockImplementation((async (args: { where: { chapterId?: { in?: string[] } } }) =>
      args.where.chapterId?.in?.includes("synthetic-x") ? { id: importedMember } : null) as never);
    expect(await mayReadUploadedMedia(both, importedPath)).toBe(false);
    expect(auth).toHaveBeenCalled();
    for (const [args] of vi.mocked(prisma.member.findFirst).mock.calls) {
      expect((args as { where: { chapterId?: { in?: string[] } } }).where.chapterId?.in ?? []).not.toContain("synthetic-x");
    }
    expect(prisma.member.findFirst).toHaveBeenCalledWith({ where: { id: importedMember, chapterId: { in: ["chapter-a"] } }, select: { id: true } });
  });
  it("refuses anonymous visitors", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: importedMember } as never);
    expect(await mayReadUploadedMedia(request(), importedPath)).toBe(false);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });
  it.each([
    "x.jpg",
    `${importedMember}.jpg`,
    `${importedMember}-0123.jpg`,
    `${importedMember}-0123456789abcdef.gif`,
    `${importedMember}-0123456789abcdef.jpg.exe`,
  ])("never looks up a member for malformed imported filename %s", async name => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue({ id: importedMember } as never);
    expect(await mayReadUploadedMedia(sessionRequest(), ["imported-photos", "batch1", name])).toBe(false);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });
});

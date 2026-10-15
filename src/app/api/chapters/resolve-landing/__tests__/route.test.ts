import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  user: vi.fn(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  raw: vi.fn(),
  access: vi.fn(),
  grant: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: h.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  user: { findUnique: h.user },
  chapter: { findUnique: h.findUnique, findFirst: h.findFirst },
  userChapterAccess: { findUnique: h.grant },
  $queryRaw: h.raw,
} }));
vi.mock("@/lib/chapter-api-access", () => ({ assertChapterRouteAccess: h.access }));
import { GET } from "../route";
import { chapterRedirectPath } from "@/lib/chapter-landing";

const kronos = { id: "k", slug: "kronos", name: "Kronos", status: "ACTIVE", _count: { members: 0, users: 0 } };
const alpha = { ...kronos, id: "a", slug: "alpha", name: "Alpha" };
const retired = { ...kronos, id: "retired", slug: "test-kronos", name: "Kronos1", status: "INACTIVE" };
let chapters = [kronos, retired];
const request = (query = "") => new NextRequest(`http://localhost/api/chapters/resolve-landing${query}`);
const alias = {
  id: "alias", sourceChapterId: "retired", canonicalChapterId: "k",
  evidenceManifestSha256: "a".repeat(64), identityMethod: "EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION",
  sourceMemberCount: 2, matchedMemberCount: 2, unmatchedMemberCount: 0,
  createdByUserId: "owner", createdAt: new Date("2026-10-13"),
  canonicalChapterSlug: "kronos", canonicalChapterStatus: "ACTIVE", chainedTargetLinkId: null,
};
beforeEach(() => {
  vi.resetAllMocks();
  h.auth.mockResolvedValue({ user: { id: "sa", role: "SUPER_ADMIN", chapterId: "retired" } });
  h.user.mockResolvedValue({ id: "sa", role: "SUPER_ADMIN", chapterId: "retired", status: "ACTIVE", activationPending: false });
  // Preserved staging audit: two rows, and no row owns slug "kronos1".
  // Match Prisma's unique lookup exactly; display names are never aliases.
  chapters = [kronos, retired];
  h.findUnique.mockImplementation(async ({ where }: { where: { id?: string; slug?: string } }) => {
    return chapters.find((chapter) => where.id !== undefined
      ? chapter.id === where.id : chapter.slug === where.slug) ?? null;
  });
  h.findFirst.mockResolvedValue(alpha);
  h.raw.mockResolvedValue([alias]);
  h.access.mockResolvedValue({ chapter: kronos });
});

describe("authenticated chapter landing resolver", () => {
  it("selects only landing identity fields and never returns chapter tokens or settings", async () => {
    const sensitive = { ...kronos, publicToken: "fixture-public-token", encryptedWhatsappToken: "fixture-ciphertext", settings: { private: true } };
    h.findUnique.mockImplementation(async ({ select }: { select?: Record<string, boolean> }) =>
      select ? Object.fromEntries(Object.keys(select).filter((key) => select[key]).map((key) => [key, sensitive[key as keyof typeof sensitive]])) : sensitive);
    const response = await GET(request("?chapterId=k"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { id: "k", slug: "kronos", name: "Kronos", status: "ACTIVE" } });
    expect(h.findUnique).toHaveBeenCalledWith({ where: { id: "k" }, select: { id: true, slug: true, name: true, status: true } });
  });
  it("retains a last active chapter", async () => {
    const response = await GET(request("?chapterId=k"));
    expect(await response.json()).toMatchObject({ data: kronos });
  });
  it.each(["retired", "missing"])("falls back alphabetically for last chapter %s", async (chapterId) => {
    const response = await GET(request(`?chapterId=${chapterId}`));
    expect(await response.json()).toMatchObject({ data: alpha });
    expect(h.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "ACTIVE" }, orderBy: [{ name: "asc" }, { id: "asc" }],
    }));
    expect(h.raw).not.toHaveBeenCalled(); // login fallback is alphabetical, not the merge target
  });
  it("returns no selection when every chapter is inactive", async () => {
    h.findFirst.mockResolvedValue(null);
    const response = await GET(request("?chapterId=retired"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: null });
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("ignores a requested foreign landing for %s", async (role) => {
    h.user.mockResolvedValue({ id: "ca", role, chapterId: "k", status: "ACTIVE", activationPending: false });
    const response = await GET(request("?chapterId=a"));
    expect(await response.json()).toMatchObject({ data: kronos });
    expect(h.findFirst).not.toHaveBeenCalled();
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("never falls back globally for an inactive %s home", async (role) => {
    h.user.mockResolvedValue({ id: "ca", role, chapterId: "retired", status: "ACTIVE", activationPending: false });
    const response = await GET(request());
    expect(await response.json()).toEqual({ data: null });
    expect(h.findFirst).not.toHaveBeenCalled();
  });
  it.each(["test-kronos", "kronos1"])("resolves the validated merge target of %s", async (slug) => {
    const response = await GET(request(`?slug=${slug}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: kronos });
    expect(h.access).toHaveBeenCalledWith(expect.objectContaining({ id: "sa" }), "k");
    expect(h.raw).toHaveBeenCalledWith(expect.objectContaining({ values: ["retired"] }));
    expect(h.findFirst).not.toHaveBeenCalled();
  });
  it.each([
    ["/test-kronos/traffic-lights", "test-kronos", "period=2026-10", "/kronos/traffic-lights?period=2026-10"],
    ["/kronos1/members", "kronos1", "search=A%26B&page=2", "/kronos/members?search=A%26B&page=2"],
  ])("resolves %s before preserving its suffix and query", async (pathname, slug, query, expected) => {
    const response = await GET(request(`?slug=${slug}`));
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(chapterRedirectPath(pathname, slug, data.slug, query)).toBe(expected);
  });
  it.each(["test-kronos", "kronos1"])("uses the proven target of %s rather than a hardcoded destination", async (slug) => {
    chapters = [kronos, retired, alpha];
    h.raw.mockResolvedValue([{ ...alias, canonicalChapterId: "a", canonicalChapterSlug: "alpha" }]);
    const response = await GET(request(`?slug=${slug}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: alpha });
    expect(h.access).toHaveBeenCalledWith(expect.objectContaining({ id: "sa" }), "a");
  });
  it.each(["test-kronos", "kronos1"])("preserves a real active chapter owning legacy slug %s", async (slug) => {
    const real = { ...alpha, slug, name: "Kronos1" };
    chapters = [kronos, real, ...(slug === "kronos1" ? [retired] : [])];
    const response = await GET(request(`?slug=${slug}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: real });
    expect(h.access).toHaveBeenCalledWith(expect.objectContaining({ id: "sa" }), "a");
    expect(h.raw).not.toHaveBeenCalled();
  });
  it.each(["unknown", "kronos2", "Kronos Chapter", "test-kronos1"])("keeps unknown slug or name %s unknown", async (slug) => {
    const response = await GET(request(`?slug=${encodeURIComponent(slug)}`));
    expect(response.status).toBe(404);
    expect(h.findFirst).not.toHaveBeenCalled();
    expect(h.raw).not.toHaveBeenCalled();
    expect(h.access).not.toHaveBeenCalled();
  });
  it.each(["test-kronos", "kronos1"])("rejects %s when its retained source is missing", async (slug) => {
    chapters = [kronos];
    const response = await GET(request(`?slug=${slug}`));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Chapter not found" });
    expect(h.raw).not.toHaveBeenCalled();
    expect(h.findFirst).not.toHaveBeenCalled();
    expect(h.access).not.toHaveBeenCalled();
  });
  describe.each(["test-kronos", "kronos1"])("strict provenance for %s", (slug) => {
    it.each([
      ["missing", null],
      ["invalid manifest", { ...alias, evidenceManifestSha256: "invalid" }],
      ["wrong source", { ...alias, sourceChapterId: "elsewhere" }],
      ["wrong identity method", { ...alias, identityMethod: "NAME_MATCH" }],
      ["invalid counts", { ...alias, unmatchedMemberCount: 1 }],
      ["missing target", { ...alias, canonicalChapterSlug: null, canonicalChapterStatus: null }],
      ["inactive target", { ...alias, canonicalChapterStatus: "INACTIVE" }],
      ["self target", { ...alias, canonicalChapterId: "retired" }],
      ["empty target", { ...alias, canonicalChapterId: "" }],
      ["chained target", { ...alias, chainedTargetLinkId: "next-link" }],
    ])("rejects %s provenance without selecting a chapter", async (_label, link) => {
      h.raw.mockResolvedValue(link ? [link] : []);
      const response = await GET(request(`?slug=${slug}`));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "Chapter not found" });
      expect(h.access).not.toHaveBeenCalled();
      expect(h.findFirst).not.toHaveBeenCalled();
    });
    it.each(["missing", "INACTIVE"])("rejects a canonical target that becomes %s at final lookup", async (status) => {
      chapters = status === "missing" ? [retired] : [{ ...kronos, status }, retired];
      const response = await GET(request(`?slug=${slug}`));
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "Chapter not found" });
      expect(h.access).not.toHaveBeenCalled();
    });
  });
  it("does not replace an inactive exact slug owner with the known legacy source", async () => {
    const owner = { ...retired, id: "real-owner", slug: "kronos1" };
    chapters = [kronos, retired, owner];
    h.raw.mockImplementation(async (sql: { values: string[] }) => sql.values[0] === "retired" ? [alias] : []);
    const response = await GET(request("?slug=kronos1"));
    expect(response.status).toBe(404);
    expect(h.raw).toHaveBeenCalledWith(expect.objectContaining({ values: ["real-owner"] }));
    expect(h.findUnique).not.toHaveBeenCalledWith(expect.objectContaining({ where: { slug: "test-kronos" } }));
  });
  it("validates provenance even if the known legacy source has become active", async () => {
    chapters = [kronos, { ...retired, status: "ACTIVE" }];
    h.raw.mockResolvedValue([]);
    const response = await GET(request("?slug=kronos1"));
    expect(response.status).toBe(404);
    expect(h.raw).toHaveBeenCalledWith(expect.objectContaining({ values: ["retired"] }));
    expect(h.access).not.toHaveBeenCalled();
  });
  it.each(["test-kronos", "kronos1"])("does not widen access through alias %s", async (slug) => {
    h.access.mockResolvedValue(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
    const response = await GET(request(`?slug=${slug}`));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(h.access).toHaveBeenCalledWith(expect.objectContaining({ id: "sa" }), "k");
    expect(h.findFirst).not.toHaveBeenCalled();
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("checks canonical target permission for %s with only a retired home", async (role) => {
    h.user.mockResolvedValue({ id: "scoped", role, chapterId: "retired", status: "ACTIVE", activationPending: false });
    h.access.mockResolvedValue(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
    const response = await GET(request("?slug=kronos1"));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(h.access).toHaveBeenCalledWith(expect.objectContaining({ id: "scoped", role }), "k");
    expect(h.findFirst).not.toHaveBeenCalled();
  });
  it("rejects unauthenticated callers before reading chapters", async () => {
    h.auth.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    expect(h.user).not.toHaveBeenCalled();
    expect(h.findFirst).not.toHaveBeenCalled();
  });
  it("uses the live role and rejects a revoked account", async () => {
    h.user.mockResolvedValue({ id: "sa", role: "SUPER_ADMIN", status: "INACTIVE" });
    expect((await GET(request())).status).toBe(403);
    expect(h.findFirst).not.toHaveBeenCalled();
  });
});

describe("legacy URLs with real chapter access and authorization helpers", () => {
  const canonical = { ...kronos, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
  const source = { ...retired, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };
  beforeEach(async () => {
    chapters = [canonical, source];
    h.raw.mockResolvedValue([{ ...alias, sourceChapterId: source.id, canonicalChapterId: canonical.id }]);
    h.findFirst.mockImplementation(async ({ where }: { where: { id?: string; slug?: string } }) =>
      chapters.find((chapter) => where.id !== undefined
        ? chapter.id === where.id : chapter.slug === where.slug) ?? null);
    const { assertChapterRouteAccess } = await vi.importActual<typeof import("@/lib/chapter-api-access")>("@/lib/chapter-api-access");
    h.access.mockImplementation(assertChapterRouteAccess);
  });
  describe.each(["test-kronos", "kronos1"])("URL %s", (slug) => {
    describe.each(["CHAPTER_ADMIN", "LT_MEMBER"])("%s boundaries", (role) => {
      beforeEach(() => {
        h.auth.mockResolvedValue({ user: { id: "scoped", role } });
        h.user.mockResolvedValue({
          id: "scoped", role, chapterId: source.id, status: "ACTIVE", activationPending: false,
          memberId: null, allowedPages: [], updatedAt: new Date(0),
        });
      });
      it("denies access with only a source chapter grant", async () => {
        h.grant.mockImplementation(async ({ where }: { where: { userId_chapterId: { chapterId: string } } }) =>
          where.userId_chapterId.chapterId === source.id ? { updatedAt: new Date(0) } : null);
        const response = await GET(request(`?slug=${slug}`));
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: "Forbidden" });
        expect(h.grant).toHaveBeenCalledWith(expect.objectContaining({
          where: { userId_chapterId: { userId: "scoped", chapterId: canonical.id } },
        }));
      });
      it("allows an existing canonical target grant", async () => {
        h.grant.mockImplementation(async ({ where }: { where: { userId_chapterId: { chapterId: string } } }) =>
          where.userId_chapterId.chapterId === canonical.id ? { updatedAt: new Date(0) } : null);
        const response = await GET(request(`?slug=${slug}`));
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ data: canonical });
        expect(h.grant).toHaveBeenCalledWith(expect.objectContaining({
          where: { userId_chapterId: { userId: "scoped", chapterId: canonical.id } },
        }));
      });
    });
  });
});

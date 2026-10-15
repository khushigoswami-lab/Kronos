import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { auth, authorize, db } = vi.hoisted(() => ({
  auth: vi.fn(), authorize: vi.fn(),
  db: { member: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() } },
}));
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: authorize }));
import { GET, PATCH, PUT } from "../route";

const chapterId = "chapter-s2-2";
const id = "member-s2-2";
const params = { params: Promise.resolve({ chapterId, id }) };
const droppedAt = new Date("2026-09-01T00:00:00Z");
let member: Record<string, unknown>;
function request(body: unknown, method = "PATCH") {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/members/${id}`, {
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
}

describe("S2.2 chapter-admin removal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    member = { id, chapterId, email: "member@example.test", status: "ACTIVE", droppedAt,
      waitingForBni: true, removedByAdminAt: null, removedByAdminReason: null };
    auth.mockResolvedValue({ user: { role: "CHAPTER_ADMIN" } });
    authorize.mockResolvedValue({ ok: true, actor: { role: "CHAPTER_ADMIN", chapterId } });
    db.member.findFirst.mockImplementation(async ({ where }) =>
      where.id === id && where.chapterId === chapterId ? { ...member } : null);
    db.member.update.mockImplementation(async ({ where, data }) => {
      if (where.removedByAdminAt === null && member.removedByAdminAt !== null) {
        throw Object.assign(new Error("Record no longer matches"), { code: "P2025" });
      }
      Object.assign(member, data); return { ...member };
    });
    db.member.updateMany.mockImplementation(async ({ where, data }) => {
      if (where.id !== id || where.chapterId !== chapterId) return { count: 0 };
      if (where.removedByAdminAt === null && member.removedByAdminAt !== null) return { count: 0 };
      Object.assign(member, data); return { count: 1 };
    });
  });

  it("removes with a trimmed reason while preserving drop and waiting-for-BNI fields", async () => {
    const response = await PATCH(request({ action: "remove", reason: "  Left the chapter  " }), params);
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.status).toBe("INACTIVE");
    expect(data.removedByAdminAt).toBeTruthy();
    expect(data.removedByAdminReason).toBe("Left the chapter");
    expect(data.droppedAt).toBe(droppedAt.toISOString());
    expect(data.waitingForBni).toBe(true);
  });

  it("Undo clears the override and waits for a fetch instead of activating", async () => {
    Object.assign(member, { status: "INACTIVE", removedByAdminAt: new Date(), removedByAdminReason: "Left" });
    const response = await PATCH(request({ action: "undo" }), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ status: "INACTIVE", removedByAdminAt: null,
      removedByAdminReason: null, droppedAt: droppedAt.toISOString(), waitingForBni: true });
  });

  it.each([undefined, "", "   ", "x".repeat(501), 123])("rejects invalid reason %j", async reason => {
    const response = await PATCH(request({ action: "remove", reason }), params);
    expect(response.status).toBe(400);
    expect(member.status).toBe("ACTIVE");
  });

  it.each(["LT_MEMBER", "SHOWRUNNER", "MEMBER"])("denies %s even if capability resolution allows it", async role => {
    authorize.mockResolvedValue({ ok: true, actor: { role, chapterId } });
    expect((await PATCH(request({ action: "remove", reason: "Left" }), params)).status).toBe(403);
    expect(member.status).toBe("ACTIVE");
    expect(db.member.findFirst).not.toHaveBeenCalled();
  });

  it("allows Super Admin removal in the authorized target chapter", async () => {
    authorize.mockResolvedValue({ ok: true, actor: { role: "SUPER_ADMIN", chapterId, userId: "super-fixture" } });
    expect((await PATCH(request({ action: "remove", reason: "Left" }), params)).status).toBe(200);
    expect(member.status).toBe("INACTIVE");
  });

  it("repeated Remove preserves the original override timestamp and reason", async () => {
    await PATCH(request({ action: "remove", reason: "Original" }), params);
    const first = { ...member };
    await PATCH(request({ action: "remove", reason: "Retry" }), params);
    expect(member.removedByAdminAt).toEqual(first.removedByAdminAt);
    expect(member.removedByAdminReason).toBe("Original");
  });

  it.each([false, true])("detail reason is private unless chapter.manage=%s", async manage => {
    member.removedByAdminReason = "Private reason";
    authorize.mockResolvedValue({ ok: true, actor: { role: manage ? "CHAPTER_ADMIN" : "LT_MEMBER", chapterId,
      capabilities: manage ? ["member.read", "chapter.manage"] : ["member.read"] } });
    const response = await GET(new NextRequest("http://localhost/test"), params);
    const body = await response.json();
    expect(response.status).toBe(200);
    if (manage) expect(body.data.removedByAdminReason).toBe("Private reason");
    else expect(body.data).not.toHaveProperty("removedByAdminReason");
  });

  it("honors live authorization denial before reading or mutating", async () => {
    authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await PATCH(request({ action: "undo" }), params)).status).toBe(403);
    expect(db.member.findFirst).not.toHaveBeenCalled();
  });

  it("denies an actor whose resolved chapter differs", async () => {
    authorize.mockResolvedValue({ ok: true, actor: { role: "CHAPTER_ADMIN", chapterId: "foreign" } });
    expect((await PATCH(request({ action: "undo" }), params)).status).toBe(403);
  });

  it("returns 404 for a member in another chapter", async () => {
    authorize.mockResolvedValue({ ok: true, actor: { role: "CHAPTER_ADMIN", chapterId: "foreign" } });
    const response = await PATCH(request({ action: "remove", reason: "Left" }), {
      params: Promise.resolve({ chapterId: "foreign", id }),
    });
    expect(response.status).toBe(404);
    expect(member.status).toBe("ACTIVE");
  });

  it("rejects malformed JSON, unknown actions and extra status/flag fields", async () => {
    for (const body of [{ action: "activate" }, { action: "undo", status: "ACTIVE" },
      { action: "remove", reason: "Left", removedByAdminAt: null }]) {
      expect((await PATCH(request(body), params)).status).toBe(400);
    }
    const bad = new NextRequest("http://localhost/test", { method: "PATCH", body: "{" });
    expect((await PATCH(bad, params)).status).toBe(400);
    expect(member.status).toBe("ACTIVE");
  });

  it.each(["ACTIVE", "ON_LEAVE"])("ordinary PUT cannot change flagged member to %s", async status => {
    Object.assign(member, { status: "INACTIVE", removedByAdminAt: new Date() });
    expect((await PUT(request({ status }, "PUT"), params)).status).toBe(409);
    expect(member.status).toBe("INACTIVE");
  });

  it("ordinary profile edits preserve the removal override", async () => {
    Object.assign(member, { status: "INACTIVE", removedByAdminAt: new Date(), removedByAdminReason: "Left" });
    const response = await PUT(request({ company: "Updated" }, "PUT"), params);
    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ company: "Updated", status: "INACTIVE", removedByAdminReason: "Left" });
  });

  it("a concurrent removal wins over an ordinary PUT using a stale unflagged snapshot", async () => {
    db.member.findFirst.mockImplementationOnce(async () => {
      const snapshot = { ...member };
      Object.assign(member, { status: "INACTIVE", removedByAdminAt: new Date(), removedByAdminReason: "Concurrent removal" });
      return snapshot;
    });
    const response = await PUT(request({ status: "ACTIVE" }, "PUT"), params);
    expect(response.status).toBe(409);
    expect(member.status).toBe("INACTIVE");
    expect(member.removedByAdminReason).toBe("Concurrent removal");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const authorization = vi.hoisted(() => ({ action: vi.fn(), policy: vi.fn() }));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: authorization.action }));
vi.mock("@/lib/authorization/chapter-module-action", () => ({ enforceChapterModulePolicy: authorization.policy }));
vi.mock("@/lib/prisma", () => ({ prisma: { chapterDesignation: { findMany: vi.fn() } } }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { GET } from "../route";

function request() {
  return new NextRequest("http://localhost/api/chapters/chapter-1/designations");
}

beforeEach(() => {
  vi.clearAllMocks();
  authorization.action.mockResolvedValue({ ok: true, actor: { userId: "actor", role: "LT_MEMBER", chapterId: "chapter-1", capabilities: ["member.read"] } });
  authorization.policy.mockResolvedValue({ ok: true, actor: { userId: "actor" } });
  vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([] as never);
});

describe("GET /api/chapters/:chapterId/designations", () => {
  it("returns the current PPT module-policy denial after live member.read authorization", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "actor", role: "CHAPTER_ADMIN" } } as never);
    authorization.policy.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });

    const response = await GET(request(), { params: Promise.resolve({ chapterId: "chapter-1" }) });

    expect(response.status).toBe(403);
    expect(prisma.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("denies before querying designations when the live member.read action is revoked", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "actor", role: "LT_MEMBER" } } as never);
    authorization.action.mockResolvedValue({ ok: false, response: new Response(null, { status: 403 }) });

    const response = await GET(request(), { params: Promise.resolve({ chapterId: "chapter-1" }) });

    expect(response.status).toBe(403);
    expect(prisma.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("allows a current member.read actor after the PPT policy passes", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "actor", role: "LT_MEMBER" } } as never);

    const response = await GET(request(), { params: Promise.resolve({ chapterId: "chapter-1" }) });

    expect(response.status).toBe(200);
    expect(authorization.action).toHaveBeenCalledWith(expect.anything(), "chapter-1", "member.read");
    expect(authorization.policy).toHaveBeenCalledWith(expect.objectContaining({ userId: "actor" }), "ppt.read");
  });
});
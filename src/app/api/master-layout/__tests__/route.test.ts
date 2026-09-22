// Unit tests for MasterLayout CRUD endpoints.
//
// Validates: auth guard, chapter scoping, role-based write gating, Zod
// document validation, name-uniqueness 409, optimistic-lock 409 on PATCH,
// and bootstrap idempotency.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";
import { Prisma } from "@prisma/client";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    masterLayout: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    chapter: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { GET as listGET, POST as listPOST } from "../route";
import { GET as singleGET, PATCH, DELETE } from "../[id]/route";
import { POST as bootstrapPOST } from "../bootstrap/route";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import { TEMPLATE_KEYS } from "@/lib/ppt/template-slots";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_CHAPTER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const LAYOUT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function adminSession(chapterId = CHAPTER_ID): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId,
      email: "admin@test.com",
      planKeys: ["ppt"],
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function memberSession(chapterId = CHAPTER_ID): Session {
  return {
    user: {
      id: "user-2",
      role: "MEMBER",
      chapterId,
      email: "member@test.com",
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function makeRequest(method: string, url: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

const mockLayoutRow = {
  id: LAYOUT_ID,
  chapterId: CHAPTER_ID,
  name: "Default — multi_person",
  description: null,
  document: defaultLayoutDocument("multi_person"),
  thumbnailUrl: null,
  schemaVersion: 1,
  isArchived: false,
  createdAt: new Date("2026-04-01T00:00:00Z"),
  updatedAt: new Date("2026-04-15T00:00:00Z"),
  createdBy: "user-1",
  updatedBy: "user-1",
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ── GET /api/master-layout ─────────────────────────────────────────────────

describe("GET /api/master-layout", () => {
  it("returns 401 when unauthenticated", async () => {
    vi.mocked(auth as any).mockResolvedValue(null);
    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));
    expect(res.status).toBe(401);
  });

  it("returns layouts for the user's chapter with needsBootstrap=false when populated", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([mockLayoutRow]);

    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layouts).toHaveLength(1);
    expect(body.needsBootstrap).toBe(false);
  });

  it("flags needsBootstrap=true when chapter has zero layouts", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([]);
    vi.mocked(prisma.masterLayout.create).mockResolvedValue(mockLayoutRow as never);

    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layouts).toHaveLength(0);
    expect(body.needsBootstrap).toBe(true);
  });

  it("keeps chapterId on the post-bootstrap re-fetch (never leaks other chapters)", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.create).mockResolvedValue(mockLayoutRow as never);
    vi.mocked(prisma.masterLayout.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...mockLayoutRow, chapterId: CHAPTER_ID }]);

    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layouts).toHaveLength(1);
    expect(body.layouts[0].chapterId).toBe(CHAPTER_ID);

    const secondWhere = vi.mocked(prisma.masterLayout.findMany).mock.calls[1]?.[0]?.where;
    expect(secondWhere).toMatchObject({ chapterId: CHAPTER_ID });
  });

  it("blocks non-super-admins from reading other chapters", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    const url = `http://x/api/master-layout?chapterId=${OTHER_CHAPTER_ID}`;
    const res = await listGET(makeRequest("GET", url));
    expect(res.status).toBe(403);
  });
});

// ── POST /api/master-layout ─────────────────────────────────────────────────

describe("POST /api/master-layout", () => {
  it("rejects unauthenticated requests", async () => {
    vi.mocked(auth as any).mockResolvedValue(null);
    const res = await listPOST(
      makeRequest("POST", "http://x/api/master-layout", {
        name: "New",
        templateKey: "multi_person",
      }),
    );
    expect(res.status).toBe(401);
  });

  it("rejects non-admin users with 403", async () => {
    vi.mocked(auth as any).mockResolvedValue(memberSession());
    const res = await listPOST(
      makeRequest("POST", "http://x/api/master-layout", {
        name: "New",
        templateKey: "multi_person",
      }),
    );
    expect(res.status).toBe(403);
  });

  it("creates a layout from templateKey when no document supplied", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.create).mockResolvedValue(mockLayoutRow);

    const res = await listPOST(
      makeRequest("POST", "http://x/api/master-layout", {
        name: "Hero photo header",
        templateKey: "multi_person",
      }),
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.layout.id).toBe(LAYOUT_ID);
    expect(prisma.masterLayout.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        chapterId: CHAPTER_ID,
        name: "Hero photo header",
        document: expect.objectContaining({ version: 1 }),
        createdBy: "user-1",
      }),
    });
  });

  it("returns 400 when neither templateKey nor document provided", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    const res = await listPOST(
      makeRequest("POST", "http://x/api/master-layout", { name: "Empty" }),
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when document fails Zod validation", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    const res = await listPOST(
      makeRequest("POST", "http://x/api/master-layout", {
        name: "Broken",
        document: { version: 999, garbage: true },
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/Validation/);
  });

  it("returns 409 on (chapterId, name) collision (P2002)", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    const p2002 = new Prisma.PrismaClientKnownRequestError("Unique violation", {
      code: "P2002",
      clientVersion: "5.0.0",
    });
    vi.mocked(prisma.masterLayout.create).mockRejectedValue(p2002);

    const res = await listPOST(
      makeRequest("POST", "http://x/api/master-layout", {
        name: "Hero photo header",
        templateKey: "multi_person",
      }),
    );
    expect(res.status).toBe(409);
  });
});

// ── PATCH /api/master-layout/[id] ──────────────────────────────────────────

describe("PATCH /api/master-layout/[id]", () => {
  function patchParams() {
    return { params: Promise.resolve({ id: LAYOUT_ID }) };
  }

  it("rejects non-admin write attempts with 403", async () => {
    vi.mocked(auth as any).mockResolvedValue(memberSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {
        name: "Renamed",
      }),
      patchParams(),
    );
    expect(res.status).toBe(403);
  });

  it("returns 404 when row does not exist", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(null);

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {
        name: "Renamed",
      }),
      patchParams(),
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 when no fields provided", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {}),
      patchParams(),
    );
    expect(res.status).toBe(400);
  });

  it("updates name and returns the new row", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);
    vi.mocked(prisma.masterLayout.update).mockResolvedValue({
      ...mockLayoutRow,
      name: "Renamed",
    });

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {
        name: "Renamed",
      }),
      patchParams(),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layout.name).toBe("Renamed");
  });

  it("rejects stale optimistic lock with 409 + current snapshot", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {
        name: "Late edit",
        expectedUpdatedAt: "2020-01-01T00:00:00.000Z",
      }),
      patchParams(),
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.current.id).toBe(LAYOUT_ID);
  });

  it("validates document with Zod when supplied", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {
        document: { not: "valid" },
      }),
      patchParams(),
    );
    expect(res.status).toBe(400);
  });
});

// ── DELETE /api/master-layout/[id] ─────────────────────────────────────────

describe("DELETE /api/master-layout/[id]", () => {
  function delParams() {
    return { params: Promise.resolve({ id: LAYOUT_ID }) };
  }

  it("soft-deletes by setting isArchived=true", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);
    vi.mocked(prisma.masterLayout.update).mockResolvedValue({
      ...mockLayoutRow,
      isArchived: true,
    });

    const res = await DELETE(
      makeRequest("DELETE", `http://x/api/master-layout/${LAYOUT_ID}`),
      delParams(),
    );
    expect(res.status).toBe(200);
    expect(prisma.masterLayout.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: LAYOUT_ID },
        data: expect.objectContaining({ isArchived: true }),
      }),
    );
  });

  it("blocks members with 403", async () => {
    vi.mocked(auth as any).mockResolvedValue(memberSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);

    const res = await DELETE(
      makeRequest("DELETE", `http://x/api/master-layout/${LAYOUT_ID}`),
      delParams(),
    );
    expect(res.status).toBe(403);
  });
});

// ── GET /api/master-layout/[id] (single) ──────────────────────────────────

describe("GET /api/master-layout/[id]", () => {
  function getParams() {
    return { params: Promise.resolve({ id: LAYOUT_ID }) };
  }

  it("returns the document for the owning chapter", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);

    const res = await singleGET(
      makeRequest("GET", `http://x/api/master-layout/${LAYOUT_ID}`),
      getParams(),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layout.id).toBe(LAYOUT_ID);
  });

  it("blocks cross-chapter reads with 403", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession(OTHER_CHAPTER_ID));
    vi.mocked(prisma.masterLayout.findUnique).mockResolvedValue(mockLayoutRow);

    const res = await singleGET(
      makeRequest("GET", `http://x/api/master-layout/${LAYOUT_ID}`),
      getParams(),
    );
    expect(res.status).toBe(403);
  });
});

// ── POST /api/master-layout/bootstrap ──────────────────────────────────────

describe("POST /api/master-layout/bootstrap", () => {
  it("creates one layout per templateKey on a fresh chapter", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([]);
    vi.mocked(prisma.masterLayout.create).mockResolvedValue(mockLayoutRow);
    // Final findMany call (after create loop) returns the seeded set.
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce([]);
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(
      TEMPLATE_KEYS.map((k) => ({ ...mockLayoutRow, name: `Default — ${k}` })),
    );

    const res = await bootstrapPOST(
      makeRequest("POST", "http://x/api/master-layout/bootstrap"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.created).toBe(TEMPLATE_KEYS.length);
    expect(body.skipped).toBe(0);
  });

  it("skips layouts that already exist (idempotent)", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // Pretend every default name already exists.
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(
      TEMPLATE_KEYS.map((k) => ({ ...mockLayoutRow, name: `Default — ${k}` })),
    );
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(
      TEMPLATE_KEYS.map((k) => ({ ...mockLayoutRow, name: `Default — ${k}` })),
    );

    const res = await bootstrapPOST(
      makeRequest("POST", "http://x/api/master-layout/bootstrap"),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.created).toBe(0);
    expect(body.skipped).toBe(TEMPLATE_KEYS.length);
    expect(prisma.masterLayout.create).not.toHaveBeenCalled();
  });

  it("rejects non-admin callers with 403", async () => {
    vi.mocked(auth as any).mockResolvedValue(memberSession());
    const res = await bootstrapPOST(
      makeRequest("POST", "http://x/api/master-layout/bootstrap"),
    );
    expect(res.status).toBe(403);
  });
});

// ── SUPER_ADMIN chapter fallback ────────────────────────────────────────────

describe("SUPER_ADMIN chapter fallback", () => {
  function superSession(): Session {
    return {
      user: {
        id: "super-1",
        role: "SUPER_ADMIN",
        chapterId: null,
        email: "super@test.com",
      },
      expires: "2099-01-01",
    } as unknown as Session;
  }

  it("falls back to the first chapter when SUPER_ADMIN has no chapterId and none was requested", async () => {
    vi.mocked(auth as any).mockResolvedValue(superSession());
    vi.mocked(prisma.chapter.findFirst).mockResolvedValue({
      id: CHAPTER_ID,
    } as any);
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([mockLayoutRow]);

    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layouts).toHaveLength(1);
    expect(prisma.chapter.findFirst).toHaveBeenCalled();
  });

  it("returns 400 only when no chapters exist on the install", async () => {
    vi.mocked(auth as any).mockResolvedValue(superSession());
    vi.mocked(prisma.chapter.findFirst).mockResolvedValue(null);

    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/no chapters exist/i);
  });

  it("honours explicit ?chapterId for SUPER_ADMIN without consulting the fallback", async () => {
    vi.mocked(auth as any).mockResolvedValue(superSession());
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([mockLayoutRow]);

    const res = await listGET(
      makeRequest("GET", `http://x/api/master-layout?chapterId=${OTHER_CHAPTER_ID}`),
    );
    expect(res.status).toBe(200);
    expect(prisma.chapter.findFirst).not.toHaveBeenCalled();
  });
});

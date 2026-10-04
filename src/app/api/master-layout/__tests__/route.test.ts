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
      findFirst: vi.fn(),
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

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session, chapterId, capability) => {
    if (!session?.user) {
      return { ok: false, response: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }) };
    }
    if (!chapterId) {
      return { ok: false, response: new Response(JSON.stringify({ error: "An explicit chapter context is required" }), { status: 400 }) };
    }
    if (session.user.role !== "SUPER_ADMIN" && session.user.role !== "CHAPTER_ADMIN") {
      return { ok: false, response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) };
    }
    if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
      return { ok: false, response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) };
    }
    return { ok: true, actor: { userId: session.user.id, chapterId, capabilities: [capability] } };
  }),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { GET as listGET, POST as listPOST } from "../route";
import { GET as singleGET, PATCH, DELETE } from "../[id]/route";
import { POST as bootstrapPOST } from "../bootstrap/route";
import { defaultLayoutDocument, defaultLayoutName } from "@/lib/ppt/layout-defaults";
import { TEMPLATE_KEYS } from "@/lib/ppt/template-slots";

const authMock = auth as unknown as {
  mockResolvedValue(value: Session | null): void;
};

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
  const requestUrl = new URL(url);
  if (requestUrl.pathname.startsWith("/api/master-layout") && !requestUrl.searchParams.has("chapterId")) {
    requestUrl.searchParams.set("chapterId", CHAPTER_ID);
  }
  return new NextRequest(requestUrl, {
    method,
    headers: { "content-type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

const mockLayoutRow = {
  id: LAYOUT_ID,
  chapterId: CHAPTER_ID,
  name: "Default Ã¢â‚¬â€ multi_person",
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

// Ã¢â€â‚¬Ã¢â€â‚¬ GET /api/master-layout Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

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

  it("returns a validated document templateKey as lightweight list metadata for regenerated names", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([
      {
        ...mockLayoutRow,
        name: "Regenerated current deck",
        document: defaultLayoutDocument("welcome"),
      },
    ]);

    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layouts[0]).toMatchObject({
      id: LAYOUT_ID,
      name: "Regenerated current deck",
      templateKey: "welcome",
    });
    expect(body.layouts[0]).not.toHaveProperty("document");
  });

  it("does not expose an unregistered document templateKey in list metadata", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([
      {
        ...mockLayoutRow,
        document: { ...defaultLayoutDocument("welcome"), templateKey: "unknown_source_template" },
      },
    ]);

    const res = await listGET(makeRequest("GET", "http://x/api/master-layout"));

    expect(res.status).toBe(200);
    expect((await res.json()).layouts[0].templateKey).toBeNull();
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

// Ã¢â€â‚¬Ã¢â€â‚¬ POST /api/master-layout Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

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

// Ã¢â€â‚¬Ã¢â€â‚¬ PATCH /api/master-layout/[id] Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

describe("PATCH /api/master-layout/[id]", () => {
  function patchParams() {
    return { params: Promise.resolve({ id: LAYOUT_ID }) };
  }

  it("rejects non-admin write attempts with 403", async () => {
    vi.mocked(auth as any).mockResolvedValue(memberSession());
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);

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
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(null);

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
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {}),
      patchParams(),
    );
    expect(res.status).toBe(400);
  });

  it("updates name and returns the new row", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);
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
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);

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
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);

    const res = await PATCH(
      makeRequest("PATCH", `http://x/api/master-layout/${LAYOUT_ID}`, {
        document: { not: "valid" },
      }),
      patchParams(),
    );
    expect(res.status).toBe(400);
  });
});

// Ã¢â€â‚¬Ã¢â€â‚¬ DELETE /api/master-layout/[id] Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

describe("DELETE /api/master-layout/[id]", () => {
  function delParams() {
    return { params: Promise.resolve({ id: LAYOUT_ID }) };
  }

  it("soft-deletes by setting isArchived=true", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);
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
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);

    const res = await DELETE(
      makeRequest("DELETE", `http://x/api/master-layout/${LAYOUT_ID}`),
      delParams(),
    );
    expect(res.status).toBe(403);
  });
});

// Ã¢â€â‚¬Ã¢â€â‚¬ GET /api/master-layout/[id] (single) Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

describe("GET /api/master-layout/[id]", () => {
  function getParams() {
    return { params: Promise.resolve({ id: LAYOUT_ID }) };
  }

  it("returns the document for the owning chapter", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);

    const res = await singleGET(
      makeRequest("GET", `http://x/api/master-layout/${LAYOUT_ID}`),
      getParams(),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layout.id).toBe(LAYOUT_ID);
  });

  it("returns a zero-slot external presentation document unchanged without a write", async () => {
    const sourceDocument = {
      version: 1,
      templateKey: "external_pptx",
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "solid", color: "#13294B" },
      elements: [{ id: "source-chrome", type: "rect", bbox: { x: 0, y: 0, w: 13.333, h: 7.5 } }],
      slots: [],
      meta: { sourceStaticMode: "overlay" },
    };
    authMock.mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue({
      ...mockLayoutRow,
      document: sourceDocument,
    });

    const res = await singleGET(
      makeRequest("GET", `http://x/api/master-layout/${LAYOUT_ID}`),
      getParams(),
    );

    expect(res.status).toBe(200);
    expect((await res.json()).layout.document).toEqual(sourceDocument);
    expect(prisma.masterLayout.update).not.toHaveBeenCalled();
  });

  it("returns an unselected template-less empty legacy document unchanged without a write", async () => {
    const legacyDocument = {
      version: 1,
      size: { w: 13.333, h: 7.5, unit: "in" },
      background: { type: "solid", color: "#F4F1EA" },
      elements: [{ id: "legacy-source-element", type: "text", text: "SOURCE TEXT" }],
      slots: [],
      legacySourceMarker: "preserve-exact-stored-document",
    };
    authMock.mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue({
      ...mockLayoutRow,
      name: "Imported legacy composition",
      document: legacyDocument,
    });

    const res = await singleGET(
      makeRequest("GET", `http://x/api/master-layout/${LAYOUT_ID}`),
      getParams(),
    );

    expect(res.status).toBe(200);
    expect((await res.json()).layout.document).toEqual(legacyDocument);
    expect(prisma.masterLayout.update).not.toHaveBeenCalled();
  });

  it("blocks cross-chapter reads with 403", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession(OTHER_CHAPTER_ID));
    vi.mocked(prisma.masterLayout.findFirst).mockResolvedValue(mockLayoutRow);

    const res = await singleGET(
      makeRequest("GET", `http://x/api/master-layout/${LAYOUT_ID}`),
      getParams(),
    );
    expect(res.status).toBe(403);
  });
});

// Ã¢â€â‚¬Ã¢â€â‚¬ POST /api/master-layout/bootstrap Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

describe("POST /api/master-layout/bootstrap", () => {
  it("creates one layout per templateKey on a fresh chapter", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValue([]);
    vi.mocked(prisma.masterLayout.create).mockResolvedValue(mockLayoutRow);
    // Final findMany call (after create loop) returns the seeded set.
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce([]);
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(
      TEMPLATE_KEYS.map((k) => ({ ...mockLayoutRow, name: `Default Ã¢â‚¬â€ ${k}` })),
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
      TEMPLATE_KEYS.map((k) => ({ ...mockLayoutRow, name: defaultLayoutName(k) })),
    );
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(
      TEMPLATE_KEYS.map((k) => ({ ...mockLayoutRow, name: defaultLayoutName(k) })),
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

  it("does not duplicate a renamed starter when its template metadata already exists", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    const renamedStarters = TEMPLATE_KEYS.map((key) => ({
      ...mockLayoutRow,
      id: `layout-${key}`,
      name: `Renamed ${key}`,
      document: defaultLayoutDocument(key),
    }));
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(renamedStarters);
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(renamedStarters);

    const res = await bootstrapPOST(
      makeRequest("POST", "http://x/api/master-layout/bootstrap"),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      created: 0,
      skipped: TEMPLATE_KEYS.length,
    });
    expect(prisma.masterLayout.create).not.toHaveBeenCalled();
  });

  it("does not duplicate a legacy default whose document predates template metadata", async () => {
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    const keylessLegacyDefaults = TEMPLATE_KEYS.map((key) => {
      const documentWithoutTemplateKey = defaultLayoutDocument(key);
      delete documentWithoutTemplateKey.templateKey;
      return {
        ...mockLayoutRow,
        id: `legacy-${key}`,
        name: `Default — ${key}`,
        document: documentWithoutTemplateKey,
      };
    });
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(keylessLegacyDefaults);
    vi.mocked(prisma.masterLayout.findMany).mockResolvedValueOnce(keylessLegacyDefaults);

    const res = await bootstrapPOST(
      makeRequest("POST", "http://x/api/master-layout/bootstrap"),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      created: 0,
      skipped: TEMPLATE_KEYS.length,
    });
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

// Ã¢â€â‚¬Ã¢â€â‚¬ SUPER_ADMIN explicit chapter context Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬

describe("SUPER_ADMIN explicit chapter context", () => {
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

  it("requires an explicit chapter rather than falling back to an arbitrary chapter", async () => {
    vi.mocked(auth as any).mockResolvedValue(superSession());
    const res = await listGET(new NextRequest("http://x/api/master-layout"));
    expect(res.status).toBe(400);
    expect(prisma.masterLayout.findMany).not.toHaveBeenCalled();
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

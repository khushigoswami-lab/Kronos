// Domain fixtures stub the policy boundary; live policy is exercised by the owned PG suite.
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session: { user?: { id: string; role: string; memberId?: string | null } } | null, chapterId: string, action: string) => {
    if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    const { userMayAccessChapterRoute } = await import("@/lib/chapter-api-access");
    const { userMayEditSeating } = await import("@/lib/seating/seating-access");
    const allowed = action === "seating.edit"
      ? await userMayEditSeating(session.user, chapterId)
      : await userMayAccessChapterRoute(session.user, chapterId);
    if (!allowed) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    return { ok: true, actor: { userId: session.user.id, chapterId } };
  }),
}));
/**
 * R13 MR-C — PUBLISHED-readonly contract.
 *
 * Asserts every seating mutation endpoint refuses to modify a SeatingOrder
 * whose status is PUBLISHED. HTTP contracts: PUT/DELETE = 403,
 * randomize/publish = 400. Import previews
 * are read only; guarded import apply creates or replaces a DRAFT only.
 *
 * Runs under the node environment (not jsdom): import-csv now takes a
 * multipart body, and jsdom's Blob/File globals don't brand-check against
 * undici's internal multipart parser (see import-csv/__tests__/route.test.ts).
 */
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    seatingOrder: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      create: vi.fn(),
    },
    seatingAssignment: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    seatingLayoutDefaults: { findUnique: vi.fn() },
    seatingAvoidancePair: { findMany: vi.fn() },
    member: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn(async (user, chapterId) =>
    user?.role === "SUPER_ADMIN" || user?.chapterId === chapterId),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { PUT as updateOrder, DELETE as deleteOrder } from "../[orderId]/route";
import { POST as randomizeOrder } from "../[orderId]/randomize/route";
import { POST as publishOrder } from "../[orderId]/publish/route";
import { POST as importCsv } from "../import-csv/route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PUBLISHED_ORDER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function adminSession(): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "test@test.com",
      firstName: "Test",
      lastName: "User",
      planKeys: ["ppt"],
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

/**
 * Builds a raw multipart/form-data body by hand — jsdom's Blob/File globals
 * don't brand-check against undici's internal multipart parser, so we can't
 * use a WHATWG FormData/File here (this file runs under the node environment
 * override above, but the helper is kept self-contained regardless).
 */
function makeCsvImportRequest(url: string, csv: string, fields: Record<string, string> = {}): NextRequest {
  const boundary = "----seatingtestboundary1234567890";
  const data = Buffer.from(csv, "utf-8");
  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="seating.csv"\r\n` +
      `Content-Type: text/csv\r\n\r\n`
  );
  const epilogue = Buffer.from(`\r\n${Object.entries(fields).map(([name, value]) =>
    `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
  ).join("")}--${boundary}--\r\n`);
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat([preamble, data, epilogue]),
  });
}

const publishedOrderRow = {
  id: PUBLISHED_ORDER_ID,
  chapterId: CHAPTER_ID,
  status: "PUBLISHED" as const,
  monthLabel: null,
  publishedAt: new Date("2026-04-20T00:00:00Z"),
  publishedBy: null,
  createdAt: new Date("2026-04-20T00:00:00Z"),
  updatedAt: new Date("2026-04-20T00:00:00Z"),
  assignments: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(auth as any).mockResolvedValue(adminSession());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: CHAPTER_ID } as any);
});

describe("PUBLISHED orders are read-only across every seating mutation endpoint", () => {
  it("PUT /seating/:orderId returns 403 when order is PUBLISHED", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique).mockResolvedValue(publishedOrderRow as any);

    const req = makeRequest(
      "PUT",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${PUBLISHED_ORDER_ID}`,
      { assignments: [] }
    );
    const res = await updateOrder(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: PUBLISHED_ORDER_ID }),
    });

    expect(res.status).toBe(403);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("DELETE /seating/:orderId returns 403 when order is PUBLISHED", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique).mockResolvedValue(publishedOrderRow as any);

    const req = makeRequest(
      "DELETE",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${PUBLISHED_ORDER_ID}`
    );
    const res = await deleteOrder(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: PUBLISHED_ORDER_ID }),
    });

    expect(res.status).toBe(403);
    expect(prisma.seatingOrder.delete).not.toHaveBeenCalled();
  });

  it("POST /seating/:orderId/randomize returns 400 when order is PUBLISHED", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique).mockResolvedValue(publishedOrderRow as any);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${PUBLISHED_ORDER_ID}/randomize`,
      { preserveLocked: true }
    );
    const res = await randomizeOrder(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: PUBLISHED_ORDER_ID }),
    });

    expect(res.status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("POST /seating/:orderId/publish returns 400 when order is already PUBLISHED", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findUnique).mockResolvedValue(publishedOrderRow as any);

    const req = makeRequest(
      "POST",
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/${PUBLISHED_ORDER_ID}/publish`
    );
    const res = await publishOrder(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID, orderId: PUBLISHED_ORDER_ID }),
    });

    expect(res.status).toBe(400);
    expect(prisma.seatingOrder.update).not.toHaveBeenCalled();
  });

  it("POST /seating/import-csv defaults to a read-only preview when only a published order exists", async () => {
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.member.findMany).mockResolvedValue([
      { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", firstName: "Alice", lastName: "Smith", status: "ACTIVE", email: "alice@example.com" },
    ] as never);
    vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue(null);

    const csv = "seat,member_name\n1,Alice Smith\n";
    const req = makeCsvImportRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/import-csv`,
      csv
    );
    const res = await importCsv(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.canApply).toBe(true);
    expect(json.data.guard).toEqual({ orderId: null, expectedUpdatedAt: null });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.create).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.update).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.delete).not.toHaveBeenCalled();

    // The handler must only ever ask for DRAFT orders, never PUBLISHED ones
    const findFirstCalls = vi.mocked(prisma.seatingOrder.findFirst).mock.calls;
    for (const call of findFirstCalls) {
      const where = (call[0] as { where?: { status?: string } } | undefined)?.where;
      expect(where?.status).toBe("DRAFT");
    }
  });

  it("guarded import apply creates a draft without writing the existing published order", async () => {
    const memberId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const member = { id: memberId, firstName: "Alice", lastName: "Smith", status: "ACTIVE", email: "alice@example.com" };
    const beforePublished = structuredClone(publishedOrderRow);
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.member.findMany).mockResolvedValue([member] as never);
    vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: CHAPTER_ID }]);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: unknown) =>
      (callback as (tx: typeof prisma) => Promise<unknown>)(prisma) as never);
    vi.mocked(prisma.seatingOrder.create).mockImplementation((args) => Promise.resolve({
      ...publishedOrderRow, id: "new-draft", status: "DRAFT", publishedAt: null,
      assignments: (args.data.assignments as { create: unknown[] }).create.map((assignment) => ({
        ...(assignment as object), id: "new-assignment", orderId: "new-draft", member, roleDefinition: null,
      })),
    }) as never);

    const req = makeCsvImportRequest(`http://localhost/api/chapters/${CHAPTER_ID}/seating/import-csv`,
      "seat,member_name\n1,Alice Smith\n", { mode: "apply", guard: JSON.stringify({ orderId: null, expectedUpdatedAt: null }) });
    const res = await importCsv(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.status).toBe("DRAFT");
    expect(json.data.assignments).toEqual([{
      seatNumber: 1, assignmentType: "FREE", member, role: null, isVisitorAnchor: false,
    }]);
    expect(prisma.seatingOrder.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ chapterId: CHAPTER_ID, status: "DRAFT" }),
    }));
    expect(prisma.seatingOrder.update).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.delete).not.toHaveBeenCalled();
    expect(prisma.seatingAssignment.deleteMany).not.toHaveBeenCalled();
    expect(publishedOrderRow).toEqual(beforePublished);
    for (const [query] of vi.mocked(prisma.seatingOrder.findFirst).mock.calls) {
      expect(query?.where).toEqual({ chapterId: CHAPTER_ID, status: "DRAFT" });
    }
  });

  it("import apply without a preview guard refuses all writes", async () => {
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.member.findMany).mockResolvedValue([]);
    vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue(null);
    const req = makeCsvImportRequest(`http://localhost/api/chapters/${CHAPTER_ID}/seating/import-csv`,
      "seat,member_name\n1,Alice Smith\n", { mode: "apply" });
    const res = await importCsv(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });

    expect(res.status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.create).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.update).not.toHaveBeenCalled();
    expect(prisma.seatingOrder.delete).not.toHaveBeenCalled();
  });
});

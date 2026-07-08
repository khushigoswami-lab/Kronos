/**
 * R13 MR-C — PUBLISHED-readonly contract.
 *
 * Asserts every seating mutation endpoint refuses to modify a SeatingOrder
 * whose status is PUBLISHED. The status codes documented here are the
 * CURRENT contract returned by the existing handlers; we are NOT renegotiating
 * the codes in this MR (PUT/DELETE/import-csv = 403, randomize/publish = 400).
 *
 * If you change a code in this file, you ALSO have to change the corresponding
 * route handler — and a separate decision-locking step from the user.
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
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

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
function makeCsvImportRequest(url: string, csv: string): NextRequest {
  const boundary = "----seatingtestboundary1234567890";
  const data = Buffer.from(csv, "utf-8");
  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="seating.csv"\r\n` +
      `Content-Type: text/csv\r\n\r\n`
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`);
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

  it("POST /seating/import-csv NEVER touches PUBLISHED orders (only DRAFT)", async () => {
    // The import-csv route only ever queries for status='DRAFT' and
    // creates a new DRAFT when none exists. We assert: when no DRAFT exists,
    // a PUBLISHED row is never queried, updated, or deleted by this handler.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.member.findMany).mockResolvedValue([
      { id: "mem-alice", firstName: "Alice", lastName: "Smith" },
    ] as any);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue({
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
    } as any);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => {
      // Spy on the transaction client to ensure no PUBLISHED row is updated
      const tx = {
        seatingAssignment: {
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        seatingOrder: {
          create: vi.fn().mockResolvedValue({ id: "new-draft", status: "DRAFT" }),
          findUnique: vi.fn().mockResolvedValue({
            id: "new-draft",
            status: "DRAFT",
            assignments: [],
          }),
          update: vi.fn(), // must NEVER be called against PUBLISHED
          delete: vi.fn(), // must NEVER be called against PUBLISHED
        },
      };
      const out = await cb(tx);
      // Guard: nothing in the transaction can have updated/deleted any order
      expect(tx.seatingOrder.update).not.toHaveBeenCalled();
      expect(tx.seatingOrder.delete).not.toHaveBeenCalled();
      return out;
    });

    const csv = "seat,member_name\n1,Alice Smith\n";
    const req = makeCsvImportRequest(
      `http://localhost/api/chapters/${CHAPTER_ID}/seating/import-csv`,
      csv
    );
    const res = await importCsv(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(201);

    // The handler must only ever ask for DRAFT orders, never PUBLISHED ones
    const findFirstCalls = vi.mocked(prisma.seatingOrder.findFirst).mock.calls;
    for (const call of findFirstCalls) {
      const where = (call[0] as { where?: { status?: string } } | undefined)?.where;
      expect(where?.status).toBe("DRAFT");
    }
  });
});

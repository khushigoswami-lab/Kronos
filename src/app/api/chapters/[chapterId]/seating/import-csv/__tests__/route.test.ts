/**
 * R13 MR-C — POST /api/chapters/:chapterId/seating/import-csv
 *
 * Tests cover:
 *   - Valid CSV → 201 + DRAFT replaced/created, member resolved by exact name
 *   - Unknown member name → 400, errors[] populated, NO DB write
 *   - Duplicate seat number → 400, errors[]
 *   - Out-of-range seat number → 400, errors[]
 *   - Malformed CSV (missing header) → 400, errors[]
 *   - PUBLISHED guard: handler only queries/touches DRAFT rows
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn() },
    seatingOrder: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    seatingAssignment: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    seatingLayoutDefaults: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { POST as importCsv } from "../route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function adminSession(): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "test@test.com",
      firstName: "Test",
      lastName: "User",
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function makeRequest(body: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER_ID}/seating/import-csv`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }
  );
}

const ALICE_ID = "11111111-1111-4111-8111-111111111111";
const BOB_ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.clearAllMocks();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(auth as any).mockResolvedValue(adminSession());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ id: CHAPTER_ID } as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue({
    ltSeats: 3,
    innerPerSide: 26,
    middlePerSide: 0,
    outerPerSide: 27,
  } as any);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.member.findMany).mockResolvedValue([
    { id: ALICE_ID, firstName: "Alice", lastName: "Smith" },
    { id: BOB_ID, firstName: "Bob", lastName: "Jones" },
  ] as any);
});

function mockTransactionFor(rows: number) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => {
    const tx = {
      seatingAssignment: {
        createMany: vi.fn().mockResolvedValue({ count: rows }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      seatingOrder: {
        create: vi
          .fn()
          .mockResolvedValue({ id: "new-draft", status: "DRAFT", chapterId: CHAPTER_ID }),
        findUnique: vi.fn().mockResolvedValue({
          id: "new-draft",
          status: "DRAFT",
          chapterId: CHAPTER_ID,
          assignments: [],
        }),
        update: vi.fn(),
        delete: vi.fn(),
      },
    };
    return cb(tx);
  });
}

describe("POST /api/chapters/:chapterId/seating/import-csv", () => {
  it("creates a DRAFT and writes assignments when CSV is valid (no existing draft)", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(2);

    const csv = "seat,member_name\n1,Alice Smith\n2,Bob Jones\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(2);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("REPLACES the existing DRAFT instead of creating a new one", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue({
      id: "existing-draft",
      chapterId: CHAPTER_ID,
      status: "DRAFT",
    } as any);

    let createCalled = false;
    let deleteManyCalled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => {
      const tx = {
        seatingAssignment: {
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
          deleteMany: vi.fn().mockImplementation(() => {
            deleteManyCalled = true;
            return Promise.resolve({ count: 5 });
          }),
        },
        seatingOrder: {
          create: vi.fn().mockImplementation(() => {
            createCalled = true;
            return Promise.resolve({ id: "should-not-be-created" });
          }),
          findUnique: vi.fn().mockResolvedValue({
            id: "existing-draft",
            status: "DRAFT",
            assignments: [],
          }),
          update: vi.fn(),
          delete: vi.fn(),
        },
      };
      return cb(tx);
    });

    const csv = "seat,member_name\n1,Alice Smith\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(201);
    expect(deleteManyCalled).toBe(true);
    expect(createCalled).toBe(false);
  });

  it("returns 400 with errors[] when a member name does not match any active member", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);

    const csv = "seat,member_name\n1,Alice Smith\n2,Nonexistent Person\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(Array.isArray(json.errors)).toBe(true);
    expect(json.errors.length).toBeGreaterThan(0);
    expect(json.errors[0].message).toMatch(/Nonexistent Person/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 with errors[] when CSV has duplicate seat numbers", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);

    const csv = "seat,member_name\n1,Alice Smith\n1,Bob Jones\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.errors.some((e: { message: string }) => /Duplicate seat/i.test(e.message))).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 with errors[] when seat number is outside layout range", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    // 3 + 2*1 + 0 + 2*1 = 7 max seats with this layout
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue({
      ltSeats: 3,
      innerPerSide: 1,
      middlePerSide: 0,
      outerPerSide: 1,
    } as any);

    const csv = "seat,member_name\n9999,Alice Smith\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.errors.some((e: { message: string }) => /outside the layout/i.test(e.message))).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 when CSV is missing the required header row", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);

    const csv = "1,Alice Smith\n2,Bob Jones\n"; // no header
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.errors.some((e: { message: string }) => /header row/i.test(e.message))).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 with empty body", async () => {
    const res = await importCsv(makeRequest({}), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when same member is assigned to multiple seats", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);

    const csv = "seat,member_name\n1,Alice Smith\n2,Alice Smith\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.errors.some((e: { message: string }) => /multiple seats/i.test(e.message))).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 401 when not authenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);
    const csv = "seat,member_name\n1,Alice Smith\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 when chapter admin tries to import CSV for another chapter", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue({
      ...adminSession(),
      user: { ...adminSession().user, chapterId: "other-chapter" },
    } as any);
    const csv = "seat,member_name\n1,Alice Smith\n";
    const res = await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(403);
  });

  it("writes assignments as FREE (not PERSON_LOCKED) so shuffle can move imported members", async () => {
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    let capturedData: unknown;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => {
      const tx = {
        seatingAssignment: {
          createMany: vi.fn().mockImplementation((args: unknown) => {
            capturedData = args;
            return Promise.resolve({ count: 1 });
          }),
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        seatingOrder: {
          create: vi.fn().mockResolvedValue({ id: "new-draft", status: "DRAFT", chapterId: CHAPTER_ID }),
          findUnique: vi.fn().mockResolvedValue({ id: "new-draft", status: "DRAFT", chapterId: CHAPTER_ID, assignments: [] }),
          update: vi.fn(),
          delete: vi.fn(),
        },
      };
      return cb(tx);
    });

    const csv = "seat,member_name\n4,Alice Smith\n";
    await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    // Every imported assignment must be FREE so shuffle can move them
    const rows = (capturedData as { data: { assignmentType: string }[] }).data;
    expect(rows.every((r) => r.assignmentType === "FREE")).toBe(true);
    expect(rows.some((r) => r.assignmentType === "PERSON_LOCKED")).toBe(false);
  });

  it("only queries DRAFT orders — never PUBLISHED", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(1);

    const csv = "seat,member_name\n1,Alice Smith\n";
    await importCsv(makeRequest({ csv }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    const findFirstCalls = vi.mocked(prisma.seatingOrder.findFirst).mock.calls;
    expect(findFirstCalls.length).toBeGreaterThan(0);
    for (const call of findFirstCalls) {
      const where = (call[0] as { where?: { status?: string } } | undefined)?.where;
      expect(where?.status).toBe("DRAFT");
    }
  });
});

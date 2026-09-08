/**
 * R13 MR-C — POST /api/chapters/:chapterId/seating/import-csv
 *
 * Tests cover:
 *   - Valid CSV/Excel → 201 + DRAFT replaced/created, member resolved via
 *     normalized name matching (case/whitespace/title-prefix insensitive)
 *   - "VISITOR" placeholder → visitor-anchor seat, not a resolution failure
 *   - Partial-success import: unmatched names / duplicate-member rows become
 *     non-fatal warnings, everything else still imports
 *   - Structural errors (bad seat number, duplicate seat *number*, missing
 *     header) still block the whole file with a 400 and NO DB write
 *   - Excel (.xlsx) upload produces the same result as an equivalent CSV
 *   - PUBLISHED guard: handler only queries/touches DRAFT rows
 *
 * Runs under the node environment (not jsdom): jsdom's Blob/File globals
 * don't brand-check against undici's internal multipart parser, so requests
 * are built from raw multipart bytes rather than a WHATWG FormData/File.
 */
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";
import * as XLSX from "xlsx";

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
    member: { findMany: vi.fn(), create: vi.fn() },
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
      planKeys: ["ppt"],
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function csvBuffer(text: string): Buffer {
  return Buffer.from(text, "utf-8");
}

function xlsxBuffer(rows: string[][]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/**
 * Builds a raw multipart/form-data body by hand (rather than a WHATWG
 * FormData/File) — see the file-level comment for why.
 */
function buildMultipartBody(fileName: string, contentType: string, data: Buffer) {
  const boundary = "----seatingtestboundary1234567890";
  const preamble = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    body: Buffer.concat([preamble, data, epilogue]),
    contentTypeHeader: `multipart/form-data; boundary=${boundary}`,
  };
}

function makeRequest(
  data: Buffer | null,
  fileName = "seating.csv",
  contentType = "text/csv"
): NextRequest {
  const url = `http://localhost/api/chapters/${CHAPTER_ID}/seating/import-csv`;
  if (data === null) {
    const boundary = "----emptyboundary";
    return new NextRequest(url, {
      method: "POST",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      body: Buffer.from(`--${boundary}--\r\n`),
    });
  }
  const { body, contentTypeHeader } = buildMultipartBody(fileName, contentType, data);
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": contentTypeHeader },
    body,
  });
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.member.create).mockResolvedValue({ id: "auto-created-member" } as any);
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

/** Captures the `data` array passed to tx.seatingAssignment.createMany. */
function captureCreateManyData(): { get: () => any[] } {
  let captured: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => {
    const tx = {
      seatingAssignment: {
        createMany: vi.fn().mockImplementation((args: any) => {
          captured = args.data;
          return Promise.resolve({ count: args.data.length });
        }),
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
  return { get: () => captured };
}

describe("POST /api/chapters/:chapterId/seating/import-csv", () => {
  it("creates a DRAFT and writes assignments when CSV is valid (no existing draft)", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(2);

    const csv = "seat,member_name\n1,Alice Smith\n2,Bob Jones\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(2);
    expect(json.warnings).toEqual([]);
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
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    expect(res.status).toBe(201);
    expect(deleteManyCalled).toBe(true);
    expect(createCalled).toBe(false);
  });

  it("normalizes case, whitespace and punctuation differences when matching member names", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.member.findMany).mockResolvedValue([
      { id: ALICE_ID, firstName: "Kinnari", lastName: "Soni" },
      { id: BOB_ID, firstName: "Binny", lastName: "Shah" },
      { id: "33333333-3333-4333-8333-333333333333", firstName: "Meera", lastName: "Patel" },
      { id: "44444444-4444-4444-8444-444444444444", firstName: "Nikhil", lastName: "Rao" },
    ] as any);
    mockTransactionFor(4);

    // Reproduces the real screenshot's malformed patterns: ALL CAPS,
    // "Dr."/prefix spacing variants, trailing periods, lowercase first letter.
    const csv = [
      "seat,member_name",
      "1,KINNARI SONI",
      "2,Dr.Binny Shah",
      "3,meera patel",
      "4,NIKHIL   RAO.",
    ].join("\n");

    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(4);
    expect(json.warnings).toEqual([]);
  });

  it("matches a CSV name with a leading title token against a DB member without one", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.member.findMany).mockResolvedValue([
      { id: ALICE_ID, firstName: "Saharsh", lastName: "Gandhi" },
    ] as any);
    mockTransactionFor(1);

    const csv = "seat,member_name\n1,CA Saharsh Gandhi\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(1);
  });

  it("matches a plain CSV name against a DB member whose title is baked into firstName", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.member.findMany).mockResolvedValue([
      { id: ALICE_ID, firstName: "CA", lastName: "Saharsh Gandhi" },
    ] as any);
    mockTransactionFor(1);

    const csv = "seat,member_name\n1,Saharsh Gandhi\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(1);
  });

  it("matches a CSV name with a comma after title prefix (e.g. 'Dr, Nitinkumar Rathod') against a DB member", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.member.findMany).mockResolvedValue([
      { id: ALICE_ID, firstName: "Nitinkumar", lastName: "Rathod" },
    ] as any);
    mockTransactionFor(1);

    const csv = 'seat,member_name\n1,"Dr, Nitinkumar Rathod"\n';
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(1);
    expect(json.warnings).toEqual([]);
  });

  it("creates a visitor-anchor seat (not a resolution failure) for a VISITOR row", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    const capture = captureCreateManyData();

    const csv = "seat,member_name\n1,Alice Smith\n2,VISITOR\n3,visitor\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(3);
    expect(json.warnings).toEqual([]);

    const data = capture.get();
    const visitorRows = data.filter((d) => d.isVisitorAnchor);
    expect(visitorRows).toHaveLength(2);
    for (const row of visitorRows) {
      expect(row.memberId).toBeNull();
    }
  });

  it("imports valid rows and auto-creates placeholder with a warning for a genuinely unmatched name", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(3);

    const csv = "seat,member_name\n1,Alice Smith\n2,Bob Jones\n3,Nonexistent Person\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(3);
    expect(json.warnings).toHaveLength(1);
    expect(json.warnings[0].message).toMatch(/Nonexistent Person/);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("auto-creates placeholder member and imports when unmatched row is supplied", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(1);

    const csv = "seat,member_name\n1,Nonexistent Person\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(1);
    expect(json.warnings).toHaveLength(1);
    expect(json.warnings[0].message).toMatch(/Nonexistent Person/);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("keeps the first occurrence and warns on later duplicate-member rows, instead of rejecting the whole file", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(1);

    const csv = "seat,member_name\n1,Alice Smith\n2,Alice Smith\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(1);
    expect(json.warnings.some((w: { message: string }) => /multiple seats/i.test(w.message))).toBe(true);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("returns 400 with errors[] when CSV has duplicate seat numbers", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);

    const csv = "seat,member_name\n1,Alice Smith\n1,Bob Jones\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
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
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.errors.some((e: { message: string }) => /outside the layout/i.test(e.message))).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 when file is missing the required header row", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);

    const csv = "1,Alice Smith\n2,Bob Jones\n"; // no header
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.errors.some((e: { message: string }) => /header row/i.test(e.message))).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 when no file is provided", async () => {
    const res = await importCsv(makeRequest(null), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 401 when not authenticated", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(null);
    const csv = "seat,member_name\n1,Alice Smith\n";
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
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
    const res = await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(403);
  });

  it("only queries DRAFT orders — never PUBLISHED", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(1);

    const csv = "seat,member_name\n1,Alice Smith\n";
    await importCsv(makeRequest(csvBuffer(csv)), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });

    const findFirstCalls = vi.mocked(prisma.seatingOrder.findFirst).mock.calls;
    expect(findFirstCalls.length).toBeGreaterThan(0);
    for (const call of findFirstCalls) {
      const where = (call[0] as { where?: { status?: string } } | undefined)?.where;
      expect(where?.status).toBe("DRAFT");
    }
  });

  it("imports an .xlsx file with the same rows as an equivalent CSV and produces an identical result", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    mockTransactionFor(2);

    const xlsx = xlsxBuffer([
      ["seat", "member_name"],
      ["1", "Alice Smith"],
      ["2", "Bob Jones"],
    ]);
    const res = await importCsv(
      makeRequest(
        xlsx,
        "seating.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ),
      {
        params: Promise.resolve({ chapterId: CHAPTER_ID }),
      }
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(2);
    expect(json.warnings).toEqual([]);
  });

  it("imports a sitting-arrangement chart .xlsx (no seat/member_name header)", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null);
    // Layout must fit seats up to 57
    vi.mocked(prisma.seatingLayoutDefaults.findUnique).mockResolvedValue({
      chapterId: CHAPTER_ID,
      ltSeats: 3,
      innerPerSide: 26,
      middlePerSide: 0,
      outerPerSide: 27,
      showrunnerMemberId: null,
      showrunner2MemberId: null,
      showrunner3MemberId: null,
    } as never);
    mockTransactionFor(3);

    const xlsx = xlsxBuffer([
      ["", "", "", "", "", "LT19- KRONOS SITTING ARRANGEMENT"],
      ["", "Alice Smith", "1", "Bob Jones", "2", "", "3", "VISITOR"],
    ]);
    const res = await importCsv(
      makeRequest(
        xlsx,
        "sitting.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ),
      {
        params: Promise.resolve({ chapterId: CHAPTER_ID }),
      }
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.imported).toBe(3);
  });
});

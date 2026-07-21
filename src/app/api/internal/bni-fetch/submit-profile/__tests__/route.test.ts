import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    memberProfile: {
      upsert: vi.fn(),
    },
    bniFetchHistory: {
      create: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/prisma";

let POST: typeof import("../route").POST;
beforeAll(async () => {
  process.env.WORKER_API_KEY = "test-worker-key";
  ({ POST } = await import("../route"));
});

function buildRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/internal/bni-fetch/submit-profile", {
    method: "POST",
    headers: { "x-api-key": "test-worker-key", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const ROSTER_HTML = `
<table><tr valign="top" align="left">
<td colspan="2"><a href="#">Nikunj Trivedi</a></td>
<td>IT Consultant</td>
<td>TechnoDoc Solutions</td>
<td>9876543210</td>
</tr></table>
`;

const TRAINING_HTML = `
<table><tr valign="top" align="left">
<td colspan="2">Nikunj Trivedi</td>
<td>x</td>
<td>x</td>
<td>x</td>
<td>01/06/20</td>
<td>9876543210</td>
<td><a href="mailto:nikunj@example.com">Email</a></td>
</tr></table>
`;

beforeEach(() => {
  vi.clearAllMocks();
  (prisma.member.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  (prisma.member.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
  (prisma.member.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "new-member-1" });
  (prisma.member.update as ReturnType<typeof vi.fn>).mockResolvedValue({});
  (prisma.memberProfile.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({});
  (prisma.bniFetchHistory.create as ReturnType<typeof vi.fn>).mockResolvedValue({});
});

describe("POST /api/internal/bni-fetch/submit-profile — member creation", () => {
  it("creates a new Member for a roster name that matches no existing member", async () => {
    const response = await POST(
      buildRequest({
        jobId: "11111111-1111-4111-8111-111111111111",
        chapterId: "22222222-2222-4222-8222-222222222222",
        rosterHtml: ROSTER_HTML,
        trainingHtml: TRAINING_HTML,
      }),
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(prisma.member.create).toHaveBeenCalledOnce();

    const createCall = (prisma.member.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(createCall.data).toMatchObject({
      chapterId: "22222222-2222-4222-8222-222222222222",
      firstName: "Nikunj",
      lastName: "Trivedi",
      email: "nikunj@example.com",
      company: "TechnoDoc Solutions",
      category: "IT Consultant",
      status: "ACTIVE",
    });

    expect(json.notFound).toBe(0);
    expect(json.notFoundNames).toEqual([]);
  });

  it("updates, not creates, when the roster name matches an existing member", async () => {
    (prisma.member.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: "existing-member-1", firstName: "Nikunj", lastName: "Trivedi" },
    ]);

    const response = await POST(
      buildRequest({
        jobId: "11111111-1111-4111-8111-111111111111",
        chapterId: "22222222-2222-4222-8222-222222222222",
        rosterHtml: ROSTER_HTML,
        trainingHtml: TRAINING_HTML,
      }),
    );
    const json = await response.json();

    expect(prisma.member.create).not.toHaveBeenCalled();
    expect(prisma.member.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "existing-member-1" } }),
    );
    expect(json.created).toBe(0);
    expect(json.updated).toBe(1);
  });

  it("adopts an existing member by generated email instead of creating a duplicate", async () => {
    // Simulates PALMS/SLIPS_AUDIT (earlier in the same job) having already
    // auto-created this person under a name that didn't exact-match the roster.
    (prisma.member.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "auto-created-by-palms",
    });

    await POST(
      buildRequest({
        jobId: "11111111-1111-4111-8111-111111111111",
        chapterId: "22222222-2222-4222-8222-222222222222",
        rosterHtml: ROSTER_HTML,
        trainingHtml: TRAINING_HTML,
      }),
    );

    expect(prisma.member.create).not.toHaveBeenCalled();
    expect(prisma.member.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "auto-created-by-palms" } }),
    );
  });
});
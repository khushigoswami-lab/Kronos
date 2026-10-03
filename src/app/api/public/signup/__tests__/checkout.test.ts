import { describe, test, expect, afterEach, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/utils";

vi.mock("@/lib/email", () => ({
  sendAdminWelcomeEmail: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from "../checkout/route";

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/public/signup/checkout", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

function validPayload(overrides: Record<string, unknown> = {}) {
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return {
    memberBandId: "51-60",
    chapterName: `Test Chapter ${unique}`,
    adminEmail: `admin-${unique}@example.com`,
    meetingDay: "TUESDAY",
    skipLtSetup: false,
    ltRoleCount: DEFAULT_ROLE_COUNT,
    adminFirstName: "Priya",
    adminLastName: "Shah",
    password: "correct-horse",
    confirmPassword: "correct-horse",
    ...overrides,
  };
}

/** Full catalog length — existing tests expect all roles seeded. */
const DEFAULT_ROLE_COUNT = 999;

describe("POST /api/public/signup/checkout", { timeout: 15000 }, () => {
  // Clean up each test's created chapter/user immediately rather than
  // accumulating test data across the run (chapter delete cascades to
  // RoleDefinition/RoleSlideMapping/SlideDefinition).
  let chapterIdToClean: string | null = null;
  let emailToClean: string | null = null;
  let inactiveChapterIdToClean: string | null = null;

  afterEach(async () => {
    if (emailToClean) {
      await prisma.pendingOnboarding.deleteMany({ where: { customerEmail: emailToClean } });
      await prisma.user.deleteMany({ where: { email: emailToClean } });
      emailToClean = null;
    }
    if (chapterIdToClean) {
      await prisma.chapter.deleteMany({ where: { id: chapterIdToClean } });
      chapterIdToClean = null;
    }
    if (inactiveChapterIdToClean) {
      await prisma.chapter.deleteMany({ where: { id: inactiveChapterIdToClean } });
      inactiveChapterIdToClean = null;
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  test("provisions an INACTIVE admin with zero module subscriptions and the right seatCeiling", async () => {
    const payload = validPayload();
    const response = await POST(makeRequest(payload));
    expect(response.status).toBe(201);

    const body = await response.json();
    chapterIdToClean = body.data.chapterId;
    emailToClean = payload.adminEmail;

    const chapter = await prisma.chapter.findUnique({
      where: { id: body.data.chapterId },
    });
    expect(chapter?.seatCeiling).toBe(60);
    expect(chapter?.settings).toMatchObject({ requireProfileOtp: true });
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(response.headers.get("set-cookie")).toMatch(/Secure/i);

    const user = await prisma.user.findUnique({
      where: { email: payload.adminEmail },
    });
    expect(user?.status).toBe("INACTIVE");
    expect(user?.activationPending).toBe(true);
    const pending = await prisma.pendingOnboarding.findFirstOrThrow({ where: { chapterId: body.data.chapterId } });
    expect(pending.capabilityHash).toMatch(/^[a-f0-9]{64}$/);
    expect(user?.role).toBe("CHAPTER_ADMIN");
    expect(user?.chapterId).toBe(body.data.chapterId);

    const subs = await prisma.chapterModuleSubscription.findMany({
      where: { chapterId: body.data.chapterId },
    });
    expect(subs).toHaveLength(0);
  });

  test("rejects a duplicate email", async () => {
    const payload = validPayload();
    const first = await POST(makeRequest(payload));
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    chapterIdToClean = firstBody.data.chapterId;
    emailToClean = payload.adminEmail;

    const second = await POST(
      makeRequest(validPayload({ adminEmail: payload.adminEmail }))
    );
    expect(second.status).toBe(400);
    const secondBody = await second.json();
    expect(secondBody.error).toMatch(/already exists/i);
  });

  test("stores the admin email lowercased, even when submitted with mixed case", async () => {
    const payload = validPayload({ adminEmail: `MixedCase-${Date.now()}@Example.com` });
    const response = await POST(makeRequest(payload));
    expect(response.status).toBe(201);

    const body = await response.json();
    chapterIdToClean = body.data.chapterId;
    emailToClean = payload.adminEmail.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: payload.adminEmail.toLowerCase() },
    });
    expect(user).not.toBeNull();
    expect(user?.email).toBe(payload.adminEmail.toLowerCase());
  });

  test("rejects a duplicate email that only differs by case", async () => {
    const payload = validPayload();
    const first = await POST(makeRequest(payload));
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    chapterIdToClean = firstBody.data.chapterId;
    emailToClean = payload.adminEmail;

    const second = await POST(
      makeRequest(validPayload({ adminEmail: payload.adminEmail.toUpperCase() }))
    );
    expect(second.status).toBe(400);
    const secondBody = await second.json();
    expect(secondBody.error).toMatch(/already exists/i);
  });

  test("rejects missing/invalid fields", async () => {
    const response = await POST(
      makeRequest(validPayload({ chapterName: "", adminEmail: "not-an-email" }))
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe("Validation error");
  });

  test("rejects mismatched passwords", async () => {
    const response = await POST(
      makeRequest(validPayload({ confirmPassword: "something-else" }))
    );
    expect(response.status).toBe(400);
  });

  test("reuses the clean slug when only an INACTIVE chapter tombstone holds it", async () => {
    const chapterName = `Retest Chapter ${Date.now()}`;
    const expectedSlug = slugify(chapterName);

    const inactive = await prisma.chapter.create({
      data: {
        name: "Old tombstone",
        slug: expectedSlug,
        status: "INACTIVE",
      },
    });
    inactiveChapterIdToClean = inactive.id;

    const payload = validPayload({ chapterName });
    const response = await POST(makeRequest(payload));
    expect(response.status).toBe(201);

    const body = await response.json();
    chapterIdToClean = body.data.chapterId;
    emailToClean = payload.adminEmail;

    const chapter = await prisma.chapter.findUnique({
      where: { id: body.data.chapterId },
    });
    expect(chapter?.slug).toBe(expectedSlug);

    const archived = await prisma.chapter.findUnique({
      where: { id: inactive.id },
    });
    expect(archived?.slug).toMatch(new RegExp(`^${expectedSlug}-deleted-`));
  });

  test("skipLtSetup true seeds zero roles, sets ltSetupSkippedAt, and still seeds slides", async () => {
    const payload = validPayload({ skipLtSetup: true, ltRoleCount: undefined });
    const response = await POST(makeRequest(payload));
    expect(response.status).toBe(201);

    const body = await response.json();
    chapterIdToClean = body.data.chapterId;
    emailToClean = payload.adminEmail;

    const chapter = await prisma.chapter.findUnique({
      where: { id: body.data.chapterId },
    });
    expect(chapter?.ltSetupSkippedAt).not.toBeNull();
    expect(chapter?.ltRoleCount).toBe(0);

    const roles = await prisma.roleDefinition.findMany({
      where: { chapterId: body.data.chapterId },
    });
    expect(roles).toHaveLength(0);

    const slides = await prisma.slideDefinition.findMany({
      where: { chapterId: body.data.chapterId },
    });
    expect(slides.length).toBeGreaterThan(0);
  });

  test("skipLtSetup false with ltRoleCount 3 seeds president, vice-president, secretary-treasurer", async () => {
    const payload = validPayload({ skipLtSetup: false, ltRoleCount: 3 });
    const response = await POST(makeRequest(payload));
    expect(response.status).toBe(201);

    const body = await response.json();
    chapterIdToClean = body.data.chapterId;
    emailToClean = payload.adminEmail;

    const chapter = await prisma.chapter.findUnique({
      where: { id: body.data.chapterId },
    });
    expect(chapter?.ltSetupSkippedAt).toBeNull();
    expect(chapter?.ltRoleCount).toBe(3);

    const roles = await prisma.roleDefinition.findMany({
      where: { chapterId: body.data.chapterId },
      orderBy: { displayOrder: "asc" },
    });
    expect(roles.map((r) => r.slug)).toEqual([
      "president",
      "vice-president",
      "secretary-treasurer",
    ]);

    const slides = await prisma.slideDefinition.findMany({
      where: { chapterId: body.data.chapterId },
    });
    expect(slides.length).toBeGreaterThan(0);
  }, 15000);
});

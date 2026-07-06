import { describe, test, expect, afterEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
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
    memberBandId: "30-40",
    chapterName: `Test Chapter ${unique}`,
    adminEmail: `admin-${unique}@example.com`,
    meetingDay: "MONDAY",
    adminFirstName: "Priya",
    adminLastName: "Shah",
    password: "correct-horse",
    confirmPassword: "correct-horse",
    ...overrides,
  };
}

describe("POST /api/public/signup/checkout", () => {
  // seedDefaultRoles() maps roles to globally-@unique RoleSlideMapping.slideId
  // values (a pre-existing constraint, not scoped per chapter — see the
  // report to the user). Deleting each test's chapter (cascades to
  // RoleDefinition/RoleSlideMapping) immediately after every test frees
  // those slideIds again for the next test's chapter.
  let chapterIdToClean: string | null = null;
  let emailToClean: string | null = null;

  afterEach(async () => {
    if (emailToClean) {
      await prisma.user.deleteMany({ where: { email: emailToClean } });
      emailToClean = null;
    }
    if (chapterIdToClean) {
      await prisma.chapter.deleteMany({ where: { id: chapterIdToClean } });
      chapterIdToClean = null;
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
    expect(chapter?.seatCeiling).toBe(40);

    const user = await prisma.user.findUnique({
      where: { email: payload.adminEmail },
    });
    expect(user?.status).toBe("INACTIVE");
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
});

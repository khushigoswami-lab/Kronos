import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  roles: vi.fn(),
  definitions: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn().mockResolvedValue({ user: { id: "fixture-admin" } }),
}));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    roleDefinition: { findMany: mocks.roles },
    slideDefinition: { findMany: mocks.definitions },
  },
}));

import { GET } from "../route";

describe("GET /api/chapters/:chapterId/role-definitions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.roles.mockResolvedValue([
      {
        id: "role-test",
        chapterId: "chapter-1",
        name: "Test",
        _count: { designations: 1 },
        designations: [],
        slideMappings: [
          {
            id: "mapping-1",
            chapterId: "chapter-1",
            roleDefinitionId: "role-test",
            slideId: "slide_custom_1791279488892",
            displayOrder: 0,
            displayMode: "COMPANY_INFO",
            templateKey: "single_person",
          },
        ],
      },
    ]);
    mocks.definitions.mockResolvedValue([
      { slideKey: "slide_custom_1791279488892", label: "Test Annoucement" },
    ]);
  });

  it("returns the custom slide label with each role mapping", async () => {
    const response = await GET(
      new NextRequest("http://localhost/api/chapters/chapter-1/role-definitions"),
      { params: Promise.resolve({ chapterId: "chapter-1" }) },
    );

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.data[0].slideMappings[0]).toMatchObject({
      slideId: "slide_custom_1791279488892",
      slideLabel: "Test Annoucement",
    });
  });
});

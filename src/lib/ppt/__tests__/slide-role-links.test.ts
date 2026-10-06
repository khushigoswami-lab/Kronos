import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  mappings: vi.fn(),
  definitions: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    roleSlideMapping: { findMany: mocks.mappings },
    slideDefinition: { findMany: mocks.definitions },
  },
}));

import { loadSlideRoleLinks } from "../slide-role-links";

describe("loadSlideRoleLinks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.definitions.mockResolvedValue([
      { slideKey: "slide_custom_1791279488892" },
    ]);
    mocks.mappings.mockResolvedValue([
      {
        slideId: "slide_custom_1791279488892",
        roleDefinition: {
          id: "role-test",
          name: "Test",
          isActive: true,
          _count: { designations: 1 },
        },
      },
    ]);
  });

  it("returns the active linked role and assignee count only for the chapter's slide definitions", async () => {
    const links = await loadSlideRoleLinks("chapter-1");

    expect(links.get("slide_custom_1791279488892")).toEqual([
      { roleId: "role-test", roleName: "Test", isActive: true, memberCount: 1 },
    ]);
  });
});

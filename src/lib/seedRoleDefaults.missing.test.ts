import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedMissingDefaultRoles } from "./seedRoleDefaults";

const mockCreate = vi.fn();
const mockFindMany = vi.fn();
const mockCreateMany = vi.fn();

const prisma = {
  roleDefinition: { findMany: mockFindMany, create: mockCreate },
  roleSlideMapping: { createMany: mockCreateMany },
} as never;

describe("seedMissingDefaultRoles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate.mockImplementation(async ({ data }: { data: { slug: string } }) => ({
      id: `id-${data.slug}`,
    }));
  });

  it("creates only slugs the chapter does not already have", async () => {
    mockFindMany.mockResolvedValue([{ slug: "president", displayOrder: 1 }]);
    const result = await seedMissingDefaultRoles(prisma, "ch-1");
    expect(result.slugs).not.toContain("president");
    expect(result.slugs).toEqual(
      expect.arrayContaining([
        "education-coordinator",
        "attendance-coordinator",
        "showrunner",
      ]),
    );
    expect(result.added).toBe(result.slugs.length);
    const createdSlugs = mockCreate.mock.calls.map((call) => call[0].data.slug);
    expect(createdSlugs).not.toContain("president");
    expect(createdSlugs).toContain("education-coordinator");
  });

  it("returns added 0 when the chapter already has the full catalog", async () => {
    const { DEFAULT_ROLES } = await import("./role-defaults.mjs");
    mockFindMany.mockResolvedValue(
      DEFAULT_ROLES.map((role: { slug: string }, i: number) => ({
        slug: role.slug,
        displayOrder: i + 1,
      })),
    );
    const result = await seedMissingDefaultRoles(prisma, "ch-1");
    expect(result).toEqual({ added: 0, slugs: [] });
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

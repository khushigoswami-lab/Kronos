import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  writes: [] as string[],
  designations: [] as unknown[],
  unassignedRoles: [] as unknown[],
}));
const WRITE_METHODS = new Set(["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany"]);

vi.mock("@/lib/prisma", () => {
  const reads: Record<string, Record<string, () => unknown>> = {
    chapterDesignation: { findMany: async () => state.designations },
    roleDefinition: { findMany: async () => state.unassignedRoles },
    slideDefinition: { findMany: async () => [] },
    chapter: { findUnique: async () => ({ settings: {} }) },
  };
  const delegate = (model: string) => new Proxy({}, {
    get: (_target, method) => {
      if (typeof method !== "string") return undefined;
      if (WRITE_METHODS.has(method)) return async () => { state.writes.push(`${model}.${method}`); return null; };
      const read = reads[model]?.[method];
      if (!read) throw new Error(`Unexpected read ${model}.${method}`);
      return read;
    },
  });
  const prisma = new Proxy({}, {
    get: (_target, name) => {
      if (typeof name !== "string") return undefined;
      if (name.startsWith("$")) return async () => { state.writes.push(name); return null; };
      return delegate(name);
    },
  });
  return { prisma };
});

import { buildDesignationSlides } from "../designation";
import { isEmptyDesignationSlide } from "../designation-core.mjs";

const KEY = "slide_04_president_announcement_1";
const role = (over: Record<string, unknown> = {}) => ({
  id: "role-1", name: "President", slug: "president", allowMultiple: false, maxPerSlide: 8, maxSlidePages: null,
  displayMode: "ROLE_TITLE", fieldsUnderPhoto: null, isActive: true, displayOrder: 1,
  slideMappings: [{ slideId: KEY, templateKey: "sponsor_card", displayOrder: 1, displayMode: "COMPANY_INFO" }],
  ...over,
});
const member = (status: string) => ({
  id: "member-1", status, firstName: "Real", lastName: "Person", company: "Real Co", category: "Real Category", profile: null,
});
const designationOf = (status: string) => [{ roleDefinitionId: "role-1", roleDefinition: role(), member: member(status), title: null }];

beforeEach(() => {
  state.writes.length = 0;
  state.designations = [];
  state.unassignedRoles = [];
});

describe("DSAMPLE designation slides in sample mode", () => {
  it("DSAMPLE fills a mapped role that has no holder and writes nothing", async () => {
    state.unassignedRoles = [role()];
    const slides: Record<string, Record<string, unknown>> = {};
    const filled = await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toMatchObject({ name: "Sample Holder 1", subtitle: "President", photo: "" });
    expect(filled).toEqual(["President"]);
    expect(state.writes).toEqual([]);
  });

  it.each([undefined, { samplePlaceholders: false }])("DSAMPLE without sample mode (%j) the same role is still dropped", async (options) => {
    state.unassignedRoles = [role()];
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", options);
    expect(slides[KEY]).toBeUndefined();
    expect(isEmptyDesignationSlide(slides, KEY)).toBe(true);
    expect(state.writes).toEqual([]);
  });

  it("DSAMPLE a role with a real active holder keeps the real name", async () => {
    state.designations = designationOf("ACTIVE");
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toMatchObject({ name: "Real Person" });
    expect(JSON.stringify(slides)).not.toContain("Sample Holder");
    expect(state.writes).toEqual([]);
  });

  it("DSAMPLE a role whose only holder has left is filled, and the departed name never reaches the deck", async () => {
    state.designations = designationOf("INACTIVE");
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toMatchObject({ name: "Sample Holder 1" });
    expect(JSON.stringify(slides)).not.toContain("Real");
    expect(state.writes).toEqual([]);
  });

  it("DSAMPLE an inactive role stays empty", async () => {
    state.unassignedRoles = [role({ isActive: false })];
    const slides: Record<string, Record<string, unknown>> = {};
    await buildDesignationSlides(slides, "chapter-1", { samplePlaceholders: true });
    expect(slides[KEY]).toBeUndefined();
    expect(isEmptyDesignationSlide(slides, KEY)).toBe(true);
  });
});

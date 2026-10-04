import { describe, it, expect } from "vitest";
import {
  TEMPLATE_FIELDS,
  slugifyFieldName,
  findFieldSpec,
  missingRequiredFieldNames,
} from "../template-fields";
import { TEMPLATE_KEYS } from "../template-slots";

describe("slugifyFieldName", () => {
  it("lowercases and replaces non-alnum with underscore", () => {
    expect(slugifyFieldName("Company Name")).toBe("company_name");
    expect(slugifyFieldName("First-Name 2")).toBe("first_name_2");
    expect(slugifyFieldName("UPPER")).toBe("upper");
  });

  it("collapses runs and trims edge underscores", () => {
    expect(slugifyFieldName("__Foo  Bar__")).toBe("foo_bar");
    expect(slugifyFieldName(" -- a -- ")).toBe("a");
  });

  it("is idempotent", () => {
    const once = slugifyFieldName("Member of the Week");
    expect(slugifyFieldName(once)).toBe(once);
  });

  it("truncates to 64 chars", () => {
    const long = "a".repeat(120);
    expect(slugifyFieldName(long)).toHaveLength(64);
  });

  it("returns empty for separator-only input", () => {
    expect(slugifyFieldName("   ___ ")).toBe("");
  });
});

describe("findFieldSpec", () => {
  it("looks up canonical names directly", () => {
    const spec = findFieldSpec("single_person", "name");
    expect(spec?.kind).toBe("names");
    expect(spec?.required).toBe(true);
  });

  it("matches admin-typed pretty names via slugify", () => {
    const spec = findFieldSpec("single_person", "Company");
    expect(spec?.name).toBe("company");
  });

  it("returns undefined for non-existent fields", () => {
    expect(findFieldSpec("multi_person", "nonsense_field")).toBeUndefined();
  });
});

describe("missingRequiredFieldNames", () => {
  it("flags fields the layout does not place", () => {
    expect(missingRequiredFieldNames("single_person", [])).toEqual(
      expect.arrayContaining(["photo", "name"]),
    );
  });

  it("returns empty when all required names are placed", () => {
    expect(
      missingRequiredFieldNames("single_person", ["photo", "name"]),
    ).toEqual([]);
  });

  it("normalizes placed names before comparing (slugifies admin input)", () => {
    expect(
      missingRequiredFieldNames("single_person", ["Photo", "Name"]),
    ).toEqual([]);
  });
});

describe("TEMPLATE_FIELDS coverage", () => {
  it("registers the atomic member-card grid for multi-person masters", () => {
    expect(findFieldSpec("multi_person", "member_cards")).toMatchObject({
      name: "member_cards",
      kind: "member_card_grid",
      required: false,
    });
  });

  it("has an entry for every templateKey", () => {
    for (const key of TEMPLATE_KEYS) {
      expect(TEMPLATE_FIELDS[key]).toBeTruthy();
      expect(Array.isArray(TEMPLATE_FIELDS[key])).toBe(true);
    }
  });

  it("uses canonical (slugified) field names everywhere", () => {
    for (const key of TEMPLATE_KEYS) {
      for (const f of TEMPLATE_FIELDS[key]) {
        expect(f.name).toBe(slugifyFieldName(f.name));
      }
    }
  });

  it("does not declare two fields with the same name in one template", () => {
    for (const key of TEMPLATE_KEYS) {
      const names = TEMPLATE_FIELDS[key].map((f) => f.name);
      expect(names.length).toBe(new Set(names).size);
    }
  });
});

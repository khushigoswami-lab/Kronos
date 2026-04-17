import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCategorySubtitle } from "../../src/lib/ppt/resolve-category-subtitle.mjs";

const input = (opts = {}) => ({
  presentingCategory: opts.presentingCategory ?? null,
  bniCategory: opts.bniCategory ?? null,
  memberCategory: opts.memberCategory ?? "",
});

test("prefers presenting category when present", () => {
  assert.equal(
    resolveCategorySubtitle(input({
      presentingCategory: "Web Development",
      bniCategory: "Tech > IT Consultants > Consulting",
      memberCategory: "Consulting",
    })),
    "Web Development",
  );
});

test("trims whitespace from presenting category", () => {
  assert.equal(
    resolveCategorySubtitle(input({ presentingCategory: "  Ayurveda  " })),
    "Ayurveda",
  );
});

test("blank presenting category falls through to bni category last segment", () => {
  assert.equal(
    resolveCategorySubtitle(input({
      presentingCategory: "",
      bniCategory: "Retail > Diamonds > Diamonds",
      memberCategory: "IGNORED",
    })),
    "Diamonds",
  );
});

test("bni category with no separator returns the whole value trimmed", () => {
  assert.equal(
    resolveCategorySubtitle(input({ bniCategory: "  IT Consultants  " })),
    "IT Consultants",
  );
});

test("bni category with trailing separator ignores empty last segment and uses prior", () => {
  assert.equal(
    resolveCategorySubtitle(input({ bniCategory: "Retail > Diamonds >  " })),
    "Diamonds",
  );
});

test("all blank returns empty string, not undefined", () => {
  assert.equal(resolveCategorySubtitle(input()), "");
});

test("falls back to member.category when profile fields are blank", () => {
  assert.equal(
    resolveCategorySubtitle(input({
      presentingCategory: null,
      bniCategory: null,
      memberCategory: "Consulting",
    })),
    "Consulting",
  );
});

test("whitespace-only presenting category is treated as blank", () => {
  assert.equal(
    resolveCategorySubtitle(input({ presentingCategory: "   ", bniCategory: "Tech > Dev" })),
    "Dev",
  );
});

test("handles single segment with leading/trailing separators", () => {
  assert.equal(
    resolveCategorySubtitle(input({ bniCategory: "> Financial Services >" })),
    "Financial Services",
  );
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { sortRolesForManage } from "../../src/lib/designations/sort-roles-for-manage.mjs";

const r = (name, isActive = true) => ({ name, isActive });

test("alphabetical by name when all active", () => {
  const input = [r("Zeta"), r("Alpha"), r("Mike")];
  const out = sortRolesForManage(input);
  assert.deepEqual(out.map((x) => x.name), ["Alpha", "Mike", "Zeta"]);
});

test("inactive roles sorted alphabetically and placed after active", () => {
  const input = [r("Bravo", true), r("Alpha", false), r("Charlie", false), r("Delta", true)];
  const out = sortRolesForManage(input);
  assert.deepEqual(
    out.map((x) => ({ n: x.name, a: x.isActive })),
    [
      { n: "Bravo", a: true },
      { n: "Delta", a: true },
      { n: "Alpha", a: false },
      { n: "Charlie", a: false },
    ]
  );
});

test("case-insensitive alphabetical order", () => {
  const input = [r("banana"), r("Apple"), r("cherry")];
  const out = sortRolesForManage(input);
  assert.deepEqual(out.map((x) => x.name), ["Apple", "banana", "cherry"]);
});

test("does not mutate the input array", () => {
  const input = [r("Zeta"), r("Alpha")];
  const snapshot = input.map((x) => x.name);
  sortRolesForManage(input);
  assert.deepEqual(input.map((x) => x.name), snapshot);
});

test("empty array returns empty array", () => {
  assert.deepEqual(sortRolesForManage([]), []);
});

test("all inactive keeps alphabetical order", () => {
  const input = [r("Zeta", false), r("Alpha", false)];
  const out = sortRolesForManage(input);
  assert.deepEqual(out.map((x) => x.name), ["Alpha", "Zeta"]);
});

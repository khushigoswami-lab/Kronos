import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { buildChampionPagePlan } from "../../src/lib/ppt/champion-pages.mjs";

const root = new URL("../../", import.meta.url);
const fixtureUrl = new URL("ppt-service/tests/fixtures/champion_category_page_plans.json", root);
const sourcePaths = [
  "src/lib/ppt/champion-pages.mjs",
  "src/lib/ppt/generators/distribute-evenly.mjs",
];
// Normalize checkout line endings so provenance is identical on Linux/Windows.
const sourceHashes = () => Object.fromEntries(sourcePaths.map(path => [path,
  createHash("sha256").update(readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n")).digest("hex"),
]));

const specifications = [[2, null], [4, null], [9, null], [13, null],
  [16, null], [17, null], [25, null], [3, 2]];

function captureCases() {
  return Object.fromEntries(specifications.map(([count, capacity]) => {
    const members = Array.from({ length: count }, (_, i) => ({
      name: `Champion ${String(i + 1).padStart(2, "0")}`,
      company: "Acorn Studio", category: "Design", value: 7,
    }));
    const input = capacity ? {
      month: "2026-09", designationMembers: members, maxPerSlide: capacity,
    } : {
      month: "2026-09", palmsGroups: [{ category: "Most Referrals", members }],
    };
    const id = capacity ? `designation-${count}-capacity-${capacity}` : `palms-${count}`;
    return [id, { input, plan: buildChampionPagePlan(input) }];
  }));
}

// Explicit capture only: node tests/unit/champion-planner-fixture.test.mjs --capture
// Ordinary Node CI only reads the fixture and compares actual planner results.
if (process.argv.includes("--capture")) {
  writeFileSync(fixtureUrl, `${JSON.stringify({
    schemaVersion: 1,
    provenance: {
      planner: "buildChampionPagePlan",
      captureCommand: "node tests/unit/champion-planner-fixture.test.mjs --capture",
      hashEncoding: "sha256-utf8-lf",
      sources: sourceHashes(),
    },
    cases: captureCases(),
  }, null, 2)}\n`, "utf8");
} else {
  const fixture = JSON.parse(readFileSync(fixtureUrl, "utf8"));
  const actualCases = captureCases();
  test("CH-EQ portable planner fixture retains canonical source provenance and all cases", () => {
    assert.equal(fixture.schemaVersion, 1);
    assert.equal(fixture.provenance.planner, "buildChampionPagePlan");
    assert.equal(fixture.provenance.hashEncoding, "sha256-utf8-lf");
    assert.deepEqual(fixture.provenance.sources, sourceHashes());
    assert.deepEqual(Object.keys(fixture.cases), Object.keys(actualCases));
  });
  for (const [id, actual] of Object.entries(actualCases)) {
    test(`CH-EQ portable planner fixture ${id} matches actual inputs and complete plan`, () => {
      assert.deepEqual(fixture.cases[id], actual);
    });
  }
}

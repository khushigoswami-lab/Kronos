import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSlideData, type DisplayMode } from "../types";
import { buildDesignationSlidesCore } from "../generators/designation-core.mjs";

const choices = [{}, { role: true }, { category: true }, { company: true }, { category: true, company: true }];
type Request = { template: string; fields: unknown; count: number; long: boolean; mode: string; vary: boolean };
type ContractCase = {
  parameters: Request;
  input: { groups: Parameters<typeof buildDesignationSlidesCore>[1] };
  output: { slides: Record<string, unknown>; autoFilledRoles: string[] };
};
const request = (template: string, fields: unknown, count = 1, long = false, mode = "BLANK", vary = false): Request =>
  ({ template, fields, count, long, mode, vary });
const requests: Request[] = [];
for (const [template, count] of [["sponsor_card", 1], ["side_by_side", 1], ["single_person", 1], ["multi_person", 1], ["multi_person", 4], ["multi_person", 8]] as const) {
  for (const fields of choices) requests.push(request(template, fields, count));
}
for (const [template, count] of [["sponsor_card", 1], ["side_by_side", 1], ["single_person", 1], ["multi_person", 1], ["multi_person", 8]] as const) {
  requests.push(request(template, { company: true }, count, true));
}
for (const template of ["sponsor_card", "side_by_side", "single_person", "multi_person"]) requests.push(request(template, null));
for (const count of [1, 4, 8]) {
  for (const fields of choices) requests.push(request("multi_person", fields, count, false, "COMPANY_INFO"));
}
requests.push(request("multi_person", {}, 4, false, "BLANK", true));

const fixturePath = resolve("ppt-service/tests/fixtures/l4_generator_contract.json");
// A missing shared fixture fails every requested contract; it never skips coverage.
const contract: { cases: ContractCase[] } = existsSync(fixturePath)
  ? JSON.parse(readFileSync(fixturePath, "utf8"))
  : { cases: [] };

describe("portable L4 generator-to-renderer contract", () => {
  it("records every exact, long and ordered input consumed by Python", () => {
    expect(contract.cases.map(({ parameters }) => parameters)).toEqual(requests);
  });

  it.each(requests)("real designation core and builder reproduce %j", (parameters) => {
    const entry = contract.cases.find((candidate) => JSON.stringify(candidate.parameters) === JSON.stringify(parameters));
    expect(entry, "the Python payload must have a recorded real-generator input").toBeDefined();
    const slides: Record<string, unknown> = {};
    const autoFilledRoles = buildDesignationSlidesCore(slides, entry!.input.groups, {
      buildSlideData: (template, members, roleName, mode, fields) =>
        buildSlideData(template, members, roleName, mode as DisplayMode, fields),
      resolveUploadPath: (url) => url ?? "",
      lookupCatalogTemplateKey: () => undefined,
    });
    // The preserved fixture records the old unsplit four-holder renderer
    // reference. Project its literal 2+2 page boundaries independently of
    // the generator policy, keeping every field, fact, crop key and order.
    const expected = structuredClone(entry!.output);
    if (parameters.template === "multi_person" && parameters.count === 4) {
      const original = expected.slides.synthetic as {
        people: unknown[]; memberCardFacts: unknown[];
      };
      expected.slides = {
        synthetic: { ...original, people: original.people.slice(0, 2),
          memberCardFacts: original.memberCardFacts.slice(0, 2), _designation_layout_count: 4 },
        synthetic__2: { ...original, people: original.people.slice(2, 4),
          memberCardFacts: original.memberCardFacts.slice(2, 4), _designation_layout_count: 4 },
      };
    }
    expect({ slides, autoFilledRoles }).toEqual(expected);
  });
});

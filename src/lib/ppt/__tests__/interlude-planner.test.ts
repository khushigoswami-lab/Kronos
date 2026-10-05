import { describe, expect, it } from "vitest";
import { planInterludes, type InterludeUnit } from "../interlude-planner";

function unit(id: string): InterludeUnit {
  return { id };
}

describe("planInterludes", () => {
  it("uses exact fractional boundaries for 100 presenters and two valid breaks", () => {
    const plan = planInterludes(100, [unit("power-1"), unit("power-2")]);

    expect(plan.map((entry) => ({ id: entry.unit.id, afterPresenter: entry.afterPresenter }))).toEqual([
      { id: "power-1", afterPresenter: 33 },
      { id: "power-2", afterPresenter: 66 },
    ]);
  });

  it("uses exact fractional boundaries for 75 presenters and three valid breaks", () => {
    const plan = planInterludes(75, [unit("a"), unit("b"), unit("c")]);

    expect(plan.map((entry) => entry.afterPresenter)).toEqual([18, 37, 56]);
  });

  it("emits no breaks when validation has filtered every configured source", () => {
    expect(planInterludes(40, [])).toEqual([]);
  });

  it("emits no break when there is no actual presenter", () => {
    expect(planInterludes(0, [unit("power-1")])).toEqual([]);
  });

  it("preserves resolved source order", () => {
    const validUnits = Object.freeze([unit("static-video"), unit("power-1"), unit("fff-1")]);

    const plan = planInterludes(12, validUnits);

    expect(plan.map((entry) => entry.unit.id)).toEqual(["static-video", "power-1", "fff-1"]);
    expect(validUnits.map((entry) => entry.id)).toEqual(["static-video", "power-1", "fff-1"]);
  });

  it("groups excess breaks after available presenters without emitting before the first", () => {
    const plan = planInterludes(2, [unit("a"), unit("b"), unit("c")]);

    expect(plan.map((entry) => entry.afterPresenter)).toEqual([1, 2, 2]);
  });
});

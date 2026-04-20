import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { DynamicField } from "../index";
import type { PythonFieldDef } from "../types";

beforeEach(() => {
  (globalThis as { fetch: typeof fetch }).fetch = vi.fn(async () =>
    new Response(JSON.stringify({ names: [], members: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  ) as typeof fetch;
});

function renderType(type: PythonFieldDef["type"], value: unknown) {
  render(
    <DynamicField
      field={{ key: "k", label: "Field", type, count: 4 }}
      value={value}
      onChange={() => {}}
      chapterId="c1"
      slideId="s1"
    />
  );
}

describe("DynamicField switch — no 'Unknown field type'", () => {
  it("renders visitor_list without fallback message", () => {
    renderType("visitor_list", []);
    expect(screen.queryByText(/Unknown field type/i)).not.toBeInTheDocument();
  });

  it("renders number without fallback message", () => {
    renderType("number", "15");
    expect(screen.queryByText(/Unknown field type/i)).not.toBeInTheDocument();
  });

  it("renders slot_list without fallback message", () => {
    renderType("slot_list", []);
    expect(screen.queryByText(/Unknown field type/i)).not.toBeInTheDocument();
  });

  it("still shows fallback for truly unknown types", () => {
    renderType(
      "totally_bogus_type" as unknown as PythonFieldDef["type"],
      ""
    );
    expect(screen.getByText(/Unknown field type/i)).toBeInTheDocument();
  });
});

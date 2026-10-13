import { useState } from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VisitorListEditor } from "../VisitorListEditor";

type Row = { visitor_name: string; invited_by: string; company_name?: string; category?: string };
const legacy = { visitor_name: "Test Legacy", invited_by: "Test Host" };
function Editor({ initial = [legacy], disabled = false }: { initial?: Row[]; disabled?: boolean }) {
  const [rows, setRows] = useState<Row[]>(initial);
  const [saved, setSaved] = useState("");
  return <>
    <VisitorListEditor visitors={rows} onChange={setRows} allNames={["Test Host"]} disabled={disabled} />
    <button onClick={() => { setSaved(JSON.stringify(rows)); setRows([]); }}>Save JSON</button>
    <button onClick={() => setRows(JSON.parse(saved))}>Reload JSON</button>
    <output data-testid="rows">{JSON.stringify(rows)}</output>
  </>;
}

describe("VisitorListEditor four-field contract", () => {
  it("edits every field and preserves them through the Builder JSON round trip", async () => {
    const user = userEvent.setup();
    render(<Editor />);
    const fields = ["Name", "Company Name", "Category", "Invited By"];
    const values = ["Test Visitor", "Test Company", "Test Category", "Test Inviter"];
    for (let i = 0; i < fields.length; i++) {
      const input = screen.getByLabelText(`${fields[i]} for visitor 1`);
      await user.clear(input);
      await user.type(input, values[i]);
    }
    await user.click(screen.getByRole("button", { name: "Save JSON" }));
    await user.click(screen.getByRole("button", { name: "Reload JSON" }));
    for (const value of values) expect(screen.getByDisplayValue(value)).toBeInTheDocument();
    expect(JSON.parse(screen.getByTestId("rows").textContent!)).toEqual([{
      visitor_name: "Test Visitor", company_name: "Test Company", category: "Test Category", invited_by: "Test Inviter",
    }]);
  });

  it("renders legacy rows with blank optional inputs and preserves other rows on edit/removal", async () => {
    const user = userEvent.setup();
    render(<Editor initial={[legacy, { visitor_name: "Test Second", company_name: "Second Co", category: "Second Category", invited_by: "Test Host" }]} />);
    expect(screen.getByRole("textbox", { name: "Company Name for visitor 1" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Category for visitor 1" })).toHaveValue("");
    await user.type(screen.getByRole("textbox", { name: "Company Name for visitor 1" }), "First Co");
    expect(screen.getByDisplayValue("Second Co")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove visitor 1" }));
    expect(JSON.parse(screen.getByTestId("rows").textContent!)).toEqual([{
      visitor_name: "Test Second", company_name: "Second Co", category: "Second Category", invited_by: "Test Host",
    }]);
  });

  it("adds four empty fields without requiring company or category", async () => {
    const user = userEvent.setup();
    render(<Editor initial={[]} />);
    await user.click(screen.getByRole("button", { name: "Add Visitor" }));
    expect(JSON.parse(screen.getByTestId("rows").textContent!)).toEqual([{
      visitor_name: "", company_name: "", category: "", invited_by: "",
    }]);
  });

  it("disables edits and add/remove controls while saving", () => {
    render(<Editor disabled />);
    for (const input of screen.getAllByRole("textbox")) expect(input).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Invited By for visitor 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add Visitor" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove visitor 1" })).toBeDisabled();
  });
});

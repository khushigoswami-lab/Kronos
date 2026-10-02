import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ImportCsvDialog } from "../ImportCsvDialog";
import { reconcileSeatingImport } from "@/lib/seating/import-reconciliation";

const roster = [{ id: "alice", firstName: "Alice", lastName: "Smith", email: "alice@test.com" }];
const rows = [
  { seat: 1, memberName: "Alice Smith", rowIndex: 2, source: { seatCell: "A2", nameCell: "B2" } },
  { seat: 9, memberName: "Alice Smith", rowIndex: 3, source: { seatCell: "A3", nameCell: "B3" } },
];
const guard = { orderId: "draft", expectedUpdatedAt: "2026-10-02T01:00:00.000Z" };
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { vi.unstubAllGlobals(); });
function mount() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ImportCsvDialog open chapterId="chapter" onOpenChange={() => {}} /></QueryClientProvider>);
}
function chooseFile() {
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["seat,member_name\n1,Alice Smith\n9,Alice Smith"], "seating.csv", { type: "text/csv" })] } });
}
function previewResponse(resolutions = {}) {
  return Response.json({ data: { ...reconcileSeatingImport({ rows, roster, totalSeats: 10, resolutions }), guard } });
}
describe("seating import dialog", () => {
  it("previews before apply and requires visible retained/excluded duplicate choices", async () => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      const form = init.body as FormData;
      return Promise.resolve(previewResponse(JSON.parse(String(form.get("resolutions") ?? "{}"))));
    });
    mount(); chooseFile();
    fireEvent.click(screen.getByRole("button", { name: "Preview seating" }));
    await screen.findByLabelText("Member for seat 1, row 2");
    expect(screen.getByRole("button", { name: "Import to draft" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Member for seat 1, row 2"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("Member for seat 9, row 3"), { target: { value: "__exclude__" } });
    fireEvent.click(screen.getByRole("button", { name: "Review choices" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Import to draft" })).toBeEnabled());
    expect(screen.getByText(/1 duplicate occurrence/)).toBeInTheDocument();
    const form = fetchMock.mock.calls[1][1].body as FormData;
    expect(form.get("mode")).toBe("preview");
    expect(JSON.parse(String(form.get("resolutions")))).toEqual({ "A2:B2": { memberId: "alice" }, "A3:B3": { memberId: null, exclude: true } });
  });

  it("keeps the dialog and selections open when apply reports draft drift", async () => {
    const single = { ...reconcileSeatingImport({ rows: rows.slice(0, 1), roster, totalSeats: 10 }), guard };
    fetchMock.mockResolvedValueOnce(Response.json({ data: single }))
      .mockResolvedValueOnce(Response.json({ error: "Seating changed since the preview. Review a fresh preview before importing." }, { status: 409 }));
    mount(); chooseFile();
    fireEvent.click(screen.getByRole("button", { name: "Preview seating" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Import to draft" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Import to draft" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("alert")).toHaveTextContent(/Seating changed/);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Member for seat 1, row 2")).toHaveValue("alice");
    expect(screen.getByRole("button", { name: "Import to draft" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Review choices" })).toBeEnabled();
    const form = fetchMock.mock.calls[1][1].body as FormData;
    expect(form.get("mode")).toBe("apply");
    expect(JSON.parse(String(form.get("guard")))).toEqual(guard);
  });
});

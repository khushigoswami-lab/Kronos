import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BulkSlideLinkEditor, type BulkSlideLinkEditorProps } from "../BulkSlideLinkDialog";
import type { RoleSlideLinkPreview } from "@/lib/ppt/role-slide-mapping-service";
import type { SuggestedRoleLinks, SlideLinkCandidate } from "@/lib/ppt/role-slide-link-suggestions";
const roleId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const candidate = (index: number, patch: Partial<SlideLinkCandidate> = {}): SlideLinkCandidate => ({ slideId: `custom_fixture_${index}`, label: `Slide ${index}`, displayOrder: index, displayMode: "ROLE_TITLE", templateKey: "sponsor_card", source: "consumed-default", selected: true, owner: null, needsTemplate: false, compatible: true, ...patch });
const role = (candidates: SlideLinkCandidate[], mapped = false): SuggestedRoleLinks => ({ role: { id: roleId, name: "President", slug: "president", defaultTemplateSlug: "president", isActive: true, mappingRevision: 4, updatedAt: "2026-10-03T00:00:00Z", mappings: mapped ? candidates.map(({ slideId, templateKey, displayOrder, displayMode }) => ({ slideId, templateKey, displayOrder, displayMode })) : [] }, candidates, skipped: false, defaultVersionId: "version1" });
function setup(candidates = Array.from({ length: 17 }, (_, i) => candidate(i)), mapped = false, overrides: Partial<BulkSlideLinkEditorProps> = {}) {
  const preview: RoleSlideLinkPreview = { roles: [role(candidates, mapped)], previewToken: "initial", expiresAt: Date.now() + 1_800_000, beforeAfter: [] };
  const review = vi.fn().mockImplementation(async (input) => ({ ...preview, previewToken: "reviewed", beforeAfter: input.draftOperations.map((operation: { roleId: string; mappings: unknown[] }) => ({ roleId: operation.roleId, before: preview.roles[0].role.mappings, after: operation.mappings })) }));
  const apply = vi.fn().mockResolvedValue({ receiptId: "receipt", operation: "APPLY", roleCount: 1, mappingCount: candidates.length, undone: false }); const undo = vi.fn().mockResolvedValue({ receiptId: "undo", operation: "UNDO", roleCount: 1, mappingCount: 0, undone: true });
  const props = { chapterId: "chapter-a", chapterName: "Owned chapter", preview, review, apply, undo, ...overrides }; const result = render(<BulkSlideLinkEditor {...props} />); return { ...result, props, review, apply, undo };
}
describe("bulk role links complete review/apply flow", () => {
  it("previews an exact chosen template only after signing the complete operation set", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Renderer unavailable" }), { status: 503 })); vi.stubGlobal("fetch", fetch);
    const { review } = setup([candidate(0), candidate(1)], false, { slideIds: { custom_fixture_0: "owned-slide-zero", custom_fixture_1: "owned-slide-one" } });
    expect(screen.queryByRole("button", { name: "Preview reviewed template: Slide 0" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Review changes/ })); fireEvent.click(await screen.findByRole("button", { name: "Preview reviewed template: Slide 0" })); await screen.findByRole("alert");
    const body = JSON.parse(fetch.mock.calls[0][1].body); expect(body).toMatchObject({ slideId: "owned-slide-zero", proposedRoleMapping: { previewToken: "reviewed", roleId, slideKey: "custom_fixture_0", templateKey: "sponsor_card", operations: review.mock.calls[0][0].draftOperations, confirmedRoleIds: [] } }); expect(body).not.toHaveProperty("document");
    fireEvent.change(screen.getByLabelText("Template for Slide 0 in President"), { target: { value: "presenter_card" } }); expect(screen.queryByRole("button", { name: "Preview reviewed template: Slide 0" })).not.toBeInTheDocument();
  });
  it("bulk template override covers selected links outside the filter and clears a previously signed review", async () => {
    const { review } = setup([candidate(0), candidate(1), candidate(2, { selected: false })]); fireEvent.click(screen.getByRole("button", { name: /Review changes/ })); await screen.findByRole("button", { name: "Apply 2 links" });
    fireEvent.change(screen.getByLabelText("Search role slide links"), { target: { value: "Slide 0" } }); fireEvent.change(screen.getByLabelText("Bulk template for selected links"), { target: { value: "presenter_card" } }); fireEvent.click(screen.getByRole("button", { name: "Use template for selected links" }));
    expect(screen.queryByRole("button", { name: "Apply 2 links" })).not.toBeInTheDocument(); expect(screen.getByRole("status")).toHaveTextContent("Updated 2 selected links; skipped 0 incompatible links");
    fireEvent.click(screen.getByRole("button", { name: /Review changes/ })); await screen.findByRole("button", { name: "Apply 2 links" }); expect(review.mock.calls[1][0].draftOperations[0].mappings.map((row: { templateKey: string }) => row.templateKey)).toEqual(["presenter_card", "presenter_card"]);
    fireEvent.change(screen.getByLabelText("Search role slide links"), { target: { value: "" } }); expect(screen.getByLabelText("Template for Slide 2 in President")).toHaveValue("sponsor_card"); expect(screen.getByLabelText("Select Slide 2 for President")).not.toBeChecked();
  });
  it("shows all17 candidates and select-all-filtered keeps off-filter choices explicit", () => {
    setup(); expect(screen.getByLabelText("Select Slide 16 for President")).toBeChecked(); fireEvent.change(screen.getByLabelText("Search role slide links"), { target: { value: "Slide 16" } });
    expect(screen.getByText(/16 selected links outside this filter/i)).toBeInTheDocument(); fireEvent.click(screen.getByRole("button", { name: "Clear filtered selection" })); expect(screen.getByLabelText("Select Slide 16 for President")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Select all filtered" })); expect(screen.getByLabelText("Select Slide 16 for President")).toBeChecked();
  });
  it("keeps current mappings skipped until explicit replace and reviews the full old/new list", async () => {
    const { review } = setup([candidate(0, { source: "current", selected: false }), candidate(1, { source: "current", selected: false })], true);
    expect(screen.getByRole("button", { name: /Review changes/ })).toBeDisabled(); fireEvent.click(screen.getByLabelText("Replace mappings for President")); fireEvent.click(screen.getByLabelText("Select Slide 1 for President")); fireEvent.click(screen.getByRole("button", { name: /Review changes/ }));
    await screen.findByRole("button", { name: "Apply 1 link" }); expect(review).toHaveBeenCalledWith(expect.objectContaining({ confirmedRoleIds: [roleId], draftOperations: [expect.objectContaining({ mode: "replace-confirmed", mappings: [expect.objectContaining({ slideId: "custom_fixture_0" })] })] })); expect(screen.getByLabelText("Before links for President")).toHaveTextContent("custom_fixture_1"); expect(screen.getByLabelText("After links for President")).not.toHaveTextContent("custom_fixture_1");
  });
  it("labels a competing owner and enables a custom row only after a supported template choice", () => {
    setup([candidate(0, { owner: { slideId: "custom_fixture_0", roleId: "owner", roleName: "Former President" } }), candidate(1, { templateKey: null, source: "name-match", needsTemplate: true, selected: false })]);
    expect(screen.getByText(/Linked to Former President/)).toBeInTheDocument(); expect(screen.getByLabelText("Select Slide 0 for President")).toBeDisabled(); expect(screen.getByLabelText("Select Slide 1 for President")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Template for Slide 1 in President"), { target: { value: "presenter_card" } }); expect(screen.getByLabelText("Select Slide 1 for President")).toBeEnabled();
  });
  it("exposes all six supported choices and only key70 offers the reviewed title-only choice", () => {
    setup([candidate(0), candidate(1, { slideId: "slide_70_st_report_2", templateKey: "title_only" })]); const general = screen.getByLabelText("Template for Slide 0 in President"); const legacy = screen.getByLabelText("Template for Slide 1 in President");
    for (const key of ["single_person", "multi_person", "sponsor_card", "presenter_card", "sponsor_video_sequence", "champions_auto"]) expect(general.querySelector(`option[value="${key}"]`)).not.toBeNull(); expect(general.querySelector('option[value="title_only"]')).toBeNull(); expect(legacy.querySelector('option[value="title_only"]')).not.toBeNull();
  });
  it("keeps an unsupported existing title-only mapping visibly readable without making it a general new choice", () => {
    setup([candidate(0, { templateKey: "title_only", source: "current", selected: false, needsTemplate: true })], true);
    const option = screen.getByLabelText("Template for Slide 0 in President").querySelector('option[value="title_only"]'); expect(option).not.toBeNull(); expect(option).toHaveTextContent(/existing.*review/i);
  });
  it("requires explicit legacy removal and shows that complete removal in the reviewed after set", async () => {
    const { review } = setup([candidate(0, { templateKey: "retained_renderer", source: "current", selected: false, needsTemplate: true })], true);
    fireEvent.click(screen.getByLabelText("Replace mappings for President")); expect(screen.getByRole("button", { name: /Review changes/ })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Remove existing Slide 0 from President")); fireEvent.click(screen.getByRole("button", { name: /Review changes/ })); await screen.findByRole("button", { name: "Apply 0 links" });
    expect(screen.getByLabelText("Before links for President")).toHaveTextContent("retained_renderer"); expect(screen.getByLabelText("After links for President")).toHaveTextContent("No links"); expect(review).toHaveBeenCalledWith(expect.objectContaining({ confirmedRoleIds: [roleId], draftOperations: [expect.objectContaining({ mode: "replace-confirmed", mappings: [] })] }));
  });
  it("retains choices on a review conflict and never issues an Apply before successful review", async () => {
    const rejected = vi.fn().mockRejectedValue(new Error("Role changed. Refresh the review.")); const { apply } = setup([candidate(0)], false, { review: rejected }); fireEvent.click(screen.getByRole("button", { name: /Review changes/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Role changed"); expect(screen.getByLabelText("Select Slide 0 for President")).toBeChecked(); expect(apply).not.toHaveBeenCalled();
  });
  it("retains one reviewed request key after a lost response and blocks double submission", async () => {
    let release: (() => void) | undefined; const apply = vi.fn().mockRejectedValueOnce(new Error("Connection lost")).mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ receiptId: "receipt", operation: "APPLY", roleCount: 1, mappingCount: 1, undone: false }); }));
    setup([candidate(0)], false, { apply }); fireEvent.click(screen.getByRole("button", { name: /Review changes/ })); const button = await screen.findByRole("button", { name: "Apply 1 link" }); fireEvent.click(button); expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost"); expect(screen.getByLabelText("Select Slide 0 for President")).toBeChecked(); fireEvent.click(screen.getByRole("button", { name: "Apply 1 link" })); fireEvent.click(button);
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(2)); expect(apply.mock.calls[0][0].idempotencyKey).toBe(apply.mock.calls[1][0].idempotencyKey); expect(apply.mock.calls[0][0].previewToken).toBe("reviewed"); release?.(); await screen.findByRole("button", { name: "Undo this apply" });
  });
  it("editing a reviewed choice clears Apply until the complete change is reviewed again", async () => {
    setup([candidate(0)]); fireEvent.click(screen.getByRole("button", { name: /Review changes/ })); await screen.findByRole("button", { name: "Apply 1 link" }); fireEvent.change(screen.getByLabelText("Template for Slide 0 in President"), { target: { value: "multi_person" } }); expect(screen.queryByRole("button", { name: "Apply 1 link" })).not.toBeInTheDocument();
  });
  it("shows success counts and calls Undo once with the owned Apply receipt", async () => {
    const { undo } = setup([candidate(0)]); fireEvent.click(screen.getByRole("button", { name: /Review changes/ })); fireEvent.click(await screen.findByRole("button", { name: "Apply 1 link" })); fireEvent.click(await screen.findByRole("button", { name: "Undo this apply" })); await waitFor(() => expect(undo).toHaveBeenCalledWith({ receiptId: "receipt", idempotencyKey: expect.any(String) })); expect(await screen.findByRole("status")).toHaveTextContent(/Undo complete/); expect(undo).toHaveBeenCalledTimes(1);
  });
  it("shows the role's subtitle setting read-only instead of a per-slide select", () => {
    const preview: RoleSlideLinkPreview = { roles: [{ ...role([candidate(0, { displayMode: "COMPANY_INFO" })]), role: { ...role([]).role, displayMode: "COMPANY_ONLY" } }], previewToken: "initial", expiresAt: Date.now() + 1_800_000, beforeAfter: [] };
    render(<BulkSlideLinkEditor chapterId="chapter-a" chapterName="Owned chapter" preview={preview} review={vi.fn()} apply={vi.fn()} undo={vi.fn()} />);
    expect(screen.getByText("Uses role setting: Company only")).toBeInTheDocument();
    expect(screen.queryByLabelText("Display mode for Slide 0 in President")).not.toBeInTheDocument();
  });
});

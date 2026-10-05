import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RoleDefinitionEditor } from "../RoleDefinitionDialog";
import type { RoleDefinition } from "@/hooks/useRoleDefinitions";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), review: vi.fn() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a" } }, status: "authenticated" }) }));
vi.mock("@/hooks/useRoleDefinitions", () => ({ useCreateRole: () => ({ mutateAsync: mocks.create }), useUpdateRole: () => ({ mutateAsync: mocks.update }) }));
vi.mock("@/hooks/useRoleSlideLinks", () => ({ useRoleSlideLinks: () => ({ review: { mutateAsync: mocks.review } }) }));
const role = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", chapterId: "chapter-a", name: "Sponsor", slug: "sponsor", isActive: true, mappingRevision: 5, slideMappings: [], allowMultiple: true, frequency: "MONTHLY", maxPerSlide: 4, maxSlidePages: null, displayMode: "ROLE_TITLE", updatedAt: "2026-10-03", displayOrder: 0, assigneeCount: 0, lastUpdated: null, defaultTemplateSlug: null } as RoleDefinition;
const slides = [{ id: "owned-id", chapterId: "chapter-a", slideKey: "custom", label: "Custom sponsor", slideType: "DESIGNATION", templateKey: "sponsor_card" }] as SlideDefinition[];
beforeEach(() => { vi.clearAllMocks(); mocks.review.mockImplementation(async (input) => ({ previewToken: "signed", beforeAfter: input.draftOperations.map((operation: { roleId: string; mappings: unknown[] }) => ({ roleId: operation.roleId, before: [], after: operation.mappings })) })); });
describe("atomic role editor", () => {
  it("retains metadata and chosen links on one atomic save conflict without a separate mapping mutation", async () => { mocks.update.mockRejectedValue(new Error("Slide is already linked to President")); const close = vi.fn(); render(<RoleDefinitionEditor chapterId="chapter-a" role={role} roles={[role]} slides={slides} onClose={close} />); fireEvent.change(screen.getByLabelText("Role Name"), { target: { value: "Renamed sponsor" } }); fireEvent.click(screen.getByLabelText("Select Custom sponsor for Renamed sponsor")); expect(screen.getByRole("button", { name: "Save Role" })).toBeDisabled(); fireEvent.click(screen.getByRole("button", { name: "Review chosen templates" })); await waitFor(() => expect(mocks.review).toHaveBeenCalledTimes(1)); expect(await screen.findByLabelText("Complete atomic role link review")).toHaveTextContent("custom"); fireEvent.click(screen.getByRole("button", { name: "Save Role" })); expect(await screen.findByRole("alert")).toHaveTextContent("already linked to President"); expect(mocks.update).toHaveBeenCalledTimes(1); expect(mocks.update.mock.calls[0][0]).toMatchObject({ roleId: role.id, name: "Renamed sponsor", expectedMappingRevision: 5, mappings: [{ slideId: "custom", templateKey: "sponsor_card" }] }); expect(screen.getByLabelText("Role Name")).toHaveValue("Renamed sponsor"); expect(screen.getByLabelText("Select Custom sponsor for Renamed sponsor")).toBeChecked(); expect(close).not.toHaveBeenCalled(); expect(mocks.create).not.toHaveBeenCalled(); });
  it("new-role preview sends only strict metadata and the complete mapping set, with no persisted or invented identity", async () => { const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Renderer unavailable" }), { status: 503 })); vi.stubGlobal("fetch", fetch); render(<RoleDefinitionEditor chapterId="chapter-a" roles={[]} slides={slides} onClose={vi.fn()} />); fireEvent.change(screen.getByLabelText("Role Name"), { target: { value: "New sponsor" } }); fireEvent.click(screen.getByLabelText("Select Custom sponsor for New sponsor")); fireEvent.click(screen.getByRole("button", { name: "Preview chosen template: Custom sponsor" })); expect(await screen.findByRole("alert")).toHaveTextContent("Renderer unavailable"); const body = JSON.parse(fetch.mock.calls[0][1].body); expect(body).toMatchObject({ chapterId: "chapter-a", slideId: "owned-id", proposedNewRole: { metadata: { name: "New sponsor" }, mappings: [{ slideId: "custom", templateKey: "sponsor_card" }], slideKey: "custom", templateKey: "sponsor_card" } }); expect(body).not.toHaveProperty("document"); expect(body.proposedNewRole).not.toHaveProperty("roleId"); expect(mocks.review).not.toHaveBeenCalled(); expect(mocks.create).not.toHaveBeenCalled(); expect(mocks.update).not.toHaveBeenCalled(); });
  it("offers all five display modes with the shared plain labels", () => {
    render(<RoleDefinitionEditor chapterId="chapter-a" roles={[]} slides={slides} onClose={vi.fn()} />);
    const options = Array.from(screen.getByLabelText("Role display mode").querySelectorAll("option")).map((option) => [option.value, option.textContent]);
    expect(options).toEqual([["ROLE_TITLE", "Assignment title"], ["COMPANY_INFO", "Company (+ category on single cards)"], ["MEMBER_NAME", "Name only"], ["COMPANY_ONLY", "Company only"], ["BLANK", "Blank"]]);
  });
  it("new links store the role's display mode and rows show it read-only", async () => {
    mocks.create.mockResolvedValue({ data: { id: "created" } });
    render(<RoleDefinitionEditor chapterId="chapter-a" roles={[]} slides={slides} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Role Name"), { target: { value: "New sponsor" } });
    fireEvent.change(screen.getByLabelText("Role display mode"), { target: { value: "MEMBER_NAME" } });
    fireEvent.click(screen.getByLabelText("Select Custom sponsor for New sponsor"));
    expect(screen.getByText("Uses role setting: Name only")).toBeInTheDocument();
    expect(screen.queryByLabelText("Display mode for Custom sponsor in New sponsor")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create Role" })); await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ displayMode: "MEMBER_NAME", mappings: [{ slideId: "custom", displayMode: "MEMBER_NAME" }] });
  });
});
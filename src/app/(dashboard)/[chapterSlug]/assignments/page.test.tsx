import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Page from "./page";
const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), maps: vi.fn(), save: vi.fn(), chapter: "chapter-a", actor: "actor-a", userRole: "SUPER_ADMIN", designations: [] as string[], allowedPages: [] as string[] }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: mocks.actor, role: mocks.userRole, designations: mocks.designations, allowedPages: mocks.allowedPages, permissionRevision: "rev-a" } }, status: "authenticated" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: mocks.chapter }) }));
const role = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", chapterId: "chapter-a", name: "Former role", slug: "former", allowMultiple: true, frequency: "TENURE", displayOrder: 0, isActive: false, maxPerSlide: 4, maxSlidePages: null, displayMode: "ROLE_TITLE", assigneeCount: 2, lastUpdated: null, slideMappings: [], mappingRevision: 0, updatedAt: "2026-01-01", defaultTemplateSlug: null };
vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => ({ data: { data: [role] }, isLoading: false }), useCreateRole: () => ({ mutateAsync: mocks.create }), useUpdateRole: () => ({ mutateAsync: mocks.update }), useDeleteRole: () => ({ mutateAsync: vi.fn() }), useUpdateSlideMappings: () => ({ mutateAsync: mocks.maps }), useSeedMissingDefaultRoles: () => ({ mutateAsync: vi.fn() }), isConflictError: () => false }));
vi.mock("@/hooks/useDesignations", () => ({ useDesignations: () => ({ data: { data: ["First", "Second"].map((title, index) => ({ id: `retained-${index}`, roleDefinitionId: role.id, memberId: "member-a", title, isPrimary: index === 0, order: 8 + index, member: { firstName: "Retained", lastName: "Holder" } })) }, isLoading: false }), useSaveDesignations: () => ({ mutateAsync: mocks.save }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: { data: [] }, isLoading: false }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/useSlideDefinitions", () => ({ useSlideDefinitions: () => ({ data: { data: Array.from({ length: 17 }, (_, index) => ({ id: `owned-${index}`, chapterId: "chapter-a", slideKey: `custom_${index}`, label: `Custom sponsor ${index}`, slideType: "DESIGNATION", isCustom: true, templateKey: "sponsor_card", config: {} })) } }) }));
vi.mock("@/hooks/useRoleSlideLinks", () => ({ useRoleSlideLinks: () => ({ preview: {}, review: { mutateAsync: vi.fn() }, apply: {}, undo: {} }) }));
function mount() { return render(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>); }
beforeEach(() => { vi.clearAllMocks(); mocks.chapter = "chapter-a"; mocks.actor = "actor-a"; mocks.userRole = "SUPER_ADMIN"; mocks.designations = []; mocks.allowedPages = []; mocks.create.mockResolvedValue({ data: { id: "created-real" } }); });
// Shared CI runner load can push assignment page user-event flows past Vitest's 5s default.
describe("assignment role consumers", { timeout: 15_000 }, () => {
  it("shows all owned custom candidates and creates metadata plus selected mappings atomically", async () => {
    mount(); await userEvent.click(screen.getByRole("tab", { name: /Manage/ })); fireEvent.click(screen.getByRole("button", { name: "Add New Role" }));
    fireEvent.change(screen.getByLabelText("Role Name"), { target: { value: "New sponsor" } });
    const checkbox = await screen.findByLabelText("Select Custom sponsor 16 for New sponsor"); expect(checkbox).not.toBeChecked(); fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Create Role" })); await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ name: "New sponsor", mappings: [{ slideId: "custom_16", templateKey: "sponsor_card" }] }); expect(mocks.maps).not.toHaveBeenCalled();
  });
  it("displays distinct inactive subroles as retained read-only rows and has no automatic healing action", async () => {
    mount(); await userEvent.click(screen.getByRole("tab", { name: /Manage/ }));
    expect(await screen.findByLabelText("Retained inactive assignments for Former role")).toHaveTextContent("First"); expect(screen.getByLabelText("Retained inactive assignments for Former role")).toHaveTextContent("Second");
    expect(screen.queryByRole("button", { name: "Add missing default roles" })).not.toBeInTheDocument();
  });
  it("closes an unsaved role draft when the chapter or actor changes", async () => {
    const view = mount(); await userEvent.click(screen.getByRole("tab", { name: /Manage/ })); fireEvent.click(screen.getByRole("button", { name: "Add New Role" })); fireEvent.change(screen.getByLabelText("Role Name"), { target: { value: "Private draft" } });
    mocks.chapter = "chapter-b"; view.rerender(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>); expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); expect(mocks.create).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("tab", { name: /Manage/ })); fireEvent.click(screen.getByRole("button", { name: "Add New Role" })); mocks.actor = "actor-b"; view.rerender(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>); expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe("Assignments management controls", () => {
  it("keeps ordinary LT editing controls disabled", async () => {
    mocks.userRole = "LT_MEMBER";
    mount();
    expect(screen.getByRole("button", { name: "Link roles to slides" })).toBeDisabled();
  });
  it("enables Showrunner assignment and role controls", async () => {
    mocks.userRole = "LT_MEMBER"; mocks.designations = ["showrunner"];
    mount();
    expect(screen.getByRole("button", { name: "Link roles to slides" })).toBeEnabled();
    await userEvent.click(screen.getByRole("tab", { name: /Manage/ }));
    expect(screen.getByRole("button", { name: "Add New Role" })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Delete role/ })).toBeDisabled();
  });
});

describe("Showrunner full ordinary role editor", () => {
  it("opens ordinary metadata controls for Showrunner", async () => {
    mocks.userRole = "LT_MEMBER"; mocks.designations = ["showrunner"];
    mount(); await userEvent.click(screen.getByRole("tab", { name: /Manage/ }));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByLabelText("Role Name")).toHaveValue("Former role");
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import Page from "./page";
const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), maps: vi.fn(), save: vi.fn(), chapter: "chapter-a", actor: "actor-a", persisted: [] as unknown[] }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: mocks.actor, role: "SUPER_ADMIN", permissionRevision: "rev-a" } }, status: "authenticated" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: mocks.chapter }) }));
const role = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", chapterId: "chapter-a", name: "Former role", slug: "former", allowMultiple: true, frequency: "TENURE", displayOrder: 0, isActive: true, maxPerSlide: 4, maxSlidePages: null, displayMode: "ROLE_TITLE", assigneeCount: 2, lastUpdated: null, slideMappings: [], mappingRevision: 0, updatedAt: "2026-01-01", defaultTemplateSlug: null };
vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => ({ data: { data: [role] }, isLoading: false }), useCreateRole: () => ({ mutateAsync: mocks.create }), useUpdateRole: () => ({ mutateAsync: mocks.update }), useDeleteRole: () => ({ mutateAsync: vi.fn() }), useUpdateSlideMappings: () => ({ mutateAsync: mocks.maps }), useSeedMissingDefaultRoles: () => ({ mutateAsync: vi.fn() }), isConflictError: () => false }));
vi.mock("@/hooks/useDesignations", () => ({ useDesignations: () => ({ data: { data: mocks.persisted }, isLoading: false }), useSaveDesignations: () => ({ mutateAsync: mocks.save }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: { data: [{id:"member-a",firstName:"New",lastName:"Holder",company:"Fixture",status:"ACTIVE"}] }, isLoading: false }) }));
vi.mock("@/hooks/useSlideHealth", () => ({ useSlideHealth: () => ({ data: { rows: [] } }) }));
vi.mock("@/hooks/useSlideDefinitions", () => ({ useSlideDefinitions: () => ({ data: { data: Array.from({ length: 17 }, (_, index) => ({ id: `owned-${index}`, chapterId: "chapter-a", slideKey: `custom_${index}`, label: `Custom sponsor ${index}`, slideType: "DESIGNATION", isCustom: true, templateKey: "sponsor_card", config: {} })) } }) }));
vi.mock("@/hooks/useRoleSlideLinks", () => ({ useRoleSlideLinks: () => ({ preview: {}, review: { mutateAsync: vi.fn() }, apply: {}, undo: {} }) }));
function mount() { return render(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>); }
beforeEach(() => { vi.clearAllMocks(); mocks.chapter = "chapter-a"; mocks.actor = "actor-a"; mocks.create.mockResolvedValue({ data: { id: "created-real" } }); });
it("adopts authoritative saved designation identity before the next title edit", async () => {
 mocks.persisted=[];
 mocks.save.mockImplementation(async (input)=> { const rows=input.assignments.map((row: Record<string,unknown>)=>({...row,id:"saved-designation-id",member:{firstName:"New",lastName:"Holder"}}));mocks.persisted=rows;return {data:rows,success:true}; });
 const view=mount();
 await userEvent.click(screen.getByRole('button',{name:/^Add$/}));
 await userEvent.click(screen.getByRole('button',{name:/New Holder/}));
 fireEvent.change(screen.getByPlaceholderText('Sub-role (optional)'),{target:{value:'First'}});
 fireEvent.keyDown(window,{key:'s',ctrlKey:true});
 await waitFor(()=>expect(mocks.save).toHaveBeenCalledTimes(1));
 view.rerender(<QueryClientProvider client={new QueryClient()}><Page /></QueryClientProvider>);
 await waitFor(()=>expect(screen.getByPlaceholderText('Sub-role (optional)')).toHaveValue('First'));
 fireEvent.change(screen.getByPlaceholderText('Sub-role (optional)'),{target:{value:'Renamed'}});
 fireEvent.keyDown(window,{key:'s',ctrlKey:true});
 await waitFor(()=>expect(mocks.save).toHaveBeenCalledTimes(2));
 expect(mocks.save.mock.calls[1][0].assignments[0]).toMatchObject({id:'saved-designation-id',title:'Renamed'});
});

it("blocks another save when the write succeeded but exact identities could not be refreshed", async () => {
  mocks.persisted = [];
  mocks.save.mockRejectedValue(Object.assign(new Error("Assignments were saved. Reload this page before editing again."), { writeApplied: true }));
  mount(); await userEvent.click(screen.getByRole("button", { name: /^Add$/ })); await userEvent.click(screen.getByRole("button", { name: /New Holder/ }));
  fireEvent.change(screen.getByPlaceholderText("Sub-role (optional)"), { target: { value: "First" } }); fireEvent.keyDown(window, { key: "s", ctrlKey: true });
  await waitFor(() => expect(screen.getByRole("button", { name: /Save/ })).toBeDisabled());
  fireEvent.change(screen.getByPlaceholderText("Sub-role (optional)"), { target: { value: "Renamed" } }); fireEvent.keyDown(window, { key: "s", ctrlKey: true }); expect(mocks.save).toHaveBeenCalledTimes(1);
});

it("disables assignment editing and rejects queued changes for the entire write and identity-refresh interval", async () => {
  mocks.persisted = []; let release: ((value: unknown) => void) | undefined;
  mocks.save.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
  mount(); await userEvent.click(screen.getByRole("button", { name: /^Add$/ })); await userEvent.click(screen.getByRole("button", { name: /New Holder/ }));
  fireEvent.change(screen.getByPlaceholderText("Sub-role (optional)"), { target: { value: "First" } }); fireEvent.keyDown(window, { key: "s", ctrlKey: true }); await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
  const input = screen.getByPlaceholderText("Sub-role (optional)"); expect(input).toBeDisabled();
  fireEvent.change(input, { target: { value: "Queued title" } }); fireEvent.keyDown(window, { key: "s", ctrlKey: true });
  const row = { ...mocks.save.mock.calls[0][0].assignments[0], id: "saved-designation-id", member: { firstName: "New", lastName: "Holder" } };
  await act(async () => { release?.({ data: [row] }); });
  expect(screen.getByPlaceholderText("Sub-role (optional)")).toHaveValue("First"); expect(mocks.save).toHaveBeenCalledTimes(1); expect(screen.getByPlaceholderText("Sub-role (optional)")).not.toBeDisabled();
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import Page from "./page";
import { updateLtUserSchema } from "@/lib/validations/lt-user";
const mocks = vi.hoisted(() => ({ update: vi.fn(), pages: ["/dashboard"] as string[] }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor", role: "SUPER_ADMIN", permissionRevision: "revision" } }, status: "authenticated" }) }));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => ({ selectedChapterId: "chapter", selectedChapter: { name: "Selected chapter" } }) }));
const assignments = [{ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", roleDefinitionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "President", slug: "president", title: "President", isPrimary: true, order: 19 }, { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", roleDefinitionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Former", slug: "former", title: " First ", isPrimary: true, order: 8 }, { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", roleDefinitionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Former", slug: "former", title: "Second", isPrimary: false, order: 9 }];
vi.mock("@/hooks/useLTUsers", () => ({ useLTUsers: () => ({ data: { data: [{ id: "user", memberId: "member", email: "fixture@example.invalid", firstName: "Selected", lastName: "Holder", status: "ACTIVE", role: "LT_MEMBER", allowedPages: mocks.pages, member: { id: "member", name: "Selected Holder", company: "Fixture", category: "Fixture", designations: assignments } }] }, isLoading: false }), useCreateLTUser: () => ({}), useUpdateLTUser: () => ({ mutateAsync: mocks.update, isPending: false }), useResetLTPassword: () => ({}), useDeleteLTUser: () => ({}) }));
vi.mock("@/hooks/useRoleDefinitions", () => ({ useRoleDefinitions: () => ({ data: { data: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "President", slug: "president", isActive: true }, { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Former", slug: "former", isActive: false }] }, isLoading: false }) }));
vi.mock("@/hooks/useMembers", () => ({ useMembers: () => ({ data: { data: [] }, isLoading: false }) }));
vi.mock("@/components/roles/ProfileReviewPermissionCard", () => ({ ProfileReviewPermissionCard: () => null }));
vi.mock("@/components/roles/BulkSlideLinkDialog", () => ({ BulkSlideLinkDialog: () => null }));
beforeEach(() => { vi.clearAllMocks(); mocks.pages = ["/dashboard"]; mocks.update.mockResolvedValue({ success: true }); });
it("submits every current exact designation ID and historical subrole field once on an ordinary account save", async () => {
  render(<Page />); fireEvent.click(screen.getByRole("button", { name: "Manage" })); fireEvent.click(screen.getByRole("button", { name: "Save Roles & Rights" }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
  expect(mocks.update.mock.calls[0][0].input).not.toHaveProperty("roleDefinitionIds"); expect(updateLtUserSchema.safeParse(mocks.update.mock.calls[0][0].input).success).toBe(true);
  expect(mocks.update.mock.calls[0][0]).toMatchObject({ userId: "user", input: { assignments: assignments.map(({ id, roleDefinitionId, title, isPrimary, order }) => ({ id, roleDefinitionId, title, isPrimary, order })) } });
});
it("displays each inactive assignment subrole as a separate retained read-only row", () => { render(<Page />); fireEvent.click(screen.getByRole("button", { name: "Manage" })); const retained = screen.getByLabelText("Retained inactive account assignments"); expect(retained).toHaveTextContent("First"); expect(retained).toHaveTextContent("Second"); });

it.each([
  [["/roles", "/upload", "/summary", "showrunner"], ["/showrunner"]],
  [["/roles", "/upload", "/summary"], ["/dashboard"]],
])("warns about obsolete grants %j and saves normalized rights without elevation", async (pages, expected) => {
  mocks.pages = pages;
  render(<Page />);
  fireEvent.click(screen.getByRole("button", { name: "Manage" }));
  const notice = screen.getByRole("status", { name: "Legacy page rights notice" });
  expect(notice).toHaveTextContent("/roles");
  expect(notice).toHaveTextContent("/upload");
  expect(notice).toHaveTextContent("/summary");
  if (expected[0] === "/dashboard") expect(notice).toHaveTextContent("remain denied");
  fireEvent.click(screen.getByRole("button", { name: "Save Roles & Rights" }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
  expect(mocks.update.mock.calls[0][0].input.allowedPages).toEqual(expected);
  expect(updateLtUserSchema.safeParse(mocks.update.mock.calls[0][0].input).success).toBe(true);
});

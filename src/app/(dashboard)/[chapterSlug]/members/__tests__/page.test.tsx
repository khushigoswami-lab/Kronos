import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionContext } from "next-auth/react";
import type { UserRole } from "@prisma/client";
import MembersPage from "../page";

const { context, session } = vi.hoisted(() => ({
  context: { selectedChapterId: "chapter-1" as string | null, isSuperAdmin: false },
  session: { data: { expires: "2099-01-01", user: { id: "admin", role: "CHAPTER_ADMIN" as UserRole,
    chapterId: "chapter-1", chapterSlug: "fixture", firstName: "Local", lastName: "Admin",
    planKeys: [] as string[], renewalLockoutAt: null, permissionRevision: "fixture" } },
    status: "authenticated" as const, update: vi.fn() },
}));
vi.mock("@/contexts/ChapterContext", () => ({
  useChapterContext: () => context,
}));

vi.mock("@/components/members/MemberConnectionsDialog", () => ({
  MemberConnectionsDialog: ({ open, memberName }: { open: boolean; memberName: string }) =>
    open ? <div>Connections dialog for {memberName}</div> : null,
}));

let members: Record<string, unknown>[];
let postBody: Record<string, unknown> | undefined;
let postUrl: string | undefined;
let postResponse: (() => Promise<Response>) | undefined;
let bniReview: { name: string; candidates: string[] }[];
function mount(withSession = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const page = <QueryClientProvider client={client}><MembersPage /></QueryClientProvider>;
  return render(withSession ? <SessionContext.Provider value={session}>{page}</SessionContext.Provider> : page);
}
async function fillForm() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Add Member" }));
  await user.type(screen.getByLabelText("First name"), "Grace");
  await user.type(screen.getByLabelText("Last name"), "Hopper");
  await user.type(screen.getByLabelText("Email"), "grace@example.test");
  await user.type(screen.getByLabelText("Company"), "Local Company");
  await user.type(screen.getByLabelText("Category"), "Computing");
  fireEvent.change(screen.getByLabelText("Join date"), { target: { value: "2026-10-14" } });
  return user;
}

beforeEach(() => {
  context.selectedChapterId = "chapter-1"; context.isSuperAdmin = false;
  session.status = "authenticated";
  Object.assign(session.data.user, { role: "CHAPTER_ADMIN", chapterId: "chapter-1" });
  members = [{ id: "m1", firstName: "Ada", lastName: "Lovelace", email: "ada@x.com", status: "ACTIVE",
    waitingForBni: false, removedByAdminAt: null, removedByAdminReason: null }];
  postBody = undefined; postUrl = undefined; postResponse = undefined;
  bniReview = [];
  vi.stubGlobal("fetch", vi.fn(async (url, options) => {
    if (String(url).includes("bniReview=1")) return Response.json({ review: bniReview });
    if (options?.method === "POST") {
      postBody = JSON.parse(options.body); postUrl = String(url);
      if (postResponse) return postResponse();
      const member = { ...postBody, id: "new-member", status: "ACTIVE", waitingForBni: true,
        removedByAdminAt: null, removedByAdminReason: null };
      members = [...members, member];
      return Response.json({ data: member }, { status: 201 });
    }
    return Response.json({ data: members, pagination: { page: 1, limit: 25, total: members.length, totalPages: 1 } });
  }));
});

describe("MembersPage connections", () => {
  it("opens the connections dialog from the members list", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /connections for Ada Lovelace/i }));
    expect(screen.getByText("Connections dialog for Ada Lovelace")).toBeInTheDocument();
  });
});

describe("S5.1 manual member entry", () => {
  it("submits to the selected chapter, refreshes the list and shows waiting for BNI", async () => {
    mount(); const user = await fillForm();
    expect(screen.getByText(/exact same name/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save Member" }));
    await screen.findByText("Grace Hopper");
    expect(postUrl).toBe("/api/chapters/chapter-1/members");
    expect(postBody).toEqual({ firstName: "Grace", lastName: "Hopper", email: "grace@example.test",
      company: "Local Company", category: "Computing", joinDate: "2026-10-14" });
    expect(screen.getByText("Waiting for BNI")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add Member" }));
    expect(screen.getByLabelText("First name")).toHaveValue("");
  });

  it.each(["LT_MEMBER", "MEMBER"] as const)("hides Add Member for %s", async role => {
    session.data.user.role = role as UserRole;
    mount(); await screen.findByText("Ada Lovelace");
    expect(screen.queryByRole("button", { name: "Add Member" })).not.toBeInTheDocument();
  });
  it("hides Add Member for a foreign chapter admin", async () => {
    session.data.user.chapterId = "foreign";
    mount(); await screen.findByText("Ada Lovelace");
    expect(screen.queryByRole("button", { name: "Add Member" })).not.toBeInTheDocument();
  });
  it("allows a super admin under the existing chapter.manage policy", async () => {
    session.data.user.role = "SUPER_ADMIN"; context.isSuperAdmin = true;
    mount();
    expect(await screen.findByRole("button", { name: "Add Member" })).toBeInTheDocument();
  });
  it("fails closed without a session or selected chapter", async () => {
    const mounted = mount(false); await screen.findByText("Ada Lovelace");
    expect(screen.queryByRole("button", { name: "Add Member" })).not.toBeInTheDocument();
    mounted.unmount(); context.selectedChapterId = null;
    mount(); expect(screen.getByText("No Chapter Selected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Member" })).not.toBeInTheDocument();
  });
  it("lists waiting members with a spelling-review explanation for the admin", async () => {
    members[0].waitingForBni = true;
    mount();
    expect(await screen.findByText("Waiting for BNI")).toBeInTheDocument();
    expect(screen.getByText(/different spelling.*review/i)).toBeInTheDocument();
  });
  it("shows the actual unmatched BNI spelling and stored candidate to the admin", async () => {
    members[0].waitingForBni = true;
    bniReview = [{ name: "Ada Lovelacc", candidates: ["Ada Lovelace"] }];
    mount();
    expect(await screen.findByRole("region", { name: "BNI names needing review" })).toHaveTextContent("Ada Lovelacc");
    expect(screen.getByRole("region", { name: "BNI names needing review" })).toHaveTextContent("Ada Lovelace");
  });
  it("retains form values on API error and permits retry", async () => {
    postResponse = async () => Response.json({ error: "A member already exists" }, { status: 409 });
    mount(); const user = await fillForm();
    await user.click(screen.getByRole("button", { name: "Save Member" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A member already exists");
    expect(screen.getByLabelText("First name")).toHaveValue("Grace");
    postResponse = undefined;
    await user.click(screen.getByRole("button", { name: "Save Member" }));
    await screen.findByText("Grace Hopper");
  });
  it("disables submission and dismissal while the create request is pending", async () => {
    let finish!: (response: Response) => void;
    postResponse = () => new Promise(resolve => { finish = resolve; });
    mount(); const user = await fillForm();
    await user.click(screen.getByRole("button", { name: "Save Member" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    finish(Response.json({ data: { id: "pending-member" } }, { status: 201 }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
  it("drops the open form on a chapter switch", async () => {
    const mounted = mount(); await fillForm();
    context.selectedChapterId = "chapter-2"; session.data.user.chapterId = "chapter-2";
    mounted.rerender(<QueryClientProvider client={new QueryClient()}><SessionContext.Provider value={session}>
      <MembersPage /></SessionContext.Provider></QueryClientProvider>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(postBody).toBeUndefined();
  });
});

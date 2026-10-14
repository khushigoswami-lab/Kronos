import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionContext } from "next-auth/react";
import type { UserRole } from "@prisma/client";
import MembersPage from "../page";

const { context, session } = vi.hoisted(() => ({
  context: { selectedChapterId: "chapter-s2-2", isSuperAdmin: false },
  session: { data: { expires: "2099-01-01T00:00:00Z", user: {
    id: "local-admin", role: "CHAPTER_ADMIN" as UserRole, chapterId: "chapter-s2-2", chapterSlug: "test",
    firstName: "Test", lastName: "Admin", planKeys: [] as string[], renewalLockoutAt: null, permissionRevision: "local-fixture",
  } }, status: "authenticated" as const, update: vi.fn().mockResolvedValue(null) },
}));
vi.mock("@/contexts/ChapterContext", () => ({ useChapterContext: () => context }));
vi.mock("@/components/members/MemberConnectionsDialog", () => ({ MemberConnectionsDialog: () => null }));

let member: Record<string, unknown>;
let patchBody: unknown;
let patchUrl: string;
let patchResponse: (() => Promise<Response>) | undefined;
function mount(provideSession = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const page = <QueryClientProvider client={client}><MembersPage /></QueryClientProvider>;
  return render(provideSession ? <SessionContext.Provider value={session}>{page}</SessionContext.Provider> : page);
}
async function openRemove() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Remove from chapter (BNI still lists them)" }));
  return user;
}
describe("S2.2 member removal controls", () => {
  beforeEach(() => {
    context.selectedChapterId = "chapter-s2-2";
    Object.assign(session.data.user, { id: "local-admin", role: "CHAPTER_ADMIN", chapterId: "chapter-s2-2" });
    session.status = "authenticated";
    member = { id: "member-s2-2", chapterId: "chapter-s2-2", firstName: "Test", lastName: "Member",
      email: "test@example.test", status: "ACTIVE", joinDate: "2020-01-01", removedByAdminAt: null,
      removedByAdminReason: null };
    patchBody = undefined; patchUrl = ""; patchResponse = undefined;
    vi.stubGlobal("fetch", vi.fn(async (url, options) => {
      if (options?.method === "PATCH") {
        patchUrl = String(url); patchBody = JSON.parse(options.body);
        if (patchResponse) return patchResponse();
        const payload = patchBody as { action: string; reason?: string };
        Object.assign(member, payload.action === "remove"
          ? { status: "INACTIVE", removedByAdminAt: "2026-10-14T12:00:00Z", removedByAdminReason: payload.reason }
          : { removedByAdminAt: null, removedByAdminReason: null });
        return Response.json({ data: member });
      }
      return Response.json({ data: [{ ...member }], pagination: { page: 1, limit: 25, total: 1, totalPages: 1 } });
    }));
  });

  it("requires a reason, sends a chapter-scoped removal, then shows Undo and the reason", async () => {
    mount(); const user = await openRemove();
    const confirm = screen.getByRole("button", { name: "Confirm removal" });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText("Reason"), "  Left the chapter  ");
    await user.click(confirm);
    await screen.findByRole("button", { name: "Undo" });
    expect(screen.getByText("Left the chapter")).toBeInTheDocument();
    expect(patchUrl).toBe("/api/chapters/chapter-s2-2/members/member-s2-2");
    expect(patchBody).toEqual({ action: "remove", reason: "Left the chapter" });
    expect(screen.getByText("INACTIVE")).toBeInTheDocument();
  });
  it("Undo clears the flag and explains that reactivation waits for the next fetch", async () => {
    Object.assign(member, { status: "INACTIVE", removedByAdminAt: "2026-10-14T12:00:00Z", removedByAdminReason: "Left" });
    mount(); const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(patchBody).toEqual({ action: "undo" });
    await screen.findByRole("button", { name: "Remove from chapter (BNI still lists them)" });
    expect(screen.getByText(/next BNI fetch/i)).toBeInTheDocument();
    expect(screen.getByText("INACTIVE")).toBeInTheDocument();
  });
  it.each(["MEMBER", "LT_MEMBER", "SHOWRUNNER", "SUPER_ADMIN"] as const)("hides removal and Undo for %s", async role => {
    // Include unrecognized/legacy roles to verify that controls fail closed.
    Object.assign(session.data.user, { role });
    Object.assign(member, { status: "INACTIVE", removedByAdminAt: "2026-10-14T12:00:00Z" });
    mount(); await screen.findByText("Test Member");
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove from chapter/ })).not.toBeInTheDocument();
  });
  it("hides controls until the selected chapter matches the admin session", async () => {
    session.data.user.chapterId = "foreign";
    mount(); await screen.findByText("Test Member");
    expect(screen.queryByRole("button", { name: /Remove from chapter/ })).not.toBeInTheDocument();
  });
  it("keeps the list readable without a provider and exposes no removal controls", async () => {
    mount(false); await screen.findByText("Test Member");
    expect(screen.queryByRole("button", { name: /Remove from chapter|Undo/ })).not.toBeInTheDocument();
  });
  it("shows a server error and keeps the reason for retry", async () => {
    patchResponse = async () => Response.json({ error: "Permission revoked" }, { status: 403 });
    mount(); const user = await openRemove();
    await user.type(screen.getByLabelText("Reason"), "Left");
    await user.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Permission revoked");
    expect(screen.getByLabelText("Reason")).toHaveValue("Left");
    expect(screen.getByRole("button", { name: "Confirm removal" })).toBeEnabled();
  });
  it("disables duplicate submission and cancellation while saving", async () => {
    let resolve!: (response: Response) => void;
    patchResponse = () => new Promise<Response>(done => { resolve = done; });
    mount(); const user = await openRemove();
    await user.type(screen.getByLabelText("Reason"), "Left");
    await user.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect(screen.getByRole("button", { name: /Removing/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByLabelText("Reason")).toBeDisabled();
    resolve(Response.json({ data: member }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Removing/ })).not.toBeInTheDocument());
  });
});

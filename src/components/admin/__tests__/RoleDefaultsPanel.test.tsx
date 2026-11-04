import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCatalogRoleDefaultDraft } from "@/lib/roles/catalog-default-source";
import type { RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";
import { RoleDefaultsPanel } from "../RoleDefaultsPanel";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a" } }, status: "authenticated" }) }));

// The first two roles of the real builder output keep the editor small and fast; the full 34-role version is proven by the PostgreSQL file.
const draft = buildCatalogRoleDefaultDraft();
const snapshot: RoleDefaultSnapshot = {
  ...draft, templates: draft.templates.slice(0, 2),
  versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1, createdAt: "created-at-fixture",
  sourceKind: "CATALOG_STANDARD", sourceReference: "role-catalog", manifestHash: "b".repeat(64),
};
const countsLine = `${snapshot.templates.length} roles · ${snapshot.templates.length} enabled · ${snapshot.templates.reduce((count, role) => count + role.mappings.length, 0)} slide links`;
type Reply = { status: number; body: unknown };
// One scripted reply per request, in order: reads (GET) and the setup call (POST) are served from separate queues.
function serve(reads: Reply[], writes: Reply[]) {
  const calls: { method: string; url: string; body: string | undefined }[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body as string | undefined });
    const queue = method === "GET" ? reads : writes;
    const reply = queue.length > 1 ? queue.shift()! : queue[0];
    return Response.json(reply.body, { status: reply.status });
  });
  vi.stubGlobal("fetch", fetcher);
  return calls;
}
function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><RoleDefaultsPanel /></QueryClientProvider>);
}
const SETUP_URL = "/api/admin/role-defaults/initial-setup";
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe("SETUP-PANEL role defaults panel with first-time setup", () => {
  it("SETUP-PANEL with no version it shows the setup card and no editor", async () => {
    const calls = serve([{ status: 200, body: { data: null } }], [{ status: 201, body: { data: snapshot } }]);
    renderPanel();
    expect(await screen.findByRole("button", { name: "Set Up Defaults" })).toBeVisible();
    expect(screen.queryByText("Version 1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review changes" })).not.toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("SETUP-PANEL a successful setup swaps in the editor with Version 1 and its counts, without a reload", async () => {
    const user = userEvent.setup();
    const calls = serve(
      [{ status: 200, body: { data: null } }, { status: 200, body: { data: snapshot } }],
      [{ status: 201, body: { data: snapshot } }],
    );
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByText("Version 1")).toBeVisible();
    expect(screen.getByText(countsLine)).toBeVisible();
    expect(countsLine).toBe("2 roles · 2 enabled · 14 slide links");
    expect(screen.getByLabelText("Role name for president")).toHaveValue("President");
    expect(screen.queryByRole("button", { name: "Set Up Defaults" })).not.toBeInTheDocument();
    const posts = calls.filter((call) => call.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe(SETUP_URL);
    expect(posts[0].body).toBe(JSON.stringify({ source: "role-catalog" }));
  });

  it("SETUP-PANEL when another Super Admin set it up first, the 409 leads to the editor with their version", async () => {
    const user = userEvent.setup();
    serve(
      [{ status: 200, body: { data: null } }, { status: 200, body: { data: snapshot } }],
      [{ status: 409, body: { error: "Role defaults are already configured." } }],
    );
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByText("Version 1")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Set Up Defaults" })).not.toBeInTheDocument();
  });

  it("SETUP-PANEL a failed setup keeps the card and shows the server message", async () => {
    const user = userEvent.setup();
    serve(
      [{ status: 200, body: { data: null } }],
      [{ status: 500, body: { error: "Role defaults could not be set up. Try again." } }],
    );
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Role defaults could not be set up. Try again.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Create Version 1" })).toBeEnabled());
    expect(screen.queryByText("Version 1")).not.toBeInTheDocument();
  });

  it("SETUP-PANEL with a version already active it shows only the editor and never offers setup", async () => {
    const calls = serve([{ status: 200, body: { data: snapshot } }], [{ status: 201, body: { data: snapshot } }]);
    renderPanel();
    expect(await screen.findByText("Version 1")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Set Up Defaults" })).not.toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });
});

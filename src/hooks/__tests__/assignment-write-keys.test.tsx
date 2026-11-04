import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSaveDesignations } from "../useDesignations";
import { useCreateRole, useDeleteRole, useReorderRoles, useSeedMissingDefaultRoles, useUpdateRole, useUpdateSlideMappings } from "../useRoleDefinitions";
import { useRoleSlideLinks } from "../useRoleSlideLinks";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a", permissionRevision: "revision-a" } }, status: "authenticated" }) }));

// The mutation key is the contract with the Assignments page (export-controls.test.tsx uses the same literal).
const CHAPTER_A_WRITE = ["assignment-writes", "chapter-a"] as const;
const CHAPTER_B_WRITE = ["assignment-writes", "chapter-b"] as const;

// Every request waits at one gate. The returned function opens it, and every request is then answered with an empty list.
function holdRequests() {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => { open = resolve; });
  vi.stubGlobal("fetch", vi.fn(async () => { await gate; return new Response(JSON.stringify({ data: [] }), { status: 200 }); }));
  return () => act(async () => { open(); });
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

afterEach(() => vi.unstubAllGlobals());

// Each entry calls one REAL hook for chapter-a and returns a function that starts its write.
const writes: Array<[string, () => () => void]> = [
  ["saving assignments (useSaveDesignations)", () => { const write = useSaveDesignations("chapter-a"); return () => write.mutate({ chapterId: "chapter-a", assignments: [] }); }],
  ["creating a role (useCreateRole)", () => { const write = useCreateRole("chapter-a"); return () => write.mutate({ name: "Role", allowMultiple: false, frequency: "WEEKLY" }); }],
  ["changing a role (useUpdateRole)", () => { const write = useUpdateRole("chapter-a"); return () => write.mutate({ roleId: "role-1", name: "Renamed" }); }],
  ["deleting a role (useDeleteRole)", () => { const write = useDeleteRole("chapter-a"); return () => write.mutate("role-1"); }],
  ["reordering roles (useReorderRoles)", () => { const write = useReorderRoles("chapter-a"); return () => write.mutate(["role-1"]); }],
  ["changing the slide links of a role (useUpdateSlideMappings)", () => { const write = useUpdateSlideMappings("chapter-a"); return () => write.mutate({ roleId: "role-1", mappings: [] }); }],
  ["adding the missing default roles (useSeedMissingDefaultRoles)", () => { const write = useSeedMissingDefaultRoles("chapter-a"); return () => write.mutate(); }],
  ["applying slide links (useRoleSlideLinks apply)", () => { const links = useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a" }); return () => links.apply.mutate({ idempotencyKey: "key", previewToken: "token", operations: [], confirmedRoleIds: [] }); }],
  ["undoing slide links (useRoleSlideLinks undo)", () => { const links = useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a" }); return () => links.undo.mutate({ receiptId: "receipt", idempotencyKey: "key" }); }],
];

describe("D3-KEYS every assignment, role and slide-link write carries the chapter's key", () => {
  it.each(writes)("%s", async (_name, useStarter) => {
    const open = holdRequests();
    const { client, wrapper } = setup();
    const { result } = renderHook(useStarter, { wrapper });
    act(() => result.current());
    expect(client.isMutating({ mutationKey: CHAPTER_A_WRITE })).toBe(1);
    expect(client.isMutating({ mutationKey: CHAPTER_B_WRITE })).toBe(0);
    expect(client.isMutating({ mutationKey: ["seating", "chapter-a"] })).toBe(0);
    await open();
    await waitFor(() => expect(client.isMutating()).toBe(0));
  });

  it("scopes the key to the chapter the hook was given", async () => {
    const open = holdRequests();
    const { client, wrapper } = setup();
    const { result } = renderHook(() => { const write = useUpdateRole("chapter-b"); return () => write.mutate({ roleId: "role-1", name: "Renamed" }); }, { wrapper });
    act(() => result.current());
    expect(client.isMutating({ mutationKey: CHAPTER_B_WRITE })).toBe(1);
    expect(client.isMutating({ mutationKey: CHAPTER_A_WRITE })).toBe(0);
    await open();
    await waitFor(() => expect(client.isMutating()).toBe(0));
  });

  it("leaves the slide-link review (a preview that writes nothing) without the key", async () => {
    const open = holdRequests();
    const { client, wrapper } = setup();
    const { result } = renderHook(() => { const links = useRoleSlideLinks({ chapterId: "chapter-a", actorUserId: "actor-a" }); return () => links.review.mutate({ intent: "manual", roleIds: [] }); }, { wrapper });
    act(() => result.current());
    expect(client.isMutating()).toBe(1);
    expect(client.isMutating({ mutationKey: CHAPTER_A_WRITE })).toBe(0);
    await open();
    await waitFor(() => expect(client.isMutating()).toBe(0));
  });
});

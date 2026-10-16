import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FieldsUnderPhotoControl, RolePhotoFieldsLauncher } from "../FieldsUnderPhotoControl";
import { RoleDefinitionDialog } from "../RoleDefinitionDialog";
import type { RoleDefinition } from "@/hooks/useRoleDefinitions";
const mocks = vi.hoisted(() => ({ user: { id: "sr", chapterId: "chapter-a", role: "LT_MEMBER", designations: ["showrunner"], permissionRevision: "v1" }, fetch: vi.fn() }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: mocks.user }, status: "authenticated" }) }));
const role = { id: "role-a", name: "Team Guide", fieldsUnderPhoto: null };
function mount(element: React.ReactNode) { const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>); }
beforeEach(() => { vi.clearAllMocks(); mocks.user = { id: "sr", chapterId: "chapter-a", role: "LT_MEMBER", designations: ["showrunner"], permissionRevision: "v1" }; vi.stubGlobal("fetch", mocks.fetch); mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ data: { fieldsUnderPhoto: { company: true } } }), { status: 200 })); });

describe("five choices plus explicit legacy reset", () => {
  it("lists exactly six options, explains row 3 and the v1 master exception", () => {
    mount(<FieldsUnderPhotoControl chapterId="chapter-a" role={role} />);
    const select = screen.getByLabelText("Fields under photos");
    expect(Array.from(select.querySelectorAll("option")).map((o) => o.textContent)).toEqual(["Use today's behavior", "Name only", "Name + Role", "Name + Category", "Name + Company", "Name + Category + Company"]);
    expect(screen.getByText(/Company uses line 3/)).toBeInTheDocument();
    expect(screen.getByText(/v1 master layouts/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save photo fields" })).toBeDisabled();
  });
  it("Showrunner sends exactly one property and sees saved feedback", async () => {
    mount(<FieldsUnderPhotoControl chapterId="chapter-a" role={role} />);
    fireEvent.change(screen.getByLabelText("Fields under photos"), { target: { value: "company" } });
    fireEvent.click(screen.getByRole("button", { name: "Save photo fields" }));
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(1));
    expect(mocks.fetch.mock.calls[0][0]).toBe("/api/chapters/chapter-a/role-definitions/role-a");
    expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toEqual({ fieldsUnderPhoto: { company: true } });
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
  });
  it("a deliberate legacy reset sends JSON null", async () => {
    mount(<FieldsUnderPhotoControl chapterId="chapter-a" role={{ ...role, fieldsUnderPhoto: { role: true } }} />);
    fireEvent.change(screen.getByLabelText("Fields under photos"), { target: { value: "legacy" } });
    fireEvent.click(screen.getByRole("button", { name: "Save photo fields" }));
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toEqual({ fieldsUnderPhoto: null });
  });
  it("retains the choice and exposes an error on rejected save", async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ error: "Permission changed" }), { status: 403 }));
    mount(<FieldsUnderPhotoControl chapterId="chapter-a" role={role} />);
    fireEvent.change(screen.getByLabelText("Fields under photos"), { target: { value: "company" } });
    fireEvent.click(screen.getByRole("button", { name: "Save photo fields" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Permission changed");
    expect(screen.getByLabelText("Fields under photos")).toHaveValue("company");
  });
  it("member has no enabled caption write", () => {
    mocks.user.designations = [];
    mount(<FieldsUnderPhotoControl chapterId="chapter-a" role={role} />);
    expect(screen.getByLabelText("Fields under photos")).toBeDisabled();
  });
  it("the Slide Rules mount opens the existing-style role dialog for Showrunner", () => {
    mount(<RolePhotoFieldsLauncher chapterId="chapter-a" roles={[role]} />);
    fireEvent.click(screen.getByRole("button", { name: "Fields under photos" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Role for photo fields")).toHaveValue("role-a");
    expect(screen.getByRole("combobox", { name: "Fields under photos" })).toBeEnabled();
    expect(screen.queryByLabelText("Role Name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Role" })).not.toBeInTheDocument();
  });
  it("the existing role dialog retains the caption-only view for ordinary LT", () => {
    mocks.user.designations = [];
    mount(<RoleDefinitionDialog chapterId="chapter-a" role={role as unknown as RoleDefinition} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Team Guide");
    expect(screen.getByRole("combobox", { name: "Fields under photos" })).toBeDisabled();
    for (const label of ["Role Name", "Frequency", "Role display mode", "Members per slide"]) expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save Role" })).not.toBeInTheDocument();
  });
  it("chapter changes abort pending saves and do not expose stale success", async () => {
    let finish: (response: Response) => void = () => {};
    mocks.fetch.mockImplementation(() => new Promise<Response>((resolve) => { finish = resolve; }));
    const client = new QueryClient();
    const wrap = (chapter: string) => <QueryClientProvider client={client}><FieldsUnderPhotoControl chapterId={chapter} role={role} /></QueryClientProvider>;
    const view = render(wrap("chapter-a"));
    fireEvent.change(screen.getByLabelText("Fields under photos"), { target: { value: "company" } });
    fireEvent.click(screen.getByRole("button", { name: "Save photo fields" }));
    view.rerender(wrap("chapter-b"));
    finish(new Response(JSON.stringify({ data: { fieldsUnderPhoto: { company: true } } }), { status: 200 }));
    await waitFor(() => expect(mocks.fetch.mock.calls[0][1].signal.aborted).toBe(true));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

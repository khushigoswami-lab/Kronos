import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlideLinkPreview } from "../SlideLinkPreview";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
const png = () => new Response(new Blob(["synthetic-protocol-fixture"], { type: "image/png" }), { headers: { "Content-Type": "image/png" } });
const create = vi.fn().mockReturnValue("blob:owned-fixture"); const revoke = vi.fn();
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })); });
afterEach(() => vi.unstubAllGlobals());
describe("real B15 renderer consumer protocol", () => {
  it("posts the complete signed mapping selection with the owned slide ID and no layout document", async () => {
    const fetch = vi.fn().mockResolvedValue(png()); vi.stubGlobal("fetch", fetch);
    const proposedRoleMapping = { previewToken: "signed-proof", operations: [{ roleId: "role-a", expectedMappingRevision: 3, mode: "replace-confirmed" as const, mappings: [{ slideId: "custom_fixture", templateKey: "multi_person", displayOrder: 0, displayMode: "COMPANY_INFO" as const }] }], confirmedRoleIds: ["role-a"], roleId: "role-a", slideKey: "custom_fixture", templateKey: "multi_person" };
    render(<SlideLinkPreview chapterId="chapter-owned" slideKey="custom_fixture" slideId="owned-slide-id" label="Chosen template" proposedRoleMapping={proposedRoleMapping} />);
    await screen.findByRole("img", { name: "Reviewed role link preview of Chosen template" });
    expect(fetch).toHaveBeenCalledWith("/api/ppt/preview-slide/custom_fixture", expect.objectContaining({ method: "POST", body: JSON.stringify({ chapterId: "chapter-owned", slideId: "owned-slide-id", previewMode: "draft", proposedRoleMapping }) }));
  });
  it("requests the explicit chapter/page current renderer and labels the actual image as applied", async () => {
    const fetch = vi.fn().mockResolvedValue(png()); vi.stubGlobal("fetch", fetch); const { unmount } = render(<SlideLinkPreview chapterId="chapter-owned" slideKey="custom_fixture" label="President slide" page={2} />);
    expect(await screen.findByRole("img", { name: "Current applied preview of President slide" })).toHaveAttribute("src", "blob:owned-fixture"); expect(fetch).toHaveBeenCalledWith("/api/ppt/preview-slide/custom_fixture?chapterId=chapter-owned&page=2", expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) })); unmount(); expect(revoke).toHaveBeenCalledWith("blob:owned-fixture");
  });
  it("passes a supplied layout draft through exactly the B15 no-save document contract", async () => {
    const fetch = vi.fn().mockResolvedValue(png()); vi.stubGlobal("fetch", fetch); const document = { version: 1, canvas: { width: 13.33, height: 7.5 }, background: { type: "color", value: "#ffffff" }, elements: [] } as unknown as MasterLayoutDocument;
    render(<SlideLinkPreview chapterId="chapter-owned" slideKey="custom_fixture" label="Draft layout" draftDocument={document} />); await screen.findByRole("img", { name: "Draft layout preview of Draft layout" }); expect(fetch).toHaveBeenCalledWith("/api/ppt/preview-slide/custom_fixture", expect.objectContaining({ method: "POST", body: JSON.stringify({ chapterId: "chapter-owned", slideId: "custom_fixture", document, previewMode: "draft" }) }));
  });
  it.each([503, 403, 404])("shows honest renderer%s unavailable state without a fabricated thumbnail", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Renderer unavailable" }), { status, headers: { "Content-Type": "application/json" } }))); render(<SlideLinkPreview chapterId="chapter-owned" slideKey="custom_fixture" label="President slide" />); expect(await screen.findByRole("alert")).toHaveTextContent("Renderer unavailable"); expect(screen.queryByRole("img")).not.toBeInTheDocument(); expect(create).not.toHaveBeenCalled();
  });
  it("rejects a successful non-image response and a failed browser image decode", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("not an image", { headers: { "Content-Type": "text/plain" } })).mockResolvedValueOnce(png()); vi.stubGlobal("fetch", fetch);
    const { rerender } = render(<SlideLinkPreview chapterId="chapter-owned" slideKey="custom_fixture" label="President slide" />); expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable/i); expect(screen.queryByRole("img")).not.toBeInTheDocument();
    rerender(<SlideLinkPreview chapterId="chapter-owned" slideKey="custom_other" label="Other slide" />); const image = await screen.findByRole("img"); fireEvent.error(image); expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable/i); expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
  it("aborts a prior chapter and does not render its late private image", async () => {
    let signal: AbortSignal | undefined; let release: ((response: Response) => void) | undefined;
    const fetch = vi.fn().mockImplementationOnce((_url, options) => { signal = options.signal; return new Promise<Response>((resolve) => { release = resolve; }); }).mockResolvedValueOnce(png()); vi.stubGlobal("fetch", fetch);
    const { rerender } = render(<SlideLinkPreview chapterId="chapter-old" slideKey="custom_fixture" label="Old private slide" />); await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1)); rerender(<SlideLinkPreview chapterId="chapter-new" slideKey="custom_fixture" label="New owned slide" />); await screen.findByRole("img", { name: "Current applied preview of New owned slide" }); expect(signal?.aborted).toBe(true); release?.(png()); await new Promise((resolve) => setTimeout(resolve, 0)); expect(screen.queryByRole("img", { name: /Old private/ })).not.toBeInTheDocument(); expect(create).toHaveBeenCalledTimes(1);
  });
});

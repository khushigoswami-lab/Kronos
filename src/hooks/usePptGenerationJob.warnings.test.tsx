import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePptGenerationJob } from "./usePptGenerationJob";

const id = "11111111-1111-4111-8111-111111111111";
const warnings = [{ code: "ATTACHMENT_MISSING", slideKey: "linked", label: "Test Linked Deck", reason: "Its linked PowerPoint file is missing." }];
const omitted = { code: "SLIDE_OMITTED", slideKey: "broken", label: "Test Broken Slide", reason: "Its layout is missing." };
function job(status: string, currentWarnings: unknown[]) {
  return { jobId: id, chapterId: "fixture", status, phase: status.toLowerCase(),
    queuePosition: null, slidesCount: status === "READY" ? 2 : null,
    slideKeys: status === "READY" ? ["before", "after"] : [],
    filename: status === "READY" ? "fixture.zip" : null, artifactSize: status === "READY" ? 12 : null,
    etag: status === "READY" ? "etag" : null, createdAt: "2026-10-09T10:00:00Z", startedAt: null,
    completedAt: null, expiresAt: status === "READY" ? "2026-10-10T10:00:00Z" : null, error: null,
    warnings: currentWarnings, statusUrl: `/api/ppt/jobs/${id}?chapterId=fixture`,
    downloadUrl: `/api/ppt/jobs/${id}/download?chapterId=fixture` };
}
function response(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

it("keeps pre-render warnings through polling, adds runtime omissions, restores them on resume, and replaces them for a new job", async () => {
  localStorage.clear();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  let finish: (value: Response) => void = () => {};
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(response({ ...job("QUEUED", warnings), deduplicated: false }, 202))
    .mockResolvedValueOnce(response(job("RUNNING", warnings)))
    .mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
  const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0], random: () => 0.5 }));
  let submission: ReturnType<typeof result.current.submit>;
  await act(async () => {
    submission = result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "fixture-warnings", chapterId: "fixture" });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(result.current.progress.phase).toBe("rendering");
  expect(result.current.progress.warnings).toEqual(warnings);
  await act(async () => { finish(response(job("READY", [...warnings, omitted]))); await submission; });
  expect(result.current.progress.warnings).toEqual([...warnings, omitted]);
  fetchMock.mockResolvedValueOnce(response(job("READY", [...warnings, omitted])));
  await act(async () => { await result.current.resume("fixture-warnings"); });
  expect(result.current.progress.warnings).toEqual([...warnings, omitted]);
  fetchMock.mockResolvedValueOnce(response({ ...job("READY", []), deduplicated: false }, 202));
  await act(async () => { await result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "fixture-new", chapterId: "fixture" }); });
  expect(result.current.progress.warnings).toEqual([]);
});

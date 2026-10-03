import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteLayout, getLayout, patchLayout } from "../api-client";

afterEach(() => vi.unstubAllGlobals());

describe("master layout API client context", () => {
  it("sends the selected chapter on every item read and mutation", async () => {
    const fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ layout: {} }), { status: 200 })),
    );
    vi.stubGlobal("fetch", fetch);

    await getLayout("layout-a", "chapter-a");
    await patchLayout("layout-a", { name: "Renamed" }, "chapter-a");
    await deleteLayout("layout-a", "chapter-a");

    expect(fetch).toHaveBeenNthCalledWith(1, "/api/master-layout/layout-a?chapterId=chapter-a", expect.any(Object));
    expect(fetch).toHaveBeenNthCalledWith(2, "/api/master-layout/layout-a?chapterId=chapter-a", expect.any(Object));
    expect(fetch).toHaveBeenNthCalledWith(3, "/api/master-layout/layout-a?chapterId=chapter-a", expect.any(Object));
  });
});

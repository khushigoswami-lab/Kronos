import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LayoutFull, LayoutListEntry } from "../../lib/api-client";
import { createLayout, getLayout, listLayouts, patchLayout } from "../../lib/api-client";
import { useLayoutLibrary } from "../useLayoutLibrary";

vi.mock("../../lib/api-client", async () => {
  return {
    createLayout: vi.fn(),
    deleteLayout: vi.fn(),
    getLayout: vi.fn(),
    listLayouts: vi.fn(),
    patchLayout: vi.fn(),
  };
});

const document = {
  version: 1,
  size: { w: 13.333, h: 7.5, unit: "in" },
  background: { type: "color", value: "#ffffff" },
  elements: [],
  slots: [],
} satisfies LayoutFull["document"];

function makeLayout(
  id: string,
  name: string,
  layoutDocument: LayoutFull["document"] = document,
): LayoutFull {
  return {
    id,
    chapterId: "chapter-1",
    name,
    description: null,
    thumbnailUrl: null,
    schemaVersion: 1,
    isArchived: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    document: layoutDocument,
  };
}

function toEntry(layout: LayoutFull): LayoutListEntry {
  const { document: _document, ...entry } = layout;
  void _document;
  return entry;
}

describe("useLayoutLibrary duplicate naming", () => {
  beforeEach(() => {
    vi.mocked(createLayout).mockReset();
    vi.mocked(getLayout).mockReset();
    vi.mocked(listLayouts).mockReset();
    vi.mocked(patchLayout).mockReset();
  });

  it("uses the next duplicate name when the requested name already exists locally", async () => {
    const source = makeLayout("layout-1", "Weekly Presentation");
    const firstCopy = makeLayout("layout-2", "Weekly Presentation (Copy)");
    const secondCopy = makeLayout("layout-3", "Weekly Presentation (Copy 2)");

    vi.mocked(listLayouts).mockResolvedValue({
      layouts: [toEntry(source), toEntry(firstCopy)],
      needsBootstrap: false,
    });
    vi.mocked(getLayout).mockResolvedValue(source);
    vi.mocked(createLayout).mockResolvedValue(secondCopy);

    const { result } = renderHook(() => useLayoutLibrary("chapter-1", "user:chapter-1:rev-1"));

    await waitFor(() => expect(result.current.status.kind).toBe("ready"));
    await act(async () => {
      await result.current.duplicate("layout-1", "Weekly Presentation (Copy)");
    });

    expect(createLayout).toHaveBeenCalledWith(
      { name: "Weekly Presentation (Copy 2)", document },
      "chapter-1",
    );
  });

  it("retries once with the next duplicate name after a server-side 409", async () => {
    const source = makeLayout("layout-1", "Weekly Presentation");
    const retryCopy = makeLayout("layout-3", "Weekly Presentation (Copy 2)");

    vi.mocked(listLayouts).mockResolvedValue({
      layouts: [toEntry(source)],
      needsBootstrap: false,
    });
    vi.mocked(getLayout).mockResolvedValue(source);
    vi.mocked(createLayout)
      .mockRejectedValueOnce({
        status: 409,
        code: "DUPLICATE",
        message: "Layout name already exists",
      })
      .mockResolvedValueOnce(retryCopy);

    const { result } = renderHook(() => useLayoutLibrary("chapter-1", "user:chapter-1:rev-1"));

    await waitFor(() => expect(result.current.status.kind).toBe("ready"));
    await act(async () => {
      await result.current.duplicate("layout-1", "Weekly Presentation (Copy)");
    });

    expect(createLayout).toHaveBeenNthCalledWith(
      1,
      { name: "Weekly Presentation (Copy)", document },
      "chapter-1",
    );
    expect(createLayout).toHaveBeenNthCalledWith(
      2,
      { name: "Weekly Presentation (Copy 2)", document },
      "chapter-1",
    );
  });

  it("keeps persisted template metadata in the local list after a same-session create", async () => {
    const regeneratedDocument = { ...document, templateKey: "welcome" } as LayoutFull["document"];
    const created = makeLayout("layout-created", "Regenerated current deck", regeneratedDocument);
    vi.mocked(listLayouts).mockResolvedValue({ layouts: [], needsBootstrap: false });
    vi.mocked(createLayout).mockResolvedValue(created);

    const { result } = renderHook(() => useLayoutLibrary("chapter-1", "user:chapter-1:rev-1"));

    await waitFor(() => expect(result.current.status.kind).toBe("ready"));
    await act(async () => {
      await result.current.createNew({ name: created.name, document: regeneratedDocument });
    });

    expect(result.current.layouts).toEqual([
      expect.objectContaining({ id: created.id, templateKey: "welcome" }),
    ]);
  });

  it("keeps persisted template metadata in the local list after a same-session save", async () => {
    const regeneratedDocument = { ...document, templateKey: "welcome" } as LayoutFull["document"];
    const existing = makeLayout("layout-saved", "Regenerated current deck", regeneratedDocument);
    vi.mocked(listLayouts).mockResolvedValue({ layouts: [toEntry(existing)], needsBootstrap: false });
    vi.mocked(getLayout).mockResolvedValue(existing);
    vi.mocked(patchLayout).mockResolvedValue(existing);

    const { result } = renderHook(() => useLayoutLibrary("chapter-1", "user:chapter-1:rev-1"));

    await waitFor(() => expect(result.current.status.kind).toBe("ready"));
    await act(async () => {
      await result.current.ensureLoaded(existing.id);
      await result.current.saveDocument(existing.id, regeneratedDocument);
    });

    expect(result.current.layouts).toEqual([
      expect.objectContaining({ id: existing.id, templateKey: "welcome" }),
    ]);
  });
});

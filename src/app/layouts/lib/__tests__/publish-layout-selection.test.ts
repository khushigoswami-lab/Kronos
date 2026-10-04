import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishSavedLayoutSelection } from "../publish-layout-selection";
import { createManagedLayoutDocument } from "@/lib/ppt/managed-layout-catalog";

describe("publishSavedLayoutSelection", () => {
  const layout = { id: "layout-42", updatedAt: "2026-10-04T07:00:00.000Z" };
  type PublishInput = Parameters<typeof publishSavedLayoutSelection>[0];
  let applyDefault: ReturnType<typeof vi.fn<PublishInput["applyDefault"]>>;
  let applyTargets: ReturnType<typeof vi.fn<PublishInput["applyTargets"]>>;

  beforeEach(() => {
    applyDefault = vi.fn<PublishInput["applyDefault"]>().mockResolvedValue({ success: true });
    applyTargets = vi.fn<PublishInput["applyTargets"]>().mockResolvedValue({ success: true });
  });

  it("publishes ALL scope to chapter default exactly once without targets", async () => {
    const res = await publishSavedLayoutSelection({
      layout,
      selection: { scope: "ALL", selectedSlideKeys: [] },
      applyDefault,
      applyTargets,
    });
    expect(res).toBe("CHAPTER_DEFAULT");
    expect(applyDefault).toHaveBeenCalledTimes(1);
    expect(applyDefault).toHaveBeenCalledWith({
      masterLayoutId: layout.id,
      expectedUpdatedAt: layout.updatedAt,
      activateCustom: true,
    });
    expect(applyTargets).not.toHaveBeenCalled();
  });

  it("publishes CUSTOM scope to targets with exact scope, keys, and revision", async () => {
    const keys = ["intro", "summary"];
    const res = await publishSavedLayoutSelection({
      layout,
      selection: { scope: "CUSTOM", selectedSlideKeys: keys },
      applyDefault,
      applyTargets,
    });
    expect(res).toBe("TARGETS");
    expect(applyTargets).toHaveBeenCalledTimes(1);
    expect(applyTargets).toHaveBeenCalledWith({
      masterLayoutId: layout.id,
      expectedUpdatedAt: layout.updatedAt,
      scope: "CUSTOM",
      selectedSlideKeys: keys,
    });
    expect(applyDefault).not.toHaveBeenCalled();
  });

  it("routes a category master ALL choice to compatible targets and preserves the chapter default", async () => {
    const result=await publishSavedLayoutSelection({layout:{...layout,document:createManagedLayoutDocument("bni-video-centred")},selection:{scope:"ALL",selectedSlideKeys:[]},applyDefault,applyTargets});
    expect(result).toBe("TARGETS");
    expect(applyDefault).not.toHaveBeenCalled();
    expect(applyTargets).toHaveBeenCalledWith({masterLayoutId:layout.id,expectedUpdatedAt:layout.updatedAt,scope:"ALL",selectedSlideKeys:[]});
  });

  it("publishes MEMBER_SLIDES preset to targets without chapter default", async () => {
    const keys = ["member-1", "member-2"];
    const res = await publishSavedLayoutSelection({
      layout,
      selection: { scope: "MEMBER_SLIDES", selectedSlideKeys: keys },
      applyDefault,
      applyTargets,
    });
    expect(res).toBe("TARGETS");
    expect(applyTargets).toHaveBeenCalledTimes(1);
    expect(applyTargets).toHaveBeenCalledWith({
      masterLayoutId: layout.id,
      expectedUpdatedAt: layout.updatedAt,
      scope: "MEMBER_SLIDES",
      selectedSlideKeys: keys,
    });
    expect(applyDefault).not.toHaveBeenCalled();
  });

  it("publishes STATIC_SLIDES preset to targets without chapter default", async () => {
    const keys = ["title", "agenda"];
    const res = await publishSavedLayoutSelection({
      layout,
      selection: { scope: "STATIC_SLIDES", selectedSlideKeys: keys },
      applyDefault,
      applyTargets,
    });
    expect(res).toBe("TARGETS");
    expect(applyTargets).toHaveBeenCalledTimes(1);
    expect(applyTargets).toHaveBeenCalledWith({
      masterLayoutId: layout.id,
      expectedUpdatedAt: layout.updatedAt,
      scope: "STATIC_SLIDES",
      selectedSlideKeys: keys,
    });
    expect(applyDefault).not.toHaveBeenCalled();
  });

  it("publishes CUSTOM with empty keys to targets without chapter default", async () => {
    const res = await publishSavedLayoutSelection({
      layout,
      selection: { scope: "CUSTOM", selectedSlideKeys: [] },
      applyDefault,
      applyTargets,
    });
    expect(res).toBe("TARGETS");
    expect(applyTargets).toHaveBeenCalledTimes(1);
    expect(applyTargets).toHaveBeenCalledWith({
      masterLayoutId: layout.id,
      expectedUpdatedAt: layout.updatedAt,
      scope: "CUSTOM",
      selectedSlideKeys: [],
    });
    expect(applyDefault).not.toHaveBeenCalled();
  });

  it("rejects before either mutation when saved revision is missing or empty", async () => {
    await expect(
      publishSavedLayoutSelection({
        layout: { id: "layout-42", updatedAt: "" },
        selection: { scope: "ALL", selectedSlideKeys: [] },
        applyDefault,
        applyTargets,
      }),
    ).rejects.toThrow();

    await expect(
      publishSavedLayoutSelection({
        layout: { id: "layout-42" } as unknown as { id: string; updatedAt: string },
        selection: { scope: "CUSTOM", selectedSlideKeys: ["intro"] },
        applyDefault,
        applyTargets,
      }),
    ).rejects.toThrow();

    expect(applyDefault).not.toHaveBeenCalled();
    expect(applyTargets).not.toHaveBeenCalled();
  });

  it("propagates callback failure directly without fallback to global default", async () => {
    const failure = new Error("applyTargets failed");
    applyTargets.mockRejectedValueOnce(failure);

    await expect(
      publishSavedLayoutSelection({
        layout,
        selection: { scope: "CUSTOM", selectedSlideKeys: ["intro"] },
        applyDefault,
        applyTargets,
      }),
    ).rejects.toThrow(failure);

    expect(applyTargets).toHaveBeenCalledTimes(1);
    expect(applyDefault).not.toHaveBeenCalled();
  });
});

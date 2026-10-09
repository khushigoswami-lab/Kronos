import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ stat: vi.fn() }));
vi.mock("fs/promises", () => ({ stat: mocks.stat }));
import { collectSkipSafeAttachments } from "../attachments";

describe("skip-safe attachments", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.stat.mockRejectedValue(Object.assign(new Error("/private/missing.pptx"), { code: "ENOENT" }));
  });
  it("missing file disables its hyperlink slide and reports only public identifiers", async () => {
    const payload = { slides: { linked: { pptx_path: "/app/uploads/missing.pptx", pptx_rel_target: "./presentations/linked.pptx" } }, enabled: { linked: true, neighbor: true } };
    const result = await collectSkipSafeAttachments({ linked: "/app/uploads/missing.pptx" }, payload, { linked: "Test Linked Deck" });
    expect(payload.enabled).toEqual({ linked: false, neighbor: true });
    expect(payload.slides.linked).not.toHaveProperty("pptx_path");
    expect(payload.slides.linked).not.toHaveProperty("pptx_rel_target");
    expect(result).toEqual({ attachments: [], warnings: [{
      code: "ATTACHMENT_MISSING", slideKey: "linked", label: "Test Linked Deck", reason: "Its linked PowerPoint file is missing.",
    }] });
    expect(JSON.stringify(result)).not.toContain("/private/");
  });
  it("removes only the missing interleaved Power Slot card and preserves weekly neighbors", async () => {
    const first = { title: "Before" }, last = { title: "After" };
    const payload = { slides: { weekly: { _cards: [first, { __unit: "power_slot", pptx_rel_target: "./presentations/power-weekly-1.pptx" }, last] } }, enabled: { weekly: true } };
    const result = await collectSkipSafeAttachments({ "power-weekly-1": "/app/uploads/missing.pptx" }, payload, { weekly: "Test Weekly" });
    expect(payload.slides.weekly._cards).toEqual([first, last]);
    expect(payload.enabled.weekly).toBe(true);
    expect(result.warnings[0]).toMatchObject({ slideKey: "weekly", label: "Test Weekly (Power Slot)" });
  });
  it.each(["EACCES", "EPERM", "EIO"])("does not convert %s into a missing-asset success", async (code) => {
    mocks.stat.mockRejectedValue(Object.assign(new Error("forbidden private path"), { code }));
    await expect(collectSkipSafeAttachments({ linked: "/app/uploads/forbidden.pptx" }, {}, {})).rejects.toThrow();
  });
  it.each<Record<string, string>>([
    { "../escape": "/app/uploads/missing.pptx" },
    { linked: "/app/uploads/missing.txt" },
  ])("retains attachment key and extension validation", async (external) => {
    await expect(collectSkipSafeAttachments(external, {}, {})).rejects.toThrow();
    expect(mocks.stat).not.toHaveBeenCalled();
  });
  it("rejects directories rather than labelling them as missing files", async () => {
    mocks.stat.mockResolvedValue({ isFile: () => false });
    await expect(collectSkipSafeAttachments({ linked: "/app/uploads/directory.pptx" }, {}, {})).rejects.toThrow();
  });
  it("does not put private paths or tracebacks from labels into the public warning", async () => {
    const result = await collectSkipSafeAttachments({ linked: "/app/uploads/missing.pptx" }, {}, { linked: "Traceback /var/private/photo.jpg" });
    expect(result.warnings[0].label).toBe("linked");
  });
});

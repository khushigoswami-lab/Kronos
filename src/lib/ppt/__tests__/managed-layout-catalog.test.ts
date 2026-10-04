import { describe, expect, it } from "vitest";
import { MANAGED_LAYOUT_CATALOG, MANAGED_LAYOUT_CATEGORIES, createManagedLayoutDocument, managedLayoutsForTemplate } from "../managed-layout-catalog";
import { masterLayoutDocumentSchema, SLIDE_W_INCHES, SLIDE_H_INCHES } from "../master-layout";
import { TEMPLATE_FIELDS } from "../template-fields";
import { isLayoutCompatible } from "../template-slots";
import { collectDocumentAssetIds } from "../collect-document-asset-ids";
import { resolveManagedLayoutGeometry } from "../managed-layout-geometry";

describe("reusable managed master catalog", () => {
  it("offers every purpose with valid typed, independent documents and no chapter-private assets", () => {
    expect(new Set(MANAGED_LAYOUT_CATALOG.map(entry => entry.category))).toEqual(new Set(MANAGED_LAYOUT_CATEGORIES.map(category => category.id)));
    expect(new Set(MANAGED_LAYOUT_CATALOG.map(entry => entry.id)).size).toBe(MANAGED_LAYOUT_CATALOG.length);
    for (const entry of MANAGED_LAYOUT_CATALOG) {
      const document = createManagedLayoutDocument(entry.id);
      expect(masterLayoutDocumentSchema.safeParse(document).success, entry.id).toBe(true);
      expect(isLayoutCompatible(document, entry.templateKey), entry.id).toBe(true);
      expect(document.slots.every(slot => TEMPLATE_FIELDS[entry.templateKey].some(field => field.name === slot.name)), entry.id).toBe(true);
      expect([...collectDocumentAssetIds(document)], entry.id).toEqual([]);
      expect(createManagedLayoutDocument(entry.id)).not.toBe(document);
      expect(() => resolveManagedLayoutGeometry(document, {headerEnabled:true,headerHeightIn:1,footerEnabled:true,footerHeightIn:0.8})).not.toThrow();
    }
  });

  it("offers the four agreed video choices with actual media fields and isolated compatibility", () => {
    const entries = managedLayoutsForTemplate("video");
    expect(entries.map(entry => entry.variant)).toEqual(["centred", "full-slide", "branded-large", "split"]);
    expect(entries.every(entry => entry.category === "video")).toBe(true);
    const full = createManagedLayoutDocument(entries[1].id);
    expect(full.meta?.managedLayout?.chromeMode).toBe("none");
    expect(full.slots).toHaveLength(1);
    expect(full.slots[0]).toMatchObject({name:"video_path",mediaType:"video",mediaFit:"cover",bbox:{x:0,y:0,w:SLIDE_W_INCHES,h:SLIDE_H_INCHES}});
    const split = createManagedLayoutDocument(entries[3].id);
    const video = split.slots.find(slot => slot.name === "video_path")!;
    const text = split.slots.find(slot => slot.name === "subtitle")!;
    expect(video.bbox.x + video.bbox.w).toBeLessThan(text.bbox.x);
    expect(managedLayoutsForTemplate("champions_auto").every(entry => entry.templateKey === "champions_auto")).toBe(true);
  });

  it("rejects an unknown choice without falling back to a misleading static layout", () => {
    expect(() => createManagedLayoutDocument("unregistered-choice")).toThrow(/unknown/i);
  });
});

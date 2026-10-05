import { describe, expect, it } from "vitest";
import { createManagedLayoutDocument } from "../managed-layout-catalog";
import { masterLayoutDocumentSchema } from "../master-layout";

describe("reference member masters", () => {
  it.each(["bni-weekly-presentation-standard", "bni-referrals-testimonials-standard"])("inherits chapter branding for the new %s default", id => {
    const document=createManagedLayoutDocument(id);
    expect(document.background).toEqual({type:"theme"});
    expect(masterLayoutDocumentSchema.safeParse(document).success).toBe(true);
  });
  it.each(["standard", "assignment-grid", "recognition-grid", "recognition-company-grid", "name-only-roster"])("supports a maximum of eight independently of %s caption choice", variant => {
    const document = createManagedLayoutDocument(`bni-multi-person-${variant}`);
    const cards = document.slots.find(slot => slot.kind === "member_card_grid");
    expect(cards).toMatchObject({capacity:8,framePolicy:{capacity:8,referenceLayout:true}});
    expect(masterLayoutDocumentSchema.safeParse(document).success).toBe(true);
    expect(document.background).toEqual({type:"theme"});
  });
  it.each(["assignment-hero","profile-hero"])("keeps %s as one large paired portrait", variant => {
    const document=createManagedLayoutDocument(`bni-multi-person-${variant}`);
    expect(document.slots.find(slot=>slot.kind === "member_card_grid")).toMatchObject({capacity:1,framePolicy:{referenceLayout:true}});
  });
});

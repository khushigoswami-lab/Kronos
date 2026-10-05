import { describe, expect, it } from "vitest";
import { resolveReferenceMemberCardPageGeometry, MEMBER_CARD_SAFE_CONTENT_BOUNDS, resolveMemberCardFramePolicy } from "../member-card-layouts";
import { masterLayoutDocumentSchema } from "../master-layout";
import { createManagedLayoutDocument } from "../managed-layout-catalog";

const arrangements = [[1], [2], [3], [4], [3, 2], [3, 3], [4, 3], [4, 4]];
const overlaps = (a: {x:number;y:number;w:number;h:number}, b: {x:number;y:number;w:number;h:number}) =>
  a.x < b.x + b.w - 0.00001 && b.x < a.x + a.w - 0.00001 && a.y < b.y + b.h - 0.00001 && b.y < a.y + a.h - 0.00001;

describe("actual-reference member portrait and caption arrangements", () => {
  for (const fields of [[], ["assignment"], ["company"], ["category", "company"]] as const) {
    it.each(arrangements.map((rows, index) => [index + 1, rows] as const))(`pairs full captions for count %i with ${fields.join("/") || "name only"}`, (count, rows) => {
      const page = resolveReferenceMemberCardPageGeometry(count, fields);
      expect(page.rows).toEqual(rows);
      expect(page.cards.map(card => card.index)).toEqual(Array.from({length:count}, (_,i) => i));
      const safe = MEMBER_CARD_SAFE_CONTENT_BOUNDS;
      for (const card of page.cards) {
        const frames = [card.portrait.bbox, ...card.text.map(text => text.bbox)];
        expect(card.text.map(text => text.field)).toEqual(["name", ...fields]);
        for (const frame of frames) {
          expect(frame.x).toBeGreaterThanOrEqual(safe.x - 0.00001);
          expect(frame.y).toBeGreaterThanOrEqual(safe.y - 0.00001);
          expect(frame.x + frame.w).toBeLessThanOrEqual(safe.x + safe.w + 0.00001);
          expect(frame.y + frame.h).toBeLessThanOrEqual(safe.y + safe.h + 0.00001);
        }
        for (let i=0;i<frames.length;i++) for(let j=i+1;j<frames.length;j++) expect(overlaps(frames[i],frames[j])).toBe(false);
        if(count === 1) expect(card.text[0].bbox.x).toBeGreaterThan(card.portrait.bbox.x + card.portrait.bbox.w);
        else expect(card.text[0].bbox.y).toBeGreaterThan(card.portrait.bbox.y + card.portrait.bbox.h);
      }
      for(let i=0;i<page.cards.length;i++) for(let j=i+1;j<page.cards.length;j++) expect(overlaps(page.cards[i].bbox,page.cards[j].bbox)).toBe(false);
      if(rows.length === 2 && rows[1] < rows[0]) {
        const lastRow = page.cards.slice(rows[0]);
        expect((lastRow[0].bbox.x + lastRow.at(-1)!.bbox.x + lastRow.at(-1)!.bbox.w) / 2).toBeCloseTo(safe.x + safe.w / 2, 4);
      }
    });
  }

  it("gives two members larger portraits than four and four larger than eight", () => {
    const two = resolveReferenceMemberCardPageGeometry(2, ["assignment"]).cards[0].portrait.bbox;
    const four = resolveReferenceMemberCardPageGeometry(4, ["assignment"]).cards[0].portrait.bbox;
    const eight = resolveReferenceMemberCardPageGeometry(8, ["assignment"]).cards[0].portrait.bbox;
    expect(two.h).toBeGreaterThan(four.h);
    expect(four.h).toBeGreaterThan(eight.h);
  });

  it("resolves inside the actual edited safe body instead of using fixed four-member coordinates", () => {
    const edited = {x:0.8,y:1.7,w:11.4,h:4.35};
    const page = resolveReferenceMemberCardPageGeometry(6, ["assignment"], edited);
    for(const card of page.cards) {
      expect(card.bbox.y).toBeGreaterThanOrEqual(edited.y);
      expect(card.bbox.y + card.bbox.h).toBeLessThanOrEqual(edited.y + edited.h + 0.00001);
    }
  });

  it("accepts an opt-in eight-member role master without forced company", () => {
    const document = createManagedLayoutDocument("bni-multi-person-assignment-grid");
    const policy = resolveMemberCardFramePolicy("assignment");
    document.slots = [{
      id:"paired-members",name:"member_cards",kind:"member_card_grid",bbox:{...MEMBER_CARD_SAFE_CONTENT_BOUNDS},
      detailMode:"assignment",capacity:8,photoShape:"pill",
      framePolicy:{...policy,name:{...policy.name,field:"name"},capacity:8,referenceLayout:true,secondaryDetail:undefined},
    }];
    const parsed = masterLayoutDocumentSchema.safeParse(document);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    const slot = document.slots[0];
    if(slot.kind !== "member_card_grid") throw new Error("Expected paired member grid");
    delete slot.framePolicy.referenceLayout;
    expect(masterLayoutDocumentSchema.safeParse(document).success).toBe(false);
  });

  it("keeps a one-member page with two details inside a shortened body", () => {
    const body = { x: .8, y: 1.7, w: 11.4, h: 2.28 };
    const card = resolveReferenceMemberCardPageGeometry(1, ["category", "company"], body).cards[0];
    for (const frame of [card.portrait.bbox, ...card.text.map(text => text.bbox)]) {
      expect(frame.y).toBeGreaterThanOrEqual(body.y);
      expect(frame.y + frame.h).toBeLessThanOrEqual(body.y + body.h + .00001);
    }
  });
});

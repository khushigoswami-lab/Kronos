import { describe, expect, it } from "vitest";
import {
  MEMBER_CARD_SAFE_CONTENT_BOUNDS,
  NORMAL_CHROME_CONTENT_AREA_NORMALIZED,
  REFERENCE_DECK_SIZE,
  memberCardCapacity,
  paginateMemberCardCount,
  resolveMemberCardFramePolicy,
  resolveMemberCardPageGeometry,
  resolveSingleMemberPresentationGeometry,
} from "../member-card-layouts";

describe("member-card geometry", () => {
  it("derives the audited normal-chrome safe area from normalized 16:9 coordinates", () => {
    expect(REFERENCE_DECK_SIZE).toEqual({ w: 13.333, h: 7.5 });
    expect(NORMAL_CHROME_CONTENT_AREA_NORMALIZED).toEqual({ x: 0.05, y: 0.18, w: 0.9, h: 0.66 });
    expect(MEMBER_CARD_SAFE_CONTENT_BOUNDS).toEqual({ x: 0.66665, y: 1.35, w: 11.9997, h: 4.95 });
    expect(Number((MEMBER_CARD_SAFE_CONTENT_BOUNDS.x + MEMBER_CARD_SAFE_CONTENT_BOUNDS.w).toFixed(5))).toBe(12.66635);
  });

  it("splits assignment cards after four", () => {
    expect(paginateMemberCardCount("assignment", 5)).toEqual([4, 1]);
  });

  it("keeps company and category details as first-class six-card modes", () => {
    expect(memberCardCapacity("company")).toBe(6);
    expect(memberCardCapacity("category")).toBe(6);
    expect(paginateMemberCardCount("company", 7)).toEqual([6, 1]);
    expect(paginateMemberCardCount("category", 7)).toEqual([6, 1]);
  });

  it("splits name-only cards after eight", () => {
    expect(paginateMemberCardCount("name_only", 9)).toEqual([8, 1]);
  });

  it("keeps every assignment card and each owned frame inside the safe area", () => {
    const page = resolveMemberCardPageGeometry("assignment", 4);

    expect(page.capacity).toBe(4);
    expect(page.rows).toEqual([2, 2]);
    expect(page.cards).toHaveLength(4);
    expect(page.cards.map((card) => card.bbox)).toEqual([
      { x: 0.75, y: 1.4, w: 5.6915, h: 2.26 },
      { x: 6.8915, y: 1.4, w: 5.6915, h: 2.26 },
      { x: 0.75, y: 3.96, w: 5.6915, h: 2.26 },
      { x: 6.8915, y: 3.96, w: 5.6915, h: 2.26 },
    ]);
    expect(page.cards.every((card) => (
      card.insideSafeBounds &&
      card.portrait.insideCard &&
      card.name.insideCard &&
      card.primaryDetail?.insideCard &&
      card.secondaryDetail?.insideCard
    ))).toBe(true);
    expect(page.cards[0]).toMatchObject({
      name: { field: "name", fit: { maxLines: 2, overflow: "shrink_then_clamp" } },
      primaryDetail: { field: "assignment", fit: { maxLines: 2 } },
      secondaryDetail: { field: "company", fit: { maxLines: 2 } },
    });
  });

  it("centres the incomplete second company row while retaining each card boundary", () => {
    const page = resolveMemberCardPageGeometry("company", 5);

    expect(page.rows).toEqual([3, 2]);
    expect(page.cards.map((card) => card.bbox)).toEqual([
      { x: 0.66665, y: 1.4, w: 3.7999, h: 2.26 },
      { x: 4.76655, y: 1.4, w: 3.7999, h: 2.26 },
      { x: 8.86645, y: 1.4, w: 3.7999, h: 2.26 },
      { x: 2.7166, y: 3.96, w: 3.7999, h: 2.26 },
      { x: 6.8165, y: 3.96, w: 3.7999, h: 2.26 },
    ]);
    expect(page.cards.every((card) => card.insideSafeBounds && card.portrait.insideCard && card.name.insideCard && card.primaryDetail?.insideCard)).toBe(true);
    expect(page.cards[0].primaryDetail).toMatchObject({ field: "company", fit: { maxLines: 2 } });
    expect(page.cards[0].secondaryDetail).toBeUndefined();
  });

  it.each([
    ["assignment", 4],
    ["company", 6],
    ["category", 6],
    ["name_only", 8],
  ] as const)("keeps every %s card on the exact normal-chrome safe boundary", (detailMode, count) => {
    const page = resolveMemberCardPageGeometry(detailMode, count);
    const safeRight = page.safeBounds.x + page.safeBounds.w;
    const safeBottom = page.safeBounds.y + page.safeBounds.h;

    for (const card of page.cards) {
      expect(card.bbox.x).toBeGreaterThanOrEqual(page.safeBounds.x);
      expect(card.bbox.y).toBeGreaterThanOrEqual(page.safeBounds.y);
      expect(card.bbox.x + card.bbox.w).toBeLessThanOrEqual(safeRight);
      expect(card.bbox.y + card.bbox.h).toBeLessThanOrEqual(safeBottom);
      for (const frame of [card.portrait, card.name, card.primaryDetail, card.secondaryDetail]) {
        if (frame) expect(frame.insideCard).toBe(true);
      }
    }
  });

  it("exports a serializable per-card policy with relative frames and text-fit constraints", () => {
    const policy = resolveMemberCardFramePolicy("assignment");
    const serialized = JSON.parse(JSON.stringify(policy));

    expect(serialized).toEqual(policy);
    expect(policy).toMatchObject({
      version: "member_card_grid.v1",
      coordinateSpace: "card_fraction",
      detailMode: "assignment",
      capacity: 4,
      portrait: { crop: "cover" },
      name: { field: "name", fit: { maxLines: 2, overflow: "shrink_then_clamp" } },
      primaryDetail: { field: "assignment", fit: { maxLines: 2 } },
      secondaryDetail: { field: "company", fit: { maxLines: 2 } },
    });
    for (const frame of [policy.portrait, policy.name, policy.primaryDetail, policy.secondaryDetail]) {
      if (!frame) continue;
      expect(frame.frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.frame.y).toBeGreaterThanOrEqual(0);
      expect(frame.frame.x + frame.frame.w).toBeLessThanOrEqual(1);
      expect(frame.frame.y + frame.frame.h).toBeLessThanOrEqual(1);
    }
  });

  it("retains exact weekly reference placement and exposes the no-photo fallback", () => {
    const weekly = resolveSingleMemberPresentationGeometry("weekly", "no_photo");

    expect(weekly.portrait).toEqual({ kind: "fallback", bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 } });
    expect(weekly.name).toEqual({ x: 4.7, y: 1.55, w: 8.3, h: 0.95 });
    expect(weekly.category).toEqual({ x: 4.7, y: 2.6, w: 8.3, h: 1.1 });
    expect(weekly.company).toEqual({ x: 4.7, y: 3.75, w: 8.3, h: 1.3 });
    expect(weekly.nextPresenter).toEqual({ x: 4.7, y: 5.1, w: 8.3, h: 0.85 });
    expect(weekly.timer).toEqual({ x: 10.2, y: 6.2, w: 1.3, h: 1.3, seconds: 30 });
    expect(weekly.media).toEqual({
      kind: "countdown",
      bbox: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
      poster: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
      seconds: 30,
    });
  });

  it("retains referral score tiles and removes only next-presenter content for the final member", () => {
    const referral = resolveSingleMemberPresentationGeometry("referral", "final_member");

    expect(referral.portrait).toEqual({ kind: "photo", bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 } });
    expect(referral.name).toEqual({ x: 5, y: 1.55, w: 4, h: 0.95 });
    expect(referral.nextPresenter).toBeUndefined();
    expect(referral.metrics).toEqual([
      { key: "referrals", bbox: { x: 9.3, y: 1.5, w: 3, h: 1.15 } },
      { key: "one_to_ones", bbox: { x: 9.3, y: 2.8, w: 3, h: 1.15 } },
      { key: "ceus", bbox: { x: 9.3, y: 4.1, w: 3, h: 1.15 } },
    ]);
    expect(referral.timer).toEqual({ x: 10.2, y: 6.2, w: 1.3, h: 1.3, seconds: 15 });
    expect(referral.media).toEqual({
      kind: "countdown",
      bbox: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
      poster: { x: 10.2, y: 6.2, w: 1.3, h: 1.3 },
      seconds: 15,
    });
  });

  it("keeps the Fastest Finger First final member identity card while omitting next presenter", () => {
    const fastestFingerFirst = resolveSingleMemberPresentationGeometry("fastest_finger_first", "final_member_no_photo");

    expect(fastestFingerFirst.portrait).toEqual({ kind: "fallback", bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 } });
    expect(fastestFingerFirst.name).toEqual({ x: 5, y: 1.55, w: 4, h: 0.95 });
    expect(fastestFingerFirst.nextPresenter).toBeUndefined();
    expect(fastestFingerFirst.timer).toBeUndefined();
    expect(fastestFingerFirst.media).toBeUndefined();
  });

  it.each(["standard", "no_photo"] as const)("uses the dispatched Fastest Finger First next-presenter frame for %s", (variant) => {
    const fastestFingerFirst = resolveSingleMemberPresentationGeometry("fastest_finger_first", variant);

    expect(fastestFingerFirst.nextPresenter).toEqual({ x: 5, y: 4.7, w: 4, h: 0.7 });
  });

  it.each([
    ["weekly", "standard", "photo", true, 30],
    ["weekly", "no_photo", "fallback", true, 30],
    ["weekly", "final_member", "photo", false, 30],
    ["weekly", "final_member_no_photo", "fallback", false, 30],
    ["referral", "standard", "photo", true, 15],
    ["referral", "no_photo", "fallback", true, 15],
    ["referral", "final_member", "photo", false, 15],
    ["referral", "final_member_no_photo", "fallback", false, 15],
    ["fastest_finger_first", "standard", "photo", true, undefined],
    ["fastest_finger_first", "no_photo", "fallback", true, undefined],
    ["fastest_finger_first", "final_member", "photo", false, undefined],
    ["fastest_finger_first", "final_member_no_photo", "fallback", false, undefined],
  ] as const)("keeps %s %s reference variant semantics exact", (family, variant, portraitKind, expectsNext, timerSeconds) => {
    const geometry = resolveSingleMemberPresentationGeometry(family, variant);

    expect(geometry.title).toEqual({ x: 3, y: 0.27, w: 7, h: 0.94 });
    expect(geometry.portrait).toEqual({ kind: portraitKind, bbox: { x: 0.55, y: 1.5, w: 3.8, h: 4.5 } });
    expect(geometry.name).toEqual(family === "weekly"
      ? { x: 4.7, y: 1.55, w: 8.3, h: 0.95 }
      : { x: 5, y: 1.55, w: 4, h: 0.95 });
    expect(geometry.nextPresenter !== undefined).toBe(expectsNext);
    expect(geometry.timer?.seconds).toBe(timerSeconds);
    expect(geometry.media?.seconds).toBe(timerSeconds);
    expect(geometry.metrics?.map((metric) => metric.key) ?? []).toEqual(family === "referral"
      ? ["referrals", "one_to_ones", "ceus"]
      : []);
  });
});

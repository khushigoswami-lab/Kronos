import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { EditorRightRail } from "../EditorRightRail";
import type { LayoutDocumentState } from "../../hooks/useLayoutDocument";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import type { MemberCardDetailMode } from "@/lib/ppt/master-layout";
import { resolveMemberCardFramePolicy } from "@/lib/ppt/member-card-layouts";

function cardFramePolicy(detailMode: MemberCardDetailMode, capacity: number) {
  const geometryPolicy = resolveMemberCardFramePolicy(detailMode);
  return {
    ...geometryPolicy,
    capacity,
    name: { ...geometryPolicy.name, field: "name" as const },
  };
}

function memberCardDocument(
  detailMode: MemberCardDetailMode,
  capacity: number,
  selectionId: string | null = "member-cards",
  framePolicy = cardFramePolicy(detailMode, capacity),
): LayoutDocumentState {
  const doc = defaultLayoutDocument("multi_person");
  doc.slots = [{
    id: "member-cards",
    name: "member_cards",
    kind: "member_card_grid",
    bbox: { x: 0.7, y: 1.2, w: 12, h: 5.4 },
    photoShape: "rounded_rect",
    detailMode,
    capacity,
    framePolicy,
  }];

  return {
    doc,
    selectionId,
    updateSlot: vi.fn(),
  } as unknown as LayoutDocumentState;
}

function renderRail(document: LayoutDocumentState) {
  return render(
    <EditorRightRail
      document={document}
      previewCount={8}
      onPreviewCountChange={vi.fn()}
      chapterId="chapter-1"
      chapterTheme={null}
      themeSaveStatus="idle"
      onThemeUpdate={vi.fn()}
      onThemeSave={vi.fn()}
      showThemeTab={false}
      activeTool="select"
      onInsertImage={vi.fn()}
    />,
  );
}

describe("EditorRightRail member-card grid guidance", () => {
  it("shows the eight-member limit and assignment caption guidance for a reference master", () => {
    const policy = { ...cardFramePolicy("assignment", 8), referenceLayout: true as const };
    renderRail(memberCardDocument("assignment", 8, "member-cards", policy));
    expect(screen.getByText("8 cards per slide. Safe maximum for this purpose: 8.")).toBeInTheDocument();
    expect(screen.getByText("Portrait and name. Assignment settings select the subtitle.")).toBeInTheDocument();
  });
  it("describes the selected purpose, bound fields, and safe card capacity without exposing raw binding controls", () => {
    renderRail(memberCardDocument("assignment", 4));

    expect(screen.getByText("Member cards")).toBeInTheDocument();
    expect(screen.getByText("Member identity cards")).toBeInTheDocument();
    expect(screen.getByText("Portrait, name, category, and company.")).toBeInTheDocument();
    expect(screen.getByText("4 cards per slide. Safe maximum for this purpose: 4.")).toBeInTheDocument();
    expect(screen.getByText(/choose a different purpose-led master layout/i)).toBeInTheDocument();
    expect(screen.queryByText("Advanced (data binding)")).not.toBeInTheDocument();
  });

  it("keeps the one-card Assignment hero's assignment and company guidance", () => {
    const identityPolicy = cardFramePolicy("assignment", 1);
    const { contentProfile: _memberIdentity, ...assignmentHeroPolicy } = identityPolicy;
    assignmentHeroPolicy.primaryDetail = { ...assignmentHeroPolicy.primaryDetail!, field: "assignment" };

    renderRail(memberCardDocument("assignment", 1, "member-cards", assignmentHeroPolicy));

    expect(screen.getByText("Assignment cards")).toBeInTheDocument();
    expect(screen.getByText("Portrait, name, assignment, and company.")).toBeInTheDocument();
  });

  it("shows a card layout's configured capacity as well as the category safety limit", () => {
    renderRail(memberCardDocument("category", 3));

    expect(screen.getByText("Recognition cards")).toBeInTheDocument();
    expect(screen.getByText("Portrait, name, and category.")).toBeInTheDocument();
    expect(screen.getByText("3 cards per slide. Safe maximum for this purpose: 6.")).toBeInTheDocument();
  });

  it("guides an unselected multi-person layout toward a purpose-led master instead of offering a raw member-card field", () => {
    renderRail(memberCardDocument("company", 6, null));

    expect(screen.getByText(/need a member-card layout/i)).toBeInTheDocument();
    expect(screen.getByText(/assignment, recognition, or member directory/i)).toBeInTheDocument();
    expect(screen.queryByText("+ Member cards")).not.toBeInTheDocument();
  });
});

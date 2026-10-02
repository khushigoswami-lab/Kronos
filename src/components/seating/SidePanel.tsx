"use client";

import { LayoutConfig } from "@/components/seating/LayoutConfig";
import { AtAGlance } from "@/components/seating/AtAGlance";
import { AvoidancePairsSection } from "@/components/seating/AvoidancePairsSection";
import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";

type ActiveMember = { id: string; firstName: string; lastName: string };
type SidePanelProps = {
  layout: SeatingLayout;
  assignments: ResolvedAssignment[];
  isDraft: boolean;
  onLayoutChange: (layout: SeatingLayout) => void;
  activeMembers?: ActiveMember[];
  showrunnerMemberIds?: (string | null)[];
  onShowrunnerChange?: (idx: number, memberId: string | null) => void;
  chapterId: string;
};

export function SidePanel({ layout, assignments, isDraft, onLayoutChange, activeMembers, showrunnerMemberIds = [], onShowrunnerChange, chapterId }: SidePanelProps) {
  return (
    <aside className="flex flex-col gap-4 overflow-y-auto" style={{ width: "100%", background: "var(--surface)", padding: "16px 18px" }} aria-label="Seating controls">
      <fieldset disabled={!isDraft} className="flex flex-col gap-4" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <LayoutConfig layout={layout} onChange={onLayoutChange} activeMembers={activeMembers} showrunnerMemberIds={showrunnerMemberIds} onShowrunnerChange={onShowrunnerChange} />
        <AvoidancePairsSection chapterId={chapterId} activeMembers={activeMembers ?? []} />
      </fieldset>
      <AtAGlance assignments={assignments} layout={layout} />
    </aside>
  );
}

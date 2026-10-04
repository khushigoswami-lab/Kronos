import type { SlideTargetSelection } from "../components/SlideTargetDropdown";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

type SavedLayout = { id: string; updatedAt: string; document?: MasterLayoutDocument };
type DefaultInput = { masterLayoutId: string; expectedUpdatedAt: string; activateCustom: true };
type TargetsInput = { masterLayoutId: string; expectedUpdatedAt: string; scope: SlideTargetSelection["scope"]; selectedSlideKeys: string[] };

/** Publish the exact completed save to the explicitly selected scope. */
export async function publishSavedLayoutSelection(input: {
  layout: SavedLayout;
  selection: SlideTargetSelection;
  applyDefault: (request: DefaultInput) => Promise<unknown>;
  applyTargets: (request: TargetsInput) => Promise<unknown>;
}): Promise<"CHAPTER_DEFAULT" | "TARGETS"> {
  if (!input.layout.id || !input.layout.updatedAt || Number.isNaN(Date.parse(input.layout.updatedAt))) {
    throw new Error("Save the layout before applying it");
  }
  if (input.selection.scope === "ALL" && !input.layout.document?.meta?.managedLayout) {
    await input.applyDefault({ masterLayoutId: input.layout.id, expectedUpdatedAt: input.layout.updatedAt, activateCustom: true });
    return "CHAPTER_DEFAULT";
  }
  await input.applyTargets({
    masterLayoutId: input.layout.id,
    expectedUpdatedAt: input.layout.updatedAt,
    scope: input.selection.scope,
    selectedSlideKeys: [...input.selection.selectedSlideKeys],
  });
  return "TARGETS";
}

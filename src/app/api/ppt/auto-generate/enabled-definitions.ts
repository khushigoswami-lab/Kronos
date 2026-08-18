import { applyDiamondClubPayloadVisibility } from "@/lib/ppt/diamond-club-visibility";

/**
 * Applies the final-payload visibility guard used by auto-generate's catalog
 * map. `finalSlideData` must come from the completed `slides` payload, after
 * generated data and manual overrides have both been applied.
 */
export function applyAutoGeneratePayloadVisibility(
  slideKey: string,
  isEnabled: boolean,
  finalSlideData: unknown,
): boolean {
  return applyDiamondClubPayloadVisibility(slideKey, isEnabled, finalSlideData);
}

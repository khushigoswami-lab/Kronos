/**
 * Build the `enabled` dict that ppt-service expects, from the full
 * SlideDefinition catalog plus optional per-request overrides.
 *
 * The Python side (`ppt-service/app.py:generate_full`) used to default
 * missing keys to `True`, which meant disabled slides leaked through whenever
 * Node sent an empty / partial dict. The fix is twofold:
 *   1. (this helper) emit an explicit `false` for every disabled slide and
 *      `true` for every enabled one — no key is ever missing for a known
 *      SlideDefinition row.
 *   2. (Python) flip the missing-key default to `False` so unknown slides
 *      are skipped, and only fall back to legacy "render all" when the
 *      dict is wholly empty.
 *
 * @param {Array<{ slideKey: string; isEnabled: boolean }>} slideDefs
 *   ALL SlideDefinition rows for the chapter (enabled and disabled).
 * @param {unknown} bodyOverride
 *   The `enabled` map from the request body — manual /ppt-builder UI uses
 *   this to temporarily toggle slides for one generation run without
 *   touching SlideDefinition.isEnabled.
 * @returns {Record<string, boolean>}
 */
export function buildEnabledDict(slideDefs, bodyOverride) {
  const result = {};
  for (const def of slideDefs) {
    result[def.slideKey] = Boolean(def.isEnabled);
  }
  // Defensive: only merge plain object overrides; null / arrays / primitives
  // could come through if the body parser hands us something malformed.
  if (
    bodyOverride &&
    typeof bodyOverride === "object" &&
    !Array.isArray(bodyOverride)
  ) {
    for (const [key, value] of Object.entries(bodyOverride)) {
      result[key] = Boolean(value);
    }
  }
  return result;
}

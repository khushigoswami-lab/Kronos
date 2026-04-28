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
 * Merge precedence (catalog wins):
 *   The SlideDefinition catalog (driven by /slide-manager) is the canonical
 *   source of truth for whether a slide is enabled. Body override only takes
 *   effect for slide IDs NOT present in the catalog (defensive escape hatch
 *   for custom / unknown slides). This was inverted from an earlier "body
 *   wins" design, which caused a subtle re-activation bug: when the user
 *   toggled a slide OFF in /slide-manager, /ppt-builder saved
 *   `meeting_data.json` with `enabled: { slide_X: false }`. When the user
 *   later re-enabled the slide in /slide-manager (catalog → true), the next
 *   /ppt-builder generate forwarded `body.enabled` from stale meeting_data,
 *   and the stale `false` overrode the catalog's now-true value.
 *   Result: re-activation silently failed. Catalog-wins fixes that.
 *
 * @param {Array<{ slideKey: string; isEnabled: boolean }>} slideDefs
 *   ALL SlideDefinition rows for the chapter (enabled and disabled).
 * @param {unknown} bodyOverride
 *   The `enabled` map from the request body. Only consulted for slide IDs
 *   that are NOT in the catalog (custom / unknown slides). For catalog
 *   slides, SlideDefinition.isEnabled wins.
 * @returns {Record<string, boolean>}
 */
export function buildEnabledDict(slideDefs, bodyOverride) {
  const result = {};
  // Body first — low priority. Only survives for slide IDs that are NOT in
  // the catalog (the loop below will overwrite any keys that ARE in catalog).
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
  // Catalog last — overwrites body override for every known SlideDefinition
  // row. This is the canonical source of truth for enabled/disabled.
  for (const def of slideDefs) {
    result[def.slideKey] = Boolean(def.isEnabled);
  }
  return result;
}

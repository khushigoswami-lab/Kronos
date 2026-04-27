// TypeScript wrapper around `build-enabled-dict.mjs` so callers in TS
// modules can import it with type assistance. The .mjs sibling is the
// authoritative implementation (so node:test can load it without a TS
// runtime); this file just re-exports and types it.

import { buildEnabledDict as _buildEnabledDict } from "./build-enabled-dict.mjs";

export interface SlideDefForEnabled {
  slideKey: string;
  isEnabled: boolean;
}

export const buildEnabledDict: (
  slideDefs: SlideDefForEnabled[],
  bodyOverride: unknown,
) => Record<string, boolean> = _buildEnabledDict;

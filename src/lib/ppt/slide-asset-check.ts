// TypeScript wrapper around `slide-asset-check.mjs` so callers in TS modules
// can import it with type assistance. The .mjs sibling is the authoritative
// implementation (so node:test can load it without a TS runtime); this file
// just re-exports and types it.

import {
  slideHasMissingRequiredAsset as _slideHasMissingRequiredAsset,
  isInterleaveOnlySlide as _isInterleaveOnlySlide,
} from "./slide-asset-check.mjs";

export const slideHasMissingRequiredAsset: (
  slideKey: string,
  templateKey: string | null | undefined,
  config: unknown,
) => boolean = _slideHasMissingRequiredAsset;

export const isInterleaveOnlySlide: (
  slideKey: string,
  templateKey: string | null | undefined,
) => boolean = _isInterleaveOnlySlide;

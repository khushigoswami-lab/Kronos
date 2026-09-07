/** Deep-clean renderer asset fields that staging ppt-service rejects. */

const PPTX_KEYS = new Set(["pptx_path", "pptx_rel_target"]);

/**
 * Remove every pptx_path / pptx_rel_target from a generate payload (including
 * nested `_cards`), and return the slide keys that had those fields so the
 * caller can disable them.
 */
export function stripExternalPptxFromPayload(payload: Record<string, unknown>): {
  strippedSlideKeys: string[];
} {
  const strippedSlideKeys: string[] = [];
  const slides = payload.slides;
  if (!slides || typeof slides !== "object" || Array.isArray(slides)) {
    return { strippedSlideKeys };
  }

  const walk = (value: unknown, slideKey: string | null): unknown => {
    if (Array.isArray(value)) {
      return value.map((item) => walk(item, slideKey));
    }
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    let strippedHere = false;
    for (const [key, nested] of Object.entries(record)) {
      if (PPTX_KEYS.has(key)) {
        strippedHere = true;
        continue;
      }
      out[key] = walk(nested, slideKey);
    }
    if (strippedHere && slideKey) strippedSlideKeys.push(slideKey);
    return out;
  };

  const nextSlides: Record<string, unknown> = {};
  for (const [slideKey, cfg] of Object.entries(slides as Record<string, unknown>)) {
    nextSlides[slideKey] = walk(cfg, slideKey);
  }
  payload.slides = nextSlides;

  const enabled = payload.enabled;
  if (enabled && typeof enabled === "object" && !Array.isArray(enabled)) {
    const enabledObj = enabled as Record<string, boolean>;
    for (const slideKey of new Set(strippedSlideKeys)) {
      enabledObj[slideKey] = false;
    }
  }

  return { strippedSlideKeys: [...new Set(strippedSlideKeys)] };
}

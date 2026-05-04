/**
 * Pure helper that identifies enabled slides whose template requires an
 * uploaded asset (image or video) but whose config doesn't actually carry
 * one. The auto-generate route uses this to flip such slides to disabled
 * in the `enabled` dict shipped to the Python service, so the rendered
 * deck doesn't contain blank/black filler.
 *
 * Why this exists (M12 / C25, C26):
 *   - DATA_DRIVEN slide_17c_phones_on_silent uses templateKey=image_slide
 *     and is enabled by default. If admin enables it via /slide-manager
 *     but never uploads an image, the Python build_image_slide function
 *     (full_slide=true branch) emits a slide with 0 shapes — a totally
 *     blank slide.
 *   - The silver-sponsor A-F video slides (templateKey=video) emit a
 *     pure-black slide via build_video_slide's no-video fallback when
 *     admin hasn't uploaded a video for that sponsor row.
 *
 * Both cases produce broken-looking decks. The cleanest fix is to omit
 * the slide from the deck altogether when the required asset is missing,
 * matching the existing slide-numbering convention of "count=0 → no
 * position emitted".
 *
 * Field-name parity:
 *   - image_slide reads either `image` or `photo` (templates_misc.py
 *     `build_image_slide`)
 *   - video reads `video_path` (templates_content.py `build_video_slide`)
 *
 * Exemptions:
 *   - slide_02_national_anthem: title-bar variant of `video` template
 *     renders meaningfully even without a video (it has its own theme bg
 *     and a red title bar). Don't surprise users who've always seen this
 *     slide by hiding it just because they haven't uploaded an anthem
 *     video. The skip logic targets sponsor-video slides where the
 *     full-bleed variant produces a content-free black canvas.
 *
 * @param {string} slideKey
 * @param {string | null | undefined} templateKey
 * @param {unknown} config — SlideDefinition.config JSON value
 * @returns {boolean} true when the slide should be skipped
 */
export function slideHasMissingRequiredAsset(slideKey, templateKey, config) {
  if (!templateKey) return false;

  // Normalize config to a plain object — null / array / scalar inputs
  // are all treated as "no asset".
  const cfg =
    config && typeof config === "object" && !Array.isArray(config)
      ? /** @type {Record<string, unknown>} */ (config)
      : {};

  if (templateKey === "image_slide") {
    const img = pickStr(cfg, "image") || pickStr(cfg, "photo");
    return img.length === 0;
  }

  if (templateKey === "video") {
    // National anthem renders fine without a video (title-bar variant).
    // All other `video`-template slides are full-bleed and need media.
    if (slideKey === "slide_02_national_anthem") return false;
    const vid = pickStr(cfg, "video_path");
    return vid.length === 0;
  }

  // Other templates handle missing data with "No Photo" placeholders or
  // similar — they still produce a meaningful slide, so don't skip.
  return false;
}

/**
 * Read `key` from `cfg` as a trimmed string. Anything non-string returns "".
 * @param {Record<string, unknown>} cfg
 * @param {string} key
 * @returns {string}
 */
function pickStr(cfg, key) {
  const v = cfg[key];
  return typeof v === "string" ? v.trim() : "";
}

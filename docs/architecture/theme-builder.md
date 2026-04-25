# PPT Theme Builder (Planned)

> Not built yet. Design direction + guardrails to guide current template work so future builder can key off data-level overrides.

## Goal

A per-slide theme builder UI that lets users customize per-slide layouts (font sizes, colors, photo sizes, text reserves, etc.) for each slide TYPE (`multi_person`, `single_person`, `weekly_presentation`, etc.).

**Why:** Kronos is one chapter. Eventually other chapters on the platform will want their own visual identity per slide type without forking templates.

## How current work should anticipate this

When adding new visual params (font size, photo dimensions, colors, reserves) to a Python template, **prefer data-level overrides** in meeting data (passed from Node via `SlideDefinition.config` merge) over hardcoded template forks or title-sniffing.

Examples of data-level overrides already in use:
- `name_pt`, `role_pt` — explicit font sizes
- `t_reserve` — text-block reserve height
- `ph_override` — photo height

Template reads them with sensible defaults so existing slides are unaffected. Every data-driven param added now becomes a knob the theme builder can expose later without refactoring the template.

**Avoid** coupling visual params to a specific slide id or title — the theme builder will key on `template_key + chapter`.

## Safe-zone / no-go-zone guardrails (2026-04-21)

Recurring class of bugs: templates hard-code layout constants and some put content outside the layout-11 safe zone. Example from 2026-04-21: `build_image_slide` `full_slide=true` used `max_h=7.0" + top=0.25"`, pushing images into the bottom footer chrome that starts at 6.41".

**Current state:** `ppt-service/theme.py` exports `SAFE_TOP`, `SAFE_BOTTOM`, `SAFE_LEFT`, `SAFE_RIGHT`, `SAFE_W`, `SAFE_H`. Any template drawing content should clamp against these — not hardcoded numbers.

## Future direction

- **Per-theme safe-zones**: Each chapter theme pptx has its own chrome bands (Kronos layout 11 is different from other chapters' layouts). The builder should read them from the theme itself, or let the chapter admin declare them.
- **No-go zones** = regions where no content should be placed (header chrome, footer chrome, logo zones). Templates respect these.
- **Pathways / allowed areas** = regions templates are free to use (body zone).
- **Render-time validator** that iterates `prs.slides`, computes each shape bounding box, and asserts zero overlap with no-go zones. Fails loudly in CI/tests; warns in prod. Catches overflow bugs structurally instead of relying on visual spot-checks.
- Template layout code should declare intent ("image fills body", "title fills header") rather than pixel coordinates, and the theme builder resolves those to real coordinates per theme.

**Key insight:** guardrails need to be *structural* (theme-declared constants consumed by templates and validated at render time), not conventional (comments saying "stay inside 6.41"). Convention keeps failing because every new template author reinvents the constants.

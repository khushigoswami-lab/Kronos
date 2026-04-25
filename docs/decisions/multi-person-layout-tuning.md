# Multi-member PPT layout tuning — resolved 2026-04-24

> Historical record of the "multi_person slides look clustered" concern and how it was resolved via per-count layout tuning.

## Concern (2026-04-18 snapshot)

`build_multi_person_slide` centered each row's cards within the 12.333" usable horizontal span. For counts 6-10 the effective grid width was only 5-8" wide, leaving 2.5-4" of blank space on each side of the slide. Example count-6 (3×3 grid at 1.43" photos): row spanned x=4.12" to x=9.21", total 5.09" content in a 13.333" slide → **8.24" of unused horizontal space** (62% of the slide).

User intent: use the full slide width for multi-member slides. Spread photos out so the grid breathes the whole 16:9 canvas rather than clustering in the middle.

## Resolution 2026-04-24

The `_MULTI_PERSON_LAYOUT` table in `ppt-service/templates_person.py:482-492` has been tuned with per-count `gap_x` values producing symmetric ~1.9" side margins across all counts 2-8:

| count | photo_w | gap_x | left/right margin |
|-------|---------|-------|-------------------|
| 2     | 3.03"   | 3.273"| 2.00" / 2.00"     |
| 3     | 2.20"   | 1.367"| 2.00" / 2.00"     |
| 4     | 1.70"   | 0.911"| 1.90" / 1.90"     |
| 5-6   | 1.43"   | 2.622"| 1.90" / 1.90"     |
| 7-8   | 1.40"   | 1.444"| 1.70" / 1.70"     |

All symmetric; counts 5-6 deliberately use a large inter-card gap to fill the body zone. The original "dead space at count 6" problem now shows as ~28% margin instead of 62% — visually balanced, not clustered.

Max-per-slide is **per-role** via the Designations page (`role.maxPerSlide`, user-configurable). Practical default is 8. Python template keeps 10 as a defensive upper bound.

## Guardrails against re-tuning

Do NOT retune the table without:
1. Running the real weekly payloads through ppt-service for counts 2-8
2. Visual spot-check against the recent approved decks
3. Re-reading the no-overlap guard at `templates_person.py:655-675` since `row_ys` interacts with the `ph`/`t_reserve` budgets

## When to reopen

If a user explicitly asks for photos to hit the slide edges (margins < 1") or asks for a different per-count layout. Otherwise consider it closed.

## Related implementation memory

The underlying MRs that produced this tuning: MR !20 + MR !21 + subsequent per-count adjustments. See git log on `ppt-service/templates_person.py` for the specific commits if the table needs to be restored or understood.

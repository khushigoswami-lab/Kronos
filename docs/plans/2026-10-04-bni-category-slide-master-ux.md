# Category slide masters and fast chapter setup

Owner clarification, 2026-10-04. This extends the active P1 layout work. The recovered PPT library and functioning editor/export are foundations; a recovered-slide list alone does not complete this requirement.

## Product outcome

Every chapter starts with useful BNI slide masters, based on the current PPT's visual design and supported slide types. A chapter admin sets branding once, uses the prepared meeting deck, selects a visual variant when needed, adds content, previews and applies. The detailed canvas editor is optional.

The normal journey is **chapter branding → ready deck → category/variant → content → preview → apply/export**. A slide opened from Slide Manager retains its origin and shows compatible variants. A default is already selected; creating every layout from an empty canvas is unnecessary. Existing customized decks keep their saved choices.

## Library and choices

Organize reusable templates by purpose: opening/section titles, images, video, members/presenters, Clubs/Recognition, and tables/lists. Map the current PPT's supported renderer families to these categories. Use readable names and visual thumbnails. Recovered masters remain available as existing custom layouts and visual references.

The first video set has four choices: title with centred video; full-slide video; branded large video; split video/text. The owner explicitly selected **full-slide video hides header/footer, with a separate branded variant**. Full-slide means the media covers the canvas and chapter chrome is suppressed. The branded variant reserves branding boundaries so content remains visible. Split content uses fields supported by the actual video renderer, without inventing unsupported export bindings.

Offer sensible variants for the other supported families using real typed content positions. Text, images, video and member data remain content, rather than static sample text baked into a layout. Clubs and Champions retain their existing real-data, tie and pagination behavior.

## Geometry and chapter customization

Use one chapter branding configuration for logo/header/footer. Ordinary templates have reserved branding and content regions. Resolve their geometry consistently in the canvas, unsaved preview and export. Header/footer size changes adapt managed content to the available region; impossible arrangements give a clear actionable validation error before application. Custom logos or other foreground branding must remain within their permitted regions. Background/decorative layering remains intentional.

Make this behavior opt-in on the new managed templates. Preserve current saved documents, applied snapshots, existing preset precedence and legitimate blank layouts. Template designs are reusable across chapters; saved customizations, owned assets and applied choices belong only to the authorized chapter. The default catalog contains no copied member identity, profile/media payload or chapter-private asset reference.

## Delivery and acceptance

Reuse the existing chapter-owned MasterLayout, typed-slot schema, creation/copy and exact-revision apply mechanisms. Prefer an additive source catalog and optional document metadata over a new database subsystem. Existing neutral factory/legacy behavior stays compatible. New chapters or explicit starter-deck setup receive suitable defaults without manual construction; existing chapters can choose the catalog without a forced reseed or replacement of saved links.

Root owns product decisions, typed contracts, renderer/theme geometry and the release lane. AGY handles bounded inventory and UI implementation once the interfaces are concrete. One owner per file; isolated worktrees; meaningful TDD and one independent review per packet. Required CI, actual chapter-admin selection/content/preview/application/reload/export, full-slide branding suppression, large header/footer boundaries and chapter isolation gate release. Retain successful prior deck evidence; repeat only the flows affected by the new behavior.

Track source, review, merge, deployment, chapter activation and actual acceptance separately. This extension remains **in progress**, without claiming that the earlier 27 recovered masters/70 links satisfy it.

# W1 Theme setup
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-160052-council-ux-w1-theme-setup-ba78, tie-break First-Timer; council 4 of 5 critics + accessibility critic folded in separately). Covers tasks: J02, J03, J13, M05 (also J08, J09, J11). Code read at gitlab/next 5d8a794a.

## 1. Users, roles, device
- Who can change a theme: chapter admin, Super Admin, and a member with the Showrunner designation. All three hold `ppt.edit` (`src/lib/authorization/chapter-action.ts`, `SHOWRUNNER_CAPABILITIES`). The Layouts page also needs the "ppt" plan.
- Other leadership members given the Layouts page see a read-only editor (`canEditLayouts`, `src/app/layouts/LayoutsEditor.tsx`). Whether the Theme tab hides Save and Activate for them: not verified.
- Device: desktop only; below 1024 px a notice appears (`MobileFallback`).
- Rare task: once per chapter, then at each rebrand (LT19, LT20, LT21).

## 2. Jobs
A chapter admin wants to swap the deck's background, header, footer, logos and colours to a new theme, so that every slide shows the new look. The admin wants to see it before members do. The chapter logo on public pages and the profile form should follow the theme with no developer. The status border on Weekly and R&T photos should be easy to see and adjustable.

## 3. Today's path (straight line)
Goal: switch from LT19 to LT20 and check it.
1. Dashboard sidebar, "Layouts". HOP 1 to `/layouts`, a full-screen editor outside the dashboard shell. `/{chapterSlug}/layouts` only redirects there. Files: `src/constants/routes.ts`, `src/app/layouts/page.tsx`.
2. Editor opens on the last layout used (or Welcome), not on themes.
3. Right panel, "Theme" tab (panel may be collapsed).
4. Theme bar: pick a named theme in the dropdown, or "Save as new..." to copy the active one and name it. File: `src/app/layouts/components/ThemeTab.tsx`.
5. Edit: upload background, header, footer, logos (PNG or JPEG); choose "Slide chrome" (Classic pieces or Theme picture on every slide); font; five colours; person-photo shape; "keep text out of these areas" typed in inches; page numbers on/off. Edits autosave after 0.7 s (to the named theme, or to the live theme if active). A "Save Theme" button also exists.
6. Check in the small preview in the tab. It draws Classic pieces. Whether it draws "Theme picture" mode: not verified. The canvas always shows the active theme.
7. Trial deck: leave to `/{slug}/showrunner` or `/{slug}/slide-manager` (HOP 2). In the Generate Deck panel pick the theme in "Theme", generate, download, open in PowerPoint. File: `src/components/ppt/GenerateDeckPanel.tsx`.
8. If wrong: back to `/layouts` (HOP 3), fix, repeat step 7.
9. Activate: Theme tab, "Activate", browser confirm "Switch the chapter to X? New decks will use it." Writes the live theme in one transaction.
10. Public scoreboard, PIN page, profile form: the chapter logo does not follow step 9. Kronos slugs get a fixed file `/images/kronos-lt20.jpeg`; other chapters use the theme's first logo. Admin cannot change it. File: `src/lib/chapter-public-logo.ts`.
11. Status border thickness and colour: not editable. Fixed 12 pt in LT20 and 6 pt in older themes, colour from last month's traffic lights. File: `ppt-service/templates_weekly.py` (`_status_ring_pt`).

**Count: 11 steps, 3 page hops, about 12 decisions for a new theme (theme, chrome mode, up to 4 uploads, font, colours, photo shape, areas, page numbers, trial pick, judge, confirm). Switching to a ready theme: 4 decisions.**

## 4. Reduction questions per step
| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | Give Themes its own sidebar entry | Open on Theme tab | - | - |
| 2 | Skip layout load when going to themes | - | - | - |
| 3 | Remove the tab hop | Theme tab open by default | - | - |
| 4 | - | Default to the active theme | Naming only on "Save as new" | - |
| 5 | Hide keep-out numbers | Prefill from the uploaded art | Advanced: font, areas | Detect safe areas; read colours from art |
| 6 | - | - | - | Live preview of the chosen theme |
| 7 | Remove (preview in place) | - | Full deck only on request | Render 4 sample slides |
| 8 | Remove | - | - | - |
| 9 | Replace the confirm with undo | - | - | - |
| 10 | Remove the hard-coded file | - | - | Take the logo from the active theme |
| 11 | - | 12 pt, last month's colours | Thickness and colours under Advanced | - |

## 5. Unhappy paths
- First run: a chapter with no named themes sees "Current theme". "Save as new..." copies it or empty defaults. Nothing teaches the first steps.
- Zero results: the Generate panel hides its Theme dropdown when there is only one theme.
- Errors: name already used (message shown); theme edited elsewhere (409, latest loaded, "make your edit again"); active theme cannot be deleted (blocked); asset not owned by chapter (API refuses). A bad keep-out value makes the Save button say "Error" with no reason. Invalid stored settings are silently replaced by defaults with a server log line only (`parseThemeSettings`).
- One bad value breaking the whole deck: a wrong area or missing art on a "Theme picture" theme could affect every slide. Not verified.
- No permission: API returns 403. UI behaviour for read-only users not verified.
- Slow: Activate and trial generation show a busy state only (deck time: W6).

## 6. Known defects affecting this flow
- J02: theme swap must be tested end to end; preview before switching exists only as a full trial deck on another page.
- J13: public pages and profile form logo is hard-coded for Kronos slugs (and for any reference chapter on public pages).
- J08: the editor header names the layout and its applied state, but not which theme is active or being edited.
- M05: border thickness fixed; no setting.
- J09: LT20 rules (no page numbers, plain rectangle photos, blue upright titles, titles clear of header art) are partly in the theme (`photoShape`, `keepOutZones`, `pageNumber`) and partly fixed in code (`ppt-service/theme_titles.py`).
- J11: video posters, unreadable-video fallback, undo of the 2.5881 keep-out value: follow-ups.
- Found in code review, not yet verified live:
  - Two settings that make an LT20-style theme work (`replaceBackgroundAssetIds`, `layoutOverrides`) have no editing UI, only read-only hints. A developer must PATCH them.
  - The active theme autosaves straight into the live theme in 0.7 s. There is no draft step.
  - "Theme" names five things: dark/light mode, named chapter theme, "Starter theme" (one colour layout), "Presentation Layout Theme" in Settings, "Theme picture on every slide".
  - Public and profile logo rules differ (`src/lib/chapter-public-logo.ts`).

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. Edits are drafts. The live theme changes only through "Use this theme".
1. Open Themes from the sidebar (still inside the editor). It opens with the controls expanded and focus on the page heading. The heading and a persistent status line name the chapter, the theme being edited, the theme in use and the draft save status. A chapter with no named theme gets a named first theme made for it. The "Presentation Layout Theme" card in Settings is retired; it opens this screen directly, with a clear deck-related label and a return link.
2. Pick a theme card (name, sample slide and "active" in text) or copy one. The copy source defaults to the active theme and the new name is prefilled, unique and editable. Settings are inherited, so nothing already right is asked again.
3. Edit art, colours, status border and photo rules. Edits autosave to an isolated draft, also when the active theme is edited, and the previous published version is kept. Discard draft is always available. The preview updates by itself with welcome, single-member, group, Weekly and R&T samples, drawn from the draft and in its actual chrome mode. Each theme has one public-logo field (see below). Border thickness comes first. Font, photo, page-number, safe-area, per-status colour, replacement-background and per-layout override controls sit under "More options". Safe areas are derived from strip artwork where possible. Uploads say which types and artwork sizes are accepted, preview at once, and explain a wrong type, size or shape beside the control. A failed upload keeps the previous valid asset. Missing art never stops a deck; the affected slides are named.
4. For the full trial, use the normal Generate and Download (W6) with the draft already selected, so the theme is not picked again. Generation warnings and retry stay visible.
5. Press "Use this theme". The committed version is applied to dependent slides and public pages together, with a check for another editor's changes first. There is no browser confirm. The activation area names the exact change ("Theme B is now in use"), announces it, and does not expire. A durable "Switch back to Theme A" stays on the previous theme's card, and restores the earlier version if the same named theme was edited. Failures or partial updates are reported with a recovery action.

Public logo: every theme has one public-logo value, inherited by default (from a suitable standalone logo or the copied theme). It can be replaced, for example when a theme's logos are baked into its background. It is previewed beside the deck art and used on the scoreboard, PIN page and profile form. If it is missing, the page warns and shows the fallback that will appear; it does not block activation.

Status border: the thickness control comes first, with traffic-light colours as the default, 12 pt for Theme B-style starting defaults, and copied themes keeping their own values. Optional per-status colours sit under "More options". Theme A decks stay byte-identical.

Accessibility additions (from the accessibility critic, folded in separately; none conflicts with the verdict):
- The narrow-width notice never blocks the editor. The Themes screen is tested at 1280 px with 400 percent zoom and stacks controls and preview in one column.
- Save status is a live-region text line ("Saved 14:02", "Not saved: reason"). Text fields commit on blur or Enter, not on a timer. Errors are tied to the field in text.
- The activation message is a polite live region and does not rely on a toast. The switch-back action is persistent and has a target of at least 24 px.
- The status border has a second non-colour cue by default (line style or a small text tag), and the preview warns when two status colours are too close or a border is under 3:1 contrast.
- Each sample opens at full width with a text alternative and a short text checklist (contrast, keep-out overlaps, missing art). Generate progress and warnings are announced as text.

Target: switching to an existing theme is 3 clicks (open Themes, select, Use this theme): 2 deliberate choices plus one preview check. A new theme is counted per changed setting and per file-picker action. There are no repeated theme selections or confirmations during corrections. Today: 11 steps, 3 hops, about 12 decisions for a new theme, 4 for a switch. Zero hops for the complete tested job (editing plus the full trial on the Generate page) is not claimed; it is unverified.

```mermaid
flowchart TD
  A["Open Themes: chapter, theme edited and theme in use shown"] --> B["Pick a card or copy one: unique name prefilled"]
  B --> C["Edit: autosave to an isolated draft"]
  C --> D["Automatic preview: welcome, single, group, Weekly, R&T"]
  D --> E{"Looks right?"}
  E -->|"No"| C
  E -->|"Yes"| F["Optional full trial: normal Generate and Download"]
  F --> G["Use this theme"]
  E -->|"Yes, skip the trial"| G
  G --> H["Applied to slides and public pages together"]
  H --> I["Switch back stays on the previous card"]
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. LT20 bakes the chapter logos into the background picture. Should each theme get its own "public logo" upload for scoreboard, PIN and profile pages? (J13) Default: yes.
2. Should edits to the active theme go live at once (today) or stay a draft until "Use this theme"? (J02) Default: draft, with undo after switching.
3. Should a chapter admin build an LT20-style theme alone (one background, no page numbers, plain photos, safe areas), or is that a support service? (J03, J09) Default: admin can, no code.
4. Status border: thickness only, or colour per status as well? Where: theme. (M05) Default: both, 1 to 20 pt, live preview.
5. Preview inside the editor: 4 sample slides, or the full trial deck only? (J02, J08) Default: 4 samples plus full deck.
6. Can the Showrunner switch the theme, or admin only? (J02) Default: same as today (both).
7. Should the "Presentation Layout Theme" card in Settings (`PptLayoutOptionCard`) be retired in favour of Themes? (J02) Default: yes.

## 9. UX-council brief (ready to paste)
Users: chapter admin (main), Showrunner, Super Admin. Non-technical. Does this a few times a year, so nothing is remembered between visits.

Job: swap the deck's background, header, footer, logos and colours to a new named theme, see it before members do, and have public pages and the profile form follow.

Device: desktop, 1024 px and wider.

Proposed steps:
1. Open Themes from the sidebar.
2. Pick a theme card (active one marked), or copy one.
3. Edit art, colours, status border and photo rules with a live preview of 4 sample slides.
4. Press "Use this theme"; undo available for a short time.

Constraints:
- Decided: themes are named and switchable; LT19 is kept; LT20 is active; preview before switching; must be properly tested (J02).
- Decided: LT20 look rules (J09): no page numbers, plain rectangle photos, blue upright titles at one size, titles clear of the header art.
- Decided: status border keeps last month's traffic-light colours, is thick enough to see, and is customisable with a live preview (M05).
- Decided: chapter logos come from the active theme everywhere (J13).
- Technical: a trial deck can already render any named theme without activating it. LT19 decks must stay byte-identical.

Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-160052-council-ux-w1-theme-setup-ba78`. Tie-break persona: First-Timer. Verdict DEGRADED_UX: 4 of 5 critics answered and the judge completed. The Accessibility Auditor's answer failed the format check, so the judge never saw it; its points are folded in separately below.

### Target counts
- Today: 11 stages, 3 page hops, about 12 decisions for a new theme (4 for an existing-theme switch). Exact clicks were not supplied.
- Draft: 4 stages, 0 hops, about 4 grouped decisions, but it excludes the full trial and individual edits.
- Approved target: an existing-theme switch is 3 clicks, including opening Themes, selecting and using it, with 2 deliberate choices plus one preview check. A full trial adds Generate, Download, opening and inspecting PowerPoint, and any return navigation. For a new theme each changed setting and each file-picker action is counted separately; the target is zero repeated theme selections or confirmations during corrections.
- Not adopted: a four-decision ceiling for new themes, and the claim of zero hops for the complete tested job (unverified).

### Top 5 changes
1. Autosave isolated drafts and publish only through "Use this theme", with durable recovery. (Impact high, effort high.)
2. Preview the actual draft automatically and carry it into the normal full-deck trial without reselection. (High, high.)
3. One public-logo field per theme, inherited by default and used on all public surfaces. (High, medium.)
4. Rebranding starts from usable inherited settings; the developer-only controls move under "More options". (High, high.)
5. Local validation and recoverable failures instead of generic errors and silent substitutions. (Medium, medium.)

### Where the critics disagreed, and how it was resolved
- Preview versus full trial: Distracted User wanted only four inline samples. First-Timer, Power User and Error Magnet kept a full trial. Resolved for First-Timer and the fixed end-to-end requirement: automatic samples plus the normal full-deck trial, with no new approval gate.
- Public logo: Distracted User wanted the primary logo reused with no separate field. First-Timer and Power User wanted a public-logo field. Resolved for First-Timer: a separate stored field that is prefilled, so effort is needed only when the inherited asset is unsuitable or missing.
- Missing logo: First-Timer wanted a non-blocking warning. Error Magnet left blocking activation open. Resolved for First-Timer: warn, show the fallback, and specify its behaviour before implementation. Error Magnet's option of blocking activation was not adopted.
- Advanced settings: Distracted User allowed keeping them as a support service. The other three wanted self-service. Resolved for self-service under "More options", so a Theme B-style rebrand needs no developer.
- Border controls: Distracted User wanted thickness only. First-Timer, Power User and Error Magnet supported optional colours. Resolved for First-Timer: thickness shown, per-status colours hidden under "More options", traffic-light defaults.
- Border default: First-Timer and Distracted User suggested 12 pt. Power User stressed inherited values and Theme A preservation. Resolved: 12 pt only for Theme B-style starting defaults; copied themes keep their values; Theme A stays byte-identical.
- Read-only users: First-Timer wanted disabled controls with an explanation. Error Magnet wanted mutation controls hidden. Resolved for First-Timer: visible, disabled, with an immediate explanation. Chapter Admin, Super Admin and Showrunner keep switching rights, with no extra approval step.
- Activation confirmation: Error Magnet wanted a confirmation phrased "Theme A to Theme B". First-Timer and Power User wanted the browser confirm gone. Resolved for First-Timer: the exact change is named in the activation area, with Undo and durable restoration, and no dialog.
- Recovery surface: Distracted User wanted a persistent dashboard banner that expires at the next generation. First-Timer wanted lasting recovery on the previous theme's card. Resolved for First-Timer. The dashboard banner and per-field modified badges are deferred.
- Naming: Power User wanted a new name typed. First-Timer and Error Magnet wanted one prefilled. Resolved for First-Timer: a unique editable name; renaming is optional.
- Counts: critics differed on whether the preview check is a decision and whether a new rebrand fits four decisions. Resolved: two explicit switch choices plus one assessment for a switch; the four-decision ceiling for new themes is rejected as unsupported.
- Samples: the draft kept four samples. First-Timer and Power User wanted R&T covered too. Resolved for First-Timer: R&T is included alongside Weekly and the other representative types; four is not a fixed limit.

### Accessibility critic (not seen by the judge)
The Accessibility Auditor critic answered, but its answer failed the format check (one problem had no "severity" field), so the judge never saw it. The owner asked for its points to be folded in. This is input to the approved path, not part of the council verdict. High-severity problems and suggested fixes, condensed:
1. Zoomed users may never reach the editor. Browser zoom of 200 to 400 percent on a laptop shrinks the viewport to about 320 to 640 px and can trigger the below-1024 px notice (WCAG 1.4.10). Fix: make the notice a dismissible warning that never blocks; test Themes at 1280 px and 400 percent zoom; stack controls and preview in one column; key the notice to the real device where possible.
2. The only safety net is a toast with Undo. It may auto-dismiss, may not be announced and may be out of reach by keyboard (WCAG 2.2.1, 4.1.3). One stray Enter can go live for the next deck and public pages. Fix: announce through a polite live region; do not auto-dismiss, or keep it 30 seconds and pause on hover and focus; keep a persistent "Switch back to Theme A" and an "Active since" text on the previous card; give Undo a 24 px minimum target (44 px preferred).
3. Status on Weekly and R&T photos is carried by border colour alone (WCAG 1.4.1, 1.4.11). Thicker does not help a colour-blind viewer, and custom colours can look identical. Fix: keep traffic-light defaults and add a theme-controlled second cue (solid, dashed, double line, or a small text or shape tag); warn in the preview when two status colours are too close in luminance or a border is under 3:1; set a sensible minimum thickness.
4. The preview is purely visual and small, may not draw "Theme picture" mode, and the canvas can show a different theme from the one being edited. Fix: each sample opens at full width with a text alternative (theme, which art is present, title colour against background); add a text checklist (contrast pass or fail, keep-out overlaps, missing art, titles shrunk below a minimum); label the canvas with the theme it shows; announce "Preview updated" once after a debounce.

Not rated (this is the problem that failed the format check): autosave gives no announced saving, saved or failed state. A bad keep-out value turns the Save button to "Error" with no reason, invalid stored settings are silently replaced, and the 0.7 s timer fires while someone is still typing (for example "0."). Fix: commit text fields on blur or Enter; keep a persistent text status line in a live region ("Saved 14:02", "Not saved: reason"); tie errors to the field with text, not colour; say in words when a stored value was reset.

Medium points, not detailed here: a text "Draft: not live" or "Live" in the heading and page title; theme cards as single focusable controls named "Theme B, active" with a text badge, and an explicit "Copy Theme B as a new theme" action; remove the collapsed right panel on the Themes screen; labelled upload slots with type and size limits and announced results; colour swatches with a hex field and a thickness number field with a "pt" label; a minimum title size and a title-contrast check; a unique document title for the Themes screen; a text notice for read-only users; announced Generate progress and omitted-slide warnings.

How it was folded in: the points that do not conflict with the verdict are added to the approved path in section 7 (non-blocking narrow-width notice, live-region status text, persistent switch-back, a second status-border cue, text checklist and alternatives). A minimum title size and title-contrast check were not added as requirements; they are listed under still open.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted as the council proposed (First-Timer tie-break, 4 of 5 critics), plus the accessibility points above.
- Edits are drafts, including edits to the active theme. Publishing is only through "Use this theme". The Save Theme button and the browser confirm are removed. The previous published version is kept, with Discard draft and durable restoration.
- One public-logo field per theme, prefilled, with a visible fallback if absent (warn, do not block).
- Admin self-service for LT20-style themes (replacement backgrounds, per-layout overrides, safe areas), under "More options". Required Theme B styling stays in theme data.
- Status border: thickness first, optional per-status colours under "More options", traffic-light defaults, 12 pt for Theme B-style starting defaults, Theme A unchanged.
- Preview: automatic samples (welcome, single member, group, Weekly, R&T) plus the normal full-deck trial through Generate and Download.
- Chapter Admin, Super Admin and Showrunner keep switching rights, with no additional approval step. The Settings "Presentation Layout Theme" card is retired.

### Answers to the open questions in section 8
1. Own public-logo upload per theme: ANSWERED. A separate stored public-logo value per theme, prefilled from a suitable standalone logo or copied theme and replaceable. Used on the scoreboard, PIN page and profile form (J13).
2. Live edits or draft: ANSWERED. Draft, including edits to the active theme, with publishing only through "Use this theme" and durable recovery instead of a toast-only Undo.
3. Admin builds an LT20-style theme alone: ANSWERED. Yes, with no developer. Controls are under "More options".
4. Status border: ANSWERED. Thickness first, optional status colours under "More options", last month's traffic-light defaults retained. The exact range (the draft said 1 to 20 pt) is still to be checked against actual rendering.
5. Preview: ANSWERED. Automatic samples plus the full trial through the normal Generate and Download.
6. Showrunner can switch: ANSWERED. Yes, with Chapter Admin and Super Admin, with no extra approval step.
7. Retire the Settings card: ANSWERED. Yes. It opens the theme panel directly, with a clear deck-related label and a return link.

Still open or to do:
- Specify the fallback shown when a theme has no usable public logo (for example logos baked into slide artwork) before implementation.
- Check the exact border thickness range against actual rendering (STILL OPEN; the draft's 1 to 20 pt is not committed).
- Minimum title size and a title-contrast check (from the accessibility critic): decide whether to require them.
- The owner has not stated an accessibility target (for example WCAG 2.2 AA), and whether the current editor has been tried by keyboard or screen reader. Whether the narrow-width notice blocks or only warns today is not verified.
- Not verified: whether the Theme tab hides Save and Activate for read-only users; whether the current preview draws "Theme picture" mode.
- Verify that Theme A decks stay byte-identical after shared styling or schema changes.
- Define what changes, and what needs regeneration, when a theme is switched after this week's deck was generated.
- Deferred: the persistent dashboard banner, per-field modified badges, and rename and delete workflows (their recovery behaviour is unspecified). The claim that the 21:30 fetch locks the deck was rejected: that lock covers R&T numbers only.

## 11. Unhappy paths added by the council
- Start state: no named themes, an unavailable theme list or an abandoned first draft. Give a usable starting state and keep the trial discoverable with only one theme.
- Uploads: unsupported, oversized, empty, corrupt or misleadingly named files; artwork with unsuitable proportions (say whether it is cropped or stretched); an interrupted upload, wrong slot or failed processing. Keep the previous valid asset and other draft work, and allow retry.
- Settings values: invalid safe areas, thickness or colours, including older stored settings. Show field-level feedback and explain any fallback instead of silently changing data.
- Saving: autosave failure, lost connection, refresh, Back, closed tab or session expiry. Keep recoverable draft work and distinguish saved from pending.
- Concurrency: two people or tabs editing or activating. Detect stale drafts and never overwrite silently.
- Access: missing permission or presentation-module access, or permission expiring during an edit. Explain immediately and keep work where allowed.
- Preview: empty, stale, drawn from the active theme instead of the draft, or missing a slide type. Show its state and failures.
- Generation: missing art or a broken slide (continue, name the affected assets and slides); a trial that fails, times out, uses the wrong theme, downloads incompletely or fails in PowerPoint; omitted slides with a download that looks fully successful. Keep warnings visible and support retry.
- Public logo: absent, unsuitable, or baked into slide artwork. Show the actual public-page fallback before switching.
- Activation: lost connection or only some consumers updated (decks, scoreboard, PIN page, profile form). Report the partial state and offer recovery. Handle accidental activation, a missed Undo and discovering the mistake after leaving, with a persistent route back including the earlier version of an edited active theme.
- Switching back to Theme A after shared styling or schema changes must give byte-identical output. A switch after this week's deck was generated must say what changes and what needs regeneration.
- Duplicates: double-clicking copy, Generate, Use this theme or Undo must not create duplicate or conflicting results. Duplicate names, a wrong copy source, abandoned copies, and renaming or deleting an active or referenced theme need defined recovery.
- Narrow viewport: crossing below 1024 px during editing shows the notice without losing draft work or access to recovery.
- Access needs: keyboard-only operation of the collapsed panel, colour inputs, file inputs and card actions; screen-reader users told of upload rejections and save failures; forced-colours mode keeping the active marker, draft badge and errors visible; reduced motion; a read-only user told why controls are unavailable; session expiry telling what was saved; two status colours indistinguishable to a colour-blind viewer.

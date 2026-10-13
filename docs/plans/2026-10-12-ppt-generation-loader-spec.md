# PPT Generation Loader: Real Progress Instead of "Rendering"

> **Status**: SPEC ONLY. Nothing is built. Per backlog item 9 of the final plan (`2026-10-12-hotfix-final-plan.md:312-324`) a UX item needs the TDS UI/UX process and your word "build".
> **Plan date**: Mon 12 Oct 2026, 21:45 IST (PowerShell `Get-Date`).
> **Baseline**: `gitlab/main` = `ec3e9d07` (production). Every `path:line` below is at that SHA (read with `git show`), not the working tree.
> **Request (owner, 12 Oct)**: "Add the loading percent or basically a proper loader when rendering and things like that for the PPT, as a non-tech person can't wait while you just show 'rendering'."
> **Scope**: one shared progress component, two delivery levels (L1 frontend only, L2 real per-slide percent), acceptance checks and tests.
> **Labels used**: VERIFIED = read in code at the SHA. CLAIMED = from a note or receipt I could not re-measure. UNKNOWN = nobody has measured it; a measurement step is listed in section 9.

---

## 0. Answer First

| Question | Answer |
|---|---|
| Can we show a percent bar and plain-language stages? | Yes. Two levels. |
| **Level 1** (frontend only, no Python, no API change) | Stage text, a time-based **estimated** percent ("about 45%"), time left from recent deck durations, leave-the-page note, ready card with size, failure card with plain reason and Try Again. About 11 files, about 750 lines including tests. One MR. |
| **Level 2** (real percent from the PPT service) | Python reports "section 84 of 130" and the stage while it builds. In-memory, no DB migration, no `job.json` change. About 12 files, about 600 lines. Two MRs. |
| Safe before the Tue 13 Oct 20:00 freeze? | **No, by your own rules.** Technically L1 is low-to-medium risk and reversible, but it is a "UX change" and a "change to deck generation", both **below the CUT LINE** (`hotfix-final-plan.md:134,141`). D1 says !404 is the only code hotfix before Wednesday (`:299`). The rule "one purpose per release" (`:85`, ledger P56) forbids adding it to the same SHA. Recommended: build Thu 15 Oct on `next`, staging proof the same day, release when you push. |
| If you override the cut line | Only "L0" (section 4.1): two files, no hook change, removes the fake percentages. Still needs your explicit yes and its own staging proof by Tue 13:00. I advise against it. |
| Does the loader make decks faster? | No. It makes the wait understandable. Speed is backlog item 7 (`:320`, ledger a12). Re-measure the default estimate after that item lands. |
| Biggest hidden problem found | The header "Download PPT" dialog shows **no error at all** when generation fails (section 2.5, defect D-1). Fixing it is part of L1. |

---

## 1. Rules This Spec Follows

1. Plan only. No code, no production access, no MR comments, no pipeline actions. The only git command used was `git fetch gitlab`.
2. Use the app's own theme tokens (`docs/architecture/theme-system.md`): semantic tokens only, no raw colour classes, dark and light both work. No new dependency (the repo pins versions; `@radix-ui/react-progress` is already installed, `package.json:62`).
3. Keep what existing tests protect: **one native `<a download>` link, never auto-clicked, no second dialog**, warnings list kept (`GenerateDeckPanel.test.tsx:140`, `PptDownloadHeaderButton.test.tsx:39`, `usePptGenerationJob.test.ts:399`). Keep `phaseLabel` values "Queued", "Rendering", "Packaging", "Ready", "Error" unchanged because tests assert "Ready" (`GenerateDeckPanel.test.tsx:151,170,229`) and mocks pass only `{ phase, phaseLabel }` (`PptDownloadHeaderButton.test.tsx:33`, `MeetingBuildPanel.test.tsx:109,233`, `DeckWarningSurfaces.test.tsx:12-20`). New fields must be optional and the new component must tolerate their absence.
4. Do not invent facts the server cannot know. L1 percent is an estimate and says so. L2 percent is measured and says so.
5. The Phase 2 plan will replace `GenerateDeckPanel` and `MeetingBuildPanel` with a `GenerateDeckCard` (T5, `2026-10-09-ppt-phase2-change-plan.md:291-336`) and add a server-side deck result (T4, `:251-289`). So the progress component must be a **standalone presentational component fed by a plain view-model**, not tied to `usePptGenerationJob`. T5's card then embeds it unchanged.

---

## 2. What Exists Today (Evidence)

### 2.1 Every place a PPT is generated or rendered

| # | Surface | Where | What the user sees while waiting | Same job system? |
|---|---|---|---|---|
| S1 | **Auto Generate** on Slide Manager and Showrunner pages (`/kronos/slide-manager`, `/kronos/showrunner`) | `components/ppt/GenerateDeckPanel.tsx`, mounted at `slide-manager/page.tsx:1212`, `showrunner/page.tsx:68` | Spinner on the button; 12px grey status line "Queued / Rendering / Packaging" (`:277-286`); the **Slips Audit popup** opens at click (`:156-162`) and holds a bar whose width is a hard-coded **40% / 60% / 85%** with `animate-pulse` (`:396-408`); footer button "Generating PPT..." (`:421-426`) | Yes |
| S2 | **Header one-click download (N02)**, "Download PPT" | `components/ppt/PptDownloadHeaderButton.tsx`, mounted in `components/layout/Header.tsx:51` | Same fake bar (`:250-263`, width literal at `:259`); Cancel is disabled while generating (`:278`); **no error shown, no success toast** (see D-1) | Yes |
| S3 | **Showrunner "Meeting Build" panel** | `components/showrunner/MeetingBuildPanel.tsx` | Only a spinner on "Generate deck" (`:229-233`). No text, no bar. | Yes |
| S4 | **PPT Builder** (auto and manual) | `ppt-builder/page.tsx`; auto `:245-278`; manual "Save & Generate PPT" posts to `/api/ppt/generate-bundle` (`:466`) | Button text "Generating..." plus "Rendering . 1:23" elapsed counter (`:157-172`, `:638-644`, `:1168-1178`). This is the only place with a timer. | Yes (same hook, `:98`) |
| S5 | **Saved decks** (the "Saved deck" picker) | `slide-manager/SequencesPanel.tsx`, `usePptSequences` | Nothing renders. A saved deck is only an ordered list of slides sent as `sequenceId`. No loader needed. | n/a |
| S6 | **Single-slide preview and thumbnails** | `slide-manager/SlidePreviewPanel.tsx:43-47,112-123`; hover prefetch `slide-manager/page.tsx:385`; `roles/SlideLinkPreview.tsx:38` | Bare spinner, or "Rendering preview..." text. One request to `/api/ppt/preview-slide` (`maxDuration = 120`, `route.ts:62`; ppt-service runs LibreOffice with a 120 s timeout, `app.py:1401,1460`). Failure text is raw ("Preview failed", `break-all`). | No. One request, no progress possible. |
| S7 | **Layouts editor "Export PPTX"** | `layouts/LayoutsEditor.tsx:389-409` | `toast.loading("Generating PowerPoint presentation...")`. Synchronous POST to `/api/presentations/[id]/export`, which calls ppt-service `/generate-presentation`. | No |
| S8 | **Video upload and transcode** | `slide-manager/fields/VideoUploadField.tsx:221-235` | Compression and upload already show a real percent bar. The background ffmpeg transcode after upload (`ppt-service/app.py:378-476`, one `subprocess.run`, `:415`) is polled silently every 1 s for up to 30 min (`fields/upload.ts:49-84`) and shows **nothing**. | No (receipt status only: QUEUED / RETRYABLE / READY / SKIPPED / FAILED / STALE, `upload.ts:39`) |

**Scope of this spec**: S1-S4 (one job system, one hook, one fix). S6-S8 appear in section 10 as small add-ons because their wait is a different mechanism.

### 2.2 The pipeline and the progress signals that already exist

```
Browser                    Next.js                              ppt-service (Python, waitress, one process)
-------                    -------                              -------------------------------------------
click Generate  -> POST /api/ppt/auto-generate  (route.ts:344)
                   auth, chapter, theme, member + slide data,
                   photo/video paths, attachments, fingerprint
                   (maxDuration 300, route.ts:67)
                   -> POST /jobs  ----------------------------> manager.submit  (manager.py:221)  status QUEUED
   <- 202 + jobId (route.ts:865)                                  single FIFO queue, limit 3 (manager.py:118,232)
poll GET /api/ppt/jobs/<id>?chapterId=  -------> GET /jobs/<id> (routes.py:112)
   delays 1, 1.5, 2, 3, 5, 5... s (hook:65)                       worker picks job: RUNNING, phase "rendering" (manager.py:418-419)
   paused while tab hidden (hook:278-298)                         generate_full_deck(...)  ONE blocking call (manager.py:440)
                                                                    build_slides_config -> loop per slide config -> palette -> page numbers -> prs.save
                                                                  phase "packaging" (manager.py:448): ZIP write, testzip, sha256 (bundle.py:62-79)
   READY -> native <a download> (ZIP) <------------------------- READY, expiresAt = now + 24 h (manager.py:468-471)
```

What the status JSON **already carries to the browser** (`ppt_jobs/routes.py:29-58`, parsed at `src/lib/ppt/jobs/types.ts:58-80,274-316`):

| Field | Meaning | Used by UI today? |
|---|---|---|
| `status` QUEUED / RUNNING / READY / FAILED / EXPIRED | state | yes |
| `phase` string | only `queued`, `rendering`, `packaging`, `ready`, `failed`, `expired` (manager.py:419,448,469,515) | yes, mapped by regex (`hook:234-243`) |
| `queuePosition` | 1-based place among queued jobs (manager.py:250-261) | **no, discarded** (`hook:245-256`) |
| `createdAt`, `startedAt`, `completedAt`, `expiresAt` | server timestamps | **no** |
| `slidesCount` | known **only after** rendering ends | only in the success toast |
| `artifactSize`, `etag`, `filename` | known at READY | filename only |
| `error.code`, `error.message`, `error.diagnosticId` | codes RENDER_FAILED, PACKAGE_FAILED, ASSET_VALIDATION_FAILED, ARTIFACT_TOO_LARGE, STORAGE_PRESSURE, BUNDLE_VALIDATION_FAILED, WORKER_DISPATCH_FAILED, INTERRUPTED_TWICE, ARTIFACT_INVALID (manager.py:495-530,406,651) | message only; **code and reference are discarded** (`hook:433-436`) |
| `warnings[]` | omitted slides, skipped media, champion cap | yes (`DeckWarnings.tsx`) |
| `deduplicated` (admission only) | identical request already running or ready (manager.py:224-229) | discarded |

What does **not** exist: any "slides built so far", any stage inside `rendering`, any percent. Inside Python the whole deck is one call (`manager.py:440`). The natural hook is the loop `for config_index, slide_cfg in enumerate(slides_config)` in `ppt-service/slide_templates.py:205` (end of loop `:399`, then `apply_theme_palette` `:405`, `add_page_numbers` `:408`, `prs.save` `:411`). The loop also has the per-entry plain label (`full_generation.py:264-267`).

Important wording trap for L2: the loop iterates **slide configs, not final slides**. One config can yield several slides (pagination for more than 10 people, visitors, weekly interleave, R&T with FFF; comments at `slide_templates.py:364-367`). So "84 of 130" counts configs and the finished deck may hold 273 slides. See decision D-L2-1.

### 2.3 How long each stage takes

| Stage | Known? | Evidence |
|---|---|---|
| Whole thing, click to READY | CLAIMED | "273 slides, 163 MB, 3m33s (213 s), two missing-media warnings" (`hotfix-final-plan.md:28,238,320`); ZIP on disk 162,815,051 bytes is VERIFIED, 213 s "is from a receipt" (ledger a12) |
| Collecting data in Next (before 202) | UNKNOWN | The route writes a breadcrumb file per step (`lib/ppt/auto-generate-step.ts:7-21`) but logs no durations |
| Waiting in queue | depends on others | 1 worker, queue limit 3 (`manager.py:118,232`) |
| Rendering (slides + media) | UNKNOWN split | Python logs `render_started`, `render_finished durationMs`, `package_started`, `ready` (`manager.py:431,450-455,475`) but I have no production access and no copy of them |
| Packaging (ZIP write, verify, hash of ~163 MB) | UNKNOWN | three passes over the file (`bundle.py:62-77`) |
| Download of the ZIP | browser-owned | streamed through Next (`jobs/[jobId]/download/route.ts`) |

Section 9 lists the exact read-only measurements to take on staging before building. Until then the L1 default is 210 s with a range of 3 to 4 minutes, flagged "re-measure".

### 2.4 What happens on leave, refresh, timeout, failure

| Event | Today | Evidence |
|---|---|---|
| User leaves the page or closes the tab | The **server job keeps running** (durable `job.json`, daemon worker, re-queued once after a restart; failed with INTERRUPTED_TWICE if it dies twice: `manager.py:561-592`). Browser polling stops (`hook:319-327`). The job id stays in `localStorage` under `ppt-generation:<chapterId>:<meetingDate>` (`usePptAutoGenerate.ts:52-54`, `hook:481-485`). | VERIFIED |
| Comes back to Slide Manager or Showrunner, same computer, same meeting date | `GenerateDeckPanel` calls `resume()` on mount (`:136-144`) and shows the status or the retained Download link. A READY job is kept, not auto-downloaded. | VERIFIED (`usePptGenerationJob.test.ts:399`) |
| Comes back via the **header dialog** | No resume call at all in `PptDownloadHeaderButton`. Progress is lost unless the user opens Slide Manager or Showrunner for the same date. | VERIFIED |
| Different browser or computer | Nothing shows; the pointer is browser-local. | VERIFIED |
| Refresh in PPT Builder | A pointer is stored (`usePptBuilderJobResume.ts:68-74`) and resumed (`ppt-builder/page.tsx:141-146`). | VERIFIED |
| Tab hidden | Polling pauses until visible (`hook:278-298`). Any timer based on a client counter would be wrong afterwards; use server timestamps. | VERIFIED |
| Network blip or HTTP 502 while polling | Polling **ends with an error** (`hook:386-392`, `:439-449`: "Unable to reach the PPT service"), although the server job is fine. | VERIFIED |
| Timeout | **None** on the client (polls forever) and **none** on the server render (blocking call, `manager.py:440`). A hung render blocks the single worker. M1 "6 minutes or less" is an acceptance target only (`hotfix-final-plan.md:245`). | VERIFIED |
| Failure | Hook shows the server message: "Presentation generation failed." etc. (`manager.py:497-511`). Panel shows 12px red text (`GenerateDeckPanel.tsx:287-291`) and a toast (`:178`). No Try Again button. A failed job is not reused, so a new press creates a fresh job (`store.py:147-151`). | VERIFIED |
| Expiry | READY lasts `PPT_JOB_RETENTION_SECONDS` = 86400 s in prod (`docker-compose.prod.yml:174`); then 410 "expired" (`hook:222-226`). Phase 2 T4 plans to raise it to 3 days, so copy must use `expiresAt`, never "24 hours". | VERIFIED |
| Cancel | No cancel endpoint exists. `reset()` only forgets the job in the browser (`hook:524-531`). The UI must not offer Cancel. | VERIFIED |

### 2.5 Defects found on the way (not part of the loader, listed so they are not lost)

| ID | Defect | Evidence | Handling |
|---|---|---|---|
| D-1 | Header dialog never renders `progress.error`, and `handleDownload` has no `try/catch`, so a failed generation is an unhandled promise rejection and the user sees nothing. | `PptDownloadHeaderButton.tsx:127-130,249-263` | Fixed inside L1 (the shared component shows the error). |
| D-2 | The "Presentation Type" select in the header dialog is never sent. `generate()` is called with only `{ meetingDate, chapterId }`. | `PptDownloadHeaderButton.tsx:72,129`; `usePptAutoGenerate.ts:15-30` has no deckType | Report only. Fixing it changes what decks get built, so it is not part of this spec. |
| D-3 | Button says "Download .pptx" but the artifact is a ZIP (ZIP-only downloads: `models.py:36-40`). | `PptDownloadHeaderButton.tsx:293` | L1 relabels to "Download Deck (ZIP)". |
| D-4 | `submit()` sets the label "Queued" for the whole Next-side preparation, before any job exists. | `hook:454` | L1 shows "Collecting your meeting data" for that window. |
| D-5 | In dark mode the current progress box uses red text (`text-primary`, 12px) on the dark card: contrast **3.12:1**, below the 4.5:1 minimum. | `GenerateDeckPanel.tsx:392`; computed in 3.6 | Removed by L1. |
| D-6 | No render timeout or watchdog: one hung deck stalls every later deck. | `manager.py:440` | Separate hardening item (section 10). |

---

## 3. User-Facing Design

Audience: a chapter admin or Showrunner who is not technical and may be on a phone. Three questions must always be answerable at a glance: **Is it working? How long? What do I do now?**

### 3.1 One Component, Two Sizes

`PptGenerationProgress` (new, presentational). Inputs are a plain view-model (stage, percent, percent kind, queue position, start time, slides count, size, expiry, error code and reference, warnings slot). It does not call any hook.

- **Full** (inside dialogs and the ready card): headline, bar with percent, detail line, time-left line, leave-the-page note.
- **Compact** (inline under a button, PPT Builder sticky bar): one line "Building your slides . About 45% . About 2 minutes left" and a thin bar. Tap to expand is not needed.

Layout rule: the card reserves its height from the first render so nothing jumps when stages change (`min-h`, ui-ux-pro-max `content-jumping`).

### 3.2 States and Exact Copy

Headings and button labels use Title Case (matches `DeckWarnings.tsx:24`); sentences are normal case. Body text 14px or larger, headline 16px; no essential information in 12px text (today's status line is `text-xs`).

| Stage | Headline | Detail line | Bar | Time line |
|---|---|---|---|---|
| Preparing (click until 202) | Collecting Your Meeting Data | Reading members, roles and slide settings. This takes a few seconds. | 2 to 4% | none |
| Waiting, position 1 | You're Next in Line | Another deck is being built. Yours starts as soon as it finishes. | holds at 5% | A deck usually takes about {low} to {high} minutes. |
| Waiting, position n | {n-1} Deck(s) Ahead of Yours | Decks are built one at a time. | holds at 5% | same |
| Building (L1) | Building Your Slides | This is the longest step. Photos, logos and videos are added as each slide is built. | 5% to 88%, estimated | About {m} minutes left. |
| Building (L2) | Building Your Slides | Now building: {slide name}. | 5% to 88%, measured | same, from real speed |
| Saving | Saving Your File | Checking the file and adding linked PowerPoint files. {N} slides. | 88% to 99% | Less than a minute left. |
| Ready | Your Deck Is Ready | {N} slides . {size} . built in {mm:ss}. Available until {expiry}. | 100% (static, full) | none |
| Taking long (elapsed over 1.3 x the upper estimate, or over 6 min) | Taking Longer Than Usual | Your deck is still being built. You can keep waiting or leave this page. | frozen at its last value | none |
| Lost contact | Reconnecting... | We lost contact with the server. Your deck is still being built here. | frozen | none |
| Failed | We Couldn't Finish Your Deck | {plain reason} {what to do} | removed | none |
| Expired | This Deck Is No Longer Stored | Decks are kept until {expiry}. Build it again to get a new file. | removed | none |

Time-line wording: more than 90 s left "About {m} minutes left"; 30 to 90 s "About a minute left"; under 30 s "Less than a minute left". Never "0 seconds" and never a countdown that hits zero while still running. With no history yet: "Usually takes about 3 to 4 minutes."

Percent wording: L1 shows "About 45%" with the caption "Estimate based on recent decks." L2 shows "45%" with no caption. Percent never goes down (keep a per-job maximum), never shows 100 before READY.

**Leave-the-page note** (shown while generating, text per surface, because "you will find it" must be true there):

| Surface | Text |
|---|---|
| Slide Manager, Showrunner, PPT Builder (they resume) | You can leave this page. Your deck keeps building on the server. Come back to this page on this computer and pick the same meeting date; the Download button will be here until {expiry}. |
| Header dialog (does not resume today) | Keep this window or tab open until the deck is ready. (Becomes the sentence above once L1+ item (b) is built.) |

**Ready card**: the one native Download link, styled as the primary button, label "Download Deck (ZIP)", under the warnings list, never auto-clicked. Helper text under it: "Unzip the file, then open main.pptx. Keep the presentations folder next to it." *(confirm wording with Khushi; the ZIP holds `main.pptx` plus `presentations/*.pptx` linked files, `bundle.py:60`)*. The browser shows its own progress for the 160 MB download; add one line: "Your browser downloads the file next. Large files can take a minute."

**Failure card**: error icon, headline, plain reason from the table below, "Try Again" button (re-submits the same inputs; creates a new job), and "Reference: {first 8 characters of the diagnostic id}. Quote this if you ask for help." The raw server text is never shown.

| Cause (code or HTTP) | Plain reason | What to do |
|---|---|---|
| RENDER_FAILED | A slide could not be built. | Try Again. If it fails again, send the reference to support. |
| ASSET_VALIDATION_FAILED | Some photos or files for this deck are missing or unreadable. | Check the warnings on the slides that use photos or videos, then Try Again. |
| ARTIFACT_TOO_LARGE | The finished deck is larger than the 5 GB limit. | Remove large videos from slides, then Try Again. |
| STORAGE_PRESSURE or HTTP 507 | The server is short of storage space. | Try again in a few minutes. |
| PACKAGE_FAILED, BUNDLE_VALIDATION_FAILED, ARTIFACT_INVALID | The deck was built but the download file could not be created. | Try Again. |
| WORKER_DISPATCH_FAILED | The deck could not be started. | Try Again. |
| INTERRUPTED_TWICE | The server restarted twice while building your deck. | Try Again. |
| HTTP 429 | Three decks are already waiting. | Try again in {Retry-After} seconds (button enables itself). |
| HTTP 502, 503, 504 | The deck service is temporarily unavailable. | Try Again in a minute. |
| HTTP 410 / EXPIRED | This deck is no longer stored. | Build it again. |
| anything else | Something went wrong while building your deck. | Try Again. |

### 3.3 Accessibility

| Requirement | How |
|---|---|
| Progress semantics | Use the existing `Progress` (`components/ui/progress.tsx:8-26`, Radix gives `role="progressbar"`, `aria-valuemin/max/now`). Add `aria-labelledby` = the headline and `aria-valuetext` = "Building your slides, about 45 percent, about 2 minutes left". When the percent is unknown (preparing, queued) omit `aria-valuenow`. |
| Announcements | One visually hidden `role="status" aria-live="polite" aria-atomic="true"` region. It speaks on **stage change** and at 25, 50, 75% only, never on every tick (polling is every 1 to 5 s). Failure uses `role="alert"`. Ready is announced once: "Your deck is ready. 273 slides, 163 megabytes." Focus is never moved automatically; the Download button is the next Tab stop. |
| Reduced motion | `motion-safe:animate-spin` on the spinner (static icon otherwise); bar uses `motion-reduce:transition-none`; no shimmer or pulse anywhere (today's `animate-pulse` goes). The percent still updates. Only one animated element per view (ui-ux-pro-max: animate 1 to 2 elements). `globals.css:339-341` only handles a seating variable, so this is new per-component. |
| Colour is never the only signal | Every state has an icon (Lucide, no emoji) and text: spinner, check, alert triangle, clock. |
| Targets | Download and Try Again are at least 44 px tall on phones (pattern already used: `min-h-[44px] sm:min-h-0`, `VideoUploadField.tsx:201`), 8 px gaps. |
| Keyboard | Download and Try Again are real `<a>` and `<button>`, visible focus ring (shadcn default), Esc closes a dialog without cancelling tracking. |
| Mobile 375 px | One column, `min-w-0 break-words`, no horizontal scroll, percent and time on one wrapped line; Compact variant used under buttons. |
| Numbers | `tabular-nums` for percent and time so digits do not jitter. |

### 3.4 Light and Dark Contrast (computed from `globals.css` tokens)

| Pair | Light | Dark | Verdict |
|---|---|---|---|
| `foreground` on `card` (percent, headline) | 17.74 | 14.77 | pass |
| `muted-foreground` on `card` (detail text) | 4.83 | 6.08 | pass; **never** put it on a `muted` fill (light 3.90 fails) |
| success text on success bg | 6.81 | 10.62 | pass |
| error text on error bg | 7.60 | 8.51 | pass |
| warning text on warning bg | 6.84 | 10.39 | pass |
| BNI red `primary` as **text** on card | 5.39 | **3.12** | fails in dark: never use red for text; use `foreground` |
| `primary` bar fill vs card | 5.39 | 3.12 | passes the 3:1 non-text rule |
| `primary` bar fill vs `muted` track | 4.35 | **2.72** | fails in dark: draw the track as `bg-muted` with a 1px `border-border` and always print the percent as text, so the bar is never the only carrier of the value |

Brand red can read as "error" to a non-technical person. The bar keeps the brand colour (consistent with the video upload bar) but every state also carries an icon and words; the failure card switches to the `status-error` tokens.

### 3.5 ui-ux-pro-max Guidance Applied

Commands run (read-only; `--persist` NOT used, nothing written to the repo): `search.py "<q>" --domain ux` for "loading progress", "long running task", "skeleton spinner", "accessibility reduced motion", "error feedback", "toast notification", "disabled state", "touch target", "color only indicator", "confirmation success feedback"; `--stack nextjs`, `--stack shadcn`, `--stack react` for loading, skeleton and aria-live; `--design-system "chapter management admin dashboard professional" -p "Kronos BNI"`.

| Rule returned | Severity | Applied as |
|---|---|---|
| Progress Indicators: show progress for multi-step processes (step indicator or bar) | Medium | Stage headline plus bar plus percent (3.2) |
| Loading States: never leave the UI frozen | High | Card appears at click with "Collecting Your Meeting Data", before the first poll |
| Reduced Motion / Excessive Motion: respect the media query, animate 1 to 2 elements | High | 3.3 |
| Error Feedback, Error Messages: show near the problem, announce with `role="alert"` | High | Failure card replaces the progress card in place, `role="alert"` |
| Error Recovery: give a clear next step | Medium | Try Again plus reason plus reference |
| Color Only: add icons or text | High | Icon plus text on every state |
| Touch Target 44 px, spacing 8 px | High / Medium | 3.3 |
| Success Feedback: no silent success | Medium | Ready card plus one-time announcement; toast alone is not enough (toasts auto-dismiss in 3 to 5 s, so the result stays in the card) |
| Content jumping: reserve space | High | Fixed `min-h` card |
| shadcn: use the components' built-in ARIA, match skeletons to content size | High / Medium | Use `Progress`, `Button`, `Card`; skeleton only for the preview image (add-on) |
| React: `aria-live="polite"` for dynamic updates | Medium | Status region |
| Next.js `loading.tsx` / Suspense | Medium | Not applicable: this is client polling, not route loading |
| Design-system query result | n/a | It returned a landing-page pattern ("Scroll-Triggered Storytelling"), a purple palette and Fira fonts. Not applicable to this admin app. Only the "Data-Dense Dashboard" cue (key facts in one compact card) and the pre-delivery checklist (no emoji icons, `cursor-pointer`, 150 to 300 ms transitions, 4.5:1 text, focus states, reduced motion, 375 / 768 / 1024 / 1440 px) were adopted. The app's BNI tokens win. |

---

## 4. Level 1: Frontend Only, Existing Job Status

No Python change, no API change, no database change. All needed data is already in the status JSON the browser receives (2.2).

### 4.1 L0 (only if you override the cut line)

Two files: `GenerateDeckPanel.tsx:396-408` and `PptDownloadHeaderButton.tsx:250-263`. Delete the 40/60/85 bar; show the stage word, the elapsed time from the first poll, "Usually takes about 3 to 4 minutes. Keep this window open." and, in the header dialog, render `progress.error` and wrap `handleDownload` in `try/catch` (D-1). About 40 lines, no hook change. It still needs its own staging proof by Tue 13:00 and cannot share the !404 SHA (D1, P56). **Not recommended.**

### 4.2 L1 Core

**Estimation model** (pure function, all constants in one file so they can be retuned after the speed investigation):

- `runMs` of a finished job = `completedAt - startedAt` (server clock, so tab hiding and refresh do not matter).
- History: last 5 `runMs` per chapter in `localStorage` key `ppt-generation-history:v1:<chapterId>` (wrap every access in `try/catch`, as the codebase does; a throwing or corrupt store falls back to the default). Ignore values under 5 s or over 30 min. Dedupe by job id.
- `estimate` = median of history, else `DEFAULT_RUN_MS = 210000` (from the 213 s receipt; flagged re-measure). `range` = min to max of history, else 180 s to 250 s.
- Percent: preparing `2 + 2 * min(t/8s, 1)`; queued 5; building `5 + 83 * min(runElapsed / (0.9 * estimate), 0.97)`; packaging `88 + 11 * min(packElapsed / (0.1 * estimate), 0.9)` where `packElapsed` is measured from the first poll that sees "packaging"; READY 100. Keep a per-job maximum so it never decreases.
- Time left = `max(estimate - runElapsed, 0)` mapped to the wording in 3.2.

**New files**

| File | Purpose | About |
|---|---|---|
| `src/lib/ppt/generation-progress.ts` | Pure model: `describeGeneration(view, now, history)`, duration history, `formatBytes` (decimal MB so 162,815,051 shows "163 MB", matching the notes), time wording, error-code-to-plain-text table | 200 lines |
| `src/components/ppt/PptGenerationProgress.tsx` | Presentational component, full and compact, a11y as 3.3, tokens only | 220 lines |
| `src/lib/ppt/__tests__/generation-progress.test.ts` | model tests (section 7) | 220 lines |
| `src/components/ppt/__tests__/PptGenerationProgress.test.tsx` | component tests | 200 lines |

**Modified files**

| File | Change |
|---|---|
| `src/hooks/usePptGenerationJob.ts` | Add **optional** fields to `GenerateProgress`: `startedAt`, `createdAt`, `queuePosition`, `expiresAt`, `artifactSize`, `errorCode`, `diagnosticId`, `deduplicated`, `submittedAtMs`. Copy them in `progressFromJob` (`:245-256`). On first READY observation, append `runMs` to history. Keep `phase` and `phaseLabel` exactly as now. Expose `retry()` that re-submits the last input. About +70 lines. |
| `src/hooks/usePptAutoGenerate.ts` | Pass `retry` through. +5 lines. |
| `src/components/ppt/GenerateDeckPanel.tsx` | Replace the inline status line and the fake bar in the popup (`:277-301`, `:390-410`) with the component; keep Slips Audit content and the single native Download link; keep `data-testid="generate-status-line"` text "Ready". |
| `src/components/ppt/PptDownloadHeaderButton.tsx` | Replace the fake bar (`:250-263`); show the failure card; wrap `handleDownload` in `try/catch` plus success toast; relabel to "Download Deck (ZIP)". |
| `src/app/(dashboard)/[chapterSlug]/ppt-builder/page.tsx` | Replace `genStatusLine` text at `:638-644` and `:1176-1178` with the compact variant; keep the existing `formatElapsed`. |
| `src/components/showrunner/MeetingBuildPanel.tsx` | Add compact variant next to "Generate deck" (now spinner only, `:229-233`). Optional: T5 deletes this file; skip it if T5 is within a week of L1. |
| Existing tests | `usePptGenerationJob.test.ts`, `GenerateDeckPanel.test.tsx`, `PptDownloadHeaderButton.test.tsx`, `DeckWarningSurfaces.test.tsx`, `MeetingBuildPanel.test.tsx` updated for new markup and new optional fields. |

**L1+ add-ons (each independent, each can be dropped)**

| Item | What | Risk |
|---|---|---|
| (a) Poll-failure tolerance | In `pollUntilTerminal` (`hook:378-419`) retry up to 5 consecutive failed polls or 502/503/504 with backoff, showing "Reconnecting..." before giving up. Removes the false error when the network blips. | Medium: touches the polling core; has its own tests. |
| (b) Header resume plus ready dot | `PptDownloadHeaderButton` calls `resume()` on mount (one GET only if a stored job exists) and shows a dot and updated `aria-label` when a deck is ready. Makes "leave this page, find it under Download PPT" true on every page. | Low-Medium: header is mounted on every page. |
| (c) Dedupe note | When admission says `deduplicated: true`: "A deck with these settings is already being built. Showing its progress." If it is already READY: "This deck was already built at {time}." | Low |
| (d) Preview panel text | `SlidePreviewPanel` and `SlideLinkPreview`: "Preparing preview, this can take up to a minute the first time", elapsed seconds, plain failure text with Retry (`SlidePreviewPanel.tsx:118-123`, `SlideLinkPreview.tsx:38`). | Low |
| (e) Video "Optimizing in the background" line | Show a small indeterminate "Optimizing video in the background" line while `waitForSlideVideoTranscode` polls (`VideoUploadField.tsx:109-128`). | Low |

### 4.3 Size, Risk, Freeze

| | Core | With add-ons a to e |
|---|---|---|
| Files | 4 new, 7 modified (+5 test files updated) | +4 modified |
| Lines | about 300 source, about 450 test | about +250 |
| MR tag | UI | UI |
| Builder effort (estimate) | about 1 working day for one builder; staging check about half a day | about 1.5 days |
| Risk | **Low-Medium.** Server and deck bytes untouched (fingerprint unchanged, so dedupe still works). Hot spots: the hook is shared by S1-S4; five test files mock `progress` minimally; T3/T5 will rewrite `GenerateDeckPanel` and `MeetingBuildPanel` (land L1 first and rebase them, or keep L1's footprint in those two files small, which this design does). | Medium (add-on a) |
| Rollback | `git revert` of one MR. No data to clean. `localStorage` history key is inert. | same |
| Before the Tue 13 Oct 20:00 freeze? | **No** (below the CUT LINE, `hotfix-final-plan.md:134,141`; not part of D1; breaks "one purpose per release"). Tue also has no tester slot: baseline 13:30, release 14:00-16:00, acceptance 16:30, rehearsal 17:30-19:00, last push 19:15 (`:105-121`). | n/a |
| Suggested timing | Build Thu 15 Oct on a worktree branch off `next` (Khushi merges to `next`, you release `main`), staging proof the same day, release in the next owner-chosen window. | |

---

## 5. Level 2: Real Per-Slide Percent From the PPT Service

### 5.1 Design

1. **Progress sink as a `ContextVar`**, the same pattern the repo already uses for themes (`theme_runtime.py:43,58-69`). New `ppt-service/progress_runtime.py` with `progress_context(sink)` and `report_progress(stage, done=None, total=None, label=None, slides_built=None)`. `report_progress` is a no-op without a sink and swallows every exception, so progress can never fail a render. This avoids changing the injectable renderer signature used by tests (`test_ppt_job_manager.py:154,205,296` pass fake `render(payload, path)` callables).
2. **Where it is called** (Python):
   - `full_generation.py:255` start: `preparing`; after `build_slides_config`, set `total = len(slides_config)`.
   - `slide_templates.py:205` loop: at the top of each iteration `building`, `done = config_index`, `label = _plain_slide_label(...)`, `slides_built = len(prs.slides)`. Also advance in the `except` branch (`:377-397`) so an omitted slide still counts.
   - Before `apply_theme_palette` (`:405`): `finishing`. Before `prs.save` (`:411`): `saving`.
   - `manager.py:456-463`: `packaging` around the bundle call. Optionally `bundle.py:184-187` reports bytes copied.
3. **Storage: in-memory on the manager**, a dict guarded by the existing `_state_lock`, cleared when the job ends (`manager.py` finally block, `:479-493`). No `job.json` change, no DB migration (jobs are not in Postgres).
   - *Why not persist*: `JobRecord.from_dict` requires the exact key set (`models.py:363`). A new key written by new code makes **old code reject the record** after a rollback; `store.list_records` would silently skip the job (`store.py:119`) and `get_job` would raise ValueError, not 404 (`routes.py:68-74`). Also `store.save` re-reads the whole request payload every call (`store.py:99-101`), too heavy for per-slide writes. A restart already re-queues the job (attempt under 2), so lost progress is harmless.
   - Single process (waitress, `app.py:47`; one worker enforced by `_PROCESS_WORKER_LOCK`, `manager.py:39,177-181`), so memory is shared by the request threads.
4. **API contract, flag-gated so deploy order never matters.** `GET /jobs/<id>?progress=1` adds
   ```json
   "progress": { "stage": "building", "done": 84, "total": 130, "slidesBuilt": 191,
                 "label": "Weekly Presentation", "updatedAt": "2026-10-14T10:02:11+00:00" }
   ```
   (`null` when absent). Without the flag the body is byte-identical to today, which keeps the exact-shape assertions in `test_ppt_job_routes.py:177,367` green and keeps an **old Next app working against a new ppt-service** (the old parser rejects unknown keys: `types.ts:103-121,265-272`). A **new Next app against an old ppt-service** works because the new parser treats `progress` as optional (as `warnings` already is).
5. **Next side**: `lib/ppt/jobs/client.ts:127-133` appends `?progress=1`; `types.ts` gets `PptJobProgress` and an optional `progress` key (allow any subset of the optional keys `warnings`, `progress` in `normalizeStatusRecord`); `route.ts` (`jobs/[jobId]/route.ts:83`) already passes the parsed job through. If T4's `deck-result` GET lands first, pass `progress` through `current` and **do not store it** in `PptDeckResult` (it is ephemeral).
6. **Hook and component**: `progressFromJob` maps `progress` into the view-model; `percentKind` becomes `measured`; poll no slower than every 2 s while RUNNING (cheap: an in-memory read, plus one auth check in Next).
7. **Percent weights** come from the staging timings in section 9 (placeholders until measured: preparing 2, building 70, finishing 3, saving 10, packaging 15). Inside `saving` and `packaging` (no counter) the bar eases by time; with the optional bytes-copied counter packaging becomes measured too.
8. **Time left** = blend of history and live speed: `elapsed / done * (total - done)` once `done` is at least 10% of `total`, else the L1 estimate. Entry cost varies (videos, many photos), so keep the word "about".

### 5.2 Files

| File | Change | About |
|---|---|---|
| `ppt-service/progress_runtime.py` (new) | ContextVar sink, `progress_context`, `report_progress` | 60 |
| `ppt-service/slide_templates.py` | 4 `report_progress` calls (loop top, except branch, before palette, before save) | +14 |
| `ppt-service/full_generation.py` | `preparing` and `total` | +8 |
| `ppt-service/ppt_jobs/manager.py` | wrap renderer in `progress_context`; `_set_progress`, `get_progress`; clear in `finally`; `packaging` marker | +45 |
| `ppt-service/ppt_jobs/routes.py` | `include_progress` in `_public_job` when `request.args.get("progress") == "1"` | +12 |
| `src/lib/ppt/jobs/types.ts` | `PptJobProgress` type and parser, optional key | +45 |
| `src/lib/ppt/jobs/client.ts` | `?progress=1` | +2 |
| `src/hooks/usePptGenerationJob.ts` | map progress, 2 s poll cap while RUNNING | +35 |
| `src/lib/ppt/generation-progress.ts` and the component | `measured` branch | +40 |
| Tests | see section 7 | about 330 |
| **Total** | **about 12 files, about 600 lines**, tag UI+API+Py | |

### 5.3 Size, Risk, Timing

- **Split into two MRs**: MR-L2a Python plus contract (flag-gated, invisible), MR-L2b Next types, client, hook, component. Merge back to back; ship in one release. The flag makes the blue-green swap window safe in either order.
- **Risk: Medium.** (1) `slide_templates.py` is a hot file touched by many deck tasks; keep the diff to the four calls and re-run the deck comparison baseline (Phase 2 T1) to show the output is unchanged. (2) Contract strictness, handled by the flag. (3) Percent accuracy: entries differ in cost, so label it "about" and calibrate weights from real timings. (4) The config-versus-slide count mismatch (D-L2-1).
- **Rollback**: revert both MRs; nothing persisted, so nothing to clean.
- **Timing**: after Wednesday and after L1 has run on a few real decks (it records the real durations that calibrate L2). Not before the freeze under any reading of the rules (`hotfix-final-plan.md:141`).

---

## 6. Acceptance Checks (Staging, `bni.letsdoitsmartly.com` = `next`)

Evidence rule: nothing is PASS on observation alone; each row names its evidence (screenshot, recording, status JSON, sampled values). Use a staging test chapter (a permanent one is ledger P53, not started). No containers, volumes or backups are left on staging; scratch runs on this PC use `--rm`. Take screenshots in light and dark.

| # | Check | Evidence | Pass when |
|---|---|---|---|
| A1 | Happy path, Slide Manager panel | Recording; Playwright sampler writing `aria-valuenow` + headline every second to CSV | Card appears within 1 s of the click; stages in order Preparing, (Waiting), Building, Saving, Ready; percent never decreases; 100 appears only when the Download link exists |
| A2 | Header one-click download | Same | Same; the progress card shows in the dialog |
| A3 | Showrunner Meeting Build panel | Screenshot | Compact progress is visible (was spinner only) |
| A4 | PPT Builder both buttons | Screenshot | Compact line with percent and time left |
| A5 | **Leave the page**: start, go to another page, wait 60 s, return to the same page and date | Status JSON of the job; job id unchanged; only one job created | Progress resumes at the right stage (not 0); elapsed counts from server `startedAt`; Download present at the end with `expiresAt` |
| A6 | Refresh mid-build | Recording | Same as A5 |
| A7 | Tab hidden 90 s | Recording | On return the percent matches the server stage; no stuck bar |
| A8 | Queue: build a second deck for another date while the first runs; then fill the queue | Screenshot | Second shows "You're Next in Line"; with 3 queued the 429 message shows with a working Try Again after `Retry-After` |
| A9 | Real failure: disable all slides on the Test chapter and generate | Screenshot; job status shows FAILED, code | Failure card with plain reason, a reference, **Try Again creates a new job**. In the header dialog the error is now visible (D-1) |
| A10 | All error codes (mocked status via Playwright route intercept) | One screenshot per code | Each code in 3.2 shows its plain text; no raw server message, no path |
| A11 | Reduced motion (browser emulation `prefers-reduced-motion: reduce`) | Screenshot plus DOM class check | No spinning, pulsing or sliding; percent still updates |
| A12 | Screen reader (Windows Narrator) | Notes | Stage changes announced once each; no per-second chatter; error announced once; Ready announced once |
| A13 | Light and dark, 375 px and 1440 px | Four screenshots per state | No raw colours, no horizontal scroll, essential text 14px or larger, targets 44 px on phone, contrast table in 3.4 holds |
| A14 | Keyboard only | Recording | Tab reaches Download and Try Again, focus ring visible, Esc closes the dialog and polling continues |
| A15 | Estimate quality (L1) | Three runs; table of estimate versus actual | After 3 runs the shown time left is within 30% of reality; first run shows the "usually 3 to 4 minutes" wording, never a fake exact number |
| A16 | No regression | Job fingerprint for identical inputs before and after; downloaded ZIP list | Same fingerprint (dedupe still works); exactly one download per click; deck slide count and warnings match the previous deck |
| A17 | Network blip, add-on (a) | Offline 20 s mid-build | "Reconnecting..." then recovery, no error card |
| A18 | Header resume, add-on (b) | Recording | Ready dot appears on another page; job found after refresh |
| **L2 only** | | | |
| A19 | Measured percent | Python log versus UI samples | Percent follows `done / total`; monotonic; `total` equals the config count logged |
| A20 | Mixed versions (before the swap, or by running old and new side by side on this PC with `--rm`) | Status JSON | New Next with old Python: no error. Old Next with new Python: no error, no `progress` key |
| A21 | Output unchanged | Deck comparison (Phase 2 T1) or slide XML hashes | Decks built with and without the sink are identical |
| A22 | A sink that raises | Unit test plus staging log | Render still succeeds |

---

## 7. Test List

### L1 (vitest)

Model, `generation-progress.test.ts` (node):
1. Preparing: determinate small percent, headline "Collecting Your Meeting Data".
2. Queued: position 1 gives "You're Next in Line"; position 3 gives "2 Decks Ahead of Yours"; percent holds at 5.
3. Building: percent at 0, half and full estimate; never at or above 88 before packaging; after the estimate, frozen with the "Taking Longer Than Usual" flag; per-job maximum keeps it monotonic when inputs jump back.
4. Packaging: 88 to 99; slide count shown; READY = 100 only.
5. Time wording thresholds (more than 90 s, 30 to 90 s, under 30 s, no history).
6. Server timestamps: with fake timers, hiding the tab for 5 minutes then showing it gives the right remaining time (no client counter).
7. History: median of last 5; drops values under 5 s or over 30 min; dedupes by job id; corrupt JSON and throwing `localStorage` fall back to the default.
8. `formatBytes(162_815_051)` equals "163 MB".
9. Error table: every known code maps to plain text; unknown code gives the generic text; a message containing a path or "Traceback" is never shown.

Component, `PptGenerationProgress.test.tsx` (jsdom):
10. `role="progressbar"` with `aria-valuenow` equal to the visible percent; `aria-valuetext` non-empty; no `aria-valuenow` when unknown.
11. Live region: 10 ticks in the same stage give one announcement; a stage change gives one more; failure uses `role="alert"`.
12. Ready: exactly one `<a download>`; `HTMLAnchorElement.prototype.click` never called; warnings render before the link.
13. Failure: reason, reference (8 characters) and Try Again; click calls the handler once; 429 button disabled until the countdown ends.
14. Reduced motion: with `matchMedia("(prefers-reduced-motion: reduce)")` true there is no element with an unguarded `animate-*` class (spinner uses `motion-safe:`).
15. Tokens only: the component source contains no `text-(red|green|emerald|amber|blue|gray)-\d` or hex colours.
16. Renders with a minimal `{ phase, phaseLabel }` progress (the shape existing mocks pass).

Hook, `usePptGenerationJob.test.ts`:
17. New optional fields copied from status; absent fields stay undefined.
18. Duration recorded once per job on first READY observation; not again on resume of an old READY job.
19. Existing cases still pass unchanged (labels, no auto-download, storage lifecycle, 410 handling).
20. `retry()` re-submits the last input and creates a new job.
21. Add-on (a): two failed polls then success continues with "Reconnecting..."; six consecutive failures end in the error state.

Surfaces:
22. `GenerateDeckPanel`: status line still reads "Ready"; one Download link; no fake percent literals; Slips Audit content unchanged.
23. `PptDownloadHeaderButton`: failure shows the failure card and does not throw an unhandled rejection; success shows Download.
24. PPT Builder: compact line renders in both places; `MeetingBuildPanel` shows compact progress.

### L2

Python (`ppt-service/tests`, extending `test_ppt_job_manager.py` and `test_ppt_job_routes.py`; new `test_progress_runtime.py`, `test_full_generation_progress.py`):
25. `report_progress` without a sink is a no-op; a sink that raises does not fail the render.
26. A 5-config fake build emits `done` 0..4 monotonic, `total` 5, and still advances for a config that is omitted by the `except` branch.
27. Manager exposes progress while a fake renderer runs and clears it at READY, FAILED and recovery.
28. Route: with `?progress=1` the body has `progress`; without it the body equals today's exact shape (existing assertions at `test_ppt_job_routes.py:177,367` unchanged).
29. Fake `render(payload, path)` renderers still work (contract unchanged).
30. Deck output with and without a sink is identical (slide parts compared).

TypeScript:
31. `types.test.ts`: status with `progress`, without it, with `warnings` only, with both; malformed progress (percent out of range, done above total, non-string label) rejected or dropped to null by a documented rule; unknown stage mapped to generic "working".
32. `client.test.ts`: `getPptJob` requests `?progress=1`.
33. Hook: measured percent used when present; L1 estimate otherwise; poll delay capped at 2 s while RUNNING.

Commands: `npx vitest run <files>`, `npx tsc --noEmit`, `npm run lint`, Python tests with the repo's pytest setup (`ppt-service/tests`).

---

## 8. Decisions For You (defaults apply if you say nothing)

| # | Decision | Recommended default |
|---|---|---|
| D-A | Ship L1 before the Tue 20:00 freeze? | **No.** After Wednesday. |
| D-B | Is an estimated percent acceptable in L1 ("About 45%", marked as an estimate)? | Yes. L2 replaces it with a measured one. |
| D-C | Build L1 core only, or core plus add-ons a to e? | Core plus (a), (b), (c). Add-ons (d), (e) later. |
| D-L2-1 | Wording for Level 2: your example "Building slide 84 of 264" needs a final slide count the service cannot know until the end (configs expand into several slides). Options: (1) "Building Your Slides, 65%. Now: Champions" (recommended); (2) "Slide 191 of about 273" using slides built so far over the last deck's count; (3) "Section 84 of 130". | Option 1 |
| D-D | The "leave this page" promise on the header dialog | Tell the truth now ("keep this window open"); upgrade when add-on (b) ships |
| D-E | Wording of the ZIP helper text under Download | Confirm with Khushi |
| D-F | Cancel button | None. No server cancel exists (section 10) |

---

## 9. Measurements To Take Before Building (read-only, staging)

| # | Measure | How | Why |
|---|---|---|---|
| M-1 | Time from click to the 202 response | Browser network timing, 3 runs on the Test chapter | Calibrates the "Collecting your meeting data" wording |
| M-2 | Render and packaging split of a real deck | ppt-service log events `render_started`, `render_finished durationMs`, `package_started`, `ready` for one job (`manager.py:431,450-455,475`), or `startedAt`/`completedAt` from the status JSON for the total | Percent bands (L1) and weights (L2) |
| M-3 | Configs versus final slides | One-off count of `len(slides_config)` versus `slidesCount` on the Test chapter; L2 logs it | Decides D-L2-1 |
| M-4 | Run time with and without videos | Two Test-chapter decks | Shows how much `runMs` varies, i.e. how wide the "usually X to Y" range must be |
| M-5 | Repeat after backlog item 7 (deck size and speed) | Same steps | Re-tune `DEFAULT_RUN_MS` |

---

## 10. Not In Scope, Follow-Ups

1. **Cancel**: needs a `DELETE /jobs/<id>` and a flag checked between configs (easy once L2's per-config hook exists). Separate item with its own risk review.
2. **Render watchdog** (D-6): fail a job that runs longer than a limit so one hung deck cannot block the queue. Separate hardening item; not part of the loader.
3. **Preview and transcode** (S6, S8): L1 add-ons (d), (e) cover wording only; real progress would need new endpoints.
4. **Layouts editor export** (S7): change the toast text to "Building your presentation, this can take a minute" when someone touches that file.
5. **Header "Presentation Type" select not sent** (D-2): report only; fix needs a decision on which deck types exist.
6. **Phase 2 alignment**: T4's `useDeckResult` poll (2 to 5 s) should read the same view-model; `GenerateDeckCard` (T5) embeds `PptGenerationProgress`; T6's omitted-slides list sits in the component's warnings slot above the Download button, as T6 already specifies (`phase2-change-plan.md:361`).

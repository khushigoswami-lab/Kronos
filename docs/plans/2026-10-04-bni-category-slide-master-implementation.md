# Reusable chapter slide masters implementation

**Goal:** Give every chapter a ready meeting deck and categorized, typed masters. Branding is set once; admins choose a visual variant, enter content, preview and apply. Existing saved decks and records remain intact.

**Design:** Follow `2026-10-04-bni-category-slide-master-ux.md`. Extend chapter-owned MasterLayout and existing exact-revision apply. Use an additive source catalog and optional managed-layout metadata; no new database subsystem or forced existing-chapter reseed.

## 1. Typed catalog and geometry

- Keep the tested optional schema/helper in `src/lib/ppt/master-layout.ts` and `managed-layout-geometry.ts`.
- Add `src/lib/ppt/managed-layout-catalog.ts` and focused tests: category names, compatible renderer families, real typed fields, no private assets, independent returned documents, correct full-slide video geometry.
- Provide the four agreed video variants, image/title variants and useful defaults for member, recognition and list families based on the current deck. Preserve real data and pagination.

## 2. Shared resolution and rendering

- Integrate geometry into chapter theme composition and the existing shared chapter-layout resolver. Managed layouts opt in for every chapter, including Kronos; legacy documents keep current precedence and behavior.
- Canvas and unsaved preview use the same resolved content boundaries as export. Store the base document; never apply the affine transform twice or persist chapter chrome as content.
- Python rendering suppresses chapter chrome and fallback titles for full-slide video. Branded layouts retain their reserved bands. Prove geometry and suppression with actual generated PPT structure/media fixtures.
- Validate impossible branding/content geometry before apply with actionable errors; maintain authorization and chapter asset ownership.

## 3. Default journey and picker

- Replace the new-layout dialog's generic static choices with a category/variant picker using the catalog and visual thumbnails. A compatible default is preselected; custom name is optional. Advanced blank/custom layouts remain available.
- Make compatible defaults available from the originating Slide Manager row while retaining its chapter and selected slide. Reuse save/apply and origin navigation.
- New chapter or explicit starter setup gets useful chapter-owned default masters and starter links. Existing chapters receive available choices without overwriting saved links.

## Delivery

Root owns the catalog contract, integration and release lane. Bounded AGY workers own UI labour in isolated worktrees after the concrete catalog interface is ready. Keep exclusive leases. Use focused RED/GREEN tests for changed behavior, one independent review, required CI and separate source/review/merge/deploy/activation/acceptance receipts.

Accept only after real chapter-admin category selection, content entry, unsaved preview, save without apply, apply, reload and generate/download pass. Check full-slide and branded video, large header/footer geometry, member/recognition pagination and chapter isolation. Use the existing protected pre/post capture and scratch-restore checks; retain successful prior deck evidence.

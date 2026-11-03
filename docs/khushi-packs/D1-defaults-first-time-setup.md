# Task pack D1: First-time defaults setup (Super Admin)

For: Khushi. Written by the Kronos review session. Risk: Medium (a new Super Admin write that creates an immutable defaults version; no schema, migration, permission or dependency change; it refuses wherever a defaults version already exists). Merge: by our review job after its review.

Target: see 00-INDEX.md

Do everything below in order. Everything you need is in this file. If something here does not match what you see in the code, follow **"If you get stuck"** at the end; do not guess.

What this pack does, in plain words: at present a database with no role-defaults version makes every chapter creation fail with HTTP 503 ("Role defaults have not been configured"), and the only way out is a developer script that cannot run in the production image. This pack gives the Super Admin a **Set Up Defaults** button (Global Settings, card "Role defaults for future chapters") that creates **version 1** from the built-in role catalog exactly as it stands, makes it the active version, and so ends the 503. Wherever any defaults version already exists, the action is refused (409) and changes nothing. This pack makes **no role decision**: it does not trim, filter or edit the role list, and it does not depend on pack 10.

Work order:

| Step | Task | Section |
|---|---|---|
| 1 | Branch setup and base check | §2 |
| 2 | Write all the tests (five new files, one edit); run them on the unchanged code (red receipts) | §5, §6a |
| 3 | Make the code change (three new files, three edits) | §4 |
| 4 | Rerun: new tests green, regression set green, database suites green | §6b, §6c, §6d |
| 5 | lint, tsc, build; commit locally; mutation proofs; push; MR with the card | §6e, §6f, §7, §8 |

## 0. Standing rules (owner rules; they apply to every step)
- Dependencies are pinned. This pack adds **no** dependency and changes neither `package.json` nor `package-lock.json`.
  If you ever need to install, it is `npm ci`, never `npm install`.
- Work only in a worktree under `.worktrees/`, sharing the main checkout's existing `node_modules` the way you do for
  your other worktrees. Don't run a separate install in the worktree. Remove the worktree after the MR merges.
- Never run the manual CI jobs `seed-modules-next` or `cleanup-next-disk`.
- No SQL, no seed script and no data change against staging or production. No production logins. The only database this
  pack touches is a throwaway PostgreSQL container on your own machine (§6d), removed when you're done. Do not run
  `scripts/seed-role-default-version.ts` anywhere.
- Don't run the whole unit suite locally (host capacity rule). The MR pipeline's `unit-tests` job runs it.
- Never merge, never set auto-merge ("merge when pipeline succeeds"), never rebase after review starts, never push to
  `main` or `next`.
- Title Case for every visible button, heading-like label and message text you add, exactly as given in this pack. Never
  truncate data. Role names and slugs are copied exactly as the catalog has them (no matching, no changing).

## 1. Why, and what the Super Admin gets

Facts, all re-read at the pack floor (§2):
- Chapter creation copies the **active** role-defaults version from the database. With no active version it throws
  `RoleDefaultError("Role defaults have not been configured. Contact the platform administrator and retry creation.", 503)`
  (`src/lib/roles/role-default-versions.ts:142-143`), which rolls the whole creation back.
- No migration, CI job or deploy step creates the first version. Only `scripts/seed-role-default-version.ts --apply` does, and
  the production image does not contain that script (`Dockerfile` copies only `public`, `.next/standalone`, `.next/static`,
  `prisma` and the prisma client folders). The admin editor's empty state is a sentence with no button.
- The built-in role catalog is `DEFAULT_ROLES` in `src/lib/role-defaults.ts` (twin file `src/lib/role-defaults.mjs`, identical).
  Recounted at the floor: **34 roles and 44 slide links** (3 roles have no links; 7 links have no `templateKey` of their own).
  This pack builds version 1 from that list exactly as it is: no trim, no allow-list.
- A defaults version is immutable: database triggers reject any update or delete of a version, its roles and its links
  (`prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql`, lines 141-188). A later change is always a
  **new** version.

| Situation | What happens |
|---|---|
| No defaults version exists; Super Admin opens Global Settings | The card "Role defaults for future chapters" says "Role Defaults Have Not Been Set Up Yet. New Chapters Cannot Be Created Until This Is Done." and offers **Set Up Defaults**. |
| Super Admin presses **Set Up Defaults** | A confirmation line appears: "Create Version 1 From The Built-In Role List? It Applies To Chapters Created Afterwards. Existing Chapters Are Not Changed." with **Create Version 1** and **Cancel**. |
| Super Admin presses **Create Version 1** | Version 1 is created from the 34 roles and 44 links, becomes the active version, and the normal editor appears on the same page (it shows "Version 1" and "34 roles · 34 enabled · 44 slide links"). New chapters are created normally from then on. |
| Any defaults version already exists and one is active | The editor is shown and there is no Set Up Defaults button. If the API is called anyway it answers 409 "Role defaults are already configured." and changes nothing. |
| Defaults versions exist but none is active (only an administrator can repair this) | The page only knows "no active version", so the setup card is still shown. Pressing Create Version 1 answers 409 "Role defaults require administrator recovery before initial setup.", the card shows that message, nothing is created, and chapter creation keeps returning 503 until an administrator repairs the active pointer. |
| Two Super Admins press it together | One creates version 1; the other gets 409 and the page switches to the editor. |
| The caller is not a live, active Super Admin | 401 or 403 before anything is read or written. |

Out of scope (do not add): a role-list change or choice, a trim to 27 roles, an allow-list, a Kronos option in the app, an
audit-log row, a change to the 503 text, any schema or migration change, a new platform action, a change to
`copyActiveRoleDefaults` or to the editor `src/components/admin/RoleDefaultsEditor.tsx` (pack D3a edits that file).

Why this pack goes before D2: only because their files overlap. `src/lib/roles/role-default-versions.ts` is shared by D1, D2
and D6, and D2 will edit the same area later. D1 adds one self-contained function there and changes nothing else in the
file, so D2 can follow it without a conflict.

## 2. Branch and base

This pack is checked against a **floor** commit, not an exact base, because `next` moves as other default-slides packs
merge before you start: floor = `1b3256ce0d8094854913e7c574745ebf913ffa6f`. From the main checkout, in git-bash:
```bash
git fetch gitlab
git merge-base --is-ancestor 1b3256ce0d8094854913e7c574745ebf913ffa6f gitlab/next && echo FLOOR-OK
test -z "$(git diff --stat 1b3256ce0d8094854913e7c574745ebf913ffa6f gitlab/next -- \
  src/lib/roles/role-default-versions.ts src/hooks/useRoleDefaults.ts src/components/admin/RoleDefaultsPanel.tsx \
  src/hooks/__tests__/useRoleDefaults.test.tsx src/lib/role-defaults.ts src/lib/role-defaults.mjs src/lib/ppt-slides.ts \
  src/lib/roles/role-default-validation.ts src/lib/roles/role-default-manifest.ts src/lib/roles/default-version-contract.ts \
  src/lib/roles/canonical-default-source.ts src/lib/roles/chapter-provisioning.ts src/lib/roles/chapter-provisioning-contract.ts \
  src/lib/roles/role-definition-mutations.ts src/lib/ppt/designation-template-registry.ts src/lib/authorization/chapter-action.ts \
  src/app/api/admin/role-defaults/route.ts src/app/api/admin/role-defaults/versions/route.ts \
  src/app/api/admin/role-defaults/__tests__/route.test.ts src/app/admin/global-settings/page.tsx \
  src/lib/roles/__tests__/role-default-versions.pg.test.ts src/lib/roles/__tests__/chapter-provisioning.pg.test.ts \
  src/app/api/chapters/__tests__/provisioning.pg.test.ts prisma/schema.prisma \
  prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql vitest.config.ts tsconfig.json Dockerfile \n  scripts/seed-role-default-version.ts src/lib/seedRoleDefaults.ts src/lib/ppt/bundle.ts)" && echo ANCHORS-OK
```
- `FLOOR-OK` **and** `ANCHORS-OK` must both print. Paste the output in card line 1. The 31 files in the `git diff` are every
  existing file this pack edits (the first four) or reads its facts from; if any of them changed after the floor, this
  pack may no longer fit. Anything else printed, or a missing line, means STOP: follow "If you get stuck" (base moved).
  (`src/components/admin/RoleDefaultsEditor.tsx` is deliberately not in the list: pack D3a edits it, and this pack only
  needs its props and texts, which the Panel test checks.)
- If both print, create the branch from the **current** `gitlab/next`:
```bash
git worktree add -b feat/defaults-first-time-setup .worktrees/defaults-first-time-setup gitlab/next
cd .worktrees/defaults-first-time-setup
git log -1 --format=%H   # write this SHA in your MR description as "Branched from"
```
- Recount the catalog at this base (card line 3). Both commands must print `34 44` on each of the two lines:
```bash
for f in src/lib/role-defaults.ts src/lib/role-defaults.mjs; do echo "$(grep -cE '^\s*slug: "' $f) $(grep -c 'slideId: "' $f)"; done
```
  If you see other numbers the catalog changed after the floor: STOP (same "base moved" rule).
- Run every later command inside that worktree. Share the main checkout's `node_modules` as you do for your other
  worktrees; don't run `npm install`.
- This MR is independent of the security work and of pack 10: it branches from `gitlab/next` and targets `next`.

## 3. Files you may change (only these 12)
| # | File | New/edit | What |
|---|---|---|---|
| 1 | `src/lib/roles/catalog-default-source.ts` | new | Builds the version 1 draft from `DEFAULT_ROLES` (§4a). Server only. |
| 2 | `src/lib/roles/role-default-versions.ts` | edit | One import and one new function `initializeRoleDefaultsFromCatalog` (§4b). |
| 3 | `src/app/api/admin/role-defaults/initial-setup/route.ts` | new | `POST`, Super Admin only (§4c). |
| 4 | `src/hooks/useRoleDefaults.ts` | edit | New hook `useInitializeRoleDefaults` (§4d). |
| 5 | `src/components/admin/RoleDefaultsSetupCard.tsx` | new | The card with the button and the confirmation (§4e). |
| 6 | `src/components/admin/RoleDefaultsPanel.tsx` | edit | Shows the setup card while no version exists (§4f). |
| 7 | `src/lib/roles/__tests__/catalog-default-source.test.ts` | new | Node tests (§5a). |
| 8 | `src/app/api/admin/role-defaults/initial-setup/__tests__/route.test.ts` | new | Node tests (§5b). |
| 9 | `src/components/admin/__tests__/RoleDefaultsSetupCard.test.tsx` | new | Component tests, dom project (§5c). |
| 10 | `src/components/admin/__tests__/RoleDefaultsPanel.test.tsx` | new | Panel tests, dom project (§5d). |
| 11 | `src/hooks/__tests__/useRoleDefaults.test.tsx` | edit | One import and one new `describe` (§5e). |
| 12 | `src/lib/roles/__tests__/role-default-initial-setup.pg.test.ts` | new | Real PostgreSQL tests (§5f). |

Don't touch anything else. In particular: not `src/components/admin/RoleDefaultsEditor.tsx` or its test (pack D3a), not
`copyActiveRoleDefaults` or any other function of `role-default-versions.ts`, not the Prisma schema or migrations, not
`src/lib/authorization/chapter-action.ts`, not `scripts/seed-role-default-version.ts`, not `vitest.config.ts`,
`package.json` or `package-lock.json`, and not the existing pg tests.

## 4. The exact code

Create the three new source files exactly as shown (§4a, §4c, §4e) and apply the three diffs (§4b, §4d, §4f). To apply a
diff, save it to a file and run `git apply <file>`, or make the same edits by hand; each diff was checked to apply to the
floor's files with `git apply --check`.

### 4a. New file `src/lib/roles/catalog-default-source.ts`
```ts
import { createHash } from "node:crypto";
// Explicit .ts: src/lib/ also holds a twin role-defaults.mjs, and an extension-less import can pick either file.
import { DEFAULT_ROLES, type DefaultRole } from "../role-defaults.ts";
import { CANONICAL_DESIGNATION_TEMPLATES, SLIDE_SPEC_MAP } from "../ppt-slides";
import { roleDefaultDraftSchema, type RoleDefaultDraft } from "./role-default-validation";

/** Stored in RoleDefaultVersion.sourceKind (a plain string column: no enum, no migration). */
export const CATALOG_ROLE_DEFAULT_SOURCE_KIND = "CATALOG_STANDARD";
/** Stored in RoleDefaultVersion.sourceReference. */
export const CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE = "role-catalog";

/**
 * Builds the defaults version 1 draft from the built-in role catalog (DEFAULT_ROLES) exactly as it stands: every
 * catalog role, enabled, in catalog order, with its slide links. No trim and no allow-list. The result goes through
 * the same validator as every published version, so a catalog the validator rejects throws instead of being stored.
 * Server only (node:crypto): never import this file from a component.
 */
export function buildCatalogRoleDefaultDraft(roles: readonly DefaultRole[] = DEFAULT_ROLES): RoleDefaultDraft {
  // The validator accepts zero roles; an immutable empty version 1 would leave every new chapter without roles.
  if (roles.length === 0) throw new Error("The role catalog is empty. No defaults version was built.");
  const templates = roles.map((role, index) => ({
    slug: role.slug,
    name: role.name,
    displayOrder: index + 1,
    isEnabled: true,
    allowMultiple: role.allowMultiple,
    frequency: role.frequency,
    displayMode: role.displayMode,
    // The same defaults the database applies to a role created without these fields (RoleDefinition.maxPerSlide 8, no page cap).
    maxPerSlide: role.maxPerSlide ?? 8,
    maxSlidePages: role.maxSlidePages ?? null,
    mappings: role.slideMappings.map((link) => ({
      slideKey: link.slideId,
      displayOrder: link.displayOrder,
      displayMode: role.displayMode,
      // The same fallback order the role editor uses (role-definition-mutations.ts saveMaps).
      templateKey: link.templateKey ?? SLIDE_SPEC_MAP.get(link.slideId)?.templateKey ?? CANONICAL_DESIGNATION_TEMPLATES[link.slideId],
    })),
  }));
  // Later versions must keep this value (publishRoleDefaults compares it), so it depends only on the catalog content.
  const sourceManifestHash = createHash("sha256").update(JSON.stringify(templates), "utf8").digest("hex");
  return roleDefaultDraftSchema.parse({ templates, blueprints: [], sourceManifestHash });
}
```
- The import has the explicit `.ts` on purpose: `src/lib/` holds `role-defaults.ts` **and** `role-defaults.mjs`, and an
  extension-less import can resolve to either one depending on the tool.
- This file uses `node:crypto`. Never import it from a component or from `src/hooks`.
- The `templateKey` fallback is the same order the role editor uses (`src/lib/roles/role-definition-mutations.ts`,
  `saveMaps`): the link's own key, then the slide spec's key, then `CANONICAL_DESIGNATION_TEMPLATES`.

### 4b. Edit `src/lib/roles/role-default-versions.ts`
```diff
diff --git a/src/lib/roles/role-default-versions.ts b/src/lib/roles/role-default-versions.ts
index 65c758f..ae166a3 100644
--- a/src/lib/roles/role-default-versions.ts
+++ b/src/lib/roles/role-default-versions.ts
@@ -5,6 +5,7 @@ import { roleDefaultDraftSchema, roleDefaultPublishSchema, type RoleDefaultDraft
 import type { PublishRoleDefaultsInput, RoleDefaultSnapshot } from "./default-version-contract";
 import { prepareCanonicalRoleDefaultDraft } from "./canonical-default-source";
 import { createRoleDefaultManifestHash } from "./role-default-manifest";
+import { buildCatalogRoleDefaultDraft, CATALOG_ROLE_DEFAULT_SOURCE_KIND, CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE } from "./catalog-default-source";
 import { DEFAULT_STARTER_SLIDE_KEYS, SLIDE_CATALOG } from "../ppt-slides";
 
 export class RoleDefaultError extends Error {
@@ -103,6 +104,23 @@ export async function bootstrapCanonicalRoleDefaults(source: { roleJson: string;
     return accepted;
   });
 }
+/**
+ * First-time setup: creates defaults version 1 from the built-in role catalog and makes it the active version.
+ * Only where NO version exists at all; otherwise it refuses with 409 and changes nothing. Never edits a version.
+ */
+export async function initializeRoleDefaultsFromCatalog(actorUserId: string, db: PrismaClient = prisma): Promise<RoleDefaultSnapshot> {
+  const draft = buildCatalogRoleDefaultDraft();
+  return serializable(db, async (tx) => {
+    await requireActiveSuperAdmin(tx, actorUserId); await lockSettings(tx);
+    const settings = await tx.platformSettings.findUnique({ where: { id: "singleton" }, select: { activeRoleDefaultVersionId: true } });
+    if (settings?.activeRoleDefaultVersionId) throw new RoleDefaultError("Role defaults are already configured.", 409);
+    if (await tx.roleDefaultVersion.count()) throw new RoleDefaultError("Role defaults require administrator recovery before initial setup.", 409);
+    const accepted = await insertSnapshot(tx, draft, { versionNumber: 1, actorUserId,
+      sourceKind: CATALOG_ROLE_DEFAULT_SOURCE_KIND, sourceReference: CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE });
+    await tx.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: accepted.versionId, updatedBy: actorUserId } });
+    return accepted;
+  });
+}
 export async function publishRoleDefaults(input: PublishRoleDefaultsInput, actorUserId: string, db: PrismaClient = prisma): Promise<RoleDefaultSnapshot> {
   const { baseVersionId, ...draft } = roleDefaultPublishSchema.parse(input);
   return serializable(db, async (tx) => {
```
Rules the review checks: the new function sits directly after `bootstrapCanonicalRoleDefaults` and before
`publishRoleDefaults`; nothing else in the file changes; it uses `serializable`, `requireActiveSuperAdmin`, `lockSettings`
and `insertSnapshot` exactly as `bootstrapCanonicalRoleDefaults` does (so the database sealing triggers are satisfied:
version and components are written in one transaction); it never moves an existing pointer and never edits a version.

### 4c. New file `src/app/api/admin/role-defaults/initial-setup/route.ts`
```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { initializeRoleDefaultsFromCatalog, RoleDefaultError } from "@/lib/roles/role-default-versions";

// The only accepted body. It names what is being set up, so a stray or forged POST cannot trigger it by accident.
const setupRequestSchema = z.object({ source: z.literal("role-catalog") }).strict();

export async function POST(request: NextRequest) {
  const access = await authorizePlatformAction(await auth(), "role-defaults.manage");
  if (!access.ok) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON request" }, { status: 400 }); }
  const parsed = setupRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid initial setup request", details: parsed.error.issues }, { status: 400 });
  try {
    return NextResponse.json({ data: await initializeRoleDefaultsFromCatalog(access.actor.userId) }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof RoleDefaultError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Role defaults initial setup failed", error);
    return NextResponse.json({ error: "Role defaults could not be set up. Try again." }, { status: 500 });
  }
}
```
- It reuses the existing platform action `role-defaults.manage` (Super Admin only, checked against the live database row).
  There is no new action, so `chapter-action.ts` and the role matrix tests stay unchanged.
- Only the body `{"source":"role-catalog"}` is accepted; everything else is a 400 and nothing runs.

### 4d. Edit `src/hooks/useRoleDefaults.ts`
```diff
diff --git a/src/hooks/useRoleDefaults.ts b/src/hooks/useRoleDefaults.ts
index 0cbbfec..4ec4a11 100644
--- a/src/hooks/useRoleDefaults.ts
+++ b/src/hooks/useRoleDefaults.ts
@@ -36,3 +36,23 @@ export function usePublishRoleDefaults(actorUserId: string | null) {
     },
   });
 }
+
+export function useInitializeRoleDefaults(actorUserId: string | null) {
+  const client = useQueryClient();
+  return useMutation({
+    mutationFn: async (): Promise<RoleDefaultSnapshot> => {
+      if (!actorUserId) throw new Error("Sign in to set up role defaults.");
+      const snapshot = await readResponse(await fetch("/api/admin/role-defaults/initial-setup", {
+        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "role-catalog" }), cache: "no-store",
+      }));
+      if (!snapshot) throw new Error("Setup did not return a version. Try again.");
+      return snapshot;
+    },
+    onSuccess: (snapshot) => {
+      client.setQueryData(roleDefaultsKey(actorUserId), snapshot);
+      void client.invalidateQueries({ queryKey: roleDefaultsKey(actorUserId) });
+    },
+    // A refusal usually means another Super Admin set it up first: read again so the editor can appear.
+    onError: () => { void client.invalidateQueries({ queryKey: roleDefaultsKey(actorUserId) }); },
+  });
+}
```

### 4e. New file `src/components/admin/RoleDefaultsSetupCard.tsx`
```tsx
"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Shown by RoleDefaultsPanel only while no defaults version exists. `initialize` creates version 1 (Super Admin only on the server). */
export function RoleDefaultsSetupCard({ initialize }: { initialize: () => Promise<unknown> }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    if (pending) return;
    setPending(true); setError(null);
    try { await initialize(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Setup Failed. Try Again."); }
    finally { setPending(false); }
  };
  return <Card>
    <CardHeader><CardTitle>Role defaults for future chapters</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <p role="status">Role Defaults Have Not Been Set Up Yet. New Chapters Cannot Be Created Until This Is Done.</p>
      {confirming
        ? <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Create Version 1 From The Built-In Role List? It Applies To Chapters Created Afterwards. Existing Chapters Are Not Changed.</p>
          <div className="flex flex-wrap gap-3">
            <Button className="min-h-11" disabled={pending} onClick={() => void create()}>{pending ? "Creating Version 1" : "Create Version 1"}</Button>
            <Button className="min-h-11" variant="outline" disabled={pending} onClick={() => { setConfirming(false); setError(null); }}>Cancel</Button>
          </div>
        </div>
        : <Button className="min-h-11" onClick={() => setConfirming(true)}>Set Up Defaults</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>;
}
```
- The card title is the existing title text "Role defaults for future chapters" (unchanged on purpose, so the screen keeps
  one name); every new text is Title Case.
- It does not import the server-only builder, so it shows no role counts; the editor shows them once version 1 exists.

### 4f. Edit `src/components/admin/RoleDefaultsPanel.tsx`
```diff
diff --git a/src/components/admin/RoleDefaultsPanel.tsx b/src/components/admin/RoleDefaultsPanel.tsx
index 31934c7..5bf0ddb 100644
--- a/src/components/admin/RoleDefaultsPanel.tsx
+++ b/src/components/admin/RoleDefaultsPanel.tsx
@@ -1,18 +1,23 @@
 "use client";
 import { useSession } from "next-auth/react";
-import { usePublishRoleDefaults, useRoleDefaults } from "@/hooks/useRoleDefaults";
+import { useInitializeRoleDefaults, usePublishRoleDefaults, useRoleDefaults } from "@/hooks/useRoleDefaults";
 import { Button } from "@/components/ui/button";
 import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
 import { RoleDefaultsEditor } from "./RoleDefaultsEditor";
+import { RoleDefaultsSetupCard } from "./RoleDefaultsSetupCard";
 
 export function RoleDefaultsPanel() {
   const { data: session, status } = useSession();
   const actorUserId = status === "authenticated" ? session?.user?.id ?? null : null;
   const defaults = useRoleDefaults(actorUserId);
   const publish = usePublishRoleDefaults(actorUserId);
+  const initialize = useInitializeRoleDefaults(actorUserId);
   if (status === "loading" || (actorUserId && defaults.isPending)) return <p role="status" className="py-4 text-muted-foreground">Loading future chapter role defaults…</p>;
   if (!actorUserId) return null;
   if (defaults.error) return <Card><CardHeader><CardTitle>Role defaults for future chapters</CardTitle></CardHeader><CardContent className="space-y-3"><p role="alert">{defaults.error.message}</p><Button variant="outline" onClick={() => void defaults.refetch()}>Retry loading defaults</Button></CardContent></Card>;
+  // No version yet: offer the first-time setup. The editor is mounted only once a version exists, so its draft
+  // state starts from the real version (it reads its snapshot once, when it mounts).
+  if (!defaults.data) return <RoleDefaultsSetupCard key={actorUserId} initialize={() => initialize.mutateAsync()} />;
   // Actor changes remount the draft; refetches preserve edits until the server
   // validates the pinned baseline version during explicit publication.
   return <RoleDefaultsEditor key={actorUserId} snapshot={defaults.data ?? null} publish={(input) => publish.mutateAsync(input)} />;
```
Why the setup card is separate from the editor (the review checks this): `RoleDefaultsEditor` reads its `snapshot` prop
**once**, when it mounts (`useState(snapshot)`). An editor that was mounted with `snapshot={null}` would stay on its empty
card after a successful setup. The Panel therefore mounts the editor only when a version exists, so it always starts from
the real version. Because of this the editor's own empty-state text is no longer reachable from the Panel; leave it alone
(its existing test still pins it, and pack D3a edits that file).

## 5. The exact tests

Every test name starts with a fixed prefix (`SETUP-DRAFT`, `SETUP-API`, `SETUP-UI`, `SETUP-PANEL`, `SETUP-HOOK`, `SETUP-PG`).
Create the files exactly as shown **before** you write any code of §4 (the red receipts of §6a need that).

### 5a. New file `src/lib/roles/__tests__/catalog-default-source.test.ts` (node project, 14 tests; runs in CI)
```ts
// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, type DefaultRole } from "../../role-defaults.ts";
import { SLIDE_SPEC_MAP } from "../../ppt-slides";
import { roleDefaultDraftSchema } from "../role-default-validation";
import { createRoleDefaultManifestHash } from "../role-default-manifest";
import {
  buildCatalogRoleDefaultDraft,
  CATALOG_ROLE_DEFAULT_SOURCE_KIND,
  CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE,
} from "../catalog-default-source";

// The slug list of DEFAULT_ROLES (src/lib/role-defaults.ts) as read at the pack base: 34 roles, 44 slide links.
// Defaults version 1 is built from the catalog exactly as it stands, with no trim and no allow-list. If a later change
// edits the catalog, the first test below fails ON PURPOSE: that change must also edit this list in the same MR.
const PINNED_SLUGS = [
  "president", "vice-president", "secretary-treasurer", "showrunner", "lvh", "visitor-host",
  "education-coordinator", "attendance-coordinator", "membership-committee", "extended-lt", "mentor-coordinator", "mentor",
  "event-announcement", "announcement", "go-green-announcement",
  "silver-sponsor-1", "silver-sponsor-2", "silver-sponsor-3",
  "silver-sponsor-a", "silver-sponsor-b", "silver-sponsor-c", "silver-sponsor-d", "silver-sponsor-e", "silver-sponsor-f",
  "fastest-finger-first", "champions-of-the-month", "success-story",
  "title-sponsor", "gold-sponsor", "chapter-partners", "visitor-gifting-partners", "networking-education",
  "feature-presentation", "training-announcement",
];
const PINNED_LINK_COUNT = 44;
const linkCount = (roles: readonly DefaultRole[]) => roles.reduce((count, role) => count + role.slideMappings.length, 0);

// The catalog exists twice: src/lib/role-defaults.ts (what the builder imports) and its twin src/lib/role-defaults.mjs
// (what the node:test files import). Both are read as text here so a change to either one fails the pin.
const catalogText = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const textSlugs = (text: string) => [...text.matchAll(/^\s*slug:\s*"([^"]+)"/gm)].map((match) => match[1]);
const textLinks = (text: string) => [...text.matchAll(/slideId:\s*"[^"]+"/g)].length;

describe("SETUP-DRAFT defaults version 1 built from the role catalog as it stands", () => {
  it("SETUP-DRAFT pin: the role catalog still has the recorded slug list and link count", () => {
    expect(DEFAULT_ROLES.map((role) => role.slug)).toEqual(PINNED_SLUGS);
    expect(DEFAULT_ROLES).toHaveLength(34);
    expect(linkCount(DEFAULT_ROLES)).toBe(PINNED_LINK_COUNT);
  });

  it.each(["role-defaults.ts", "role-defaults.mjs"])("SETUP-DRAFT pin: %s holds the recorded slug list and link count", (file) => {
    const text = catalogText(file);
    expect(textSlugs(text)).toEqual(PINNED_SLUGS);
    expect(textLinks(text)).toBe(PINNED_LINK_COUNT);
  });

  it("SETUP-DRAFT builds a draft the real validator accepts, one template per catalog role, nothing trimmed", () => {
    const draft = buildCatalogRoleDefaultDraft();
    expect(roleDefaultDraftSchema.safeParse(draft).success).toBe(true);
    expect(draft.templates.map((role) => role.slug)).toEqual(PINNED_SLUGS);
    expect(draft.templates.map((role) => role.displayOrder)).toEqual(PINNED_SLUGS.map((_, index) => index + 1));
    expect(draft.templates.every((role) => role.isEnabled)).toBe(true);
    expect(draft.templates.reduce((count, role) => count + role.mappings.length, 0)).toBe(PINNED_LINK_COUNT);
    expect(draft.blueprints).toEqual([]);
    expect(draft.sourceManifestHash).toMatch(/^[a-f0-9]{64}$/);
    const slides = draft.templates.flatMap((role) => role.mappings.map((link) => link.slideKey));
    expect(new Set(slides).size).toBe(slides.length);
    expect(slides.every((slideKey) => SLIDE_SPEC_MAP.get(slideKey)?.type === "DESIGNATION")).toBe(true);
  });

  it("SETUP-DRAFT fills exactly the seven links without a template key from the canonical map and keeps every explicit key", () => {
    const missing = DEFAULT_ROLES.flatMap((role) => role.slideMappings.filter((link) => !link.templateKey).map((link) => link.slideId));
    expect([...missing].sort()).toEqual([
      "slide_12_membership_committee", "slide_13_leadership_team_2", "slide_15_visitor_host_members", "slide_17_extended_lt",
      "slide_23_mentors", "slide_60a_fastest_finger_first", "slide_81_st_announcement",
    ]);
    const keys = new Map(buildCatalogRoleDefaultDraft().templates.flatMap((role) => role.mappings.map((link) => [link.slideKey, link.templateKey] as const)));
    expect(keys.get("slide_13_leadership_team_2")).toBe("multi_person");
    expect(keys.get("slide_12_membership_committee")).toBe("multi_person");
    expect(keys.get("slide_15_visitor_host_members")).toBe("multi_person");
    expect(keys.get("slide_17_extended_lt")).toBe("multi_person");
    expect(keys.get("slide_23_mentors")).toBe("multi_person");
    expect(keys.get("slide_81_st_announcement")).toBe("single_person");
    expect(keys.get("slide_60a_fastest_finger_first")).toBe("single_person");
    for (const role of DEFAULT_ROLES) {
      for (const link of role.slideMappings) {
        if (link.templateKey) expect(keys.get(link.slideId)).toBe(link.templateKey);
      }
    }
  });

  it("SETUP-DRAFT copies the role fields without inventing any (limits default exactly as the database does)", () => {
    const draft = buildCatalogRoleDefaultDraft();
    DEFAULT_ROLES.forEach((role, index) => {
      const template = draft.templates[index];
      expect(template).toMatchObject({
        slug: role.slug, name: role.name, allowMultiple: role.allowMultiple, frequency: role.frequency, displayMode: role.displayMode,
        maxPerSlide: role.maxPerSlide ?? 8, maxSlidePages: role.maxSlidePages ?? null,
      });
      expect(template.mappings.map((link) => [link.slideKey, link.displayOrder, link.displayMode])).toEqual(
        role.slideMappings.map((link) => [link.slideId, link.displayOrder, role.displayMode]),
      );
    });
    expect(draft.templates.find((role) => role.slug === "champions-of-the-month")?.maxSlidePages).toBe(2);
  });

  it("SETUP-DRAFT is deterministic: the same catalog gives the same draft and the same manifest hash", () => {
    const first = buildCatalogRoleDefaultDraft();
    const again = buildCatalogRoleDefaultDraft();
    expect(again).toEqual(first);
    expect(createRoleDefaultManifestHash(again)).toBe(createRoleDefaultManifestHash(first));
    expect(createRoleDefaultManifestHash(first)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("SETUP-DRAFT holds no holder or chapter data", () => {
    const draft = buildCatalogRoleDefaultDraft();
    expect(Object.keys(draft).sort()).toEqual(["blueprints", "sourceManifestHash", "templates"]);
    expect(draft.templates.some((role) => "memberId" in role || "chapterId" in role || "isActive" in role)).toBe(false);
    expect(JSON.stringify(draft)).not.toMatch(/memberId|chapterId|assignees|passwordHash|email/i);
  });

  it("SETUP-DRAFT the source is labelled so the version can be told apart from the Kronos version", () => {
    expect(CATALOG_ROLE_DEFAULT_SOURCE_KIND).toBe("CATALOG_STANDARD");
    expect(CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE).toBe("role-catalog");
  });

  it("SETUP-DRAFT the validator accepts zero roles, so the builder itself refuses an empty catalog", () => {
    expect(roleDefaultDraftSchema.safeParse({ templates: [], blueprints: [], sourceManifestHash: "a".repeat(64) }).success).toBe(true);
    expect(() => buildCatalogRoleDefaultDraft([])).toThrow("The role catalog is empty");
  });

  const role = (slug: string, slideId: string): DefaultRole => ({
    name: slug, slug, allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE",
    slideMappings: [{ slideId, displayOrder: 1, templateKey: "single_person" }],
  });
  it.each([
    ["a duplicate role slug", [role("president", "slide_04_president_announcement_1"), role("president", "slide_10_president_announcement_2")]],
    ["one slide linked to two roles", [role("one", "slide_04_president_announcement_1"), role("two", "slide_04_president_announcement_1")]],
    ["a slide that is not in the catalog", [role("one", "slide_does_not_exist")]],
    ["a slug the validator does not allow", [role("Not A Slug", "slide_04_president_announcement_1")]],
  ])("SETUP-DRAFT rejects %s instead of building a partial version", (_label, roles) => {
    expect(() => buildCatalogRoleDefaultDraft(roles)).toThrow();
  });
});
```
- `PINNED_SLUGS` is the slug list of `DEFAULT_ROLES` as the writer read it at the floor (34 roles, 44 links). It is a pin
  **on purpose**: version 1 is built from the catalog with no trim and no allow-list, so any later edit of the catalog
  (a role added, removed, renamed, a link moved) must fail this test and be a deliberate edit of this list in the same MR.
  Don't "fix" a failing pin by loosening it; if you see it fail on a clean checkout, that is "base moved" (§2).
- Both catalog files are read as text, so a change to either `role-defaults.ts` or its twin `role-defaults.mjs` fails.

### 5b. New file `src/app/api/admin/role-defaults/initial-setup/__tests__/route.test.ts` (node project, 20 tests; runs in CI)
It uses the real live platform guard with a mocked user lookup, exactly like the existing
`src/app/api/admin/role-defaults/__tests__/route.test.ts`.
```ts
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), setup: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock("@/lib/roles/role-default-versions", async (original) => ({
  ...await original<typeof import("@/lib/roles/role-default-versions")>(),
  initializeRoleDefaultsFromCatalog: mocks.setup,
}));
import { RoleDefaultError } from "@/lib/roles/role-default-versions";

const snapshot = {
  versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1, createdAt: "created-at-fixture",
  sourceKind: "CATALOG_STANDARD", sourceReference: "role-catalog", sourceManifestHash: "a".repeat(64), manifestHash: "b".repeat(64),
  blueprints: [], templates: [],
};
const request = (body: unknown) => new NextRequest("http://localhost/api/admin/role-defaults/initial-setup", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const good = { source: "role-catalog" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "fixture-sa", role: "SUPER_ADMIN" } });
  mocks.user.mockResolvedValue({ id: "fixture-sa", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: false, memberId: null, updatedAt: new Date(0) });
  mocks.setup.mockResolvedValue(snapshot);
});

describe("SETUP-API first-time defaults setup route with the real live platform guard", () => {
  it("SETUP-API denies anonymous callers before any user lookup or setup", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST(request(good))).status).toBe(401);
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("SETUP-API denies a live %s despite an elevated session claim", async (role) => {
    mocks.user.mockResolvedValue({ id: "fixture-sa", role, status: "ACTIVE", activationPending: false });
    expect((await POST(request(good))).status).toBe(403);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it.each([
    ["an inactive Super Admin", { id: "fixture-sa", role: "SUPER_ADMIN", status: "INACTIVE", activationPending: false }],
    ["a Super Admin whose activation is pending", { id: "fixture-sa", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: true }],
    ["a deleted user", null],
  ])("SETUP-API denies %s", async (_label, row) => {
    mocks.user.mockResolvedValue(row);
    expect((await POST(request(good))).status).toBe(403);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it("SETUP-API creates version 1 for the live Super Admin and returns it private and non-cacheable", async () => {
    const response = await POST(request(good));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: snapshot });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.setup).toHaveBeenCalledTimes(1);
    expect(mocks.setup).toHaveBeenCalledWith("fixture-sa");
  });

  it.each([
    ["an empty object", {}],
    ["another source", { source: "kronos" }],
    ["the right source plus an extra field", { source: "role-catalog", extra: true }],
    ["the source inside an array", { source: ["role-catalog"] }],
    ["an array", []],
    ["null", null],
    ["a string", "role-catalog"],
    ["a number", 42],
  ])("SETUP-API rejects %s with 400 and no setup", async (_label, body) => {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it("SETUP-API rejects a missing or malformed JSON body with 400 and no setup", async () => {
    const missing = new NextRequest("http://localhost/api/admin/role-defaults/initial-setup", { method: "POST" });
    const broken = new NextRequest("http://localhost/api/admin/role-defaults/initial-setup", { method: "POST", body: "{" });
    expect((await POST(missing)).status).toBe(400);
    expect((await POST(broken)).status).toBe(400);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it.each([
    ["Role defaults are already configured.", 409],
    ["Role defaults require administrator recovery before initial setup.", 409],
    ["Forbidden", 403],
  ])("SETUP-API passes the service error %s through with status %i", async (message, status) => {
    mocks.setup.mockRejectedValue(new RoleDefaultError(message, status));
    const response = await POST(request(good));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: message });
  });

  it("SETUP-API turns an unexpected failure into a generic 500 that leaks no detail", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.setup.mockRejectedValue(new Error("connection to 10.0.0.9 refused"));
    const response = await POST(request(good));
    expect(response.status).toBe(500);
    const text = JSON.stringify(await response.json());
    expect(text).toBe(JSON.stringify({ error: "Role defaults could not be set up. Try again." }));
    expect(text).not.toContain("10.0.0.9");
    log.mockRestore();
  });
});
```

### 5c. New file `src/components/admin/__tests__/RoleDefaultsSetupCard.test.tsx` (dom project, 5 tests; runs in CI)
```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RoleDefaultsSetupCard } from "../RoleDefaultsSetupCard";

describe("SETUP-UI first-time defaults setup card", () => {
  it("SETUP-UI says nothing is set up and offers only Set Up Defaults, calling nothing yet", () => {
    const initialize = vi.fn();
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    expect(screen.getByText("Role defaults for future chapters")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Role Defaults Have Not Been Set Up Yet");
    expect(screen.getByRole("button", { name: "Set Up Defaults" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Create Version 1" })).not.toBeInTheDocument();
    expect(initialize).not.toHaveBeenCalled();
  });

  it("SETUP-UI asks for a confirmation that names the effect, and Cancel backs out without a call", async () => {
    const user = userEvent.setup();
    const initialize = vi.fn();
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    expect(screen.getByText(/Existing Chapters Are Not Changed/)).toBeVisible();
    expect(screen.getByText(/Applies To Chapters Created Afterwards/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Set Up Defaults" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create Version 1" })).not.toBeInTheDocument();
    expect(initialize).not.toHaveBeenCalled();
  });

  it("SETUP-UI calls setup exactly once on confirm, even when Create Version 1 is clicked twice while it runs", async () => {
    const user = userEvent.setup();
    let finish: (value: unknown) => void = () => {};
    const initialize = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(initialize).toHaveBeenCalledTimes(1);
    const running = screen.getByRole("button", { name: "Creating Version 1" });
    expect(running).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.click(running);
    expect(initialize).toHaveBeenCalledTimes(1);
    finish({});
    await waitFor(() => expect(screen.queryByRole("button", { name: "Creating Version 1" })).not.toBeInTheDocument());
  });

  it("SETUP-UI shows the failure, keeps the confirmation open and allows another try", async () => {
    const user = userEvent.setup();
    const initialize = vi.fn().mockRejectedValueOnce(new Error("Role defaults are already configured.")).mockResolvedValueOnce({});
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Role defaults are already configured.");
    expect(screen.getByRole("button", { name: "Create Version 1" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("SETUP-UI falls back to a fixed Title Case message when the failure carries no text", async () => {
    const user = userEvent.setup();
    render(<RoleDefaultsSetupCard initialize={vi.fn().mockRejectedValue("boom")} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Setup Failed. Try Again.");
  });
});
```

### 5d. New file `src/components/admin/__tests__/RoleDefaultsPanel.test.tsx` (dom project, 5 tests; runs in CI)
It renders the real Panel, the real hooks and the real editor with a scripted `fetch`. Its version 1 fixture is the first two roles
of the real builder's output (a small editor keeps the test fast; the full 34-role version is proven by the PostgreSQL file).
```tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCatalogRoleDefaultDraft } from "@/lib/roles/catalog-default-source";
import type { RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";
import { RoleDefaultsPanel } from "../RoleDefaultsPanel";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: { user: { id: "actor-a" } }, status: "authenticated" }) }));

// The first two roles of the real builder output keep the editor small and fast; the full 34-role version is proven by the PostgreSQL file.
const draft = buildCatalogRoleDefaultDraft();
const snapshot: RoleDefaultSnapshot = {
  ...draft, templates: draft.templates.slice(0, 2),
  versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1, createdAt: "created-at-fixture",
  sourceKind: "CATALOG_STANDARD", sourceReference: "role-catalog", manifestHash: "b".repeat(64),
};
const countsLine = `${snapshot.templates.length} roles · ${snapshot.templates.length} enabled · ${snapshot.templates.reduce((count, role) => count + role.mappings.length, 0)} slide links`;
type Reply = { status: number; body: unknown };
// One scripted reply per request, in order: reads (GET) and the setup call (POST) are served from separate queues.
function serve(reads: Reply[], writes: Reply[]) {
  const calls: { method: string; url: string; body: string | undefined }[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body as string | undefined });
    const queue = method === "GET" ? reads : writes;
    const reply = queue.length > 1 ? queue.shift()! : queue[0];
    return Response.json(reply.body, { status: reply.status });
  });
  vi.stubGlobal("fetch", fetcher);
  return calls;
}
function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><RoleDefaultsPanel /></QueryClientProvider>);
}
const SETUP_URL = "/api/admin/role-defaults/initial-setup";
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe("SETUP-PANEL role defaults panel with first-time setup", () => {
  it("SETUP-PANEL with no version it shows the setup card and no editor", async () => {
    const calls = serve([{ status: 200, body: { data: null } }], [{ status: 201, body: { data: snapshot } }]);
    renderPanel();
    expect(await screen.findByRole("button", { name: "Set Up Defaults" })).toBeVisible();
    expect(screen.queryByText("Version 1")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review changes" })).not.toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("SETUP-PANEL a successful setup swaps in the editor with Version 1 and its counts, without a reload", async () => {
    const user = userEvent.setup();
    const calls = serve(
      [{ status: 200, body: { data: null } }, { status: 200, body: { data: snapshot } }],
      [{ status: 201, body: { data: snapshot } }],
    );
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByText("Version 1")).toBeVisible();
    expect(screen.getByText(countsLine)).toBeVisible();
    expect(countsLine).toBe("2 roles · 2 enabled · 14 slide links");
    expect(screen.getByLabelText("Role name for president")).toHaveValue("President");
    expect(screen.queryByRole("button", { name: "Set Up Defaults" })).not.toBeInTheDocument();
    const posts = calls.filter((call) => call.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe(SETUP_URL);
    expect(posts[0].body).toBe(JSON.stringify({ source: "role-catalog" }));
  });

  it("SETUP-PANEL when another Super Admin set it up first, the 409 leads to the editor with their version", async () => {
    const user = userEvent.setup();
    serve(
      [{ status: 200, body: { data: null } }, { status: 200, body: { data: snapshot } }],
      [{ status: 409, body: { error: "Role defaults are already configured." } }],
    );
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByText("Version 1")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Set Up Defaults" })).not.toBeInTheDocument();
  });

  it("SETUP-PANEL a failed setup keeps the card and shows the server message", async () => {
    const user = userEvent.setup();
    serve(
      [{ status: 200, body: { data: null } }],
      [{ status: 500, body: { error: "Role defaults could not be set up. Try again." } }],
    );
    renderPanel();
    await user.click(await screen.findByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Role defaults could not be set up. Try again.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Create Version 1" })).toBeEnabled());
    expect(screen.queryByText("Version 1")).not.toBeInTheDocument();
  });

  it("SETUP-PANEL with a version already active it shows only the editor and never offers setup", async () => {
    const calls = serve([{ status: 200, body: { data: snapshot } }], [{ status: 201, body: { data: snapshot } }]);
    renderPanel();
    expect(await screen.findByText("Version 1")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Set Up Defaults" })).not.toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });
});
```

### 5e. Edit `src/hooks/__tests__/useRoleDefaults.test.tsx` (dom project, 4 new tests; the 5 existing ones stay unchanged)
```diff
diff --git a/src/hooks/__tests__/useRoleDefaults.test.tsx b/src/hooks/__tests__/useRoleDefaults.test.tsx
index 75fa195..8d869c7 100644
--- a/src/hooks/__tests__/useRoleDefaults.test.tsx
+++ b/src/hooks/__tests__/useRoleDefaults.test.tsx
@@ -2,7 +2,7 @@ import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
 import { act, renderHook, waitFor } from "@testing-library/react";
 import type { ReactNode } from "react";
 import { afterEach, describe, expect, it, vi } from "vitest";
-import { usePublishRoleDefaults, useRoleDefaults } from "../useRoleDefaults";
+import { useInitializeRoleDefaults, usePublishRoleDefaults, useRoleDefaults } from "../useRoleDefaults";
 import type { PublishRoleDefaultsInput } from "@/lib/roles/default-version-contract";
 
 function wrapper() {
@@ -60,3 +60,49 @@ describe("role-default publication mutation", () => {
     expect(result.current.data).toBeUndefined();
   });
 });
+
+describe("SETUP-HOOK role-default first-time setup mutation", () => {
+  const created = { versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1, sourceKind: "CATALOG_STANDARD", templates: [], blueprints: [] };
+  const key = ["role-defaults", "global", "actor-a"];
+  function setup() {
+    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
+    const invalidate = vi.spyOn(client, "invalidateQueries");
+    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
+    return { client, invalidate, wrapper };
+  }
+  it("SETUP-HOOK does not call the server without an actor", async () => {
+    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
+    const { wrapper } = setup();
+    const { result } = renderHook(() => useInitializeRoleDefaults(null), { wrapper });
+    await act(async () => { await expect(result.current.mutateAsync()).rejects.toThrow("Sign in"); });
+    expect(fetch).not.toHaveBeenCalled();
+  });
+  it("SETUP-HOOK posts the fixed catalog source to the initial-setup endpoint and writes the version into the actor cache", async () => {
+    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: created }), { status: 201 }));
+    vi.stubGlobal("fetch", fetch);
+    const { client, wrapper } = setup();
+    const { result } = renderHook(() => useInitializeRoleDefaults("actor-a"), { wrapper });
+    await act(async () => { await expect(result.current.mutateAsync()).resolves.toEqual(created); });
+    expect(fetch).toHaveBeenCalledTimes(1);
+    expect(fetch).toHaveBeenCalledWith("/api/admin/role-defaults/initial-setup", expect.objectContaining({
+      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "role-catalog" }), cache: "no-store",
+    }));
+    expect(client.getQueryData(key)).toEqual(created);
+    expect(client.getQueryData(["role-defaults", "global", "actor-b"])).toBeUndefined();
+  });
+  it("SETUP-HOOK returns the server message on a refusal, writes nothing and asks for a fresh read", async () => {
+    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Role defaults are already configured." }), { status: 409 })));
+    const { client, invalidate, wrapper } = setup();
+    const { result } = renderHook(() => useInitializeRoleDefaults("actor-a"), { wrapper });
+    await act(async () => { await expect(result.current.mutateAsync()).rejects.toThrow("Role defaults are already configured."); });
+    expect(client.getQueryData(key)).toBeUndefined();
+    expect(invalidate).toHaveBeenCalledWith({ queryKey: key });
+  });
+  it("SETUP-HOOK refuses a success reply that carries no version", async () => {
+    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: null }), { status: 201 })));
+    const { client, wrapper } = setup();
+    const { result } = renderHook(() => useInitializeRoleDefaults("actor-a"), { wrapper });
+    await act(async () => { await expect(result.current.mutateAsync()).rejects.toThrow("Setup did not return a version"); });
+    expect(client.getQueryData(key)).toBeUndefined();
+  });
+});
```

### 5f. New file `src/lib/roles/__tests__/role-default-initial-setup.pg.test.ts` (db project, 10 tests; local only)
CI never runs the db project, and this file skips silently when its environment variable is missing. **A skipped run is not
proof.** It needs its **own empty database** (`bni_d1_setup`, host `127.0.0.1`, port `55483`): defaults versions can never be
deleted, so a used database must be recreated, not cleaned (§6d).
```ts
// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "../../role-defaults";
import { provisionChapterOnce } from "../chapter-provisioning";
import { parseChapterProvisioningCommand } from "../chapter-provisioning-contract";
import { getActiveRoleDefaults, initializeRoleDefaultsFromCatalog } from "../role-default-versions";

// Needs its OWN empty database: the first test expects no defaults version at all. Defaults versions can never be
// deleted (database triggers), so a used database must be thrown away, not cleaned.
const testUrl = process.env.BNI_D1_SETUP_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.port !== "55483" || fixture.pathname !== "/bni_d1_setup")) {
  throw new Error("First-time defaults setup PG tests require the explicit isolated fixture on 127.0.0.1:55483/bni_d1_setup");
}
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });

const command = (label: string) => parseChapterProvisioningCommand({
  creationRequestId: randomUUID(),
  input: { name: `D1 Setup ${label} ${randomUUID()}`, memberBandId: "31-40" },
});
const newUser = (role: string, extra: Record<string, unknown> = {}) => db.user.create({
  data: { email: `d1-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-only", role: role as never, firstName: "D1", lastName: "Fixture", ...extra },
});
const counts = async () => ({
  versions: await db.roleDefaultVersion.count(), templates: await db.roleDefaultTemplate.count(),
  mappings: await db.roleDefaultTemplateSlideMapping.count(), chapters: await db.chapter.count(),
  active: (await db.platformSettings.findUnique({ where: { id: "singleton" } }))?.activeRoleDefaultVersionId ?? null,
});

describe.skipIf(!testUrl).sequential("SETUP-PG first-time defaults setup against isolated PostgreSQL", () => {
  let actorId: string;
  beforeAll(async () => { actorId = (await newUser("SUPER_ADMIN")).id; });
  afterAll(async () => { await db.$disconnect(); });

  it("SETUP-PG starts on an empty database and chapter creation returns 503 while no version is active", async () => {
    expect(await counts()).toEqual({ versions: 0, templates: 0, mappings: 0, chapters: 0, active: null });
    const attempt = command("before");
    await expect(provisionChapterOnce({ prisma: db, command: attempt, authority: { kind: "ADMIN_USER", userId: actorId } }))
      .rejects.toMatchObject({ status: 503, message: "Role defaults have not been configured. Contact the platform administrator and retry creation." });
    expect(await db.chapter.count({ where: { name: attempt.input.name } })).toBe(0);
  });

  it.each([
    ["a Chapter Admin", () => newUser("CHAPTER_ADMIN")],
    ["an inactive Super Admin", () => newUser("SUPER_ADMIN", { status: "INACTIVE" })],
    ["a user id that does not exist", async () => ({ id: randomUUID() })],
  ])("SETUP-PG refuses %s with 403 and writes nothing", async (_label, make) => {
    const before = await counts();
    const user = await make();
    await expect(initializeRoleDefaultsFromCatalog(user.id, db)).rejects.toMatchObject({ status: 403 });
    expect(await counts()).toEqual(before);
    expect(before).toEqual({ versions: 0, templates: 0, mappings: 0, chapters: 0, active: null });
  });

  it("SETUP-PG two parallel first calls create exactly one version 1; the other is refused with 409", async () => {
    const outcomes = await Promise.allSettled([initializeRoleDefaultsFromCatalog(actorId, db), initializeRoleDefaultsFromCatalog(actorId, db)]);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const refused = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toMatchObject({ status: 409 });
    expect(await db.roleDefaultVersion.count()).toBe(1);
    expect(await db.roleDefaultTemplate.count()).toBe(DEFAULT_ROLES.length);
  });

  it("SETUP-PG version 1 holds the whole role catalog, is active, and records who made it", async () => {
    const active = await getActiveRoleDefaults(db);
    if (!active) throw new Error("Version 1 was not created");
    expect(active.versionNumber).toBe(1);
    expect(active.sourceKind).toBe("CATALOG_STANDARD");
    expect(active.sourceReference).toBe("role-catalog");
    expect(active.templates.map((role) => role.slug).sort()).toEqual(DEFAULT_ROLES.map((role) => role.slug).sort());
    expect(active.templates).toHaveLength(34);
    expect(active.templates.every((role) => role.isEnabled)).toBe(true);
    expect(active.templates.flatMap((role) => role.mappings)).toHaveLength(44);
    expect(active.blueprints).toEqual([]);
    expect(JSON.stringify(active)).not.toMatch(/memberId|assignees|profilePhoto|passwordHash|sourceChapterId/);
    const row = await db.roleDefaultVersion.findUniqueOrThrow({ where: { versionNumber: 1 } });
    expect(row.createdBy).toBe(actorId);
    expect(row.id).toBe(active.versionId);
    const settings = await db.platformSettings.findUniqueOrThrow({ where: { id: "singleton" } });
    expect(settings.activeRoleDefaultVersionId).toBe(active.versionId);
    expect(settings.updatedBy).toBe(actorId);
  });

  it("SETUP-PG chapter creation now succeeds and the new chapter gets exactly the 34 roles and 44 links", async () => {
    const active = await getActiveRoleDefaults(db);
    const created = await provisionChapterOnce({ prisma: db, command: command("after"), authority: { kind: "ADMIN_USER", userId: actorId } });
    expect(created.state).toBe("CREATED");
    expect(created.result.roleCount).toBe(34);
    expect(created.result.mappingCount).toBe(44);
    const chapter = await db.chapter.findUniqueOrThrow({ where: { id: created.result.chapterId } });
    expect(chapter.roleDefaultVersionId).toBe(active?.versionId);
    expect(await db.roleDefinition.count({ where: { chapterId: chapter.id } })).toBe(34);
    expect(await db.roleSlideMapping.count({ where: { chapterId: chapter.id } })).toBe(44);
  });

  it("SETUP-PG a call after setup is refused with 409 and changes nothing", async () => {
    const before = await counts();
    await expect(initializeRoleDefaultsFromCatalog(actorId, db)).rejects.toMatchObject({ status: 409, message: "Role defaults are already configured." });
    expect(await counts()).toEqual(before);
    expect(before.versions).toBe(1);
  });

  it("SETUP-PG versions that exist with no active pointer are also refused with 409 and nothing is created", async () => {
    const active = await getActiveRoleDefaults(db);
    await db.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: null } });
    try {
      await expect(initializeRoleDefaultsFromCatalog(actorId, db)).rejects.toMatchObject({
        status: 409, message: "Role defaults require administrator recovery before initial setup.",
      });
      expect((await counts()).versions).toBe(1);
      expect((await counts()).active).toBeNull();
    } finally {
      await db.platformSettings.update({ where: { id: "singleton" }, data: { activeRoleDefaultVersionId: active?.versionId ?? null } });
    }
    expect((await counts()).active).toBe(active?.versionId);
  });

  it("SETUP-PG version 1 is sealed: a late template cannot be added to it", async () => {
    const active = await getActiveRoleDefaults(db);
    if (!active) throw new Error("Version 1 was not created");
    await expect(db.roleDefaultTemplate.create({ data: { versionId: active.versionId, slug: "late-probe", name: "Late", displayOrder: 99, isEnabled: true, allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null } }))
      .rejects.toThrow(/sealed|immutable/i);
    expect(await db.roleDefaultTemplate.count({ where: { versionId: active.versionId } })).toBe(34);
  });
});
```

## 6. Commands

### 6a. Red receipts (BEFORE you change any code in §4)
After creating the files of §5 (and nothing of §4):
```bash
npm run test:unit -- catalog-default-source initial-setup RoleDefaultsSetupCard RoleDefaultsPanel useRoleDefaults
```
Expected, exactly: `Test Files  5 failed (5)` and `Tests  4 failed | 5 passed (9)`. Four of the five files cannot even load,
because the code they import does not exist yet (`catalog-default-source.test.ts`: `Cannot find module '../catalog-default-source'`;
the route test: `Cannot find module '/src/app/api/admin/role-defaults/initial-setup/route'`; `RoleDefaultsSetupCard.test.tsx`:
`Failed to resolve import "../RoleDefaultsSetupCard"`; `RoleDefaultsPanel.test.tsx`: `Failed to resolve import "@/lib/roles/catalog-default-source"`).
In `useRoleDefaults.test.tsx` the four `SETUP-HOOK` tests fail with `TypeError: useInitializeRoleDefaults is not a function`
and the five existing tests pass. Paste the output in card line 4. If the numbers differ, don't edit the tests: ask on the MR.
The PostgreSQL file is run red in §6d, once the database exists. Don't commit the old code with the new tests; the commit has both together.

### 6b. Green, after §4
```bash
npm run test:unit -- catalog-default-source initial-setup RoleDefaultsSetupCard RoleDefaultsPanel useRoleDefaults
```
Expected, exactly: `Test Files  5 passed (5)` and `Tests  53 passed (53)` (14 + 20 + 5 + 5 + 9), 0 failed, 0 skipped. The filters are
case-insensitive substrings of the file path; these five select exactly the five files above and nothing else. Paste the summary
in card line 6.

### 6c. Regression set (existing suites that load the changed files)
```bash
npm run test:unit -- --reporter=default role-defaults/__tests__ api/chapters/__tests__ RoleDefaultsEditor seedRoleDefaults canonical-default role-default-validation role-default-manifest authorization/__tests__/chapter-action k62-role-matrix
```
At the floor this collects 10 files and 469 tests, all passing: `RoleDefaultsEditor.test.tsx` 8, `admin/role-defaults/__tests__/route.test.ts` 12,
`api/chapters/__tests__/route.test.ts` 6, `seedRoleDefaults.test.ts` 13, `seedRoleDefaults.missing.test.ts` 2, `chapter-action.test.ts` 120,
`k62-role-matrix.test.ts` 262, `canonical-default-source.test.ts` 5, `role-default-manifest.test.ts` 9, `role-default-validation.test.ts` 32.
Rule: 0 failed, 0 skipped, and the same 10 files (a higher test count is fine only if another merged pack added tests to one
of these files; a lower one, a missing file or any failure is not). Paste the summary and the per-file lines in card line 7.
Keep --reporter=default exactly as shown: without it an agent run prints only the two total lines and the per-file lines cannot be pasted. With it every file prints as "✓ |node| <path> (N tests) <ms>" (the per-file test counts above are those N).
Don't edit any of those files to make them pass. These runs use the node and dom projects only; the existing PostgreSQL suites
are run in §6d. A suite that did not execute gives no passing receipt: name it.

### 6d. The PostgreSQL suites (local only; CI never runs the db project)
Run in git-bash from the worktree. The container is throwaway (`--rm`), bound to loopback only, and holds three empty databases
(`bni_d1_setup` for this pack's file, `bni_o_r1` and `bni_o_provisioning` for two existing suites):
```bash
docker rm -f d1-pg >/dev/null 2>&1
docker run --rm -d --name d1-pg -e POSTGRES_USER=fixture -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=bni_d1_setup \
  -p 127.0.0.1:55483:5432 -p 127.0.0.1:55457:5432 postgres:15-alpine
until docker exec d1-pg pg_isready -h 127.0.0.1 -U fixture -d bni_d1_setup; do sleep 1; done
docker exec d1-pg psql -U fixture -d postgres -v ON_ERROR_STOP=1 -c 'CREATE DATABASE bni_o_r1' -c 'CREATE DATABASE bni_o_provisioning'
sed -n '141p;188p' prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql
for d in bni_d1_setup bni_o_r1 bni_o_provisioning; do
  DATABASE_URL=postgresql://fixture@127.0.0.1:55483/$d npx prisma db push --skip-generate
  sed -n '141,188p' prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql \
    | docker exec -i d1-pg psql -U fixture -d $d -v ON_ERROR_STOP=1
  docker exec d1-pg psql -U fixture -d $d -Atc "select count(*) from pg_trigger where tgname like 'role_default_%'"
done
```
- The `sed -n '141p;188p'` line must print exactly `-- No existing row is rewritten. Snapshot composition is insert-only within`
  and `FOR EACH ROW EXECUTE FUNCTION bni_guard_role_default_component_insert();`. Each loop pass must end with `Your database is
  now in sync with your Prisma schema` (from `db push`) and a trigger count of `7`. Stop on any error.
- Why not `prisma migrate deploy`: on an empty database the first old migration fails (`type "ReportType" does not exist`), and
  `db push` alone would leave out the immutability triggers. Lines 141-188 of the role-defaults migration are exactly those triggers.
  Don't create or edit migrations. `postgres:15-alpine` is the image `docker-compose.yml` uses. Every URL points at **your
  machine's** loopback, never at staging or production.

**Fresh database for this pack's file (run this block before EVERY run of the D1 file: red, green, and each mutation in §6f).**
```bash
docker exec d1-pg psql -U fixture -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS bni_d1_setup' -c 'CREATE DATABASE bni_d1_setup'
DATABASE_URL=postgresql://fixture@127.0.0.1:55483/bni_d1_setup npx prisma db push --skip-generate
sed -n '141,188p' prisma/migrations/20261003135000_add_versioned_role_defaults/migration.sql | docker exec -i d1-pg psql -U fixture -d bni_d1_setup -v ON_ERROR_STOP=1
```
Then the D1 file:
```bash
BNI_D1_SETUP_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55483/bni_d1_setup npx vitest run --project db role-default-initial-setup.pg
```
- **Red (before §4, once the container exists):** expected `Tests  9 failed | 1 passed (10)`; only `SETUP-PG starts on an empty database and
  chapter creation returns 503 while no version is active` passes (the 503 is the current behaviour). Paste in card line 5.
- **Green (after §4):** expected `Test Files  1 passed (1)` and `Tests  10 passed (10)`, 0 skipped.
- **Existing suites, all three files together (after §4; this is the D1 file on a fresh database plus two existing suites):**
```bash
BNI_D1_SETUP_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55483/bni_d1_setup \
BNI_ROLE_DEFAULTS_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55483/bni_o_r1 \
BNI_CHAPTER_PROVISIONING_TEST_DATABASE_URL=postgresql://fixture@127.0.0.1:55457/bni_o_provisioning \
  npx vitest run --project db role-default-initial-setup.pg role-default-versions.pg chapter-provisioning.pg
```
  Expected at the floor: `Test Files  3 passed (3)` and `Tests  28 passed (28)` (10 + 12 + 6), 0 skipped. Run the Fresh block first. The two
  existing suites each need their database empty the first time they run; if you re-run them, recreate those databases the same
  way (replace the database name in the Fresh block). Paste the whole output in card line 8.
- When you are done with everything that needs it (including §6f), stop the container and prove it is gone:
```bash
docker stop d1-pg
docker ps -a --filter name=d1-pg   # must list no container
```

### 6e. Gate (each must exit 0)
```bash
npm run lint
npx tsc --noEmit
npm run build
```
Also, with the code in place, each of these must print what is shown (card line 11):
```bash
git grep -n "catalog-default-source" -- src/components src/hooks src/app/admin ':!*__tests__*'   # prints nothing
git grep -c "^export function" -- src/hooks/useRoleDefaults.ts                                  # prints src/hooks/useRoleDefaults.ts:3
```

### 6f. Commit locally, then the mutation proofs
Commit once, locally (message in §7), so each proof can be undone with `git checkout -- <file>`. For each row: make the
edit, run the command (for the two database rows run the Fresh block first), check that **exactly** the named tests fail, then
restore with `git checkout -- <file>` and confirm `git status --short` prints nothing. Paste the failing `×` lines of every row in card line 9.

| # | Edit | Command | Expected |
|---|---|---|---|
| M1 | In `src/lib/roles/role-default-versions.ts`, delete the one line `if (settings?.activeRoleDefaultVersionId) throw new RoleDefaultError("Role defaults are already configured.", 409);` | D1 file (§6d, Fresh block first) | `1 failed \| 9 passed (10)`: `SETUP-PG a call after setup is refused with 409 and changes nothing` |
| M2 | In the same function (the occurrence inside `initializeRoleDefaultsFromCatalog`, not the two older functions), change `await requireActiveSuperAdmin(tx, actorUserId); await lockSettings(tx);` to `await lockSettings(tx);` | D1 file (Fresh block first) | `5 failed \| 5 passed (10)`: the three `SETUP-PG refuses ... with 403 and writes nothing` tests, the parallel test and `version 1 holds the whole role catalog` |
| M3 | In `initial-setup/route.ts`, replace `"role-defaults.manage"` by `"scoring-rules.read"` | `npm run test:unit -- initial-setup` | `2 failed \| 18 passed (20)`: `SETUP-API denies a live CHAPTER_ADMIN ...` and `... LT_MEMBER ...` |
| M4 | In `RoleDefaultsPanel.tsx`, delete the line `if (!defaults.data) return <RoleDefaultsSetupCard ... />;` | `npm run test:unit -- RoleDefaultsPanel` | `4 failed \| 1 passed (5)`: every `SETUP-PANEL` test except `with a version already active ...` |
| M5 | In `catalog-default-source.ts`, delete the line `if (roles.length === 0) throw new Error(...)` | `npm run test:unit -- catalog-default-source` | `1 failed \| 13 passed (14)`: `SETUP-DRAFT the validator accepts zero roles, so the builder itself refuses an empty catalog` |
| M6a | `sed -i 's/slug: "training-announcement"/slug: "training-announcements"/' src/lib/role-defaults.ts` | `npm run test:unit -- catalog-default-source` | `3 failed \| 11 passed (14)`: both `pin` tests for the `.ts` catalog and `builds a draft the real validator accepts ...` |
| M6b | the same `sed -i` on `src/lib/role-defaults.mjs` | same | `1 failed \| 13 passed (14)`: `SETUP-DRAFT pin: role-defaults.mjs holds the recorded slug list and link count` |

If a row fails differently (other tests, other counts, or nothing fails), a test or the code is wrong: don't weaken a test to
make a row match; stop and ask on the MR.

## 7. Commit, push, MR
- One commit: `feat(role-defaults): first-time defaults setup for Super Admin from the role catalog (D1)`.
- `git push gitlab feat/defaults-first-time-setup`.
- Open an MR to `next` with the same title. Description: the acceptance card (§8), then the merge-rules checklist (§8b),
  then this "Notes for reviewers" block, copied as is:
  ```
  Notes for reviewers
  - Version 1 is built from DEFAULT_ROLES (src/lib/role-defaults.ts) exactly as it stands: 34 roles, 44 slide links, no trim,
    no allow-list. The test pins the slug list on purpose; a later catalog change must edit that pin deliberately.
  - The setup refuses (409) wherever any defaults version exists and never edits or replaces a version. A later 27-role
    choice is a version 2 publish in the existing editor plus pack 10; neither needs any rework of this MR.
  - No schema change, no migration, no new platform action, no change to copyActiveRoleDefaults. sourceKind is a plain
    string column, so the new value CATALOG_STANDARD needs no migration.
  - The setup card is a new component rendered by RoleDefaultsPanel; RoleDefaultsEditor.tsx is not touched (pack D3a edits it).
  - A version 1 made here shows "Source: Published platform defaults" in the editor (the editor only labels the Kronos source).
  - The PostgreSQL file needs its own empty database; CI does not run the db project.
  ```
- With glab, if you use it: `glab mr create --source-branch feat/defaults-first-time-setup --target-branch next --title "<the commit title>" --draft`,
  then `glab mr update <MR id> --ready --label status::ready-to-merge` once every card line you own is complete.

**Reporting rule (this is how you hand it to us):** the MR is ready for us only when all four are true:
1. the MR pipeline is green on the **exact head SHA**;
2. the acceptance card (§8) is in the MR description with card lines 1-12 filled with pasted evidence;
3. the label `status::ready-to-merge` is on the MR (set it only after lines 1-12 are complete; line 13 is ours);
4. the merge-rules checklist (§8b) is in the MR description with your lines ticked.

You don't need to ask anyone for a review or an approval. Our review job picks the MR up, reviews your exact head SHA and merges
it into `next` in the next window. If we need changes, we post them as MR comments tied to a card line; fix them and push. A new
push means we review the new head again. **Do not merge, do not set auto-merge, do not rebase after review starts.**

## 8. Acceptance card (copy into the MR description and fill in every line)
```
PACK D1 (first-time defaults setup) acceptance card
Branched from (gitlab/next SHA): ________
Head SHA: ________   Pipeline: #____ success on this head: yes/no
[ ] 1. Base check (pack §2): paste the output of the three commands: FLOOR-OK, ANCHORS-OK (the diff printed nothing)
[ ] 2. `git diff --stat gitlab/next...HEAD` pasted: exactly the 12 files of pack §3, nothing else
[ ] 3. Catalog recount (pack §2): paste the output of the recount command: two lines, each `34 44`
[ ] 4. Red receipts, node and dom (pack §6a): `Test Files  5 failed (5)`, `Tests  4 failed | 5 passed (9)`, the four load errors and the four SETUP-HOOK failures visible
[ ] 5. Red receipt, PostgreSQL (pack §6d): `Tests  9 failed | 1 passed (10)`, the one passing test named
[ ] 6. Green (pack §6b): `Test Files  5 passed (5)`, `Tests  53 passed (53)`, 0 failed, 0 skipped (paste the summary)
[ ] 7. Regression set (pack §6c): 10 files, 0 failed, 0 skipped (paste the summary and the per-file lines)
[ ] 8. PostgreSQL (pack §6d): the three-file run, `Tests  28 passed (28)`, 0 skipped (paste the whole output); then the empty `docker ps -a --filter name=d1-pg`
[ ] 9. Mutation proofs M1-M6b (pack §6f): paste the failing `×` lines and counts of each row; `git status --short` clean after each restore
[ ] 10. lint, tsc, build: exit 0 (paste the last line of each and its exit code)
[ ] 11. The two `git grep` checks of pack §6e print what is shown there (paste both)
[ ] 12. Files outside pack §3 changed: "none"; package.json / package-lock.json / prisma/ unchanged; the "Notes for reviewers" block (pack §7) is in this description
[ ] 13. (we do this) review on the head SHA; merge into next in the next window; then the staging look of "Human steps" below
```

### 8b. Merge-rules checklist (copy it under the card)
Our review agents (not Sasha) review and merge through these gates; the lines marked "(us)" are ours, not yours.
```
[ ] Pipeline green on head <sha>
[ ] (us) Review by another agent posted: <link>
[ ] No open DO NOT MERGE / FIX / P1 on this head
[ ] My proof: acceptance card lines 1-12 above (unit, component and hook tests in CI, PostgreSQL suites on my machine)
[ ] status::ready-to-merge label
[ ] Branch up to date with next (`git merge-base --is-ancestor gitlab/next HEAD` -> exit 0)
[ ] (us) Gate decision to merge <sha>
[ ] (us) Merged head SHA: ________; staging health shows that SHA before another merge.
```

## 9. What "done" means
All of these are true:
- the MR is open from `feat/defaults-first-time-setup` to `next`, with the tests above in it;
- its pipeline is green on the head SHA;
- card lines 1-12 are filled with pasted evidence (lines 5 and 8 with real, non-skipped PostgreSQL runs), and the §8b lines you own are ticked;
- the label `status::ready-to-merge` is on it;
- no file outside §3 is changed.

What the code must do when it is done: **where no defaults version is active, a Super Admin action creates version 1 from the
role catalog as it stands (34 roles, 44 slide links, no trim, no allow-list) and chapter creation stops returning 503; where a
defaults version already exists, the action is refused with 409 and changes nothing.** Version 1 is immutable. A later choice of
a different role list (for example 27 roles) is a version 2 publish through the existing editor plus pack 10, and needs no rework of this pack.

Anything less is **not done** and not ready to merge: the review job marks it CHANGES NEEDED.

# Human steps (for the review team, not for Khushi)
Nothing below is a builder step. The builder never touches staging or production.
- **H1. Staging look (after the MR has merged into `next` and staging /api/health shows the merge SHA). Who: a named human with a staging Super Admin login, or the review team's look-only agent. Look only: click nothing but the menu.**
  1. Open `https://staging.letsdoitsmartly.com/admin/global-settings` and log in as Super Admin.
  2. Scroll to the card titled "Role defaults for future chapters". Take a screenshot with the address bar and the clock visible.
  - Expected (staging already holds Version 1, 67 roles, source Kronos, 5 test roles ticked: `cron/checks/issue41-D0.md`): the badge "Version 1", the line "67 roles · 67 enabled · 52 slide links", "Initial source: Kronos", the normal editor, and **no** "Set Up Defaults" button and no card saying "Role Defaults Have Not Been Set Up Yet". That is the refused path: it is the only path staging can show.
  - If the card says "Role Defaults Have Not Been Set Up Yet" instead, staging's state changed since that check: report it, press nothing.
  - Creation is proven by the PostgreSQL suite in the MR (card line 8), not on staging. The click path in a real browser is NOT VERIFIED anywhere until an environment without a defaults version exists.
- **H2. Production (owner decision, only when D1 reaches production by the next-to-main release path).** Production's defaults state is not known. A Super Admin (the owner, never an agent) opens `/admin/global-settings` on production and looks at the card. If it shows the editor, nothing is needed. If it shows "Role Defaults Have Not Been Set Up Yet", chapter creation there returns 503 now; pressing **Set Up Defaults** then **Create Version 1** creates version 1 from the 34-role catalog. Version 1 cannot be edited or deleted; a different list afterwards is a version 2 publish in the editor.
- **H3. Index.** The review team updates the D1 row of `00-INDEX.md` when the pack is released and again when it merges.

## If you get stuck
- **A line number doesn't match:** search for the quoted code text instead and carry on. The code text is the source of truth.
- **Base moved (§2: `FLOOR-OK` or `ANCHORS-OK` missing, anything printed by the diff, or the recount is not `34 44` twice):** don't adapt
  the code yourself. Put `BLOCKED: base moved` at the top of a draft MR description with the command output, push nothing else,
  and take the next READY pack. We update this pack.
- **Docker is missing, a port (55483 or 55457) is busy, or the §6d bootstrap fails** (`db push`, the `sed` lines, the trigger count): don't edit migrations
  or the test guards. Fill card lines 5 and 8 with `BLOCKED: <full error>` (or `BLOCKED: no Docker`), finish everything else and post the
  MR; we run the PostgreSQL suites ourselves. The MR is not merged until those lines have a real passing run from you or us.
- **The D1 PostgreSQL file fails its first test (`counts()` is not all zero) or says a version already exists:** the database was used. Run the Fresh block and run again.
- **A SETUP-PG test hangs or is cancelled for taking too long:** paste the output as BLOCKED; never raise a time limit, weaken an assertion or add an isolation level.
- **A SETUP-PANEL test fails because a text of the editor changed ("Version 1", "2 roles · 2 enabled · 14 slide links", `Role name for president`):** another pack
  changed the editor. Paste the failure as BLOCKED; don't edit the editor or the test.
- **TypeScript complains in `catalog-default-source.ts` about the `.ts` import:** the repo already has such imports (`src/lib/ppt/bundle.ts`) and `tsconfig.json` allows them. Compare with those. Don't add `any`. If it still fails, BLOCKED with the tsc output.
- **A test outside the new files fails in the MR pipeline:** paste the job output in the MR as BLOCKED; don't edit that test.
- **Any test can't pass with the §4 code after a real attempt:** push what you have, put `BLOCKED` at the top of the MR description
  with the exact failing test name, its full error output and what you tried, and keep diagnosing. We answer on the MR. BLOCKED
  is not done and is never merged.
- Don't change the design (the texts, the error codes, the single refusal rule, which files) to make a test pass.

---

## Plan gaps found while writing (for reviewers, not Khushi)
Checked read-only against the floor's files (the local copy `0e8fca44` has the same blob ids as `1b3256ce` for all 31 files in its base check plus `RoleDefaultsEditor.tsx`, compared through the GitLab file API); the new code and tests were run in a scratch copy of those files on a throwaway PostgreSQL 15 container (removed afterwards). Nothing ran on staging or production.

1. **Rescope applied; the facts file's D1 open questions 1-2 are answered "catalog as-is; order versus pack 10 is moot".** The pack builds version 1 from `DEFAULT_ROLES` exactly as it stands, with no trim and no allow-list (the facts' options (i) "land pack 10 first" and (ii) "filter by a 27-slug list" are both dropped). It makes no role decision and does not depend on pack 10. A later 27-role choice is a version 2 publish through the existing editor plus pack 10, with no rework of D1: a version 2 must keep version 1's `sourceManifestHash` (`role-default-versions.ts:113`), and the editor already passes it through.
2. **Counts recomputed at the floor, not copied.** `DEFAULT_ROLES` in `src/lib/role-defaults.ts`: 34 roles, 44 links (the facts' 27/37 are main's numbers). 3 roles have no links (`showrunner`, `education-coordinator`, `attendance-coordinator`); 7 links have no `templateKey` (named in test `SETUP-DRAFT fills exactly the seven links ...`); 19 roles have no `maxPerSlide` (the draft uses 8, the database column default) and one role has `maxSlidePages` (`champions-of-the-month`: 2). The facts' "12 of 27" is main's number.
3. **The catalog exists twice and an extension-less import picks the wrong one in Vitest.** `src/lib/` holds `role-defaults.ts` and an identical `role-defaults.mjs`. In Vitest, `import ... from "../role-defaults"` resolves to the `.mjs` (found when a mutation of the `.ts` slug failed no test). The builder and its test therefore import `../role-defaults.ts` explicitly (precedent: `src/lib/ppt/bundle.ts`; `tsconfig.json` has `allowImportingTsExtensions`), and the pin test also reads both files as text. `seedRoleDefaults.ts:5` still has the extension-less import; not changed here. No parity test existed before.
4. **The pin is the slug list plus the counts, not the manifest hash.** A hash pin would also fail on a harmless text edit; the slug list is what the owner's rescope asked to pin. The builder's own `sourceManifestHash` (sha256 of the roles JSON) is checked for determinism and format only.
5. **Zero roles (NOT VERIFIED in the facts, now checked).** The draft validator accepts `templates: []` (run: `safeParse` succeeds and the manifest hash computes; test `SETUP-DRAFT the validator accepts zero roles ...`). So the builder itself refuses an empty catalog (mutation M5), because an immutable empty version 1 would leave every new chapter without roles. NOT VERIFIED: whether the database accepts a version row with no template rows (nothing in the migration forbids it; not run) and what the zero-role healing branch of `chapter-access.ts` would then do (not investigated).
6. **"Not needed" re-verified at the floor.** No schema change: `RoleDefaultVersion.sourceKind` is a plain `String` (`schema.prisma:1162`), so `CATALOG_STANDARD` needs no migration. No new platform action: the route reuses `role-defaults.manage` (`chapter-action.ts:66,90`; live Super Admin, active, not activation-pending). `copyActiveRoleDefaults` is untouched, and the PostgreSQL test shows it copies exactly 34 roles and 44 links for a chapter created after setup. The 503 text is unchanged (S1.7's `provisioning.pg.test.ts` stays valid).
7. **UI placement chosen to avoid a conflict with D3a.** D3a (its §A3 file list) edits `RoleDefaultsEditor.tsx` and its test; the facts proposed an `initialize` prop and a button inside the editor. That is dropped for two reasons: the textual conflict, and a state trap (the editor reads `snapshot` once at mount, so a setup done while it is mounted with `null` would leave it on its empty card). The pack adds a new component and a small Panel edit instead; none of the files of this pack is in D3a's list, so D1 can be built before or after D3a. Consequence: the editor's own empty-state text becomes unreachable from the Panel and stays as dead but tested code. `RoleDefaultsEditor.tsx` is deliberately outside the §2 anchor list (D3a changes it); the Panel test depends on its texts ("Version 1", the counts line, the role-name label), and a mismatch is a BLOCKED case in "If you get stuck".
8. **Overlap with D2 and D6.** `role-default-versions.ts` is shared by D1, D2 and D6. D1 adds one import and one function between `bootstrapCanonicalRoleDefaults` and `publishRoleDefaults` and touches nothing else, so D2 (which will edit the copy path of the same file) can follow with a mechanical merge. D1 goes first only because the files overlap.
9. **One refusal rule instead of the facts' idempotent path.** The facts proposed "same source and same manifest returns the existing snapshot". The rescope says another call is refused with 409 and changes nothing, so there is no idempotent success. Two states, two messages, both 409: an active version exists ("Role defaults are already configured.") and versions exist but none is active ("Role defaults require administrator recovery before initial setup.", the same text `bootstrapCanonicalRoleDefaults` uses). The hook invalidates the read on any failure, so a Super Admin who lost the race sees the editor with the other admin's version. In the second state the setup card is shown on purpose (the Panel keys on "no active version"); the 409 text tells the Super Admin to call an administrator.
10. **Concurrency.** The function uses the existing Serializable wrapper plus `FOR UPDATE` on the settings row. Test `SETUP-PG two parallel first calls ...` asserts exactly one success, one refusal with status 409 and one version. The loser's message may be "already configured" or, after three serialization retries, "Concurrent role-default publication ..."; the test asserts only the status.
11. **Source labels.** New strings: `sourceKind` `CATALOG_STANDARD`, `sourceReference` `role-catalog`. The editor labels only `CANONICAL_CHAPTER` specially (`RoleDefaultsEditor.tsx:57`), so a version 1 made here reads "Source: Published platform defaults". Changing that line would edit the editor (D3a overlap); not done.
12. **Facts' open questions 3 and 4 not acted on.** No `AuditLog` row (zero existing callers; `createdBy` and `PlatformSettings.updatedBy` record the actor and the test asserts both). The 503 text is not changed to point at the button (it would need `provisioning.pg.test.ts:89,104` edited).
13. **Database fixture recipe is new.** `prisma migrate deploy` fails on an empty database (the old migration `20260411_add_slips_audit_and_profile_otp` needs type `ReportType`; reproduced), and the repo documents no recipe for the existing fixture databases. The recipe here is `db push` plus lines 141-188 of the role-defaults migration (the 7 immutability and sealing triggers). With it, the existing `role-default-versions.pg.test.ts` (12 tests) and `chapter-provisioning.pg.test.ts` (6) pass at the floor next to this pack's 10. Not run: S1.7's `provisioning.pg.test.ts` (needs port 55471 and role `s17_fixture`); D1 does not touch what it asserts. CI never runs the db project, so the PostgreSQL proof is local and reviewers should rerun it.
14. **Title Case.** Every new visible button, label and message is Title Case. The card title keeps the existing text "Role defaults for future chapters". Server error sentences follow the existing sentence case of `role-default-versions.ts`; the card shows a server message as returned.
15. **Hostile inputs on the route are tested** (`{}`, other source, extra field, array in the field, array, null, string, number, missing body, broken JSON, activation-pending Super Admin). The route has the same cookie-session and JSON-body exposure as the existing `versions/route.ts`; no CSRF token pattern exists on these routes, so none is added.
16. **Visible click path NOT VERIFIED anywhere.** Staging already holds Version 1 (67 roles, source Kronos), so a staging look shows only the refused path (Human steps H1). Creation is proven by the PostgreSQL suite and the Panel test; production's state is unknown (the owner looks, H2).
17. **Not run by the writer:** `npm run build` (her gate). `tsc` ran on a partial scratch copy of the repo (src and prisma only): no error in any file of this pack; the other errors there come from tests that import directories not copied. `eslint` on the 12 files was clean.
18. **Numbers are from real runs at the floor:** 53 tests in 5 files (green), 4 failed and 5 passed (red), regression 10 files and 469 tests, PostgreSQL 10 (D1 file) and 28 (three files). The regression count can rise if another merged pack adds tests to those files; the card rule says so.
19. **Vitest filters** are case-insensitive path substrings, and one filter that matches nothing does not fail a command whose other filters match. The collected files were checked for every command in §6; `role-defaults/__tests__` contains a forward slash and matched on the Windows run.
20. **Unpinned versions already in `package.json`** (for example `zod` `^4.3.2`, `@tanstack/react-query` `^5.90.16`) conflict with the pinning rule. This pack doesn't touch them; flag for a separate pin pass.
21. **Index.** The D1 row of `00-INDEX.md` ("depends on: nothing", target `next`) fits this pack; its branch (`feat/defaults-first-time-setup`) and commit title are new, and the row's state needs updating when the pack is released.

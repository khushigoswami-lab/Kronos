import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BulkSlideLinkEditor } from "../../../src/components/roles/BulkSlideLinkDialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "../../../src/components/ui/dialog";
import { Button } from "../../../src/components/ui/button";
import type { RoleSlideLinkPreview } from "../../../src/lib/ppt/role-slide-mapping-service";
import type { ApplyRoleSlideLinksInput } from "../../../src/lib/ppt/role-slide-link-contract";
import "../../../src/app/globals.css";
const roleId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const preview: RoleSlideLinkPreview = { previewToken: "pure-ui-fixture", expiresAt: Date.now() + 1_800_000, beforeAfter: [], roles: [{ role: { id: roleId, name: "President", slug: "president", isActive: true, defaultTemplateSlug: "president", mappingRevision: 4, updatedAt: "2026-10-03T00:00:00Z", mappings: [] }, skipped: false, defaultVersionId: "fixture-version", candidates: Array.from({ length: 19 }, (_, index) => ({ slideId: `custom_fixture_${index}`, label: index === 17 ? "Custom designation" : index === 18 ? "Owned designation" : `Slide ${index}`, templateKey: index === 17 ? null : "sponsor_card", selected: index < 17, needsTemplate: index === 17, compatible: true, displayMode: "ROLE_TITLE", displayOrder: index, source: index === 17 ? "name-match" : "consumed-default", owner: index === 18 ? { slideId: "custom_fixture_18", roleId: "fixture-owner", roleName: "Former President" } : null })) }] };
function Fixture() {
  const [chapter, setChapter] = useState("chapter-a"); const [open, setOpen] = useState(false); const firstAttempt = useRef<ApplyRoleSlideLinksInput | null>(null);
  return <main className="mx-auto max-w-6xl p-4 sm:p-8"><Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button>Open role links</Button></DialogTrigger><DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-5xl min-w-0 overflow-y-auto p-4 sm:p-6"><DialogHeader><DialogTitle>Link roles to slides</DialogTitle><DialogDescription>Pure component fixture. No route, authentication, database or provider.</DialogDescription></DialogHeader><label className="text-sm">Fixture chapter<select aria-label="Fixture chapter" value={chapter} onChange={(event) => setChapter(event.target.value)} className="min-h-11 rounded border px-3"><option value="chapter-a">Owned chapter A</option><option value="chapter-b">Owned chapter B</option></select></label>
    <BulkSlideLinkEditor key={chapter} chapterId={chapter} chapterName={chapter === "chapter-a" ? "Owned chapter A" : "Owned chapter B"} preview={preview} review={async (input) => ({ ...preview, previewToken: "reviewed-pure-fixture", beforeAfter: (input.draftOperations ?? []).map((operation) => ({ roleId: operation.roleId, before: [], after: operation.mappings })) })} apply={async (input) => {
      if (new URLSearchParams(location.search).has("reject")) throw new Error("Role changed. Refresh the review.");
      if (new URLSearchParams(location.search).has("lost") && !firstAttempt.current) { firstAttempt.current = input; throw new Error("Connection lost. Retry this reviewed apply."); }
      if (firstAttempt.current && firstAttempt.current.idempotencyKey !== input.idempotencyKey) throw new Error("Fixture observed a changed retry key");
      return { receiptId: "pure-apply-receipt", operation: "APPLY", roleCount: input.operations.length, mappingCount: input.operations.reduce((count, row) => count + row.mappings.length, 0), undone: false };
    }} undo={async () => ({ receiptId: "pure-undo-receipt", operation: "UNDO", roleCount: 1, mappingCount: 0, undone: true })} />
  </DialogContent></Dialog></main>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);

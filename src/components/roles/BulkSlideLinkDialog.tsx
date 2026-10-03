"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRoleSlideLinks } from "@/hooks/useRoleSlideLinks";
import { useSlideDefinitions } from "@/hooks/useSlideDefinitions";
import { createRoleLinkDraft, replaceDraftRole, changeDraftCandidate, collectRoleLinkOperations, canSelectDraftCandidate, applyTemplateToSelected } from "./role-slide-link-draft";
import { SlideLinkCandidateTable, matchesSlideLinkFilter } from "./SlideLinkCandidateTable";
import { SlideLinkPreview, type ProposedRoleMappingPreview } from "./SlideLinkPreview";
import type { SlideLinkCandidate } from "@/lib/ppt/role-slide-link-suggestions";
import { DESIGNATION_TEMPLATES } from "@/lib/ppt/designation-template-registry";
import type { ApplyRoleSlideLinksInput, PreviewRoleSlideLinksInput } from "@/lib/ppt/role-slide-link-contract";
import type { RoleSlideLinkPreview, RoleSlideLinkResult } from "@/lib/ppt/role-slide-mapping-service";
export type BulkSlideLinkEditorProps = { chapterId: string; chapterName: string; preview: RoleSlideLinkPreview; slideIds?: Record<string, string>; intent?: "onboarding" | "manual"; roleIds?: string[]; review: (input: PreviewRoleSlideLinksInput) => Promise<RoleSlideLinkPreview>; apply: (input: ApplyRoleSlideLinksInput) => Promise<RoleSlideLinkResult>; undo: (input: { receiptId: string; idempotencyKey: string }) => Promise<RoleSlideLinkResult>; refresh?: () => Promise<RoleSlideLinkPreview> };
export function BulkSlideLinkEditor(props: BulkSlideLinkEditorProps) {
  const [draft, setDraft] = useState(() => createRoleLinkDraft(props.preview.roles)); const [query, setQuery] = useState("");
  const [reviewed, setReviewed] = useState<{ preview: RoleSlideLinkPreview; request: ApplyRoleSlideLinksInput } | null>(null);
  const [error, setError] = useState(""); const [pending, setPending] = useState(false); const busy = useRef(false);
  const [result, setResult] = useState<RoleSlideLinkResult | null>(null); const undoKey = useRef<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{ row: SlideLinkCandidate; proposed?: ProposedRoleMappingPreview } | null>(null);
  const [templateResult, setTemplateResult] = useState("");
  let collected: ReturnType<typeof collectRoleLinkOperations> = { operations: [], confirmedRoleIds: [] }; let invalid = "";
  try { collected = collectRoleLinkOperations(draft); } catch (failure) { invalid = failure instanceof Error ? failure.message : "Review the selected links."; }
  const count = collected.operations.reduce((total, entry) => total + entry.mappings.length, 0);
  const changed = (next: typeof draft) => { setDraft(next); setReviewed(null); setPreviewTarget(null); setResult(null); setError(""); setTemplateResult(""); undoKey.current = null; };
  const run = async (action: () => Promise<void>) => {
    if (busy.current) return; busy.current = true; setPending(true); setError("");
    try { await action(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Slide links could not be saved. Your selection has been retained."); }
    finally { busy.current = false; setPending(false); }
  };
  const review = () => run(async () => {
    const input: PreviewRoleSlideLinksInput = { intent: props.intent ?? "manual", ...(props.roleIds !== undefined ? { roleIds: props.roleIds } : {}), draftOperations: collected.operations, confirmedRoleIds: collected.confirmedRoleIds };
    const preview = await props.review(input); if (!preview.previewToken) throw new Error("No reviewed preview was returned. Refresh and try again.");
    setReviewed({ preview, request: { ...collected, previewToken: preview.previewToken, idempotencyKey: crypto.randomUUID() } });
  });
  return <div className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{props.chapterName} · {collected.operations.length} {collected.operations.length === 1 ? "role" : "roles"} · {count} selected {count === 1 ? "link" : "links"}</p><span className="text-xs text-muted-foreground">Apply changes only after review</span></div>
    <SlideLinkCandidateTable draft={draft} query={query} setQuery={setQuery} disabled={pending || !!result} change={(roleId, slideId, patch) => changed(changeDraftCandidate(draft, roleId, slideId, patch))} replace={(roleId, value) => changed(replaceDraftRole(draft, roleId, value))} preview={(row) => setPreviewTarget({ row })} applyTemplate={(key) => { const next = applyTemplateToSelected(draft, key); changed(next.draft); setTemplateResult(`Updated ${next.appliedCount} selected links; skipped ${next.skippedCount} incompatible links.`); }} selectFiltered={(value) => {
      let next = draft; for (const entry of draft) for (const row of entry.candidates) if (matchesSlideLinkFilter(entry, row, query) && (!value || canSelectDraftCandidate(row))) next = changeDraftCandidate(next, entry.role.id, row.slideId, { selected: value }); changed(next);
    }} />
    {templateResult && <p role="status" className="text-sm text-muted-foreground">{templateResult}</p>}
    {previewTarget && <SlideLinkPreview chapterId={props.chapterId} slideKey={previewTarget.row.slideId} slideId={props.slideIds?.[previewTarget.row.slideId]} label={previewTarget.row.label} proposedRoleMapping={previewTarget.proposed} />}
    {invalid && <p role="alert" className="text-sm text-destructive">{invalid}</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!result && <div className="flex flex-wrap gap-3"><Button disabled={pending || !!invalid || !collected.operations.length} onClick={review}>Review changes ({count} links)</Button>{props.refresh && <Button variant="outline" disabled={pending} onClick={() => run(async () => {
      const latest = await props.refresh!(); const fresh = new Map(latest.roles.map((entry) => [entry.role.id, entry]));
      if (draft.some((entry) => (entry.replace || entry.candidates.some((row) => row.selected)) && !fresh.has(entry.role.id))) throw new Error("A selected role is no longer active. Your choices remain visible for review.");
      changed(draft.map((entry) => fresh.has(entry.role.id) ? { ...entry, role: fresh.get(entry.role.id)!.role, defaultVersionId: fresh.get(entry.role.id)!.defaultVersionId } : entry));
    })}>Refresh role state</Button>}</div>}
    {reviewed && !result && <section aria-label="Complete role link review" className="min-w-0 rounded-lg border bg-muted/30 p-4 space-y-4"><h3 className="font-semibold">Review complete before and after links</h3>
      {reviewed.preview.beforeAfter.map((entry) => {
        const name = draft.find((role) => role.role.id === entry.roleId)?.role.name ?? "Selected role";
        const rows = (values: unknown[]) => values.map((value) => {
          const row = value as { slideId: string; templateKey: string | null; displayOrder: number; displayMode: string };
          const label = draft.find((role) => role.role.id === entry.roleId)?.candidates.find((candidate) => candidate.slideId === row.slideId)?.label ?? row.slideId;
          const template = DESIGNATION_TEMPLATES.find((item) => item.key === row.templateKey)?.label ?? row.templateKey ?? "Existing fallback";
          return <li key={row.slideId} className="break-words text-sm"><span className="font-medium">{label}</span> <span className="text-muted-foreground">({row.slideId}) · {template} · {row.displayMode.replaceAll("_", " ")} · order {row.displayOrder}</span></li>;
        });
        return <div key={entry.roleId} className="min-w-0 space-y-2"><h4 className="font-medium">{name}</h4><div className="grid min-w-0 gap-3 sm:grid-cols-2"><div><p className="text-sm font-medium">Before</p><ul aria-label={`Before links for ${name}`}>{entry.before.length ? rows(entry.before) : <li className="text-sm">No links</li>}</ul></div><div><p className="text-sm font-medium">After</p><ul aria-label={`After links for ${name}`}>{entry.after.length ? rows(entry.after) : <li className="text-sm">No links</li>}</ul></div></div></div>;
      })}
      {reviewed.request.operations.flatMap((operation) => operation.mappings.map((mapping) => {
        const row = draft.find((entry) => entry.role.id === operation.roleId)?.candidates.find((entry) => entry.slideId === mapping.slideId);
        if (!row) return null;
        return <Button key={`${operation.roleId}:${mapping.slideId}`} variant="outline" disabled={pending} onClick={() => setPreviewTarget({ row, proposed: { previewToken: reviewed.request.previewToken, operations: reviewed.request.operations, confirmedRoleIds: reviewed.request.confirmedRoleIds, roleId: operation.roleId, slideKey: mapping.slideId, templateKey: mapping.templateKey } })}>Preview reviewed template: {row.label}</Button>;
      }))}
      <Button disabled={pending} onClick={() => run(async () => { setResult(await props.apply(reviewed.request)); setPreviewTarget(null); })}>Apply {count} {count === 1 ? "link" : "links"}</Button>
    </section>}
    {result && <div className="min-w-0 space-y-3"><p role="status" className="text-sm">{result.operation === "UNDO" || result.undone ? "Undo complete. Original links restored." : `Applied ${result.mappingCount} ${result.mappingCount === 1 ? "link" : "links"} across ${result.roleCount} ${result.roleCount === 1 ? "role" : "roles"}.`}</p>{!result.undone && <Button variant="outline" disabled={pending} onClick={() => run(async () => { undoKey.current ??= crypto.randomUUID(); setResult(await props.undo({ receiptId: result.receiptId, idempotencyKey: undoKey.current })); setPreviewTarget(null); })}>Undo this apply</Button>}</div>}
  </div>;
}
export type BulkSlideLinkDialogProps = { chapterId: string | null; actorUserId: string | null; permissionRevision?: string; chapterName: string; open: boolean; onOpenChange: (open: boolean) => void; roleIds?: string[]; intent?: "onboarding" | "manual" };
export function BulkSlideLinkDialog(props: BulkSlideLinkDialogProps) {
  const links = useRoleSlideLinks({ chapterId: props.chapterId, actorUserId: props.actorUserId, permissionRevision: props.permissionRevision, roleIds: props.roleIds, intent: props.intent, enabled: props.open });
  const slides = useSlideDefinitions(props.open ? props.chapterId : null);
  const slideIds = Object.fromEntries((slides.data?.data ?? []).map((slide) => [slide.slideKey, slide.id]));
  const key = JSON.stringify([props.actorUserId, props.chapterId, props.permissionRevision, props.roleIds]);
  return <Dialog open={props.open} onOpenChange={props.onOpenChange}><DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-5xl min-w-0 overflow-y-auto p-4 sm:p-6"><DialogHeader><DialogTitle>Link roles to slides</DialogTitle><DialogDescription>Review complete links for {props.chapterName}, then apply them together. Existing links stay preserved unless you confirm replacement.</DialogDescription></DialogHeader>
    {links.preview.isError ? <div className="space-y-3"><p role="alert">{links.preview.error.message}</p><Button variant="outline" onClick={() => void links.preview.refetch()}>Try again</Button></div> : links.preview.data && props.chapterId ? <BulkSlideLinkEditor key={key} chapterId={props.chapterId} chapterName={props.chapterName} preview={links.preview.data} slideIds={slideIds} roleIds={props.roleIds} intent={props.intent} review={links.review.mutateAsync} apply={links.apply.mutateAsync} undo={links.undo.mutateAsync} refresh={async () => { const result = await links.preview.refetch(); if (!result.data || result.error) throw result.error ?? new Error("Role state could not be refreshed."); return result.data; }} /> : <p role="status">Loading role slide suggestions…</p>}
  </DialogContent></Dialog>;
}

"use client";
import { useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useCreateRole, useRoleDefinitions, useUpdateRole, type RoleDefinition } from "@/hooks/useRoleDefinitions";
import { useSlideDefinitions } from "@/hooks/useSlideDefinitions";
import { useRoleSlideLinks } from "@/hooks/useRoleSlideLinks";
import { DESIGNATION_DISPLAY_MODE_OPTIONS } from "@/lib/ppt/designation-template-registry";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SlideLinkCandidateTable, matchesSlideLinkFilter } from "./SlideLinkCandidateTable";
import { SlideLinkPreview, type ProposedRoleMappingPreview } from "./SlideLinkPreview";
import { applyRoleDisplayModeToNewLinks, initialRoleDefinitionDraft, roleDefinitionDraftMappings } from "./role-definition-draft";
import { applyTemplateToSelected, canSelectDraftCandidate, changeDraftCandidate, collectRoleLinkOperations, replaceDraftRole } from "./role-slide-link-draft";
import type { ProposedNewRole } from "@/lib/ppt/new-role-template-preview";
import type { SlideLinkCandidate } from "@/lib/ppt/role-slide-link-suggestions";
import type { RoleSlideLinkPreview } from "@/lib/ppt/role-slide-mapping-service";
import { FieldsUnderPhotoControl, RolePhotoFieldsDialog } from "./FieldsUnderPhotoControl";
export type RoleDefinitionDialogProps = { chapterId: string; role?: RoleDefinition; onClose: () => void };
export function RoleDefinitionDialog(props: RoleDefinitionDialogProps) {
  const { data: session } = useSession();
  const canManageRoles = session?.user?.designations?.includes("showrunner") || session?.user?.allowedPages?.includes("/showrunner");
  if (props.role && session?.user?.role === "LT_MEMBER" && !canManageRoles) return <RolePhotoFieldsDialog chapterId={props.chapterId} role={props.role} onClose={props.onClose} />;
  return <RoleDefinitionLoader {...props} />;
}
function RoleDefinitionLoader(props: RoleDefinitionDialogProps) {
  const slides = useSlideDefinitions(props.chapterId); const roles = useRoleDefinitions(props.chapterId, { includeInactive: true });
  if (!slides.data || !roles.data) return <Dialog open onOpenChange={(open) => { if (!open) props.onClose(); }}><DialogContent><DialogHeader><DialogTitle>{props.role ? "Edit Role" : "Add New Role"}</DialogTitle><DialogDescription>Loading owned role and slide state.</DialogDescription></DialogHeader>{slides.isError || roles.isError ? <p role="alert">Role editor unavailable. Close and try again.</p> : <p role="status">Loading role editor…</p>}</DialogContent></Dialog>;
  return <RoleDefinitionEditor {...props} slides={slides.data.data} roles={roles.data.data} />;
}
export function RoleDefinitionEditor({ chapterId, role, onClose, slides, roles }: RoleDefinitionDialogProps & { slides: NonNullable<ReturnType<typeof useSlideDefinitions>["data"]>["data"]; roles: RoleDefinition[] }) {
  const { data: session } = useSession(); const create = useCreateRole(chapterId); const update = useUpdateRole(chapterId);
  const links = useRoleSlideLinks({ chapterId, actorUserId: session?.user?.id ?? null, permissionRevision: session?.user?.permissionRevision, roleIds: role ? [role.id] : [], enabled: !!role?.isActive });
  const [name, setName] = useState(role?.name ?? ""); const [allowMultiple, setMultiple] = useState(role?.allowMultiple ?? false);
  const [frequency, setFrequency] = useState(role?.frequency ?? "WEEKLY"); const [active, setActive] = useState(role?.isActive ?? true);
  const [maxPerSlide, setMaxPerSlide] = useState<number | undefined>(role?.maxPerSlide); const [maxSlidePages, setMaxSlidePages] = useState<number | null>(role?.maxSlidePages ?? null);
  const [displayMode, setDisplayMode] = useState(role?.displayMode ?? "COMPANY_INFO");
  const [draft, setDraft] = useState(() => initialRoleDefinitionDraft(role, slides, roles, chapterId)); const [query, setQuery] = useState("");
  const [error, setError] = useState(""); const [pending, setPending] = useState(false); const busy = useRef(false);
  const [reviewed, setReviewed] = useState<{ previewToken: string; operations: ProposedRoleMappingPreview["operations"]; confirmedRoleIds: string[]; beforeAfter: RoleSlideLinkPreview["beforeAfter"] } | null>(null);
  const [target, setTarget] = useState<{ row: SlideLinkCandidate; mode: "current" | "chosen" } | null>(null);
  const metadata = { name: name.trim(), allowMultiple, frequency, maxPerSlide, maxSlidePages, displayMode };
  let mappings: ReturnType<typeof roleDefinitionDraftMappings>; let invalid = "";
  try { mappings = roleDefinitionDraftMappings(draft, !!role); } catch (failure) { invalid = failure instanceof Error ? failure.message : "Review the links."; }
  const changed = (next: typeof draft) => { setDraft(next); setReviewed(null); setTarget(null); setError(""); };
  const run = async (action: () => Promise<void>) => { if (busy.current) return; busy.current = true; setPending(true); setError(""); try { await action(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Role could not be saved. Your draft is retained."); } finally { busy.current = false; setPending(false); } };
  const selected = draft[0].candidates.filter((row) => row.selected);
  const chosenMapping = target?.mode === "chosen" && role && reviewed && target.row.templateKey ? { previewToken: reviewed.previewToken, operations: reviewed.operations, confirmedRoleIds: reviewed.confirmedRoleIds, roleId: role.id, slideKey: target.row.slideId, templateKey: target.row.templateKey } : undefined;
  const newRole = target?.mode === "chosen" && !role && target.row.templateKey && mappings ? { metadata, mappings, slideKey: target.row.slideId, templateKey: target.row.templateKey } as ProposedNewRole : undefined;
  const targetId = slides.find((slide) => slide.slideKey === target?.row.slideId)?.id;
  return <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}><DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-4xl min-w-0 overflow-y-auto p-4 sm:p-6 [&_button]:min-h-11 [&_input]:min-h-11"><DialogHeader><DialogTitle>{role ? "Edit Role" : "Add New Role"}</DialogTitle><DialogDescription>Save role details and reviewed links together. Holder assignments stay unchanged.</DialogDescription></DialogHeader>
    <div className="grid min-w-0 gap-4 sm:grid-cols-2"><label className="text-sm">Role Name<Input aria-label="Role Name" value={name} disabled={pending} onChange={(event) => { setName(event.target.value); changed(draft.map((entry) => ({ ...entry, role: { ...entry.role, name: event.target.value || "New role" } }))); }} /></label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={allowMultiple} disabled={pending} onChange={(event) => { setMultiple(event.target.checked); setReviewed(null); setTarget(null); }} />Allow multiple members in this role</label>
      <label className="text-sm">Frequency<select aria-label="Frequency" className="min-h-11 w-full rounded-md border bg-background px-3" value={frequency} disabled={pending} onChange={(event) => { setFrequency(event.target.value as typeof frequency); setTarget(null); }}>{["WEEKLY", "MONTHLY", "TENURE"].map((value) => <option key={value}>{value}</option>)}</select></label>
      <label className="text-sm">Subtitle shown under member names<select aria-label="Role display mode" className="min-h-11 w-full rounded-md border bg-background px-3" value={displayMode} disabled={pending} onChange={(event) => { const next = event.target.value as typeof displayMode; setDisplayMode(next); changed(applyRoleDisplayModeToNewLinks(draft, next)); }}>{DESIGNATION_DISPLAY_MODE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label className="text-sm">Members per slide<Input aria-label="Members per slide" type="number" min={1} max={50} value={maxPerSlide ?? ""} placeholder="Chapter default" disabled={pending} onChange={(event) => { setMaxPerSlide(event.target.value ? Number(event.target.value) : undefined); setTarget(null); }} /></label>
      <label className="text-sm">Maximum slide pages (blank for unlimited)<Input aria-label="Maximum slide pages" type="number" min={1} max={20} value={maxSlidePages ?? ""} disabled={pending} onChange={(event) => { setMaxSlidePages(event.target.value ? Number(event.target.value) : null); setTarget(null); }} /></label>
      {role && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={active} disabled={pending} onChange={(event) => setActive(event.target.checked)} />Role active</label>}
    </div>
    {role && session?.user?.role && <FieldsUnderPhotoControl chapterId={chapterId} role={role} />}
    {role && !role.isActive && <p className="text-sm text-muted-foreground">Inactive role links and holders are retained. Reactivate and save before editing links.</p>}
    <SlideLinkCandidateTable draft={draft} query={query} setQuery={setQuery} disabled={pending || !!role && !role.isActive} change={(id, key, patch) => changed(changeDraftCandidate(draft, id, key, patch))} replace={(id, value) => changed(replaceDraftRole(draft, id, value))} applyTemplate={(key) => changed(applyTemplateToSelected(draft, key).draft)} preview={(row) => setTarget({ row, mode: "current" })} selectFiltered={(value) => { let next = draft; for (const entry of draft) for (const row of entry.candidates) if (matchesSlideLinkFilter(entry, row, query) && (!value || canSelectDraftCandidate(row))) next = changeDraftCandidate(next, entry.role.id, row.slideId, { selected: value }); changed(next); }} />
    {invalid && <p role="alert" className="text-sm text-destructive">{invalid}</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {role?.isActive && mappings !== undefined && !invalid && <Button variant="outline" disabled={pending} onClick={() => run(async () => { const collected = collectRoleLinkOperations(draft); const result = await links.review.mutateAsync({ intent: "manual", roleIds: [role.id], draftOperations: collected.operations, confirmedRoleIds: collected.confirmedRoleIds }); if (!result.previewToken) throw new Error("Reviewed preview unavailable."); setReviewed({ ...collected, previewToken: result.previewToken, beforeAfter: result.beforeAfter }); })}>Review chosen templates</Button>}
    {reviewed && <section aria-label="Complete atomic role link review" className="rounded-md border p-3 space-y-2"><h3 className="font-medium">Complete before and after links</h3>{reviewed.beforeAfter.map((entry) => <div key={entry.roleId} className="grid min-w-0 gap-3 sm:grid-cols-2">{(["before", "after"] as const).map((side) => <div key={side}><p className="text-sm font-medium capitalize">{side}</p><ul>{entry[side].length ? entry[side].map((value) => { const row = value as { slideId: string; templateKey: string | null; displayOrder: number; displayMode: string }; return <li key={row.slideId} className="break-words text-sm">{slides.find((slide) => slide.slideKey === row.slideId)?.label ?? row.slideId} ({row.slideId}) · {row.templateKey ?? "Existing fallback"} · {row.displayMode} · order {row.displayOrder}</li>; }) : <li className="text-sm">No links</li>}</ul></div>)}</div>)}</section>}
    {(!role || reviewed) && selected.map((row) => <Button key={row.slideId} variant="outline" disabled={pending || !name.trim() || !!invalid} onClick={() => setTarget({ row, mode: "chosen" })}>Preview chosen template: {row.label}</Button>)}
    {target && <SlideLinkPreview chapterId={chapterId} slideKey={target.row.slideId} slideId={targetId} label={target.row.label} proposedRoleMapping={chosenMapping} proposedNewRole={newRole} />}
    <DialogFooter><Button variant="outline" disabled={pending} onClick={onClose}>Cancel</Button><Button disabled={pending || !name.trim() || !!invalid || !!role && mappings !== undefined && !reviewed} onClick={() => run(async () => { if (role) await update.mutateAsync({ roleId: role.id, ...metadata, isActive: active, expectedMappingRevision: role.mappingRevision, ...(mappings !== undefined ? { mappings } : {}) }); else await create.mutateAsync({ ...metadata, mappings: mappings ?? [] }); onClose(); })}>{pending ? "Saving…" : role ? "Save Role" : "Create Role"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

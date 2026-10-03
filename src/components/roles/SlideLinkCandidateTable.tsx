"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DESIGNATION_DISPLAY_MODES, DESIGNATION_TEMPLATES, LEGACY_TITLE_ONLY_SLIDE_KEY } from "@/lib/ppt/designation-template-registry";
import type { SlideLinkCandidate } from "@/lib/ppt/role-slide-link-suggestions";
import { canSelectDraftCandidate, type RoleLinkDraft, type DraftSlideLinkCandidate } from "./role-slide-link-draft";
type Props = { draft: RoleLinkDraft[]; query: string; setQuery: (value: string) => void; change: (roleId: string, slideId: string, patch: Partial<Pick<DraftSlideLinkCandidate, "selected" | "templateKey" | "displayMode" | "displayOrder" | "removeConfirmed">>) => void; replace: (roleId: string, value: boolean) => void; selectFiltered: (value: boolean) => void; applyTemplate?: (key: string) => void; preview: (row: SlideLinkCandidate) => void; disabled: boolean };
export const matchesSlideLinkFilter = (entry: RoleLinkDraft, row: SlideLinkCandidate, query: string) => `${entry.role.name} ${row.label} ${row.slideId}`.toLowerCase().includes(query.trim().toLowerCase());
const control = "min-h-11 min-w-0 max-w-full rounded-md border bg-background px-3 text-base";
export function SlideLinkCandidateTable({ draft, query, setQuery, change, replace, selectFiltered, applyTemplate, preview, disabled }: Props) {
  const [bulkTemplate, setBulkTemplate] = useState("single_person"); const selected = draft.reduce((count, entry) => count + entry.candidates.filter((row) => row.selected).length, 0);
  const outside = draft.reduce((count, entry) => count + entry.candidates.filter((row) => row.selected && !matchesSlideLinkFilter(entry, row, query)).length, 0);
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-col gap-2 sm:flex-row"><Input aria-label="Search role slide links" placeholder="Search roles or slides" value={query} onChange={(event) => setQuery(event.target.value)} className="min-h-11 min-w-0 text-base" disabled={disabled} /><Button variant="outline" disabled={disabled} onClick={() => selectFiltered(true)}>Select all filtered</Button><Button variant="ghost" disabled={disabled} onClick={() => selectFiltered(false)}>Clear filtered selection</Button></div>
    {outside > 0 && <p className="text-sm text-muted-foreground">{outside} selected links outside this filter remain included.</p>}
    {applyTemplate && <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end"><label className="min-w-0 text-sm flex flex-col gap-1">Template for all selected links<select aria-label="Bulk template for selected links" className={control} value={bulkTemplate} disabled={disabled || !selected} onChange={(event) => setBulkTemplate(event.target.value)}>{DESIGNATION_TEMPLATES.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label><Button variant="outline" disabled={disabled || !selected} onClick={() => applyTemplate(bulkTemplate)}>Use template for selected links</Button></div>}
    <fieldset disabled={disabled} className="min-w-0 space-y-4"><legend className="sr-only">Choose reviewed role slide links</legend>
      {draft.map((entry) => {
        const rows = entry.candidates.filter((row) => matchesSlideLinkFilter(entry, row, query)); if (!rows.length && query.trim()) return null;
        const mapped = entry.role.mappings.length > 0; const editable = !mapped || entry.replace;
        return <section key={entry.role.id} className="min-w-0 rounded-lg border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold break-words">{entry.role.name}</h3>{mapped && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" aria-label={`Replace mappings for ${entry.role.name}`} checked={entry.replace} onChange={(event) => replace(entry.role.id, event.target.checked)} />Replace existing links</label>}</div>
          {mapped && !entry.replace && <p className="text-sm text-muted-foreground">Existing links are preserved. Check replacement to review changes.</p>}
          {!entry.candidates.length && <p className="text-sm text-muted-foreground">No suggested PPT links for this role.</p>}
          {rows.map((row) => <div key={row.slideId} className="min-w-0 rounded-md bg-muted/30 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex min-h-11 min-w-0 items-center gap-2"><input type="checkbox" aria-label={`Select ${row.label} for ${entry.role.name}`} checked={row.selected} disabled={!editable || !canSelectDraftCandidate(row)} onChange={(event) => change(entry.role.id, row.slideId, { selected: event.target.checked })} /><span className="break-words text-sm font-medium">{row.label}</span></label><Button variant="ghost" onClick={() => preview(row)}>Preview current slide</Button></div>
            <p className="text-xs text-muted-foreground break-words">{row.source === "current" ? "Current link" : row.source === "consumed-default" ? "Chapter default" : row.source === "active-default" ? "Active platform default, reviewed manually" : "Suggested by name, choose explicitly"}</p>
            {row.owner && <p className="text-sm text-destructive">Linked to {row.owner.roleName}. This link cannot be transferred.</p>}
            {!row.compatible && <p className="text-sm text-destructive">This slide is archived or is not a designation slide.</p>}
            <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)]">
              <label className="min-w-0 text-sm flex flex-col gap-1">Template<select className={control} aria-label={`Template for ${row.label} in ${entry.role.name}`} value={row.templateKey ?? ""} disabled={!editable || !!row.owner || !row.compatible} onChange={(event) => change(entry.role.id, row.slideId, { templateKey: event.target.value || null })}>
                <option value="">Choose a template</option>{row.templateKey && !DESIGNATION_TEMPLATES.some((item) => item.key === row.templateKey) && !(row.templateKey === "title_only" && row.slideId === LEGACY_TITLE_ONLY_SLIDE_KEY) && <option value={row.templateKey}>{row.templateKey} (existing, needs review)</option>}{DESIGNATION_TEMPLATES.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}{row.slideId === LEGACY_TITLE_ONLY_SLIDE_KEY && <option value="title_only">Title only (reviewed legacy slide)</option>}
              </select></label>
              <label className="min-w-0 text-sm flex flex-col gap-1">Display mode<select className={control} aria-label={`Display mode for ${row.label} in ${entry.role.name}`} value={row.displayMode} disabled={!editable || !!row.owner || !row.compatible} onChange={(event) => change(entry.role.id, row.slideId, { displayMode: event.target.value as SlideLinkCandidate["displayMode"] })}>{DESIGNATION_DISPLAY_MODES.map((mode) => <option key={mode} value={mode}>{mode.replaceAll("_", " ")}</option>)}</select></label>
              <label className="min-w-0 text-sm flex flex-col gap-1">Order<Input type="number" min={0} step={1} aria-label={`Order for ${row.label} in ${entry.role.name}`} value={row.displayOrder} disabled={!editable} onChange={(event) => change(entry.role.id, row.slideId, { displayOrder: Number(event.target.value) })} className="min-h-11 min-w-0 text-base" /></label>
            </div>{row.needsTemplate && <p className="text-sm text-muted-foreground">Choose a supported template before selecting this link.</p>}
            {entry.replace && row.source === "current" && row.needsTemplate && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" aria-label={`Remove existing ${row.label} from ${entry.role.name}`} checked={row.removeConfirmed} onChange={(event) => change(entry.role.id, row.slideId, { removeConfirmed: event.target.checked })} />Explicitly remove this existing link</label>}
          </div>)}
        </section>;
      })}
    </fieldset>
  </div>;
}

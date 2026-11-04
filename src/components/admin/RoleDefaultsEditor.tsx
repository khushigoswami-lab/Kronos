"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DESIGNATION_DISPLAY_MODES, DESIGNATION_TEMPLATES, LEGACY_TITLE_ONLY_SLIDE_KEY } from "@/lib/ppt/designation-template-registry";
import { SLIDE_CATALOG } from "@/lib/ppt-slides";
import { roleDefaultDraftSchema, type RoleDefaultDraft } from "@/lib/roles/role-default-validation";
import { reviewRoleDefaultChanges, type PublishRoleDefaultsInput, type RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";
import { buildRoleDefaultsCsv, roleDefaultsCsvFileName } from "@/lib/roles/role-defaults-export";
import { downloadTextFile } from "@/lib/export/download-text";

const selectClass = "min-h-11 min-w-0 max-w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const cloneDraft = (snapshot: RoleDefaultSnapshot): RoleDefaultDraft => ({
  templates: structuredClone(snapshot.templates), blueprints: structuredClone(snapshot.blueprints), sourceManifestHash: snapshot.sourceManifestHash,
});

export function RoleDefaultsEditor({ snapshot, publish }: {
  snapshot: RoleDefaultSnapshot | null;
  publish: (input: PublishRoleDefaultsInput) => Promise<RoleDefaultSnapshot>;
}) {
  const [baseline, setBaseline] = useState(snapshot);
  const [draft, setDraft] = useState<RoleDefaultDraft | null>(() => snapshot ? cloneDraft(snapshot) : null);
  const [rowKeys, setRowKeys] = useState(() => snapshot?.templates.map((role) => role.slug) ?? []);
  const [query, setQuery] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  if (!baseline || !draft) return <Card><CardHeader><CardTitle>Role defaults for future chapters</CardTitle></CardHeader><CardContent><p role="status">Role defaults have not been configured. An administrator can complete the reviewed initial setup.</p></CardContent></Card>;

  const updateRole = (index: number, change: Partial<RoleDefaultDraft["templates"][number]>) => {
    setReviewing(false); setError(null);
    setDraft({ ...draft, templates: draft.templates.map((role, i) => i === index ? { ...role, ...change } : role) });
  };
  const review = () => {
    const validation = roleDefaultDraftSchema.safeParse(draft);
    if (!validation.success) { setError(validation.error.issues.map((issue) => issue.message).join(". ")); return; }
    setError(null); setReviewing(true);
  };
  const commit = async () => {
    if (pending || !reviewing) return;
    setPending(true); setError(null);
    try {
      const accepted = await publish({ ...draft, baseVersionId: baseline.versionId });
      setBaseline(accepted); setDraft(cloneDraft(accepted)); setRowKeys(accepted.templates.map((role) => role.slug)); setReviewing(false); setNotice(`Version ${accepted.versionNumber} published for future chapters.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Publication failed. Your draft has been retained."); }
    finally { setPending(false); }
  };
  const changes = reviewRoleDefaultChanges(baseline, draft);
  // D3: the export always reads `baseline` (the published snapshot), never `draft`.
  const exportPublished = () => {
    try {
      downloadTextFile(roleDefaultsCsvFileName(baseline.versionNumber, new Date()), buildRoleDefaultsCsv(baseline));
    } catch {
      setError("The Export File Could Not Be Created. Try Again.");
    }
  };
  const slideChoices = [
    ...SLIDE_CATALOG.filter((slide) => slide.type === "DESIGNATION").map((slide) => ({ key: slide.id, name: `${slide.label} · ${slide.section}` })),
    ...draft.blueprints.map((blueprint) => ({ key: blueprint.slideKey, name: blueprint.name })),
  ];
  return <Card>
    <CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>Role defaults for future chapters</CardTitle><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-muted px-3 py-1 text-sm">Version {baseline.versionNumber}</span><Button variant="outline" size="sm" disabled={pending} title={`Downloads the Published Version ${baseline.versionNumber}, Not Unpublished Edits`} onClick={exportPublished}>Export Published CSV</Button></div></div><CardDescription>Applies to chapters created after publication. Existing chapters keep their current roles.</CardDescription></CardHeader>
    <CardContent className="space-y-5">
      <p className="text-sm text-muted-foreground">{draft.templates.length} roles · {draft.templates.filter((role) => role.isEnabled).length} enabled · {draft.templates.reduce((count, role) => count + role.mappings.length, 0)} slide links</p>
      <p className="text-sm text-muted-foreground">{baseline.sourceKind === "CANONICAL_CHAPTER" ? "Initial source: Kronos" : "Source: Published platform defaults"}</p>
      <div className="flex flex-col gap-3 sm:flex-row"><Input aria-label="Search default roles" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search roles" className="min-h-11 text-base" /><Button variant="outline" disabled={pending} onClick={() => {
        const used = new Set(draft.templates.map((role) => role.slug)); let ordinal = draft.templates.length + 1;
        while (used.has(`new-role-${ordinal}`) || rowKeys.includes(`new-role-${ordinal}`)) ordinal += 1;
        setRowKeys([...rowKeys, `new-role-${ordinal}`]);
        setDraft({ ...draft, templates: [...draft.templates, { slug: `new-role-${ordinal}`, name: "New role", displayOrder: ordinal, isEnabled: true, allowMultiple: false, frequency: "TENURE", displayMode: "COMPANY_INFO", maxPerSlide: 8, maxSlidePages: null, mappings: [] }] }); setReviewing(false); setQuery("");
      }}>Add role</Button></div>
      <fieldset disabled={pending} className="min-w-0 space-y-4"><legend className="sr-only">Edit future chapter role defaults</legend>
        {draft.templates.map((role, index) => (!query || `${role.name} ${role.slug}`.toLowerCase().includes(query.toLowerCase())) && <section key={rowKeys[index]} className="min-w-0 rounded-lg border p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" aria-label={`Enable ${role.name} for future chapters`} checked={role.isEnabled} onChange={(event) => updateRole(index, { isEnabled: event.target.checked })} />Enabled for future chapters</label><Button variant="ghost" aria-label={`Remove ${role.name} from future defaults`} onClick={() => { setDraft({ ...draft, templates: draft.templates.filter((_, i) => i !== index) }); setRowKeys(rowKeys.filter((_, i) => i !== index)); setReviewing(false); }}>Remove</Button></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-sm">Role name<Input aria-label={`Role name for ${role.slug}`} value={role.name} onChange={(event) => updateRole(index, { name: event.target.value })} className="min-h-11 text-base" /></label>
            <label className="space-y-1 text-sm">Stable role key<Input aria-label={`Stable role key for ${rowKeys[index]}`} value={role.slug} readOnly={baseline.templates.some((entry) => entry.slug === rowKeys[index])} onChange={(event) => updateRole(index, { slug: event.target.value })} className="min-h-11 text-base" /></label>
            <label className="space-y-1 text-sm">Order<Input type="number" min={0} aria-label={`Order for ${role.slug}`} value={role.displayOrder} onChange={(event) => updateRole(index, { displayOrder: Number(event.target.value) })} className="min-h-11 text-base" /></label>
            <label className="flex flex-col gap-1 text-sm">Frequency<select className={selectClass} aria-label={`Frequency for ${role.slug}`} value={role.frequency} onChange={(event) => updateRole(index, { frequency: event.target.value as typeof role.frequency })}>{["TENURE", "MONTHLY", "WEEKLY"].map((value) => <option key={value}>{value}</option>)}</select></label>
            <label className="flex flex-col gap-1 text-sm">Display mode<select className={selectClass} aria-label={`Display mode for ${role.slug}`} value={role.displayMode} onChange={(event) => updateRole(index, { displayMode: event.target.value as typeof role.displayMode })}>{DESIGNATION_DISPLAY_MODES.map((value) => <option key={value}>{value}</option>)}</select></label>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={role.allowMultiple} aria-label={`Allow multiple holders for ${role.slug}`} onChange={(event) => updateRole(index, { allowMultiple: event.target.checked })} />Allow multiple holders</label>
            <label className="space-y-1 text-sm">Members per slide<Input type="number" min={1} max={50} aria-label={`Members per slide for ${role.slug}`} value={role.maxPerSlide} onChange={(event) => updateRole(index, { maxPerSlide: Number(event.target.value) })} className="min-h-11 text-base" /></label>
            <label className="space-y-1 text-sm">Page limit (blank for default)<Input type="number" min={1} max={20} aria-label={`Page limit for ${role.slug}`} value={role.maxSlidePages ?? ""} onChange={(event) => updateRole(index, { maxSlidePages: event.target.value === "" ? null : Number(event.target.value) })} className="min-h-11 text-base" /></label>
          </div>
          <div className="space-y-2"><p className="text-sm font-medium">Slide links</p>{role.mappings.map((mapping, mappingIndex) => <div key={`${index}-${mappingIndex}`} className="flex flex-col gap-2 rounded-md bg-muted/40 p-3 lg:flex-row">
            <select aria-label={`Slide ${mappingIndex + 1} for ${role.slug}`} className={`${selectClass} flex-1`} value={mapping.slideKey} onChange={(event) => updateRole(index, { mappings: role.mappings.map((row, i) => i === mappingIndex ? { ...row, slideKey: event.target.value } : row) })}>{slideChoices.map((slide) => <option key={slide.key} value={slide.key}>{slide.name}</option>)}</select>
            <select aria-label={`Template ${mappingIndex + 1} for ${role.slug}`} className={selectClass} value={mapping.templateKey} onChange={(event) => updateRole(index, { mappings: role.mappings.map((row, i) => i === mappingIndex ? { ...row, templateKey: event.target.value as typeof row.templateKey } : row) })}>{DESIGNATION_TEMPLATES.map((template) => <option key={template.key} value={template.key}>{template.label}</option>)}{mapping.slideKey === LEGACY_TITLE_ONLY_SLIDE_KEY && <option value="title_only">Report title (existing)</option>}</select>
            <select aria-label={`Link display mode ${mappingIndex + 1} for ${role.slug}`} className={selectClass} value={mapping.displayMode} onChange={(event) => updateRole(index, { mappings: role.mappings.map((row, i) => i === mappingIndex ? { ...row, displayMode: event.target.value as typeof row.displayMode } : row) })}>{DESIGNATION_DISPLAY_MODES.map((value) => <option key={value}>{value}</option>)}</select>
            <Input type="number" min={0} aria-label={`Link order ${mappingIndex + 1} for ${role.slug}`} className="min-h-11 text-base lg:w-20" value={mapping.displayOrder} onChange={(event) => updateRole(index, { mappings: role.mappings.map((row, i) => i === mappingIndex ? { ...row, displayOrder: Number(event.target.value) } : row) })} />
            <Button variant="ghost" aria-label={`Remove slide link ${mappingIndex + 1} for ${role.slug}`} onClick={() => updateRole(index, { mappings: role.mappings.filter((_, i) => i !== mappingIndex) })}>Remove link</Button>
          </div>)}<Button variant="outline" onClick={() => {
            const claimed = new Set(draft.templates.flatMap((entry) => entry.mappings.map((mapping) => mapping.slideKey)));
            const available = slideChoices.find((slide) => !claimed.has(slide.key));
            if (!available) { setError("All available slides are already linked. Review existing links before adding another."); return; }
            updateRole(index, { mappings: [...role.mappings, { slideKey: available.key, displayOrder: role.mappings.length + 1, displayMode: role.displayMode, templateKey: "single_person" }] });
          }}>Add slide link</Button></div>
        </section>)}
      </fieldset>
      {error && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-destructive">{error}</p>}
      {notice && <p role="status" aria-live="polite">{notice}</p>}
      {reviewing && <section className="rounded-md border bg-muted/30 p-4 space-y-2" aria-label="Review default changes"><h3 className="font-semibold">Review changes for future chapters</h3>{changes.added.map((name) => <p key={`added-${name}`}>Added: {name}</p>)}{changes.removed.map((name) => <p key={`removed-${name}`}>Removed: {name}</p>)}{changes.disabled.map((name) => <p key={`disabled-${name}`}>Disabled: {name}</p>)}{changes.changed.map((name) => <p key={`changed-${name}`}>Changed: {name}</p>)}<Button disabled={pending} onClick={commit}>{pending ? "Publishing…" : "Publish defaults"}</Button></section>}
      <Button variant="outline" disabled={pending} onClick={review}>Review changes</Button>
    </CardContent>
  </Card>;
}

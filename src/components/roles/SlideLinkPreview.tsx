"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated renderer blobs are private temporary URLs and must not pass through the image optimizer. */
import { useEffect, useState } from "react";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import type { MappingOperation } from "@/lib/ppt/role-slide-link-contract";
import type { ProposedNewRole } from "@/lib/ppt/new-role-template-preview";
export type ProposedRoleMappingPreview = { previewToken: string; operations: MappingOperation[]; confirmedRoleIds: string[]; roleId: string; slideKey: string; templateKey: string };
export type SlideLinkPreviewProps = { chapterId: string; slideKey: string; slideId?: string; label: string; page?: number; draftDocument?: MasterLayoutDocument; proposedRoleMapping?: ProposedRoleMappingPreview; proposedNewRole?: ProposedNewRole };
export function SlideLinkPreview({ chapterId, slideKey, slideId, label, page = 1, draftDocument, proposedRoleMapping, proposedNewRole }: SlideLinkPreviewProps) {
  const [image, setImage] = useState<string | null>(null); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const mode = proposedNewRole ? "Unassigned template" : proposedRoleMapping ? "Reviewed role link" : draftDocument ? "Draft layout" : "Current applied";
  useEffect(() => {
    const controller = new AbortController(); let active = true; let objectUrl: string | null = null;
    setImage(null); setError(""); setLoading(true);
    const renderPreview = async () => {
      try {
        const path = `/api/ppt/preview-slide/${encodeURIComponent(slideKey)}`;
        const post = draftDocument || proposedRoleMapping || proposedNewRole;
        if ((proposedRoleMapping || proposedNewRole) && !slideId) throw new Error("Preview unavailable: refresh the owned slide definitions.");
        const response = await fetch(post ? path : `${path}?chapterId=${encodeURIComponent(chapterId)}&page=${page}`, {
          cache: "no-store", signal: controller.signal, ...(post ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chapterId, slideId: slideId ?? slideKey, ...(draftDocument ? { document: draftDocument } : {}), previewMode: "draft", ...(proposedRoleMapping ? { proposedRoleMapping } : {}), ...(proposedNewRole ? { proposedNewRole } : {}) }) } : {}),
        });
        if (!response.ok) { let message = "Preview unavailable. Try again."; try { message = (await response.json()).error || message; } catch { /* A renderer may return a non-JSON error. */ } throw new Error(message); }
        if (!response.headers.get("content-type")?.startsWith("image/")) throw new Error("Preview unavailable: renderer did not return an image.");
        const blob = await response.blob(); if (!active || controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob); setImage(objectUrl);
      } catch (failure) { if (active && !controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Preview unavailable. Try again."); }
      finally { if (active) setLoading(false); }
    };
    void renderPreview();
    return () => { active = false; controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [chapterId, slideKey, slideId, page, draftDocument, proposedRoleMapping, proposedNewRole]);
  return <section className="min-w-0 rounded-lg border p-4 space-y-3" aria-label={`${mode} slide preview`}>
    <h3 className="text-sm font-semibold">{mode === "Current applied" ? "Current applied slide" : `${mode} preview`}: {label}</h3>
    {mode === "Current applied" && <p className="text-sm text-muted-foreground">Shows the current applied links and template. The reviewed link changes are listed below.</p>}
    {proposedNewRole && <p className="text-sm text-muted-foreground">Unassigned role: shows the owned template with empty data. A final designation slide is generated only after holders are assigned.{proposedNewRole.templateKey === "sponsor_video_sequence" && " Unassigned template chrome: the sponsor sequence needs holders before it produces slides."}</p>}
    {proposedRoleMapping && <p className="text-sm text-muted-foreground">Shows the reviewed links with the currently saved role details and holders.</p>}
    {loading && <p role="status" className="text-sm">Rendering preview…</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {image && <img src={image} alt={`${mode} preview of ${label}`} className="h-auto w-full max-w-full rounded-md" onError={() => { setImage(null); setError("Preview unavailable: the rendered image could not be displayed."); }} />}
  </section>;
}

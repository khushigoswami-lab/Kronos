"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated renderer blobs are private temporary URLs and must not pass through the image optimizer. */
import { useEffect, useState } from "react";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
export type SlideLinkPreviewProps = { chapterId: string; slideKey: string; label: string; page?: number; draftDocument?: MasterLayoutDocument };
export function SlideLinkPreview({ chapterId, slideKey, label, page = 1, draftDocument }: SlideLinkPreviewProps) {
  const [image, setImage] = useState<string | null>(null); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController(); let active = true; let objectUrl: string | null = null;
    setImage(null); setError(""); setLoading(true);
    const renderPreview = async () => {
      try {
        const path = `/api/ppt/preview-slide/${encodeURIComponent(slideKey)}`;
        const response = await fetch(draftDocument ? path : `${path}?chapterId=${encodeURIComponent(chapterId)}&page=${page}`, {
          cache: "no-store", signal: controller.signal, ...(draftDocument ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chapterId, slideId: slideKey, document: draftDocument, previewMode: "draft" }) } : {}),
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
  }, [chapterId, slideKey, page, draftDocument]);
  return <section className="min-w-0 rounded-lg border p-4 space-y-3" aria-label={`${draftDocument ? "Draft layout" : "Current applied"} slide preview`}>
    <h3 className="text-sm font-semibold">{draftDocument ? "Draft layout preview" : "Current applied slide"}: {label}</h3>
    {!draftDocument && <p className="text-sm text-muted-foreground">Shows the current applied links and template. The reviewed link changes are listed below.</p>}
    {loading && <p role="status" className="text-sm">Rendering preview…</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {image && <img src={image} alt={`${draftDocument ? "Draft layout" : "Current applied"} preview of ${label}`} className="h-auto w-full max-w-full rounded-md" onError={() => { setImage(null); setError("Preview unavailable: the rendered image could not be displayed."); }} />}
  </section>;
}

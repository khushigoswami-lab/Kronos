import type { SeatingOrder } from "@/types/seating";
import type { ImportIssue, ImportReconciliation, ImportResolutions } from "./import-reconciliation";

export type ImportGuard = { orderId: string | null; expectedUpdatedAt: string | null };
export type SeatingImportPreview = ImportReconciliation & { guard: ImportGuard };
export type SeatingImportResult = { data: SeatingOrder; imported: number;
  excluded: ImportReconciliation["excluded"]; resolved: number };
export class SeatingImportError extends Error {
  constructor(message: string, public readonly status: number, public readonly issues: ImportIssue[] = [],
    public readonly preview?: SeatingImportPreview) { super(message); }
}
async function submit(chapterId: string, file: File, mode: "preview" | "apply", resolutions: ImportResolutions, guard?: ImportGuard) {
  const form = new FormData();
  form.append("file", file); form.append("mode", mode);
  form.append("resolutions", JSON.stringify(resolutions));
  if (guard) form.append("guard", JSON.stringify(guard));
  const response = await fetch(`/api/chapters/${chapterId}/seating/import-csv`, { method: "POST", body: form });
  const json = await response.json();
  if (!response.ok) throw new SeatingImportError(json.error ?? "Import failed.", response.status, json.errors ?? [], json.preview);
  return json;
}
export async function previewSeatingImport(chapterId: string, file: File, resolutions: ImportResolutions = {}): Promise<SeatingImportPreview> {
  return (await submit(chapterId, file, "preview", resolutions)).data;
}
export async function applySeatingImport(chapterId: string, file: File, resolutions: ImportResolutions, guard: ImportGuard): Promise<SeatingImportResult> {
  return submit(chapterId, file, "apply", resolutions, guard);
}

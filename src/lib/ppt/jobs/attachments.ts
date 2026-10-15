import { collectExternalAttachments } from "@/lib/ppt/bundle";
import type { PptExternalAttachment, PptSlideWarning } from "./types";
import { reportCutoffFromPayload, slideWarning } from "./warnings";

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

/**
 * Skip only absent files. The existing collector still validates keys, types,
 * file metadata and permissions; forbidden assets must fail the request.
 */
export async function collectSkipSafeAttachments(
  externalMap: Record<string, string>, payload: Record<string, unknown>,
  labels: Record<string, string>,
): Promise<{ attachments: PptExternalAttachment[]; warnings: PptSlideWarning[] }> {
  const collected = await Promise.all(Object.entries(externalMap).sort(([a], [b]) => a.localeCompare(b)).map(
    async ([key, sourcePath]) => {
      try {
        return { key, attachments: await collectExternalAttachments({ [key]: sourcePath }) };
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? error.code : null;
        if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
        return { key, attachments: null };
      }
    },
  ));
  const attachments: PptExternalAttachment[] = [];
  const warnings: PptSlideWarning[] = [];
  const reportCutoff = reportCutoffFromPayload(payload);
  const slides = record(payload.slides) ?? {};
  const enabled = record(payload.enabled) ?? {};
  for (const result of collected) {
    if (result.attachments !== null) {
      attachments.push(...result.attachments);
      continue;
    }
    const target = `./presentations/${result.key}.pptx`;
    let owner = result.key;
    let powerSlot = false;
    for (const [slideKey, value] of Object.entries(slides)) {
      const config = record(value);
      if (!config) continue;
      if (config.pptx_rel_target === target || slideKey === result.key) {
        enabled[slideKey] = false;
        // The worker validates required pptx_path fields even on disabled
        // entries. Remove only this already-proven absent attachment reference.
        delete config.pptx_path;
        delete config.pptx_rel_target;
        owner = slideKey;
      }
      if (Array.isArray(config._cards)) {
        config._cards = config._cards.filter((card) => {
          if (record(card)?.pptx_rel_target !== target) return true;
          owner = slideKey;
          powerSlot = true;
          return false;
        });
      }
    }
    if (!powerSlot) enabled[owner] = false;
    payload.enabled = enabled;
    warnings.push(slideWarning("ATTACHMENT_MISSING", owner,
      `${labels[owner] || owner}${powerSlot ? " (Power Slot)" : ""}`,
      "Its linked PowerPoint file is missing.", reportCutoff));
  }
  return { attachments, warnings };
}

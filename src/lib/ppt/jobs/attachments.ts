import { collectExternalAttachments } from "@/lib/ppt/bundle";
import type { PptExternalAttachment, PptSlideWarning } from "./types";
import { reportCutoffFromPayload, slideWarning } from "./warnings";

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

/** Overflow renderer pages share their public definition's key and label. */
export function stablePublicSlideKey(key: string): string {
  const publicKey = key.replace(/__\d+$/, "");
  return /^[A-Za-z0-9_-]+$/.test(publicKey) ? publicKey : "presentation";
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
  const enabled = record(payload.enabled);
  const isVisible = (key: string) => enabled === null || enabled[key] === true ||
    (enabled[key] === undefined && enabled[stablePublicSlideKey(key)] === true);
  for (const result of collected) {
    if (result.attachments !== null) {
      attachments.push(...result.attachments);
      continue;
    }
    const target = `./presentations/${result.key}.pptx`;
    let matched = false;
    for (const [slideKey, value] of Object.entries(slides)) {
      const config = record(value);
      if (!config) continue;
      if (config.pptx_rel_target === target || slideKey === result.key) {
        // Keep the intentional empty page visible. The renderer's empty state
        // has no hyperlink; only the proven-absent file reference is cleared.
        delete config.pptx_path;
        delete config.pptx_rel_target;
        matched = true;
        if (isVisible(slideKey)) {
          const publicKey = stablePublicSlideKey(slideKey);
          warnings.push(slideWarning("ATTACHMENT_MISSING", publicKey, labels[publicKey] || publicKey,
            "Its linked PowerPoint file is missing.", reportCutoff));
        }
      }
      if (Array.isArray(config._cards)) {
        for (const card of config._cards) {
          const powerSlot = record(card);
          if (powerSlot?.pptx_rel_target !== target) continue;
          delete powerSlot.media_path;
          delete powerSlot.pptx_path;
          delete powerSlot.pptx_rel_target;
          matched = true;
          if (isVisible(slideKey)) {
            const publicKey = stablePublicSlideKey(slideKey);
            warnings.push(slideWarning("ATTACHMENT_MISSING", publicKey,
              `${labels[publicKey] || publicKey} (Power Slot)`, "Its linked PowerPoint file is missing.", reportCutoff));
          }
        }
      }
    }
    if (!matched) {
      const publicKey = stablePublicSlideKey(result.key);
      warnings.push(slideWarning("ATTACHMENT_MISSING", publicKey,
        labels[publicKey] || publicKey, "Its linked PowerPoint file is missing.", reportCutoff));
    }
  }
  return { attachments, warnings };
}

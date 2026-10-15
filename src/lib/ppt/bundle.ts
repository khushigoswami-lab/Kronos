/** Shared helpers for external-PPTX job payloads and asset path resolution. */

import path from "path";
import { stat } from "fs/promises";
import { NextResponse } from "next/server";

import type { PptExternalAttachment } from "./jobs/types";
import {
  resolveExternalPptAssetUrl,
  resolvePptAssetUrl,
} from "./asset-paths.ts";

type SlideConfig = Record<string, unknown>;

export type MissingExternalPresentation = {
  slideKey: string;
  attachmentKey: string;
  reason: "No presentation uploaded.";
};

import { SLIDE_CATALOG } from "../ppt-slides";

const EXTERNAL_CATALOG_KEYS = new Set(
  SLIDE_CATALOG.filter((s) => s.templateKey === "external_pptx").map((s) => s.id),
);

/**
 * Bake relative hyperlinks into external-PPTX slides and return their source
 * paths for attachment validation. Mutates matching slide configs in place.
 */
export function prepareExternalPptxPayload(
  body: unknown,
  options: {
    onMissingPresentation?: (missing: MissingExternalPresentation) => void;
    templateKeys?: Record<string, string | null>;
  } = {},
): Record<string, string> {
  const externalMap: Record<string, string> = {};
  if (!body || typeof body !== "object") return externalMap;
  const payload = body as Record<string, unknown>;
  const slides = payload.slides;
  if (!slides || typeof slides !== "object") return externalMap;
  const slideEntries = Object.entries(slides as Record<string, unknown>);
  const enabled = payload.enabled;
  const enabledBySlide = enabled && typeof enabled === "object"
    ? enabled as Record<string, unknown>
    : null;
  const isEnabledInDeck = (slideId: string) =>
    enabledBySlide === null || enabledBySlide[slideId] === true ||
    (enabledBySlide[slideId] === undefined && enabledBySlide[slideId.replace(/__\d+$/, "")] === true);
  for (const [slideId, templateKey] of Object.entries(options.templateKeys ?? {})) {
    if (templateKey === "external_pptx" && isEnabledInDeck(slideId) && !(slideId in slides)) {
      (slides as Record<string, unknown>)[slideId] = {};
      slideEntries.push([slideId, (slides as Record<string, unknown>)[slideId]]);
    }
  }
  const slideAttachmentKeys = new Set(
    slideEntries
      .filter(([slideId, configValue]) => {
        if (!isEnabledInDeck(slideId)) return false;
        if (!configValue || typeof configValue !== "object") return false;
        const pptxPath = (configValue as SlideConfig).pptx_path;
        return typeof pptxPath === "string" && pptxPath.startsWith("/uploads/");
      })
      .map(([slideId]) => slideId),
  );

  const handleExternalPptx = (
    slideKey: string,
    attachmentKey: string,
    pptxPath: unknown,
    config: SlideConfig,
  ) => {
    delete config.pptx_rel_target;
    if (pptxPath === undefined || pptxPath === null || pptxPath === "") {
      options.onMissingPresentation?.({ slideKey, attachmentKey, reason: "No presentation uploaded." });
      return;
    }
    if (typeof pptxPath !== "string" || !pptxPath.startsWith("/uploads/")) {
      throw new Error("Invalid PPT asset path");
    }
    const sourcePath = resolveExternalPptAssetUrl(pptxPath);
    if (!sourcePath.toLowerCase().endsWith(".pptx")) {
      throw new Error("External PPT must be a .pptx file");
    }
    config.pptx_rel_target = `./presentations/${attachmentKey}.pptx`;
    externalMap[attachmentKey] = sourcePath;
  };

  for (const [slideId, configValue] of slideEntries) {
    if (!isEnabledInDeck(slideId)) continue;
    if (!configValue || typeof configValue !== "object") continue;
    const config = configValue as SlideConfig;

    const isExternalSlide =
      config.templateKey === "external_pptx" ||
      config.template === "external_pptx" ||
      config._template_key === "external_pptx" ||
      options.templateKeys?.[slideId.replace(/__\d+$/, "")] === "external_pptx" ||
      "pptx_path" in config ||
      EXTERNAL_CATALOG_KEYS.has(slideId);

    if (isExternalSlide) {
      handleExternalPptx(slideId, slideId, config.pptx_path, config);
    }

    const cards = config._cards;
    if (!Array.isArray(cards)) continue;
    cards.forEach((card, index) => {
      if (!card || typeof card !== "object") return;
      const powerSlot = card as SlideConfig;
      if (
        powerSlot.__unit !== "power_slot" ||
        typeof powerSlot.media_type !== "string" ||
        powerSlot.media_type.toLowerCase() !== "pptx"
      ) {
        return;
      }
      const baseAttachmentKey = `power-${slideId}-${index}`;
      let attachmentKey = baseAttachmentKey;
      let suffix = 1;
      while (slideAttachmentKeys.has(attachmentKey) || attachmentKey in externalMap) {
        attachmentKey = `${baseAttachmentKey}-${suffix++}`;
      }
      handleExternalPptx(slideId, attachmentKey, powerSlot.media_path, powerSlot);
    });
  }

  return externalMap;
}

/** Collect stable metadata for external PPTX files before job submission. */
export async function collectExternalAttachments(
  externalMap: Record<string, string>,
  options: { statTimeoutMs?: number; skipMissing?: boolean } = {},
): Promise<PptExternalAttachment[]> {
  const statTimeoutMs = options.statTimeoutMs ?? 750;
  const skipMissing = options.skipMissing ?? false;
  const entries = Object.entries(externalMap).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );

  const results = await Promise.all(
    entries.map(async ([slug, sourcePath]): Promise<PptExternalAttachment | null> => {
      try {
        if (!/^[A-Za-z0-9_-]+$/.test(slug)) {
          throw new Error(`Unsafe external PPT slide key: ${slug}`);
        }
        if (path.extname(sourcePath).toLowerCase() !== ".pptx") {
          throw new Error(`External PPT must be a .pptx file: ${slug}`);
        }

        // Staging Kronos had Cloudflare plain 502s when a bad/missing mount path
        // made `stat` hang until the proxy killed the request. Bound every stat.
        const info = await Promise.race([
          stat(sourcePath, { bigint: true }),
          new Promise<never>((_, reject) => {
            setTimeout(
              () => reject(new Error(`stat timed out for ${slug}: ${sourcePath}`)),
              statTimeoutMs,
            );
          }),
        ]);
        if (!info.isFile()) {
          throw new Error(`External PPT is not a file: ${slug}`);
        }
        if (info.size < BigInt(0) || info.size > BigInt(Number.MAX_SAFE_INTEGER)) {
          throw new Error(`External PPT size is not a safe integer: ${slug}`);
        }

        return {
          memberName: `presentations/${slug}.pptx`,
          sourcePath,
          size: Number(info.size),
          mtimeNs: info.mtimeNs.toString(),
        };
      } catch (err) {
        if (skipMissing) {
          console.warn("[ppt] skipping external attachment:", slug, err);
          return null;
        }
        throw err;
      }
    }),
  );

  return results.filter((row): row is PptExternalAttachment => row !== null);
}

/** Recursively rewrite PPT asset URLs to their mounted filesystem paths. */
export function resolveAssetPathsDeep(value: unknown): unknown {
  if (typeof value === "string") {
    return resolvePptAssetUrl(value);
  }
  if (Array.isArray(value)) return value.map(resolveAssetPathsDeep);
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, nestedValue] of Object.entries(
      value as Record<string, unknown>,
    )) {
      output[key] = resolveAssetPathsDeep(nestedValue);
    }
    return output;
  }
  return value;
}

/**
 * Build a NextResponse for a PPTX (or ZIP) bundle download.
 *
 * When `externalMap` is empty the response is a plain .pptx.
 * When slides have external PPTX attachments the response should be a .zip;
 * however for the simple presentation export case we always pass `{}`.
 */
export function buildBundleResponse(
  filename: string,
  mainBuf: Buffer,
  externalMap: Record<string, string>,
): Response {
  const hasExternal = Object.keys(externalMap).length > 0;
  const contentType = hasExternal ? "application/zip" : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  return new NextResponse(new Uint8Array(mainBuf), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

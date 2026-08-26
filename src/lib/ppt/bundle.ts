/** Shared helpers for external-PPTX job payloads and asset path resolution. */

import path from "path";
import { stat } from "fs/promises";

import type { PptExternalAttachment } from "./jobs/types";

type SlideConfig = Record<string, unknown>;

/**
 * Bake relative hyperlinks into external-PPTX slides and return their source
 * paths for attachment validation. Mutates matching slide configs in place.
 */
export function prepareExternalPptxPayload(body: unknown): Record<string, string> {
  const externalMap: Record<string, string> = {};
  if (!body || typeof body !== "object") return externalMap;
  const slides = (body as Record<string, unknown>).slides;
  if (!slides || typeof slides !== "object") return externalMap;

  for (const [slideId, configValue] of Object.entries(
    slides as Record<string, unknown>,
  )) {
    if (!configValue || typeof configValue !== "object") continue;
    const config = configValue as SlideConfig;
    const pptxPath = config.pptx_path;
    if (typeof pptxPath !== "string" || !pptxPath.startsWith("/uploads/")) {
      continue;
    }

    config.pptx_rel_target = `./presentations/${slideId}.pptx`;
    externalMap[slideId] = path.join(process.cwd(), "public", pptxPath);
  }

  return externalMap;
}

/** Collect stable metadata for external PPTX files before job submission. */
export async function collectExternalAttachments(
  externalMap: Record<string, string>,
): Promise<PptExternalAttachment[]> {
  const entries = Object.entries(externalMap).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );

  return Promise.all(
    entries.map(async ([slug, sourcePath]) => {
      if (!/^[A-Za-z0-9_-]+$/.test(slug)) {
        throw new Error(`Unsafe external PPT slide key: ${slug}`);
      }
      if (path.extname(sourcePath).toLowerCase() !== ".pptx") {
        throw new Error(`External PPT must be a .pptx file: ${slug}`);
      }

      const info = await stat(sourcePath, { bigint: true });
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
    }),
  );
}

/** Recursively rewrite PPT asset URLs to their mounted filesystem paths. */
const POISONED_PUBLIC_RE =
  /^(?:\/app(?:\/public)?)?\/uploads\/(members|profile|slide-content)\//;

export function resolveAssetPathsDeep(value: unknown): unknown {
  if (typeof value === "string") {
    if (POISONED_PUBLIC_RE.test(value)) {
      const relativePath = value.replace(/^\/app(?:\/public)?/, "");
      return path.join(process.cwd(), "public", relativePath);
    }
    if (value.startsWith("/uploads/")) {
      return path.join(process.cwd(), value);
    }
    if (value.startsWith("/member-photos/")) {
      return path.join(process.cwd(), "public", value);
    }
    return value;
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

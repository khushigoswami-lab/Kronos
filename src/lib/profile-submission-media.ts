import path from "node:path";
import { access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import type { ProfileSubmissionWarning } from "./profile-submission-normalization";

type ProfileData = Record<string, unknown>;

export interface ProfileMediaRoots {
  uploadRoot?: string;
  publicUploadsRoot?: string;
  origin?: string;
  fetcher?: (url: string) => Promise<{ ok: boolean }>;
}

function localUploadPath(
  value: string,
  roots: Required<Pick<ProfileMediaRoots, "uploadRoot" | "publicUploadsRoot">>,
): string | null {
  if (!value.startsWith("/uploads/")) return null;
  const relative = value.slice("/uploads/".length);
  const segments = relative.split("/");
  if (segments.length === 0 || segments.some((segment) => !segment || segment === "." || segment === ".." || segment.includes("\\") || segment.includes("\0"))) {
    return null;
  }
  const root = ["members", "profile", "slide-content"].includes(segments[0])
    ? roots.publicUploadsRoot
    : roots.uploadRoot;
  const resolvedRoot = path.resolve(root);
  const resolvedFile = path.resolve(resolvedRoot, ...segments);
  return resolvedFile.startsWith(`${resolvedRoot}${path.sep}`) ? resolvedFile : null;
}

async function isReadableUploadedUrl(value: string, roots: Required<Pick<ProfileMediaRoots, "uploadRoot" | "publicUploadsRoot">> & ProfileMediaRoots): Promise<boolean> {
  const filePath = localUploadPath(value, roots);
  if (filePath === null) return !value.startsWith("/uploads/");
  try {
    await access(filePath, fsConstants.R_OK);
    return true;
  } catch {
    if (!roots.origin) return false;
    try {
      const response = await (roots.fetcher ?? ((url: string) => fetch(url, { method: "HEAD" })))(new URL(value, roots.origin).toString());
      return response.ok;
    } catch {
      return false;
    }
  }
}

/**
 * Public profile uploads are written directly to their final shared volume.
 * Approval therefore promotes a media URL by retaining it after a read check;
 * copying it would send the file to a different mounted volume.
 */
export async function validateSubmittedProfileMedia(
  profile: ProfileData,
  roots: ProfileMediaRoots = {},
): Promise<{ profile: ProfileData; warnings: ProfileSubmissionWarning[] }> {
  const result = { ...profile };
  const warnings: ProfileSubmissionWarning[] = [];
  const resolvedRoots = {
    uploadRoot: roots.uploadRoot ?? process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"),
    publicUploadsRoot: roots.publicUploadsRoot ?? path.join(process.cwd(), "public", "uploads"),
    origin: roots.origin,
    fetcher: roots.fetcher,
  };

  for (const field of ["memberPhotoUrl", "companyLogoUrl", "productServiceVideo"] as const) {
    const value = result[field];
    if (typeof value !== "string" || !value.startsWith("/uploads/")) continue;
    if (!(await isReadableUploadedUrl(value, resolvedRoots))) {
      delete result[field];
      warnings.push({ field, reason: "uploaded media is not readable" });
    }
  }

  if (Array.isArray(result.productPhotos)) {
    let unreadable = 0;
    const photos: unknown[] = [];
    for (const value of result.productPhotos) {
      if (typeof value === "string" && value.startsWith("/uploads/") && !(await isReadableUploadedUrl(value, resolvedRoots))) {
        unreadable += 1;
      } else {
        photos.push(value);
      }
    }
    result.productPhotos = photos;
    if (unreadable > 0) {
      warnings.push({
        field: "productPhotos",
        reason: `ignored ${unreadable} unreadable uploaded media value${unreadable === 1 ? "" : "s"}`,
      });
    }
  }

  return { profile: result, warnings };
}

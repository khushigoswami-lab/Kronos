/**
 * Shared validation constants for member profile uploads.
 *
 * Used by `/api/profile/upload` and the `scripts/set-member-intro-media.ts`
 * admin CLI so both paths enforce the same rules.
 */

export const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "svg"] as const;
export const VIDEO_EXTENSIONS = ["mp4", "webm", "mov"] as const;

export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export const MAX_LOGO_SIZE = 5 * 1024 * 1024;
export const MAX_VIDEO_SIZE = 100 * 1024 * 1024;

export const MAX_PRODUCT_PHOTOS = 8;

export type ProfileUploadKind = "member-photo" | "company-logo" | "product-video" | "product-photo";

interface ProfileUploadConfig {
  allowedExts: readonly string[];
  maxSize: number;
  folder: string;
}

export function profileUploadConfig(kind: ProfileUploadKind): ProfileUploadConfig {
  switch (kind) {
    case "member-photo":
      return { allowedExts: IMAGE_EXTENSIONS, maxSize: MAX_IMAGE_SIZE, folder: "profile/photos" };
    case "company-logo":
      return { allowedExts: IMAGE_EXTENSIONS, maxSize: MAX_LOGO_SIZE, folder: "profile/logos" };
    case "product-video":
      return { allowedExts: VIDEO_EXTENSIONS, maxSize: MAX_VIDEO_SIZE, folder: "profile/videos" };
    case "product-photo":
      return { allowedExts: IMAGE_EXTENSIONS, maxSize: MAX_IMAGE_SIZE, folder: "profile/products" };
  }
}

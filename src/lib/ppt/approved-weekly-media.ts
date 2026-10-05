export type ApprovedWeeklyMedia = {
  mode: "NONE" | "PHOTOS" | "VIDEO";
  photos: string[];
  video: string | null;
};

/**
 * Normalizes only the approved MemberProfile media fields for the PPT layer.
 * Pending submissions and drafts deliberately have no input here, preventing
 * an unreviewed upload from changing a generated weekly deck. Video takes
 * precedence over photos.
 */
export function normalizeApprovedWeeklyMedia(profile: {
  productServiceVideo?: string | null;
  productPhotos?: unknown;
}): ApprovedWeeklyMedia {
  const video = profile.productServiceVideo?.trim() || null;
  const photos = Array.isArray(profile.productPhotos)
    ? profile.productPhotos.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : [];

  // A record should hold either a video or photos, but if it somehow has both
  // the video wins (the ppt-service makes the same choice). The photos are
  // dropped so only one media type reaches the renderer.
  if (video) return { mode: "VIDEO", photos: [], video };
  if (photos.length > 0) return { mode: "PHOTOS", photos, video: null };
  return { mode: "NONE", photos: [], video: null };
}

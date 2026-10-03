export type ApprovedWeeklyMedia = {
  mode: "NONE" | "PHOTOS" | "VIDEO";
  photos: string[];
  video: string | null;
};

/**
 * Normalizes only the approved MemberProfile media fields for the PPT layer.
 * Pending submissions and drafts deliberately have no input here, preventing
 * an unreviewed upload from changing a generated weekly deck.
 */
export function normalizeApprovedWeeklyMedia(profile: {
  productServiceVideo?: string | null;
  productPhotos?: unknown;
}): ApprovedWeeklyMedia {
  const video = profile.productServiceVideo?.trim() || null;
  const photos = Array.isArray(profile.productPhotos)
    ? profile.productPhotos.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : [];

  // Mixed historic values violate the profile contract. Returning NONE makes
  // the malformed record visible to the caller without guessing which asset
  // should render or passing a video through a photo renderer.
  if (video && photos.length > 0) return { mode: "NONE", photos: [], video: null };
  if (video) return { mode: "VIDEO", photos: [], video };
  if (photos.length > 0) return { mode: "PHOTOS", photos, video: null };
  return { mode: "NONE", photos: [], video: null };
}

// Ownership rules for profile media references (photo, logo, video, product
// photos) carried by profile submissions and autosaved drafts.
//
// Production bug: "Restore previous chapter draft" copied another chapter's
// media paths (/uploads/<otherChapterId>/<otherMemberId>/video-v1.mp4) into a
// member's submission and nothing checked who owned them. This module is the
// pure rule set; routes decide what to do with the result.
//
// No database lookups on purpose: a value is judged only by its shape and the
// owner's ids, so a copied path can never be "equal to what is live".

export type MediaOwner = { chapterId: string; memberId: string };

export type MediaValues = {
  memberPhotoUrl?: unknown;
  companyLogoUrl?: unknown;
  productServiceVideo?: unknown;
  productPhotos?: unknown;
};

/** Fallback (live profile) values used to repair a scrubbed draft. */
export type DraftMediaFallback = {
  photoUrl?: string | null;
  companyLogoUrl?: string | null;
  videoUrl?: string | null;
  productPhotos?: string[] | null;
  photoCropX?: number | null;
  photoCropY?: number | null;
  photoCropZoom?: number | null;
} | null;

// Chapter.id and Member.id are `@default(uuid())`; saveFile (src/lib/upload.ts)
// writes /uploads/<chapterId>/<memberId>/<file> and .../products/<file>.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const MEMBER_PATH = new RegExp(`^/uploads/(${UUID})/(${UUID})/(.+)$`, "i");
const CHAPTER_SCOPED_PATH = new RegExp(`^/uploads/${UUID}/`, "i");
const MEMBER_FILE = /^(?:products\/)?[A-Za-z0-9][A-Za-z0-9._-]*$/;
const IMPORTED_ROOT = /^\/uploads\/imported-photos\//i;
const IMPORTED_PHOTO = new RegExp(
  `^/uploads/imported-photos/[\\w-]{1,80}/(${UUID})-[0-9a-f]{16}\\.(?:jpe?g|png|webp)$`,
  "i",
);
// Anything with a URI scheme ("https:", "http:", ...) or a protocol-relative "//host".
const ABSOLUTE_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const UPLOADS_PATHNAME = /^\/+uploads\//;
const PATH_TRICKS = ["..", "%", "\\", "?", "#", "//"];
// Browsers silently drop tab / CR / LF anywhere in a URL and trim other C0
// controls at the edges, so "/upl<TAB>oads/..." resolves to "/uploads/...".
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

/**
 * True when `value` points at upload storage that does not belong to `owner`.
 * Empty / null / non-string values are never foreign (other validation owns
 * them), and flat legacy paths (/uploads/members/x.jpg, /uploads/a.jpg) and
 * absolute URLs to other sites keep working exactly as before. An absolute URL
 * whose pathname is on our upload storage (https://bni.../uploads/...) is judged
 * by that pathname, so a copied absolute link cannot dodge the rules.
 */
export function isForeignMediaValue(value: unknown, owner: MediaOwner): boolean {
  if (typeof value !== "string") return false;
  // Judged on the raw value: a control character can hide a path from the
  // regexes below while a browser still resolves it to another member's file.
  if (CONTROL_CHARS.test(value)) return true;
  // Surrounding whitespace could be trimmed away by a later schema step.
  const v = value.trim();
  if (v === "") return false;

  if (ABSOLUTE_URL.test(v)) {
    let pathname: string;
    try {
      // URL parsing also resolves dot segments (including %2e%2e) first.
      pathname = new URL(v, "http://x").pathname;
    } catch {
      return true;
    }
    // Other sites legitimately contain "//", "?" and "%"; only our own upload
    // storage (any host) is judged, by its pathname.
    return UPLOADS_PATHNAME.test(pathname) ? isForeignUploadPath(pathname, owner) : false;
  }
  if (isForeignUploadPath(v, owner)) return true;
  if (v.startsWith("/")) {
    // Judge what the browser will actually request as well. The trick list
    // above already rejects every input that normalization would rewrite
    // structurally; this is the backstop for anything it misses. Only the
    // ownership shape is re-judged: percent-encoding a space or a non-ASCII
    // letter in a flat legacy name must not turn it foreign.
    let normalized: string;
    try {
      normalized = new URL(v, "http://x").pathname;
    } catch {
      return true;
    }
    if (normalized !== v && isForeignUploadShape(normalized, owner)) return true;
  }
  return false;
}

function isForeignUploadPath(v: string, owner: MediaOwner): boolean {
  if (PATH_TRICKS.some(trick => v.includes(trick))) return true;
  // "." segments are dropped by the browser, so "/uploads/./<id>/<id>/x" is
  // really "/uploads/<id>/<id>/x"; never accept them as written.
  if (v.split("/").includes(".")) return true;
  return isForeignUploadShape(v, owner);
}

function isForeignUploadShape(v: string, owner: MediaOwner): boolean {
  const member = MEMBER_PATH.exec(v);
  if (member) {
    return !(member[1] === owner.chapterId && member[2] === owner.memberId && MEMBER_FILE.test(member[3]));
  }
  // A chapter-id first segment that is not a complete canonical path is never a
  // legacy file; reject it instead of letting it fall through as "flat".
  if (CHAPTER_SCOPED_PATH.test(v)) return true;

  if (IMPORTED_ROOT.test(v)) {
    const imported = IMPORTED_PHOTO.exec(v);
    return !(imported && imported[1] === owner.memberId);
  }

  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 400 message shared by the routes that reject foreign media. */
export const FOREIGN_MEDIA_MESSAGE = "Media belongs to another member or chapter. Please re-upload it on this page.";

/** Names of the submission media fields that reference someone else's files. */
export function foreignMediaFields(media: MediaValues, owner: MediaOwner): string[] {
  const fields: string[] = [];
  for (const key of ["memberPhotoUrl", "companyLogoUrl", "productServiceVideo"] as const) {
    if (isForeignMediaValue(media[key], owner)) fields.push(key);
  }
  if (Array.isArray(media.productPhotos) && media.productPhotos.some(entry => isForeignMediaValue(entry, owner))) {
    fields.push("productPhotos");
  }
  return fields;
}

/** Picks the four media keys from a submission payload object. */
export function submissionMedia(data: unknown): MediaValues {
  if (!isRecord(data)) return {};
  const media: MediaValues = {};
  for (const key of ["memberPhotoUrl", "companyLogoUrl", "productServiceVideo", "productPhotos"] as const) {
    if (Object.prototype.hasOwnProperty.call(data, key)) media[key] = data[key];
  }
  return media;
}

/** Maps `draftData.form.{photoUrl,companyLogoUrl,videoUrl,productPhotos}` onto submission media keys. */
export function draftMedia(draftData: unknown): MediaValues {
  if (!isRecord(draftData) || !isRecord(draftData.form)) return {};
  const form = draftData.form;
  const media: MediaValues = {};
  const map = [
    ["photoUrl", "memberPhotoUrl"],
    ["companyLogoUrl", "companyLogoUrl"],
    ["videoUrl", "productServiceVideo"],
    ["productPhotos", "productPhotos"],
  ] as const;
  for (const [formKey, mediaKey] of map) {
    if (Object.prototype.hasOwnProperty.call(form, formKey)) media[mediaKey] = form[formKey];
  }
  return media;
}

const hasText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/**
 * Returns a copy of `draftData` with every foreign media reference in
 * `form` repaired from `fallback` (the member's live profile) or emptied.
 * Returns the very same value when it has no `form` object or nothing is foreign.
 */
export function scrubDraftMedia(draftData: unknown, owner: MediaOwner, fallback: DraftMediaFallback): unknown {
  if (!isRecord(draftData) || !isRecord(draftData.form)) return draftData;
  const foreign = foreignMediaFields(draftMedia(draftData), owner);
  if (foreign.length === 0) return draftData;

  const out = structuredClone(draftData) as Record<string, unknown> & { form: Record<string, unknown> };
  const form = out.form;

  if (foreign.includes("memberPhotoUrl")) {
    form.photoUrl = fallback?.photoUrl ?? "";
    for (const key of ["photoCropX", "photoCropY", "photoCropZoom"] as const) {
      const value = fallback?.[key];
      if (typeof value === "number" && Number.isFinite(value)) form[key] = value;
      else delete form[key];
    }
  }
  if (foreign.includes("companyLogoUrl")) form.companyLogoUrl = fallback?.companyLogoUrl ?? "";
  if (foreign.includes("productServiceVideo")) form.videoUrl = fallback?.videoUrl ?? "";
  if (foreign.includes("productPhotos") && Array.isArray(form.productPhotos)) {
    form.productPhotos = form.productPhotos.filter(entry => !isForeignMediaValue(entry, owner));
  }

  // A profile carries either a video or product photos, never both. If the
  // repair left both, keep whichever the live profile had chosen.
  if (hasText(form.videoUrl) && Array.isArray(form.productPhotos) && form.productPhotos.length > 0) {
    if (hasText(fallback?.videoUrl)) form.productPhotos = [];
    else form.videoUrl = "";
  }

  return out;
}

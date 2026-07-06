// Pure mapping helpers between the public profile-form's UI shape (nested
// addresses, MARRIED/UNMARRIED toggle, typed children/parents/spouse) and
// the wire shape expected by `profileSubmissionSchema` (flat columns,
// title-case maritalStatus, JSON-serialized family details).
//
// Extracted out of ProfileForm.tsx so it's testable in isolation and so
// future server-side autosave can reuse the same builder.

import type { ProfileSubmissionInput } from "@/lib/validations/profile";

export interface AddressData {
  line1?: string;
  line2?: string;
  area?: string;
  city?: string;
  state?: string;
  country?: string;
  // Captured by Google Places autocomplete; not persisted server-side.
  lat?: number;
  lng?: number;
  // Optional Google Maps link the member pinned for this address. Stored
  // verbatim — could be a Maps URL, a "lat,lng" pair, or a Plus Code.
  mapsLink?: string;
}

export interface ChildData {
  name: string;
  dob: string;
}

export interface ProfileFormData {
  displayFirstName: string;
  displayLastName: string;
  companyName: string;
  phone: string;
  email: string;
  bniCategory: string;
  presentingCategory: string;
  joinDate: string;
  productsServices: string;
  businessDescription: string;
  specificAsk: string;
  generalAsk: string;
  specificGive: string;
  officeAddress: AddressData;
  photoUrl: string;
  // Photo crop positioning (PhotoPositioner). null on all three = render
  // exactly like before (centered, fit-cover, no zoom). Set together when
  // the member drags / zooms the photo inside the pill frame.
  photoCropX: number | null;
  photoCropY: number | null;
  photoCropZoom: number | null;
  companyLogoUrl: string;
  videoUrl: string;
  productPhotos: string[];
  dateOfBirth: string;
  bloodGroup: "" | "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-";
  maritalStatus: "" | "MARRIED" | "UNMARRIED";
  spouse: Record<string, string>;
  children: ChildData[];
  parents: Record<string, string>;
  residenceAddress: AddressData;
}

// Shape returned by the profile GET endpoint. Mirrors the flat MemberProfile
// row plus a few derived fields (joinDate from member if profile lacks it).
export interface ProfileGetResponse {
  displayFirstName?: string | null;
  displayLastName?: string | null;
  companyName?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  bniCategory?: string | null;
  presentingCategory?: string | null;
  joinDate?: string | null;
  productsServices?: string | null;
  businessDescription?: string | null;
  specificAsk?: string | null;
  generalAsk?: string | null;
  specificGive?: string | null;

  officeAddressLine1?: string | null;
  officeAddressLine2?: string | null;
  officeArea?: string | null;
  officeCity?: string | null;
  officeState?: string | null;
  officeCountry?: string | null;
  officeMapsLink?: string | null;

  memberPhotoUrl?: string | null;
  companyLogoUrl?: string | null;
  productServiceVideo?: string | null;
  productPhotos?: unknown; // JSON column; expected string[] when populated

  // Photo crop positioning (matches MemberProfile photoCropX/Y/Zoom columns).
  photoCropX?: number | null;
  photoCropY?: number | null;
  photoCropZoom?: number | null;

  dateOfBirth?: string | null;
  bloodGroup?: string | null;
  maritalStatus?: string | null;
  hasChildren?: boolean | null;
  childrenDetails?: string | null;
  hasParents?: boolean | null;
  parentsDetails?: string | null;
  spouseDetails?: string | null;

  residenceAddressLine1?: string | null;
  residenceAddressLine2?: string | null;
  residenceArea?: string | null;
  residenceCity?: string | null;
  residenceState?: string | null;
  residenceCountry?: string | null;
  residenceMapsLink?: string | null;
}

export const EMPTY_PROFILE_FORM: ProfileFormData = {
  displayFirstName: "",
  displayLastName: "",
  companyName: "",
  phone: "",
  email: "",
  bniCategory: "",
  presentingCategory: "",
  joinDate: "",
  productsServices: "",
  businessDescription: "",
  specificAsk: "",
  generalAsk: "",
  specificGive: "",
  officeAddress: {},
  photoUrl: "",
  photoCropX: null,
  photoCropY: null,
  photoCropZoom: null,
  companyLogoUrl: "",
  videoUrl: "",
  productPhotos: [],
  dateOfBirth: "",
  bloodGroup: "",
  maritalStatus: "",
  spouse: {},
  children: [],
  parents: {},
  residenceAddress: {},
};

// Treat empty strings as "field not provided" so optional zod fields don't
// receive "" (which fails .email() and pollutes the diff log).
function emptyToUndef(v: string | null | undefined): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  return v;
}

function hasAnyValue(addr: AddressData | undefined): boolean {
  if (!addr) return false;
  return Boolean(
    addr.line1 || addr.line2 || addr.area || addr.city || addr.state || addr.country || addr.mapsLink
  );
}

function titleCaseMaritalStatus(
  v: ProfileFormData["maritalStatus"]
): "Married" | "Unmarried" | undefined {
  if (v === "MARRIED") return "Married";
  if (v === "UNMARRIED") return "Unmarried";
  return undefined;
}

function uppercaseMaritalStatus(
  v: string | null | undefined
): ProfileFormData["maritalStatus"] {
  if (!v) return "";
  if (v === "Married" || v === "MARRIED") return "MARRIED";
  if (v === "Unmarried" || v === "UNMARRIED") return "UNMARRIED";
  return "";
}

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

function emptyToUndefBloodGroup(
  v: ProfileFormData["bloodGroup"]
): ProfileSubmissionInput["bloodGroup"] {
  return v === "" ? undefined : v;
}

// Server data is a free-text column (no DB enum); fall back to "" for
// anything outside the 8 standard groups rather than propagating garbage
// into the form's literal-union state.
function toBloodGroup(v: string | null | undefined): ProfileFormData["bloodGroup"] {
  return (BLOOD_GROUPS as readonly string[]).includes(v ?? "")
    ? (v as ProfileFormData["bloodGroup"])
    : "";
}

// Strip lat/lng before flattening (the schema doesn't take them — Google
// Places autocomplete returns them but they're cosmetic, not stored).
function flattenOfficeAddress(
  addr: AddressData
): Pick<
  ProfileSubmissionInput,
  | "officeAddressLine1"
  | "officeAddressLine2"
  | "officeArea"
  | "officeCity"
  | "officeState"
  | "officeCountry"
  | "officeMapsLink"
> {
  return {
    officeAddressLine1: emptyToUndef(addr.line1),
    officeAddressLine2: emptyToUndef(addr.line2),
    officeArea: emptyToUndef(addr.area),
    officeCity: emptyToUndef(addr.city),
    officeState: emptyToUndef(addr.state),
    officeCountry: emptyToUndef(addr.country),
    officeMapsLink: emptyToUndef(addr.mapsLink),
  };
}

function flattenResidenceAddress(
  addr: AddressData
): Pick<
  ProfileSubmissionInput,
  | "residenceAddressLine1"
  | "residenceAddressLine2"
  | "residenceArea"
  | "residenceCity"
  | "residenceState"
  | "residenceCountry"
  | "residenceMapsLink"
> {
  return {
    residenceAddressLine1: emptyToUndef(addr.line1),
    residenceAddressLine2: emptyToUndef(addr.line2),
    residenceArea: emptyToUndef(addr.area),
    residenceCity: emptyToUndef(addr.city),
    residenceState: emptyToUndef(addr.state),
    residenceCountry: emptyToUndef(addr.country),
    residenceMapsLink: emptyToUndef(addr.mapsLink),
  };
}

/**
 * Translate the form's UI shape to the wire shape that
 * `profileSubmissionSchema` validates. This is the single source of truth for
 * the field-name remap. Keep it in sync with the table in the
 * 2026-04-27 profile-page-refresh plan, Section 1.
 *
 * @param form           Current form state.
 * @param hasChildren    Toggle: include childrenDetails in payload?
 * @param hasParents     Toggle: include parentsDetails in payload?
 */
export function buildProfileSubmissionPayload(
  form: ProfileFormData,
  hasChildren: boolean,
  hasParents: boolean
): ProfileSubmissionInput {
  const officeAddress = hasAnyValue(form.officeAddress)
    ? flattenOfficeAddress(form.officeAddress)
    : flattenOfficeAddress({});
  const residenceAddress = hasAnyValue(form.residenceAddress)
    ? flattenResidenceAddress(form.residenceAddress)
    : flattenResidenceAddress({});

  // Children: only persist when toggle is on AND at least one row has data.
  const childrenDetails =
    hasChildren && form.children && form.children.length > 0
      ? JSON.stringify(form.children)
      : undefined;

  // Parents: only persist when toggle is on AND at least one name is filled.
  const parentsHasAny =
    hasParents && Object.values(form.parents ?? {}).some((v) => v && v.trim() !== "");
  const parentsDetails = parentsHasAny ? JSON.stringify(form.parents) : undefined;

  // Spouse: only persist if married AND at least one spouse field is filled.
  const spouseHasAny =
    form.maritalStatus === "MARRIED" &&
    Object.values(form.spouse ?? {}).some((v) => v && v.trim() !== "");
  const spouseDetails = spouseHasAny ? JSON.stringify(form.spouse) : undefined;

  return {
    displayFirstName: form.displayFirstName,
    displayLastName: form.displayLastName,
    companyName: form.companyName,
    phoneNumber: emptyToUndef(form.phone),
    email: emptyToUndef(form.email),
    joinDate: emptyToUndef(form.joinDate),
    bniCategory: emptyToUndef(form.bniCategory),
    presentingCategory: form.presentingCategory,
    productsServices: emptyToUndef(form.productsServices),
    businessDescription: emptyToUndef(form.businessDescription),
    specificAsk: emptyToUndef(form.specificAsk),
    generalAsk: emptyToUndef(form.generalAsk),
    specificGive: emptyToUndef(form.specificGive),

    ...officeAddress,
    ...residenceAddress,

    memberPhotoUrl: emptyToUndef(form.photoUrl),
    companyLogoUrl: emptyToUndef(form.companyLogoUrl),
    productServiceVideo: emptyToUndef(form.videoUrl),
    productPhotos:
      form.productPhotos && form.productPhotos.length > 0
        ? form.productPhotos
        : undefined,

    // Photo crop coords are forwarded only when set. NULL on the form means
    // "use the legacy default crop" — the renderer falls back to no srcRect.
    photoCropX: form.photoCropX ?? undefined,
    photoCropY: form.photoCropY ?? undefined,
    photoCropZoom: form.photoCropZoom ?? undefined,

    dateOfBirth: emptyToUndef(form.dateOfBirth),
    bloodGroup: emptyToUndefBloodGroup(form.bloodGroup),
    maritalStatus: titleCaseMaritalStatus(form.maritalStatus),

    hasChildren,
    childrenDetails,

    hasParents,
    parentsDetails,

    spouseDetails,
  };
}

function safeParseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

/**
 * Inverse of `buildProfileSubmissionPayload`: takes the GET response (flat
 * MemberProfile columns + JSON-string family fields) and rebuilds the nested
 * UI shape that ProfileForm.tsx renders.
 */
export function parseProfileResponseIntoFormData(
  data: ProfileGetResponse
): ProfileFormData {
  const officeAddress: AddressData = {
    line1: data.officeAddressLine1 ?? undefined,
    line2: data.officeAddressLine2 ?? undefined,
    area: data.officeArea ?? undefined,
    city: data.officeCity ?? undefined,
    state: data.officeState ?? undefined,
    country: data.officeCountry ?? undefined,
    mapsLink: data.officeMapsLink ?? undefined,
  };
  const residenceAddress: AddressData = {
    line1: data.residenceAddressLine1 ?? undefined,
    line2: data.residenceAddressLine2 ?? undefined,
    area: data.residenceArea ?? undefined,
    city: data.residenceCity ?? undefined,
    state: data.residenceState ?? undefined,
    country: data.residenceCountry ?? undefined,
    mapsLink: data.residenceMapsLink ?? undefined,
  };

  const productPhotos = Array.isArray(data.productPhotos)
    ? (data.productPhotos as string[])
    : [];

  return {
    displayFirstName: data.displayFirstName ?? "",
    displayLastName: data.displayLastName ?? "",
    companyName: data.companyName ?? "",
    phone: data.phoneNumber ?? "",
    email: data.email ?? "",
    bniCategory: data.bniCategory ?? "",
    presentingCategory: data.presentingCategory ?? "",
    joinDate: data.joinDate ?? "",
    productsServices: data.productsServices ?? "",
    businessDescription: data.businessDescription ?? "",
    specificAsk: data.specificAsk ?? "",
    generalAsk: data.generalAsk ?? "",
    specificGive: data.specificGive ?? "",
    officeAddress,
    photoUrl: data.memberPhotoUrl ?? "",
    photoCropX: data.photoCropX ?? null,
    photoCropY: data.photoCropY ?? null,
    photoCropZoom: data.photoCropZoom ?? null,
    companyLogoUrl: data.companyLogoUrl ?? "",
    videoUrl: data.productServiceVideo ?? "",
    productPhotos,
    dateOfBirth: data.dateOfBirth ?? "",
    bloodGroup: toBloodGroup(data.bloodGroup),
    maritalStatus: uppercaseMaritalStatus(data.maritalStatus),
    spouse: safeParseJson<Record<string, string>>(data.spouseDetails, {}),
    children: safeParseJson<ChildData[]>(data.childrenDetails, []),
    parents: safeParseJson<Record<string, string>>(data.parentsDetails, {}),
    residenceAddress,
  };
}

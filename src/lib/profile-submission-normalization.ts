import { MaritalStatus } from "@prisma/client";

type WriteData = Record<string, unknown>;

export interface ProfileSubmissionWarning {
  field: string;
  reason: string;
}

export interface NormalizedProfileSubmission {
  profile: WriteData;
  member: WriteData;
  warnings: ProfileSubmissionWarning[];
}

const profileStringFields = new Set([
  "displayFirstName", "displayLastName", "companyName", "phoneNumber", "email",
  "bniCategory", "presentingCategory", "productsServices", "businessDescription",
  "specificAsk", "generalAsk", "specificGive",
  "officeAddressLine1", "officeAddressLine2", "officeArea", "officeCity", "officeState", "officeCountry",
  "officeMapsLink", "companyLogoUrl", "memberPhotoUrl", "productServiceVideo",
  "gender", "bloodGroup", "childrenDetails", "spouseDetails",
  "nameAsPerBniConnect", "parentsDetails",
  "residenceAddressLine1", "residenceAddressLine2", "residenceArea", "residenceCity", "residenceState", "residenceCountry",
  "residenceMapsLink",
]);

const profileFieldLimits: Record<string, number> = {
  specificAsk: 200,
  generalAsk: 200,
  specificGive: 200,
  officeMapsLink: 2048,
  residenceMapsLink: 2048,
  memberPhotoUrl: 500,
  companyLogoUrl: 500,
  productServiceVideo: 500,
};

const memberAliases: Record<string, string> = {
  displayFirstName: "firstName",
  displayLastName: "lastName",
  email: "email",
  companyName: "company",
  bniCategory: "category",
  phoneNumber: "phone",
  joinDate: "joinDate",
};

const bloodGroups = new Map([
  ["A+", "A+"], ["A POSITIVE", "A+"], ["A POS", "A+"],
  ["A-", "A-"], ["A NEGATIVE", "A-"], ["A NEG", "A-"],
  ["B+", "B+"], ["B POSITIVE", "B+"], ["B POS", "B+"],
  ["B-", "B-"], ["B NEGATIVE", "B-"], ["B NEG", "B-"],
  ["AB+", "AB+"], ["AB POSITIVE", "AB+"], ["AB POS", "AB+"],
  ["AB-", "AB-"], ["AB NEGATIVE", "AB-"], ["AB NEG", "AB-"],
  ["O+", "O+"], ["O POSITIVE", "O+"], ["O POS", "O+"],
  ["O-", "O-"], ["O NEGATIVE", "O-"], ["O NEG", "O-"],
]);

function warning(warnings: ProfileSubmissionWarning[], field: string, reason: string) {
  warnings.push({ field, reason });
}

function normalizeDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value !== "string") return null;
  const text = value.trim();
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  let date: Date;
  if (ymd) {
    date = new Date(Date.UTC(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])));
    if (date.getUTCFullYear() !== Number(ymd[1]) || date.getUTCMonth() !== Number(ymd[2]) - 1 || date.getUTCDate() !== Number(ymd[3])) return null;
    return date;
  }
  if (dmy) {
    date = new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])));
    if (date.getUTCFullYear() !== Number(dmy[3]) || date.getUTCMonth() !== Number(dmy[2]) - 1 || date.getUTCDate() !== Number(dmy[1])) return null;
    return date;
  }
  date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1 ? true : value === 0 ? false : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (["true", "yes", "y", "1"].includes(normalized)) return true;
  if (["false", "no", "n", "0"].includes(normalized)) return false;
  return null;
}

function normalizeNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string" || value.trim() === "") return null;
  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : null;
}

function normalizeLabel(value: string): string {
  return value.trim().replace(/[._-]+/g, " ").replace(/\s+/g, " ").toUpperCase();
}

function normalizeEnumValue<T extends string>(
  value: unknown,
  values: readonly T[],
  aliases: ReadonlyMap<string, T> = new Map(),
): T | null {
  if (typeof value !== "string") return null;
  const label = normalizeLabel(value);
  return aliases.get(label) ?? values.find((candidate) => normalizeLabel(candidate) === label) ?? null;
}

function normalizeString(value: unknown, maxLength: number | undefined): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (maxLength !== undefined && normalized.length > maxLength) return null;
  return normalized;
}

/**
 * Convert submitted JSON into values accepted by the deployed Member and
 * MemberProfile columns. Unknown fields are intentionally ignored so a newer
 * public client cannot break an admin approval.
 */
export function normalizeProfileSubmission(submittedData: Record<string, unknown>): NormalizedProfileSubmission {
  const profile: WriteData = {};
  const member: WriteData = {};
  const warnings: ProfileSubmissionWarning[] = [];

  for (const field of profileStringFields) {
    if (!(field in submittedData)) continue;
    const value = submittedData[field];
    if (value === null && ["companyLogoUrl", "memberPhotoUrl", "productServiceVideo"].includes(field)) {
      profile[field] = null;
      continue;
    }
    const normalized = normalizeString(value, profileFieldLimits[field]);
    if (normalized === null) {
      warning(warnings, field, typeof value === "string" ? "string exceeds maximum length" : "invalid string");
      continue;
    }
    profile[field] = normalized;
  }

  if ("maritalStatus" in submittedData) {
    const maritalStatus = normalizeEnumValue(
      submittedData.maritalStatus,
      Object.values(MaritalStatus),
      new Map([["SINGLE", MaritalStatus.UNMARRIED]]),
    );
    if (maritalStatus === null) warning(warnings, "maritalStatus", "invalid enum value");
    else profile.maritalStatus = maritalStatus;
  }

  if ("gender" in profile) {
    const gender = normalizeEnumValue(
      profile.gender,
      ["Male", "Female", "Other"] as const,
      new Map([["NON BINARY", "Other"], ["NONBINARY", "Other"]]),
    );
    if (gender) profile.gender = gender;
    else {
      delete profile.gender;
      warning(warnings, "gender", "invalid enum value");
    }
  }

  if ("bloodGroup" in profile) {
    const bloodGroup = bloodGroups.get(normalizeLabel(profile.bloodGroup as string));
    if (bloodGroup) profile.bloodGroup = bloodGroup;
    else {
      delete profile.bloodGroup;
      warning(warnings, "bloodGroup", "invalid enum value");
    }
  }

  for (const field of ["joinDate", "dateOfBirth"]) {
    if (!(field in submittedData)) continue;
    if (submittedData[field] === null) {
      profile[field] = null;
      continue;
    }
    const date = normalizeDate(submittedData[field]);
    if (date === null) warning(warnings, field, "invalid date");
    else profile[field] = date;
  }

  for (const field of ["hasChildren", "hasParents"] as const) {
    if (field in submittedData) {
      if (submittedData[field] === null) profile[field] = null;
      else {
        const boolean = normalizeBoolean(submittedData[field]);
        if (boolean === null) warning(warnings, field, "invalid boolean");
        else profile[field] = boolean;
      }
    }
  }

  const ranges: Record<string, [number, number]> = {
    photoCropX: [0, 1],
    photoCropY: [0, 1],
    photoCropZoom: [1, 5],
  };
  for (const [field, [min, max]] of Object.entries(ranges)) {
    if (!(field in submittedData)) continue;
    if (submittedData[field] === null) {
      profile[field] = null;
      continue;
    }
    const number = normalizeNumber(submittedData[field]);
    if (number === null || number < min || number > max) warning(warnings, field, "invalid number");
    else profile[field] = number;
  }

  if ("productPhotos" in submittedData) {
    const photos = submittedData.productPhotos;
    if (photos === null) profile.productPhotos = null;
    else if (!Array.isArray(photos)) warning(warnings, "productPhotos", "invalid JSON array");
    else {
      const normalized = photos.filter((photo): photo is string => typeof photo === "string" && photo.trim().length > 0).map((photo) => photo.trim());
      const invalidCount = photos.length - normalized.length;
      if (normalized.length > 8) warning(warnings, "productPhotos", "too many product photos");
      else {
        profile.productPhotos = normalized;
        if (invalidCount > 0) warning(warnings, "productPhotos", `ignored ${invalidCount} invalid media value${invalidCount === 1 ? "" : "s"}`);
      }
    }
  }

  for (const [profileField, memberField] of Object.entries(memberAliases)) {
    if (profileField in profile && profile[profileField] !== null) {
      member[memberField] = profile[profileField];
    }
  }

  return { profile, member, warnings };
}

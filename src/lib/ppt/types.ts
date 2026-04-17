import path from "path";
import { resolveRoleSubtitle } from "./resolve-role-subtitle";

export type SlideData = Record<string, unknown>;
export type DisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME";

export interface MemberForSlide {
  firstName: string;
  lastName: string;
  company: string;
  category: string;
  // Per-assignment sub-role label (e.g. "Go Green Coordinator" inside the
  // parent "Membership Committee" role). Only consulted when displayMode
  // is ROLE_TITLE. Null/empty falls back to the role name.
  subRoleTitle?: string | null;
  profile: {
    memberPhotoUrl: string | null;
    companyLogoUrl?: string | null;
    companyName?: string | null;
    presentingCategory?: string | null;
    bniCategory?: string | null;
    productServiceVideo?: string | null;
  } | null;
}

export interface MemberWithId extends MemberForSlide {
  id: string;
}

/**
 * Resolve a photo URL to an absolute filesystem path the ppt-service can open.
 */
export function resolvePhotoPath(photoUrl: string | null | undefined): string {
  if (!photoUrl) return "";
  if (photoUrl.startsWith("/uploads/") || photoUrl.startsWith("/member-photos/")) {
    return path.join(process.cwd(), "public", photoUrl);
  }
  return photoUrl;
}

export function fullName(m: { firstName: string; lastName: string }): string {
  return `${m.firstName} ${m.lastName}`;
}

/** Normalize a name for matching: dots→spaces, collapse whitespace, lowercase */
export function normalizeName(name: string): string {
  return name.trim().replace(/\./g, " ").replace(/\s+/g, " ").toLowerCase();
}

export function resolveSubtitle(
  member: MemberForSlide,
  roleName: string,
  displayMode: DisplayMode
): string {
  switch (displayMode) {
    case "ROLE_TITLE":
      return resolveRoleSubtitle(roleName, member.subRoleTitle);
    case "COMPANY_INFO":
      return [
        member.profile?.companyName || member.company,
        member.profile?.presentingCategory || member.category,
      ].filter(Boolean).join(" - ");
    case "MEMBER_NAME":
      return `${member.firstName} ${member.lastName}`;
    default:
      return roleName;
  }
}

export function buildSlideData(
  templateKey: string,
  members: MemberForSlide[],
  roleName: string,
  displayMode: DisplayMode = "COMPANY_INFO"
): SlideData {
  const photo = (m: MemberForSlide) => resolvePhotoPath(m.profile?.memberPhotoUrl);

  switch (templateKey) {
    case "single_person": {
      const m = members[0];
      return m ? { name: fullName(m), subtitle: resolveSubtitle(m, roleName, displayMode), photo: photo(m), no_title: "true" } : {};
    }
    case "multi_person": {
      return {
        title: roleName,
        people: members.map((m) => ({
          name: fullName(m),
          role: resolveSubtitle(m, roleName, displayMode),
          photo: photo(m),
        })),
      };
    }
    case "side_by_side": {
      const m = members[0];
      return m ? { name: fullName(m), subtitle: resolveSubtitle(m, roleName, displayMode), photo: photo(m) } : {};
    }
    case "grid": {
      return {
        title: roleName,
        people: members.map((m) => ({
          name: fullName(m),
          role: resolveSubtitle(m, roleName, displayMode),
          photo: photo(m),
        })),
      };
    }
    case "committee": {
      const rows: Record<string, string>[][] = [];
      for (let i = 0; i < members.length; i += 3) {
        rows.push(
          members.slice(i, i + 3).map((m) => ({
            name: fullName(m),
            role: resolveSubtitle(m, "Committee Member", displayMode),
            photo: photo(m),
          }))
        );
      }
      return { rows };
    }
    default:
      return {};
  }
}

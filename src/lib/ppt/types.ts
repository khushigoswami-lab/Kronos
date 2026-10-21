import { resolveRoleSubtitle } from "./resolve-role-subtitle.mjs";
import { resolveCategorySubtitle } from "./resolve-category-subtitle.mjs";
import { resolvePptAssetUrl } from "./asset-paths.ts";
import { isMemberFields } from "./member-fields.mjs";

export type SlideData = Record<string, unknown>;
export type DisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" | "COMPANY_ONLY" | "BLANK";

export interface MemberForSlide {
  id?: string;
  firstName: string;
  lastName: string;
  company: string;
  category: string;
  status?: string;
  createdAt?: Date | string | null;
  waitingForBni?: boolean;
  joinDate?: Date | string | null;
  bniTotalMonths?: number | null;
  // Per-assignment sub-role label (e.g. "Go Green Coordinator" inside the
  // parent "Membership Committee" role). Only consulted when displayMode
  // is ROLE_TITLE. Null/empty falls back to the role name.
  subRoleTitle?: string | null;
  profile: {
    memberPhotoUrl: string | null;
    // Photo crop positioning (PhotoPositioner). All NULL = render exactly
    // like before (centered, fit-cover, no zoom).
    photoCropX?: number | null;
    photoCropY?: number | null;
    photoCropZoom?: number | null;
    companyLogoUrl?: string | null;
    companyName?: string | null;
    presentingCategory?: string | null;
    bniCategory?: string | null;
    joinDate?: Date | string | null;
    productServiceVideo?: string | null;
    productPhotos?: string[] | null;
    // Author-controlled display names — preferred on slides. Fall back to
    // Member.firstName/lastName (the BNI-Connect form) when blank.
    displayFirstName?: string | null;
    displayLastName?: string | null;
  } | null;
}

export interface MemberWithId extends MemberForSlide {
  id: string;
}

/**
 * Resolve a photo URL to an absolute filesystem path the ppt-service can open.
 *
 * Two URL conventions are in use:
 *
 *   /uploads/...        Newer MediaPreviewCard uploads written by the public
 *                       profile form. The app container writes these to
 *                       /app/uploads (UPLOAD_DIR=/app/uploads, see Dockerfile),
 *                       and the ppt-service container has the same uploads_data
 *                       named volume mounted at /app/uploads (see
 *                       docker-compose.prod.yml). NO `public/` segment.
 *
 *   /member-photos/...  Legacy member-photos volume, served by Next as
 *                       static files under public/member-photos. KEEP the
 *                       `public/` segment so it resolves to disk correctly.
 *
 * Mismatching either prefix here is a real production bug — the photo silently
 * fails to embed in the generated .pptx. Tests in types.test.ts pin both.
 */
export function resolvePhotoPath(photoUrl: string | null | undefined): string {
  if (!photoUrl) return "";
  return resolvePptAssetUrl(photoUrl);
}

/**
 * Resolve a member-uploaded media URL (video or product photo) to an absolute
 * filesystem path. /uploads/ only — see resolvePhotoPath for the volume layout.
 */
export function resolveUploadPath(url: string | null | undefined): string {
  if (!url) return "";
  return resolvePptAssetUrl(url);
}

/**
 * Name to render on a slide. Prefers the author-entered Display Names (from
 * MemberProfile), falls back to Member.firstName/lastName (the BNI-Connect
 * form) when Display Names aren't set. Accepts callers that pass a minimal
 * `{firstName, lastName}` shape too (e.g. MonthlyScore queries).
 */
export function fullName(m: MemberForSlide | { firstName: string; lastName: string }): string {
  const profile = "profile" in m ? m.profile : null;
  const first = profile?.displayFirstName?.trim() || m.firstName;
  const last = profile?.displayLastName?.trim() || m.lastName;
  return `${first} ${last}`;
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
    case "COMPANY_INFO": {
      const company = (member.profile?.companyName || member.company || "").trim();
      if (company) return company;
      // Fallback: if no company, show category so the card has something
      return resolveCategorySubtitle({
        presentingCategory: member.profile?.presentingCategory,
        bniCategory: member.profile?.bniCategory,
        memberCategory: member.category,
      });
    }
    case "MEMBER_NAME":
      return `${member.firstName} ${member.lastName}`;
    case "COMPANY_ONLY": {
      const company = (member.profile?.companyName || member.company || "").trim();
      return company;
    }
    case "BLANK":
      return "";
    default:
      return roleName;
  }
}

/**
 * Category caption for a member: the author-entered Display Category when set,
 * else the leaf of the BNI taxonomy path (never the full "A > B > C" path),
 * else the Member table value.
 */
function memberCategoryLeaf(m: MemberForSlide): string {
  return resolveCategorySubtitle({
    presentingCategory: m.profile?.presentingCategory,
    bniCategory: m.profile?.bniCategory,
    memberCategory: m.category,
  });
}

export function buildSlideData(
  templateKey: string,
  members: MemberForSlide[],
  roleName: string,
  displayMode: DisplayMode = "COMPANY_INFO",
  fieldsUnderPhoto?: unknown
): SlideData {
  const photo = (m: MemberForSlide) => resolvePhotoPath(m.profile?.memberPhotoUrl);
  // Photo crop positioning coords forwarded to the Python renderer for the
  // member's PhotoPositioner placement. NULL = legacy default (centered,
  // fit-cover, no zoom).
  const cropFields = (m: MemberForSlide) => ({
    photo_crop_x: m.profile?.photoCropX ?? null,
    photo_crop_y: m.profile?.photoCropY ?? null,
    photo_crop_zoom: m.profile?.photoCropZoom ?? null,
  });

  // Null/absent means today's behavior. Presenter and champions own their
  // caption contract independently, so only the role-configurable families
  // enter this explicit-field path.
  if (fieldsUnderPhoto != null && ["single_person", "side_by_side", "multi_person", "sponsor_card"].includes(templateKey)) {
    if (!isMemberFields(fieldsUnderPhoto)) throw new Error("Invalid fields under photo");
    const flags = fieldsUnderPhoto;
    const person = (m: MemberForSlide) => ({
      name: fullName(m), photo: photo(m), ...cropFields(m), subtitle: "",
      ...(flags.role ? { role: resolveRoleSubtitle(roleName, m.subRoleTitle) } : {}),
      ...(flags.category ? { category: memberCategoryLeaf(m) } : {}),
      ...(flags.company ? { company: (m.profile?.companyName || m.company || "").trim() } : {}),
    });
    if (templateKey === "multi_person") {
      return {
        title: roleName, roleDisplayMode: displayMode, memberFields: { ...flags }, people: members.map(person),
        // Saved v1 masters own their caption policy. Keep their source facts
        // separate from the selected-only standard/reference person contract.
        memberCardFacts: members.map((m) => ({
          assignment: resolveRoleSubtitle(roleName, m.subRoleTitle),
          category: memberCategoryLeaf(m),
          company: (m.profile?.companyName || m.company || "").trim(),
        })),
      };
    }
    return members[0] ? { memberFields: { ...flags }, ...person(members[0]) } : {};
  }

  switch (templateKey) {
    case "single_person": {
      const m = members[0];
      if (!m) return {};
      // MEMBER_NAME: suppress company + category (name + photo only layout).
      // COMPANY_ONLY: suppress category but keep company (e.g. Title Sponsor).
      // BLANK: suppress everything — name + photo only, no subtitle/role/company/category.
      // ROLE_TITLE: suppress company + category so they do not leak (role + name + photo layout).
      const isRoleTitle = displayMode === "ROLE_TITLE";
      const isNameOnly = displayMode === "MEMBER_NAME";
      const isBlank = displayMode === "BLANK";
      const isCompanyOnly = displayMode === "COMPANY_ONLY";
      const companyName = (isNameOnly || isBlank || isRoleTitle)
        ? ""
        : (m.profile?.companyName || m.company || "").trim();
      const category = (isNameOnly || isCompanyOnly || isBlank || isRoleTitle)
        ? ""
        : memberCategoryLeaf(m);
      // ROLE_TITLE mode carries the role explicitly so the Python template
      // can render the 4-row layout (Role / Name / Category / Company).
      // Other modes leave role empty — Python falls through to the 3-row
      // (Name / Category / Company) or legacy bottom-weighted layout.
      const role = isRoleTitle
        ? resolveRoleSubtitle(roleName, m.subRoleTitle)
        : "";
      return {
        name: fullName(m),
        role,
        subtitle: (isNameOnly || isCompanyOnly || isBlank) ? "" : resolveSubtitle(m, roleName, displayMode),   // back-compat field
        company: companyName,
        category,
        photo: photo(m),
        ...cropFields(m),
      };
    }
    case "multi_person": {
      return {
        title: roleName,
        roleDisplayMode: displayMode,
        people: members.map((m) => {
          // Atomic member-card masters choose one semantic detail field at
          // render time. Keep all source facts distinct here instead of
          // deriving them later from the display-mode-specific legacy role.
          const company = (m.profile?.companyName || m.company || "").trim();
          const category = memberCategoryLeaf(m);
          const assignment = resolveRoleSubtitle(roleName, m.subRoleTitle);
          return {
            name: fullName(m),
            assignment,
            company,
            category,
            // Existing photos/names masters still consume `role`. It remains
            // display-mode-specific until an atomic card master is selected.
            // Name-only / blank modes carry no legacy role line: the name is
            // already the card name, so repeating it prints it twice.
            role: (displayMode === "MEMBER_NAME" || displayMode === "BLANK")
              ? ""
              : resolveSubtitle(m, roleName, displayMode),
            photo: photo(m),
            ...cropFields(m),
          };
        }),
      };
    }
    case "champions_auto": {
      // R11 M35: Champions of the Month auto-switches by member count.
      // 0 → empty placeholder; 1 → sponsor_card-style; 2-6 → grid.
      // The Python template auto-pluralizes the title from `count`, so
      // we only set `title` when displayMode would benefit (we leave it
      // blank to let the template pick "Champion of the Month" /
      // "Champions of the Month" based on len(members)).
      return {
        members: members.map((m) => ({
          name: fullName(m),
          role: (displayMode === "MEMBER_NAME" || displayMode === "BLANK")
            ? ""
            : resolveSubtitle(m, roleName, displayMode),
          // BLANK: suppress company (name + photo only). Mirrors single_person.
          company: displayMode === "BLANK"
            ? ""
            : (m.profile?.companyName || m.company || "").trim(),
          photo: photo(m),
          ...cropFields(m),
        })),
      };
    }
    case "side_by_side": {
      const m = members[0];
      if (!m) return {};
      const isRoleTitle = displayMode === "ROLE_TITLE";
      const isNameOnly = displayMode === "MEMBER_NAME";
      const isBlank = displayMode === "BLANK";
      const isCompanyOnly = displayMode === "COMPANY_ONLY";
      const companyName = (isNameOnly || isBlank || isRoleTitle)
        ? ""
        : (m.profile?.companyName || m.company || "").trim();
      const category = (isNameOnly || isCompanyOnly || isBlank || isRoleTitle)
        ? ""
        : memberCategoryLeaf(m);
      const role = isRoleTitle
        ? resolveRoleSubtitle(roleName, m.subRoleTitle)
        : "";
      return {
        name: fullName(m),
        role,
        subtitle: (isNameOnly || isCompanyOnly || isBlank) ? "" : resolveSubtitle(m, roleName, displayMode),   // back-compat field
        company: companyName,
        category,
        photo: photo(m),
        ...cropFields(m),
      };
    }
    case "presenter_card": {
      const m = members[0];
      if (!m) return {};
      // BLANK: suppress company + category (name + photo only). Mirrors single_person.
      const isBlank = displayMode === "BLANK";
      const companyName = isBlank ? "" : (m.profile?.companyName || m.company || "");
      const category = isBlank ? "" : memberCategoryLeaf(m);
      return {
        name: fullName(m),
        photo: photo(m),
        ...cropFields(m),
        company: companyName,
        category,
      };
    }
    case "sponsor_card": {
      // Bottom-weighted layout: photo left, subtitle (BLACK) top-right,
      // red accent dash, member name (RED) bottom-right.
      // subtitle is computed from displayMode:
      //   COMPANY_INFO → company name (or Member.company fallback)
      //   ROLE_TITLE   → subRoleTitle when set, else roleName (unlike C5
      //                  which suppressed roleName — here the role name IS
      //                  the configurable text to show, e.g. "President")
      //   MEMBER_NAME  → "" (name-only; subtitle row suppressed)
      //   COMPANY_ONLY → "" (company-only; subtitle row suppressed)
      const m = members[0];
      if (!m) return {};
      let subtitle = "";
      if (displayMode === "COMPANY_INFO") {
        subtitle = (m.profile?.companyName || m.company || "").trim();
      } else if (displayMode === "ROLE_TITLE") {
        // Use subRoleTitle when set; fall back to the role name so that
        // e.g. a President card without a custom sub-role title shows "President"
        // rather than a blank subtitle.
        const sub = (m.subRoleTitle ?? "").trim();
        subtitle = sub || roleName;
      }
      // MEMBER_NAME and COMPANY_ONLY → subtitle stays ""
      // NOTE (N1 2026-05-04): we deliberately OMIT `title` here so Python's
      // per-slide default-fill in app.py injects the meeting_config.py
      // `title.default` (e.g. "President Announcement #N", "Title Sponsor",
      // "Networking Education"). Including `title: roleName` previously
      // shadowed the default-fill and pinned the slide to the bare role name
      // — e.g. "President" instead of "President Announcement #N".
      return {
        name: fullName(m),
        photo: photo(m),
        ...cropFields(m),
        subtitle,
      };
    }
    default:
      return {};
  }
}

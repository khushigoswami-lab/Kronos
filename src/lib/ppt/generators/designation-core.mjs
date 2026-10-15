// Pure, DB-free core of the DESIGNATION slide generator.
//
// The sibling `designation.ts` wraps this with prisma I/O. Exposing the pure
// logic as a .mjs module lets `node --test` exercise split/overflow semantics
// directly without spinning up a DB or TypeScript runtime.
//
// Responsibilities:
//   • Branch on the mapping's templateKey (single-member / multi-member /
//     sponsor-video-sequence) and emit the correct slide keys.
//   • Single-member templates: when N>1 designations exist, emit N slides
//     keyed as `slideId`, `slideId__2`, …, each with ONE member's data.
//   • Multi-member templates: when memberCount > maxPerSlide, distribute
//     evenly across chunk-sized derived slide keys (existing behavior).
//   • sponsor_video_sequence: per-sponsor emit a `name` unit + optional
//     `video` unit. Video source priority:
//        1. Per-slot upload from /slide-manager:
//           SlideDefinition.config.sponsor_videos[member.id]
//        2. Fallback: member.profile.productServiceVideo
//        3. None — skip the video unit
//
// Dependency injection (all required):
//   • buildSlideData(templateKey, members, roleName, displayMode) — builds
//     the slide-data shape Python expects. Lives in ../types.ts.
//   • resolveUploadPath(url) — resolves a member-uploaded media path
//     (uploads/ prefix) to an absolute filesystem path. Used for video units
//     AND for sponsor name-card photos (since member photos are also uploads).
//     Lives in ../types.ts.
//   • lookupCatalogTemplateKey(slideId) — returns the SLIDE_SPEC_MAP
//     templateKey fallback when a mapping has none of its own. Pass
//     `() => undefined` if you don't need the fallback.
//   • getSlideConfig(slideId) — returns the SlideDefinition.config JSON
//     for a slide_id, or undefined when none. Used by sponsor_video_sequence
//     to pick up per-slot video uploads. Pass `() => undefined` to skip
//     this lookup (tests / legacy callers).

import {
  SINGLE_MEMBER_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
  designationRolePageSizes,
  designationRolePageCapacity,
} from "../designation-slide-count.mjs";

export {
  SINGLE_MEMBER_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
  designationRolePageSizes,
};

// Correct only these legacy default headings. Stored role names still drive
// member captions and role feedback; saved SlideDefinition titles apply later.
const DEFAULT_ROLE_SLIDE_HEADINGS = new Map([
  ["slide_15_visitor_host_members", {
    roleName: "Visitor Host team - Members",
    title: "Visitor Host Team - Members",
  }],
  ["slide_76_training_announcement", {
    roleName: "Training announcement",
    title: "Training Announcement",
  }],
]);

// Symbol metadata survives shallow copies but is excluded from slide-key
// iteration and JSON payloads. No departed names/photos are stored here.
const EMPTY_DESIGNATION_SLIDES = Symbol("emptyDesignationSlides");

export function isEmptyDesignationSlide(slides, slideKey) {
  const baseKey = slideKey.replace(/__\d+$/, "");
  return Boolean(slides[EMPTY_DESIGNATION_SLIDES]?.has(baseKey));
}

/** Exactly one video source per sponsor: slot override, then profile. */
export function resolveSponsorVideoUrl(member, slideConfig) {
  const videos = slideConfig && typeof slideConfig === "object" && !Array.isArray(slideConfig)
    ? slideConfig.sponsor_videos : undefined;
  if (videos && typeof videos === "object" && !Array.isArray(videos)
    && member.id && typeof videos[member.id] === "string") {
    const slotUrl = videos[member.id].trim();
    if (slotUrl) return slotUrl;
  }
  return member.profile?.productServiceVideo;
}

/**
 * Build slide-data for a pre-grouped list of designation roles. Mutates the
 * `slides` dict in place and returns the list of role names that had at least
 * one slide mapping (used by the UI to surface "auto-filled" feedback).
 *
 * @param {Record<string, any>} slides
 * @param {Array<{role: { name: string; maxPerSlide: number; maxSlidePages?: number | null; displayMode?: string; fieldsUnderPhoto?: unknown; slideMappings: Array<{slideId: string; templateKey: string | null; displayMode?: string | null}> }, members: Array<any>}>} groups
 * @param {{
 *   buildSlideData: (templateKey: string, members: any[], roleName: string, displayMode: string, fieldsUnderPhoto?: unknown) => any,
 *   resolveUploadPath: (url: string | null | undefined) => string,
 *   lookupCatalogTemplateKey: (slideId: string) => string | undefined,
 *   getSlideConfig?: (slideId: string) => unknown,
 * }} deps
 * @returns {string[]}
 */
export function buildDesignationSlidesCore(slides, groups, deps) {
  const {
    buildSlideData,
    resolveUploadPath,
    lookupCatalogTemplateKey,
    // Optional: existing callers that don't pass this still work; sponsor
    // sequences just won't see per-slot uploads (they fall back to profile).
    getSlideConfig = () => undefined,
  } = deps;
  const autoFilledRoles = [];

  for (const { role, members: rawMembers } of groups) {
    // K3.2: Role and sponsor slides use ACTIVE members only.
    // Inactive/departed role holders never appear on slides.
    const roleMembers = (rawMembers || []).filter(
      (m) => m && (!m.status || m.status === "ACTIVE")
    );

    if (role.slideMappings.length > 0) {
      autoFilledRoles.push(role.name);
    }

    for (const mapping of role.slideMappings) {
      if (roleMembers.length === 0) {
        (slides[EMPTY_DESIGNATION_SLIDES] ??= new Set()).add(mapping.slideId);
        for (const key of Object.keys(slides)) {
          if (key === mapping.slideId || (key.startsWith(`${mapping.slideId}__`)
            && /^\d+$/.test(key.slice(mapping.slideId.length + 2)))) delete slides[key];
        }
        continue;
      }
      if (isEmptyDesignationSlide(slides, mapping.slideId)) continue;
      // Per-mapping templateKey is the source of truth for DESIGNATION slides.
      // The catalog no longer carries a default templateKey for DESIGNATION
      // entries, so `lookupCatalogTemplateKey(slideId)` usually returns
      // undefined for those — the fallback only helps if somehow a DESIGNATION
      // slide temporarily has a catalog value (e.g. during migration). If
      // neither is set, warn and skip the mapping.
      const templateKey = mapping.templateKey ?? lookupCatalogTemplateKey(mapping.slideId);
      if (!templateKey) {
        console.warn(
          `[designation] No templateKey for slide ${mapping.slideId} — skipping. ` +
            `Set RoleSlideMapping.templateKey via the designations UI.`
        );
        continue;
      }

      // Role-level displayMode is the authoritative source of truth. The
      // per-mapping displayMode is retained only as a legacy fallback for
      // records where the role-level field is unset.
      const displayMode = role.displayMode || mapping.displayMode || "COMPANY_INFO";

      // ── sponsor_video_sequence: one name unit + optional video unit per sponsor
      if (SPONSOR_SEQUENCE_TEMPLATES.has(templateKey)) {
        emitSponsorSequence({
          slides,
          mapping,
          roleMembers,
          roleName: role.name,
          displayMode,
          buildSlideData,
          resolveUploadPath,
          templateKey,
          slideConfig: getSlideConfig(mapping.slideId),
        });
        continue;
      }

      // ── single-member templates: one slide per designation
      if (SINGLE_MEMBER_TEMPLATES.has(templateKey)) {
        roleMembers.forEach((member, index) => {
          const slideKey = index === 0 ? mapping.slideId : `${mapping.slideId}__${index + 1}`;
          slides[slideKey] = {
            ...buildSlideData(templateKey, [member], role.name, displayMode, role.fieldsUnderPhoto),
            _template_key: templateKey,
          };
        });
        continue;
      }

      // ── multi_person / champions_auto: chunk across maxPerSlide.
      // Champions capacity is always 1..6; its page cap is advisory and must
      // not suppress a designation winner.
      if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
        const defaultHeading = DEFAULT_ROLE_SLIDE_HEADINGS.get(mapping.slideId);
        const headingOverride = defaultHeading && role.name.trim() === defaultHeading.roleName
          ? { title: defaultHeading.title }
          : {};
        if (roleMembers.length === 0) continue;
        const chunkSizes = designationRolePageSizes(roleMembers.length, templateKey, role.maxPerSlide);
        // Preserve the OLD four-holder portrait when its formerly single
        // page becomes 2+2. Smaller capacities already used two-person grids.
        // Serialized per-page metadata keeps this separate from PALMS/custom
        // champions and requires no placeholder/blank member cards.
        const capacity = designationRolePageCapacity(templateKey, role.maxPerSlide);
        const layoutContract = chunkSizes.length > 1
          ? { _designation_layout_count: roleMembers.length === 4 && capacity >= 4
            ? 4 : Math.max(...chunkSizes) }
          : {};
        if (chunkSizes.length > 1) {
          let offset = 0;
          chunkSizes.forEach((size, index) => {
            const chunk = roleMembers.slice(offset, offset + size);
            offset += size;
            const slideKey = index === 0 ? mapping.slideId : `${mapping.slideId}__${index + 1}`;
            slides[slideKey] = {
              ...buildSlideData(templateKey, chunk, role.name, displayMode, role.fieldsUnderPhoto),
              ...headingOverride,
              ...layoutContract,
              _template_key: templateKey,
            };
          });
        } else {
          slides[mapping.slideId] = {
            ...buildSlideData(templateKey, roleMembers, role.name, displayMode, role.fieldsUnderPhoto),
            ...headingOverride,
            _template_key: templateKey,
          };
        }
        continue;
      }

      // ── Unknown template: pass all members to buildSlideData and let it
      // decide (legacy behavior for templates we haven't taught this core
      // about yet). Emits a single slide.
      slides[mapping.slideId] = {
        ...buildSlideData(templateKey, roleMembers, role.name, displayMode, role.fieldsUnderPhoto),
        _template_key: templateKey,
      };
    }
  }

  return autoFilledRoles;
}

/**
 * Emit the interleaved name/video unit sequence for `sponsor_video_sequence`.
 * For each sponsor we always emit a name-card unit; we additionally emit a
 * video unit immediately after when the sponsor has uploaded a
 * Product/Service video.
 *
 * Slide keys follow the same __N scheme as the other split templates:
 * `slide_49`, `slide_49__2`, `slide_49__3`, …
 */
function emitSponsorSequence({
  slides,
  mapping,
  roleMembers,
  roleName,
  displayMode,
  buildSlideData,
  resolveUploadPath,
  templateKey,
  slideConfig,
}) {
  const units = [];
  for (const m of roleMembers) {
    // Re-use the presenter_card shape (name/photo/company/category) so the
    // same data contract drives both the presenter slides and the sponsor
    // name cards. Tag with __unit so Python knows which layout to render.
    const nameCard = buildSlideData("presenter_card", [m], roleName, displayMode);
    units.push({ __unit: "name", ...nameCard });

    // Source the video URL: per-slot upload wins over profile.
    const videoUrl = resolveSponsorVideoUrl(m, slideConfig);
    if (videoUrl) {
      units.push({
        __unit: "video",
        video_path: resolveUploadPath(videoUrl),
      });
    }
  }

  units.forEach((unit, index) => {
    const slideKey = index === 0 ? mapping.slideId : `${mapping.slideId}__${index + 1}`;
    slides[slideKey] = { ...unit, _template_key: templateKey };
  });
}

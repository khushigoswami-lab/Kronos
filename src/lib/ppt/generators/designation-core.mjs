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
//     `video` unit (when profile.productServiceVideo is truthy).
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

import { distributeEvenly } from "./distribute-evenly.mjs";
import {
  SINGLE_MEMBER_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
} from "../designation-slide-count.mjs";

export {
  SINGLE_MEMBER_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
};

/**
 * Build slide-data for a pre-grouped list of designation roles. Mutates the
 * `slides` dict in place and returns the list of role names that had at least
 * one slide mapping (used by the UI to surface "auto-filled" feedback).
 *
 * @param {Record<string, any>} slides
 * @param {Array<{role: { name: string; maxPerSlide: number; displayMode?: string; slideMappings: Array<{slideId: string; templateKey: string | null; displayMode?: string | null}> }, members: Array<any>}>} groups
 * @param {{
 *   buildSlideData: (templateKey: string, members: any[], roleName: string, displayMode: string) => any,
 *   resolveUploadPath: (url: string | null | undefined) => string,
 *   lookupCatalogTemplateKey: (slideId: string) => string | undefined,
 * }} deps
 * @returns {string[]}
 */
export function buildDesignationSlidesCore(slides, groups, deps) {
  const { buildSlideData, resolveUploadPath, lookupCatalogTemplateKey } = deps;
  const autoFilledRoles = [];

  for (const { role, members: roleMembers } of groups) {
    if (role.slideMappings.length > 0) {
      autoFilledRoles.push(role.name);
    }

    for (const mapping of role.slideMappings) {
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
        });
        continue;
      }

      // ── single-member templates: one slide per designation
      if (SINGLE_MEMBER_TEMPLATES.has(templateKey)) {
        roleMembers.forEach((member, index) => {
          const slideKey = index === 0 ? mapping.slideId : `${mapping.slideId}__${index + 1}`;
          slides[slideKey] = {
            ...buildSlideData(templateKey, [member], role.name, displayMode),
            _template_key: templateKey,
          };
        });
        continue;
      }

      // ── multi_person: chunk across maxPerSlide
      if (MULTI_MEMBER_TEMPLATES.has(templateKey)) {
        if (roleMembers.length === 0) continue;
        if (roleMembers.length > role.maxPerSlide) {
          const chunkSizes = distributeEvenly(roleMembers.length, role.maxPerSlide);
          let offset = 0;
          chunkSizes.forEach((size, index) => {
            const chunk = roleMembers.slice(offset, offset + size);
            offset += size;
            const slideKey = index === 0 ? mapping.slideId : `${mapping.slideId}__${index + 1}`;
            slides[slideKey] = {
              ...buildSlideData(templateKey, chunk, role.name, displayMode),
              _template_key: templateKey,
            };
          });
        } else {
          slides[mapping.slideId] = {
            ...buildSlideData(templateKey, roleMembers, role.name, displayMode),
            _template_key: templateKey,
          };
        }
        continue;
      }

      // ── Unknown template: pass all members to buildSlideData and let it
      // decide (legacy behavior for templates we haven't taught this core
      // about yet). Emits a single slide.
      slides[mapping.slideId] = {
        ...buildSlideData(templateKey, roleMembers, role.name, displayMode),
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
}) {
  const units = [];
  for (const m of roleMembers) {
    // Re-use the presenter_card shape (name/photo/company/category) so the
    // same data contract drives both the presenter slides and the sponsor
    // name cards. Tag with __unit so Python knows which layout to render.
    const nameCard = buildSlideData("presenter_card", [m], roleName, displayMode);
    units.push({ __unit: "name", ...nameCard });

    const videoUrl = m.profile?.productServiceVideo;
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

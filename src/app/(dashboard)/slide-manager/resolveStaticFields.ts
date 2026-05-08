/**
 * Per-templateKey form schema for the "edit content" sheet of custom STATIC
 * and custom DESIGNATION slides. R12 / Change E. Each templateKey maps to
 * a small, opinionated set of fields the admin can tweak inline without
 * round-tripping through the Python schema service. Custom slides with
 * unknown / null templateKey (e.g. an admin-added DESIGNATION row before any
 * role is linked) get a single editable display label so they're not stuck.
 *
 * R12 follow-up (2026-05-08): image / video / external_pptx slides expose
 * real file uploaders (DynamicField image/video/pptx renderers) instead of
 * raw text URL inputs. Field keys match the python-pptx builder's lookups:
 *   image_slide  → `image`     (build_image_slide)
 *   video        → `video_path` (build_video_slide)
 *   external_pptx → `pptx_path` (build_external_pptx_slide)
 */
export type StaticFieldType =
  | "text"
  | "textarea"
  | "toggle"
  | "image"
  | "video"
  | "pptx";

export interface StaticField {
  key: string;
  label: string;
  type: StaticFieldType;
}

export function resolveStaticFields(
  templateKey: string | null | undefined,
): StaticField[] {
  switch (templateKey) {
    case "image_slide":
      return [
        { key: "image", label: "Image", type: "image" },
        { key: "full_slide", label: "Full-bleed (fills entire slide)", type: "toggle" },
      ];
    case "video":
      return [
        { key: "video_path", label: "Video", type: "video" },
        { key: "full_bleed", label: "Full-bleed (fills entire slide)", type: "toggle" },
      ];
    case "external_pptx":
      return [{ key: "pptx_path", label: "PowerPoint file", type: "pptx" }];
    case "title_only":
      return [{ key: "title", label: "Title", type: "text" }];
    case "text_content":
      return [
        { key: "title", label: "Title", type: "text" },
        { key: "content", label: "Bullet points (one per line)", type: "textarea" },
      ];
    case "big_value":
      return [
        { key: "value", label: "Value", type: "text" },
        { key: "label", label: "Label", type: "text" },
      ];
    default:
      // Custom DESIGNATION rows or unknown templates — admin can at least
      // edit the display label so the row isn't unconfigurable.
      return [{ key: "label", label: "Display label", type: "text" }];
  }
}

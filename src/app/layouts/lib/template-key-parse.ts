import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import { defaultLayoutName } from "@/lib/ppt/layout-defaults";

/**
 * Pull a TemplateKey out of the default-layout name pattern
 * ("Default — multi_person", "Default - sponsor"). Returns null when the
 * name doesn't match — admin-renamed or admin-created layouts carry
 * their templateKey in `document.templateKey` instead.
 */
export function parseTemplateKeyFromName(name: string): TemplateKey | null {
  if (!name) return null;
  const m = name.match(/^Default\s*[—-]\s*([a-z_]+)\s*$/i);
  if (m) {
    const candidate = m[1].toLowerCase();
    if ((TEMPLATE_KEYS as readonly string[]).includes(candidate)) {
      return candidate as TemplateKey;
    }
  }
  const lower = name.toLowerCase();
  for (const k of TEMPLATE_KEYS) {
    if (lower === defaultLayoutName(k).toLowerCase()) return k;
  }
  for (const k of TEMPLATE_KEYS) {
    if (lower.includes(k)) return k;
  }
  if (lower.includes("success") || lower.includes("single person") || lower.includes("single_person")) return "single_person";
  if (lower.includes("gold") || lower.includes("silver") || lower.includes("multi person") || lower.includes("sponsor")) return "multi_person";
  if (lower.includes("presenter") || lower.includes("speaker")) return "presenter_card";
  if (lower.includes("welcome")) return "welcome";
  if (lower.includes("anthem") || lower.includes("video")) return "video";
  if (lower.includes("stat")) return "stats";
  return null;
}

/**
 * Strip the "Default — " prefix for display purposes (row labels, dialog
 * titles/copy) — admins never see the raw factory-seeded name.
 */
export function stripDefaultPrefix(name: string): string {
  return name.replace(/^Default\s*[—-]\s*/, "");
}

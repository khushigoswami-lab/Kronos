export function canRoleLinkToSlide({ slideType }) {
  if (slideType === "DESIGNATION") return { ok: true };
  return {
    ok: false,
    reason: `Only DESIGNATION slides may be linked to roles (got ${slideType ?? "unknown"})`,
  };
}

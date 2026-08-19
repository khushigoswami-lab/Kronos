export function orderSlideKeysBySequence(
  orderedDefinitionIds: readonly string[],
  defs: readonly { id: string; slideKey: string }[],
): string[] {
  const byId = new Map(defs.map((def) => [def.id, def.slideKey]));
  return orderedDefinitionIds
    .map((id) => byId.get(id))
    .filter((key): key is string => typeof key === "string" && key.length > 0);
}

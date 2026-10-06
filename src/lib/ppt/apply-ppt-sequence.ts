export function orderSlideKeysBySequence(
  orderedDefinitionIds: readonly string[],
  defs: readonly { id: string; slideKey: string }[],
): string[] {
  const byId = new Map(defs.map((def) => [def.id, def.slideKey]));
  return orderedDefinitionIds
    .map((id) => byId.get(id))
    .filter((key): key is string => typeof key === "string" && key.length > 0);
}

type DeckSlideDefinition = {
  id: string;
  slideKey: string;
  displayOrder: number;
  isEnabled: boolean;
  isArchived: boolean;
};

/**
 * Reconcile a saved deck snapshot with definitions created after it was saved.
 * Existing saved definitions retain their exact relative order; enabled new
 * definitions are placed according to their current Slide Manager order.
 */
export function resolveDeckSlideOrder(
  savedIds: readonly string[],
  defs: readonly DeckSlideDefinition[],
): string[] {
  const activeDefs = defs.filter((def) => !def.isArchived);
  const byId = new Map(activeDefs.map((def) => [def.id, def]));
  const result = savedIds
    .map((id) => byId.get(id))
    .filter((def): def is DeckSlideDefinition => def !== undefined)
    .map((def) => def.id);
  const resultIds = new Set(result);

  for (let index = 0; index < activeDefs.length; index += 1) {
    const definition = activeDefs[index];
    if (!definition.isEnabled || resultIds.has(definition.id)) continue;

    let insertAt = -1;
    for (let previous = index - 1; previous >= 0; previous -= 1) {
      const predecessor = activeDefs[previous];
      if (resultIds.has(predecessor.id)) {
        insertAt = result.lastIndexOf(predecessor.id) + 1;
        break;
      }
    }
    if (insertAt === -1) {
      for (let next = index + 1; next < activeDefs.length; next += 1) {
        const successor = activeDefs[next];
        const successorIndex = result.indexOf(successor.id);
        if (successorIndex !== -1) {
          insertAt = successorIndex;
          break;
        }
      }
    }
    result.splice(insertAt === -1 ? result.length : insertAt, 0, definition.id);
    resultIds.add(definition.id);
  }

  return result
    .map((id) => byId.get(id)?.slideKey)
    .filter((key): key is string => typeof key === "string" && key.length > 0);
}

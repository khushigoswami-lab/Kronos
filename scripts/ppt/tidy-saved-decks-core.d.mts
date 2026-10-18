export type TidyState = { chapter: { id: string; slug: string }; definitions: { id: string; chapterId: string; displayOrder: number; isArchived: boolean }[]; sequences: { id: string; chapterId: string; name: string; orderedSlideDefinitionIds: unknown }[] };
export type TidyDeck = { id: string; name: string; beforeOrder: string[]; afterOrder: string[]; changed: boolean; counts: { stored: number; live: number; dormant: number } };
export function buildTidyPlan(state: TidyState): { decks: TidyDeck[] };
export function tidySummary(plan: { decks: TidyDeck[] }): { total: number; changed: number; decks: Omit<TidyDeck, 'changed'>[] };
export function parseTidyArgs(argv: string[]): { mode: string; chapter: string; backup?: string; undo?: string };

export type TidyState = { chapter: { id: string; slug: string }; definitions: { id: string; chapterId: string; displayOrder: number; isArchived: boolean }[]; sequences: { id: string; chapterId: string; name: string; orderedSlideDefinitionIds: unknown }[] };
export type TidyDeck = { id: string; name: string; beforeOrder: string[]; afterOrder: string[]; changed: boolean; counts: { stored: number; live: number; dormant: number } };
export type TidyPlan = { decks: TidyDeck[]; planHash: string };
export function buildTidyPlan(state: TidyState, dbIdentity: string): TidyPlan;
export function tidySummary(plan: TidyPlan): { planHash: string; total: number; changed: number; decks: Omit<TidyDeck, 'changed'>[] };
export function parseTidyArgs(argv: string[], options?: { requirePlanHash?: boolean }): { mode: string; chapter: string; backup?: string; undo?: string; planHash?: string };

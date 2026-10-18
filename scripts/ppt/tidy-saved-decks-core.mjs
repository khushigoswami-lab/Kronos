/** Read-only planning: saved membership and dormant ids are immutable. */
export function buildTidyPlan(state) {
  const chapterId = state.chapter.id;
  if ([...state.definitions, ...state.sequences].some(row => row.chapterId !== chapterId)) throw Error('Cross-chapter scope');
  const active = state.definitions.filter(row => !row.isArchived);
  if (new Set(state.definitions.map(row => row.id)).size !== state.definitions.length
      || new Set(state.sequences.map(row => row.id)).size !== state.sequences.length
      || active.some(row => !Number.isInteger(row.displayOrder))
      || new Set(active.map(row => row.displayOrder)).size !== active.length) throw Error('Ambiguous Slide Manager identity/order tie');
  const ranks = new Map(active.map(row => [row.id, row.displayOrder]));
  const decks = state.sequences.map(row => {
    const beforeOrder = row.orderedSlideDefinitionIds;
    if (!Array.isArray(beforeOrder) || beforeOrder.some(id => typeof id !== 'string' || !id)
        || new Set(beforeOrder).size !== beforeOrder.length) throw Error('Invalid or duplicate saved-deck ids');
    const sorted = beforeOrder.filter(id => ranks.has(id)).sort((a, b) => ranks.get(a) - ranks.get(b));
    let index = 0;
    // Missing/archived ids retain their slots and stay in the stored membership.
    const afterOrder = beforeOrder.map(id => ranks.has(id) ? sorted[index++] : id);
    return { id: row.id, name: row.name, beforeOrder: [...beforeOrder], afterOrder,
      changed: beforeOrder.some((id, i) => id !== afterOrder[i]),
      counts: { stored: beforeOrder.length, live: sorted.length, dormant: beforeOrder.length - sorted.length } };
  });
  return { decks };
}

export function tidySummary(plan) {
  return { total: plan.decks.length, changed: plan.decks.filter(deck => deck.changed).length,
    decks: plan.decks.map(({ id, name, beforeOrder, afterOrder, counts }) => ({ id, name, beforeOrder, afterOrder, counts })) };
}

export function parseTidyArgs(argv) {
  const args = { mode: 'dry-run' }; let modes = 0;
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--apply' || key === '--dry-run') { args.mode = key.slice(2); modes++; continue; }
    if (!['--chapter', '--backup', '--undo', '--output'].includes(key)) throw Error('Unknown option; no force mode');
    const value = argv[++i]; if (!value || value.startsWith('--')) throw Error('Value required');
    if (key === '--undo') { args.mode = 'undo'; args.undo = value; modes++; }
    else args[key.slice(2)] = value;
  }
  if (!args.chapter || modes > 1) throw Error('Exact --chapter and one mode required');
  if (args.mode === 'apply' && !args.backup) throw Error('APPLY requires --backup');
  if (args.output || (args.mode !== 'apply' && args.backup)) throw Error('Read-only dry run writes nothing; output/backup unavailable in this mode');
  return args;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTidyPlan, parseTidyArgs, tidySummary } from '../../scripts/ppt/tidy-saved-decks-core.mjs';

const state = () => ({ chapter: { id: 'chapter', slug: 'fixture' }, definitions: [
  { id: 'a', chapterId: 'chapter', displayOrder: 1, isEnabled: false, isArchived: false, config: { stats: ['unchanged'] } },
  { id: 'b', chapterId: 'chapter', displayOrder: 2, isEnabled: true, isArchived: false },
  { id: 'off', chapterId: 'chapter', displayOrder: 3, isEnabled: true, isArchived: false },
  { id: 'archived', chapterId: 'chapter', displayOrder: 4, isArchived: true },
], sequences: [
  { id: 'drift', chapterId: 'chapter', name: 'Fixture Deck', orderedSlideDefinitionIds: ['b', 'removed', 'archived', 'a'], updatedAt: '2026-10-01T00:00:00Z' },
  { id: 'ordered', chapterId: 'chapter', name: 'Already Ordered', orderedSlideDefinitionIds: ['a', 'b'] },
  { id: 'empty', chapterId: 'chapter', name: 'Empty', orderedSlideDefinitionIds: [] },
] });

test('lists every deck, reorders only stored live ids and preserves disabled, removed and archived ids', () => {
  const snapshot = state(); const before = JSON.stringify(snapshot);
  const plan = buildTidyPlan(snapshot);
  assert.equal(plan.decks.length, 3);
  assert.deepEqual(plan.decks[0].afterOrder, ['a', 'removed', 'archived', 'b']);
  for (const deck of plan.decks) assert.deepEqual([...deck.afterOrder].sort(), [...deck.beforeOrder].sort());
  assert.equal(plan.decks[0].changed, true);
  assert.equal(plan.decks[1].changed, false);
  assert.equal(plan.decks[2].changed, false);
  assert.equal(plan.decks[0].afterOrder.includes('off'), false);
  assert.equal(JSON.stringify(snapshot), before);
});

test('ties, malformed ids, duplicates and foreign rows refuse instead of guessing', () => {
  const tied = state(); tied.definitions[1].displayOrder = 1;
  assert.throws(() => buildTidyPlan(tied), /ambiguous|tie/i);
  for (const ids of [['a', 'a'], ['a', 1], { a: true }]) {
    const invalid = state(); invalid.sequences[0].orderedSlideDefinitionIds = ids;
    assert.throws(() => buildTidyPlan(invalid), /invalid|duplicate/i);
  }
  const foreign = state(); foreign.sequences[0].chapterId = 'foreign';
  assert.throws(() => buildTidyPlan(foreign), /chapter|scope/i);
});

test('summary exposes only deck id, name, before/after order and counts', () => {
  const summary = tidySummary(buildTidyPlan(state()));
  assert.deepEqual(Object.keys(summary).sort(), ['changed', 'decks', 'total']);
  assert.equal(summary.total, 3); assert.equal(summary.changed, 1);
  assert.doesNotMatch(JSON.stringify(summary), /unchanged|updatedAt|config|chapterId/);
  assert.deepEqual(Object.keys(summary.decks[0]).sort(), ['afterOrder', 'beforeOrder', 'counts', 'id', 'name']);
});

test('read-only default; apply and undo require durable artifact paths, no force or conflicting flags', () => {
  assert.equal(parseTidyArgs(['--chapter', 'fixture']).mode, 'dry-run');
  assert.equal(parseTidyArgs(['--chapter', 'fixture', '--dry-run']).mode, 'dry-run');
  assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--apply']), /report|backup/);
  assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--dry-run', '--output', 'write.json']), /read.only|writes|output/i);
  assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--force']), /unknown/i);
  assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--prepare', 'report.json']), /unknown/i);
  assert.equal(parseTidyArgs(['--chapter', 'fixture', '--apply', '--backup', 'backup.json']).mode, 'apply');
  assert.equal(parseTidyArgs(['--chapter', 'fixture', '--undo', 'backup.json']).mode, 'undo');
});

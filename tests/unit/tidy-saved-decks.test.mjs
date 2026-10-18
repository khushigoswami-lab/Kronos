import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTidyPlan, parseTidyArgs, tidySummary } from '../../scripts/ppt/tidy-saved-decks-core.mjs';

const identity = 'a'.repeat(64);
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
  const plan = buildTidyPlan(snapshot, identity);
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
  assert.throws(() => buildTidyPlan(tied, identity), /ambiguous|tie/i);
  for (const ids of [['a', 'a'], ['a', 1], { a: true }]) {
    const invalid = state(); invalid.sequences[0].orderedSlideDefinitionIds = ids;
    assert.throws(() => buildTidyPlan(invalid, identity), /invalid|duplicate/i);
  }
  const foreign = state(); foreign.sequences[0].chapterId = 'foreign';
  assert.throws(() => buildTidyPlan(foreign, identity), /chapter|scope/i);
});

test('summary adds a plan hash to deck id, name, before/after order and counts', () => {
  const summary = tidySummary(buildTidyPlan(state(), identity));
  assert.deepEqual(Object.keys(summary).sort(), ['changed', 'decks', 'planHash', 'total']);
  assert.match(summary.planHash, /^[a-f0-9]{64}$/);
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
  assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--apply', '--backup', 'backup.json']), /plan.hash/i);
  const hash = 'a'.repeat(64);
  assert.equal(parseTidyArgs(['--chapter', 'fixture', '--apply', '--backup', 'backup.json', '--plan-hash', hash]).planHash, hash);
  assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--apply', '--backup', 'backup.json', '--plan-hash', hash, '--plan-hash', hash]), /duplicate.*plan.hash/i);
  for (const value of ['bad', 'a'.repeat(63), 'g'.repeat(64)]) assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--apply', '--backup', 'backup.json', '--plan-hash', value]), /plan.hash/i);
  assert.throws(() => parseTidyArgs(['--chapter', 'fixture', '--plan-hash', hash]), /plan.hash|apply/i);
  assert.equal(parseTidyArgs(['--chapter', 'fixture', '--undo', 'backup.json']).mode, 'undo');
});

test('reviewed plan hash is stable across JSON and changes with Slide Manager order, stored order or an added deck', () => {
  const snapshot = state(); const hash = buildTidyPlan(snapshot, identity).planHash;
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(buildTidyPlan(JSON.parse(JSON.stringify(snapshot)), identity).planHash, hash);
  for (const change of [
    s => { s.definitions[0].displayOrder = 99; },
    s => { s.sequences[0].orderedSlideDefinitionIds.reverse(); },
    s => { s.sequences.push({ id: 'new', chapterId: 'chapter', name: 'New Deck', orderedSlideDefinitionIds: [] }); },
    s => { s.chapter.id = 'other'; s.definitions.forEach(r => { r.chapterId = 'other'; }); s.sequences.forEach(r => { r.chapterId = 'other'; }); },
  ]) {
    const changed = structuredClone(snapshot); change(changed);
    assert.notEqual(buildTidyPlan(changed, identity).planHash, hash);
  }
});

test('identical cloned chapter and deck ids cannot reuse a plan hash on another database', () => {
  const snapshot = state();
  assert.notEqual(buildTidyPlan(snapshot, 'a'.repeat(64)).planHash, buildTidyPlan(snapshot, 'b'.repeat(64)).planHash);
});

test('a plan cannot be built without a valid database attestation hash', () => {
  for (const identity of [undefined, '', 'invalid']) assert.throws(() => buildTidyPlan(state(), identity), /database identity/i);
});

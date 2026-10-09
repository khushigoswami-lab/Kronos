import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConversionPlan, canonicalHash, parseConversionArgs } from '../../scripts/ppt/clone-conversion-core.mjs';

const catalog = [
  { id: 'slide_04_president_announcement_1', template: 'single_person', recurring_group: 'president', section: 'Opening', label: 'President Announcement', fields: [{ key: 'title', type: 'text', default: 'President Announcement' }, { key: 'name', type: 'text' }] },
  { id: 'slide_10_president_announcement_2', template: 'single_person', recurring_group: 'president', section: 'Close', label: 'President Announcement', fields: [{ key: 'title', type: 'text', default: 'President Announcement' }, { key: 'name', type: 'text' }] },
];
const row = (id, slideKey, displayOrder, config = {}) => ({ id, chapterId: 'chapter', slideKey, displayOrder, config, label: 'President Announcement', section: displayOrder === 1 ? 'Opening' : 'Close', templateKey: 'single_person', slideType: 'DESIGNATION', isEnabled: true, isArchived: false, copyOfSlideId: null, masterLayoutId: null, appliedLayoutSnapshot: null });
const state = () => ({ chapter: { id: 'chapter', slug: 'fixture' }, definitions: [row('root', catalog[0].id, 1), row('copy', catalog[1].id, 2)], mappings: [], roles: [], designations: [], layouts: [], sequences: [], members: [] });

test('identical built-in repeats convert; report contains catalog, rows, mapping and documented rendering fallback', () => {
  const plan = buildConversionPlan(state(), catalog);
  assert.equal(plan.candidates[0].status, 'identical');
  assert.equal(plan.candidates[0].rootId, 'root');
  assert.equal(plan.candidates[0].copyId, 'copy');
  assert.ok(plan.candidates[0].expectedDifferences.some(d => d.field === 'catalog.section'));
  assert.match(plan.payloadMethod, /config.*mapping.*designation/i);
  assert.deepEqual(plan.candidates[0].differences, []);
  assert.equal(plan.groups.length, 5);
});

test('differing config, mappings, layouts, disabled state or catalog shape remains unchanged', () => {
  for (const patch of [{ config: { title: 'Different' } }, { templateKey: 'multi_person' }, { isEnabled: false }, { masterLayoutId: 'other' }]) {
    const snapshot = state(); Object.assign(snapshot.definitions[1], patch);
    const before = canonicalHash(snapshot);
    assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'differs');
    assert.equal(canonicalHash(snapshot), before);
  }
  const snapshot = state(); snapshot.mappings.push({ chapterId: 'chapter', slideId: catalog[1].id, roleDefinitionId: 'different', templateKey: 'single_person', displayMode: 'BLANK' });
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'ambiguous');
  const changed = structuredClone(catalog); changed[1].fields.push({ key: 'extra', type: 'text' });
  assert.equal(buildConversionPlan(state(), changed).candidates[0].status, 'differs');
});

test('empty vs nonempty config is accepted only if effective rendering is proven equal', () => {
  const snapshot = state(); snapshot.definitions[0].config = { title: 'Custom Title' };
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'differs');
  snapshot.definitions[0].config = { title: 'President Announcement' };
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'identical');
});

test('first in saved deck order is original; ties and foreign identities never silently choose', () => {
  const snapshot = state(); snapshot.sequences = [{ chapterId: 'chapter', isDefault: true, orderedSlideDefinitionIds: ['copy', 'root'] }];
  const plan = buildConversionPlan(snapshot, catalog);
  assert.equal(plan.candidates[0].rootId, 'copy');
  snapshot.definitions[1].chapterId = 'foreign';
  assert.throws(() => buildConversionPlan(snapshot, catalog), /scope|chapter/i);
  const tied = state(); tied.definitions[1].displayOrder = 1;
  assert.equal(buildConversionPlan(tied, catalog).candidates[0].status, 'ambiguous');
});

test('already linked copies produce a repeat no-op and Leadership stays report-only', () => {
  const snapshot = state(); snapshot.definitions[1].copyOfSlideId = 'root';
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'already-linked');
  assert.equal(buildConversionPlan(snapshot, catalog).groups.find(g => g.name === 'leadership').reportOnly, true);
});

test('an exact legacy clone of a custom original converts using current route definition defaults', () => {
  const snapshot = state();
  snapshot.definitions = [
    { ...snapshot.definitions[0], slideKey: 'slide_custom_announcement', isCustom: true, templateKey: 'title_only', label: 'Exact Fixture', config: { title: 'Exact Fixture' } },
    { ...snapshot.definitions[1], slideKey: 'slide_custom_announcement__clone_17', isCustom: true, templateKey: 'title_only', label: 'Exact Fixture (Copy)', config: { title: 'Exact Fixture' } },
  ];
  assert.equal(buildConversionPlan(snapshot, []).candidates[0].status, 'identical');
});

test('nested exact legacy clone provenance resolves to the available root and archived roots stay unchanged', () => {
  const snapshot = state();
  snapshot.definitions = [
    { ...snapshot.definitions[0], slideKey: 'custom', isCustom: true, templateKey: 'title_only', label: 'Exact', config: { title: 'Exact' } },
    { ...snapshot.definitions[1], slideKey: 'custom__clone_17', isCustom: true, templateKey: 'title_only', label: 'Exact (Copy)', config: { title: 'Exact' } },
    { ...snapshot.definitions[1], id: 'nested', slideKey: 'custom__clone_17__clone_18', isCustom: true, templateKey: 'title_only', label: 'Exact (Copy)', config: { title: 'Exact' }, displayOrder: 3 },
  ];
  const plan = buildConversionPlan(snapshot, []);
  assert.deepEqual(plan.candidates.map(row => [row.status, row.rootId]), [['identical', 'root'], ['identical', 'root']]);
  snapshot.sequences = [{ chapterId: 'chapter', isDefault: true, orderedSlideDefinitionIds: ['copy', 'root', 'nested'] }];
  assert.deepEqual(buildConversionPlan(snapshot, []).candidates.map(row => [row.copyId, row.rootId]), [['root', 'copy'], ['nested', 'copy']]);
  assert.deepEqual(buildConversionPlan(snapshot, [], { original: { 'legacy-clones': 'custom' } }).candidates.map(row => row.rootId), ['root', 'root']);
  snapshot.sequences = [];
  snapshot.definitions[0].isArchived = true;
  assert.ok(buildConversionPlan(snapshot, []).candidates.every(row => row.status === 'ambiguous'));
});

test('include-groups constrains legacy clone conversion as well as recurring built-in groups', () => {
  const snapshot = state();
  snapshot.definitions = [
    { ...snapshot.definitions[0], slideKey: 'custom', isCustom: true, templateKey: 'title_only', label: 'Exact', config: { title: 'Exact' } },
    { ...snapshot.definitions[1], slideKey: 'custom__clone_17', isCustom: true, templateKey: 'title_only', label: 'Exact (Copy)', config: { title: 'Exact' } },
  ];
  assert.equal(buildConversionPlan(snapshot, [], { includeGroups: ['president'] }).candidates[0].status, 'report-only');
  assert.equal(parseConversionArgs(['--chapter', 'fixture', '--report', '--include-groups', 'legacy-clones']).includeGroups[0], 'legacy-clones');
});

test('no force flag; arguments are exact and apply requires an existing report', () => {
  assert.throws(() => parseConversionArgs(['--chapter', 'fixture', '--apply', '--force']), /force|unknown/i);
  assert.throws(() => parseConversionArgs(['--chapter', 'fixture', '--apply']), /report/i);
  assert.deepEqual(parseConversionArgs(['--chapter', 'fixture', '--report']).mode, 'report');
  assert.throws(() => parseConversionArgs(['--chapter', 'fixture', '--include-groups', 'fuzzy', '--report']), /group/i);
});

test('apply rejects explicit report-generation flags even if they match the pinned defaults', () => {
  for (const flags of [['--include-groups', 'welcome-visitors'], ['--original', 'president=slide_04_president_announcement_1'], ['--output', 'ignored.json']]) {
    for (const args of [flags.concat(['--apply']), ['--apply', ...flags]]) {
      assert.throws(() => parseConversionArgs(['--chapter', 'fixture', '--report-file', 'report.json', ...args]), /report-generation.*apply|apply.*report-generation/i);
    }
  }
  assert.equal(parseConversionArgs(['--chapter', 'fixture', '--apply', '--report-file', 'report.json']).mode, 'apply');
  assert.equal(parseConversionArgs(['--chapter', 'fixture', '--report', '--original', 'president=slide_04_president_announcement_1']).original.president, 'slide_04_president_announcement_1');
});

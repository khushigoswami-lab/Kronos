import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { buildConversionPlan, canonicalHash, parseConversionArgs, COPY_GROUPS, conversionMarkdown } from '../../scripts/ppt/clone-conversion-core.mjs';

const catalog = [
  { id: 'slide_04_president_announcement_1', template: 'single_person', recurring_group: 'president', section: 'Opening', label: 'President Announcement', fields: [{ key: 'title', type: 'text', default: 'President Announcement' }, { key: 'name', type: 'text' }] },
  { id: 'slide_10_president_announcement_2', template: 'single_person', recurring_group: 'president', section: 'Close', label: 'President Announcement', fields: [{ key: 'title', type: 'text', default: 'President Announcement' }, { key: 'name', type: 'text' }] },
];
const row = (id, slideKey, displayOrder, config = {}) => ({ id, chapterId: 'chapter', slideKey, displayOrder, config, label: 'President Announcement', section: displayOrder === 1 ? 'Opening' : 'Close', templateKey: 'single_person', slideType: 'DESIGNATION', isEnabled: true, isArchived: false, copyOfSlideId: null, masterLayoutId: null, appliedLayoutSnapshot: null });
const state = () => ({ chapter: { id: 'chapter', slug: 'fixture' }, definitions: [row('root', catalog[0].id, 1), row('copy', catalog[1].id, 2)], mappings: [], roles: [], designations: [], layouts: [], sequences: [], members: [] });

test('D1 selected preset cannot inherit the active snapshot when only the original has an explicit layout', () => {
  const snapshot = state();
  const documentD = { version: 1, layout: 'D' };
  snapshot.chapter.pptLayoutOption = 'EXECUTIVE_VIEW';
  snapshot.chapter.activeLayoutSnapshot = documentD;
  snapshot.definitions[0].appliedLayoutSnapshot = documentD;
  const candidate = buildConversionPlan(snapshot, catalog).candidates[0];
  assert.equal(candidate.eligible, false);
  assert.ok(['different', 'ambiguous'].includes(candidate.status));
  assert.ok(candidate.differences.some(d => d.field.startsWith('layout.')));
});

test('D1 theme layout overrides cannot silently equate an explicit layout with chapter inheritance', () => {
  const snapshot = state();
  const documentD = { version: 1, layout: 'D' };
  snapshot.chapter.activeLayoutSnapshot = documentD;
  snapshot.definitions[0].masterLayoutId = 'source';
  snapshot.definitions[0].appliedLayoutSnapshot = documentD;
  snapshot.layouts = [{ chapterId: 'chapter', id: 'source', document: documentD }, { chapterId: 'chapter', id: 'target', document: { version: 1, layout: 'P' } }];
  snapshot.theme = { settings: { chromeMode: 'BASE_LAYOUT', layoutOverrides: { source: 'target' } } };
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].eligible, false);
  snapshot.theme.settings.chromeMode = 'LEGACY';
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].eligible, true);
});

test('D1 PPT_STANDARD ignores active snapshots but identical explicit overrides remain comparable', () => {
  const snapshot = state();
  const documentD = { version: 1, layout: 'D' };
  snapshot.chapter.pptLayoutOption = 'PPT_STANDARD';
  snapshot.chapter.activeLayoutSnapshot = documentD;
  snapshot.definitions[0].appliedLayoutSnapshot = documentD;
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].eligible, false);
  snapshot.definitions[1].appliedLayoutSnapshot = documentD;
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].eligible, true);
  snapshot.chapter.pptLayoutOption = 'EXECUTIVE_VIEW';
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].eligible, true);
});

test('D1 missing or archived linked masters are ambiguous rather than proof of equal layouts', () => {
  const snapshot = state();
  snapshot.definitions.forEach(def => { def.masterLayoutId = 'missing'; });
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'ambiguous');
  snapshot.layouts = [{ id: 'missing', chapterId: 'chapter', isArchived: true, document: { version: 1, layout: 'D' } }];
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'ambiguous');
});

test('D4 undefined object properties and array elements hash as their JSON wire representation', () => {
  const value = { omitted: undefined, retained: null, nested: { omitted: undefined }, items: [undefined, null] };
  assert.equal(canonicalHash(value), canonicalHash({ retained: null, nested: {}, items: [null, null] }));
  assert.notEqual(canonicalHash({ retained: null }), canonicalHash({}));
});

// The Node CI image has no Python; the real-catalog check runs wherever Python exists and is mandatory when PPT_COPY_PYTHON is set.
const copyPython = process.env.PPT_COPY_PYTHON || 'python';
const pythonMissing = !process.env.PPT_COPY_PYTHON && (() => {
  try { execFileSync(copyPython, ['--version'], { stdio: 'ignore' }); return false; } catch (error) { return error.code === 'ENOENT'; }
})();

test('D4 real Silver catalog entries keep plan integrity through JSON round trip', { skip: pythonMissing && 'python is not installed in this environment' }, () => {
  const realCatalog = JSON.parse(execFileSync(copyPython, ['-B', '-c', 'import json; from meeting_config import MEETING_SLIDES; print(json.dumps(MEETING_SLIDES))'], { cwd: new URL('../../ppt-service/', import.meta.url), encoding: 'utf8' }));
  const keys = ['slide_07_silver_sponsors', 'slide_49_silver_sponsor_announce', 'slide_49b_silver_sponsor_video'];
  const silver = keys.map(key => realCatalog.find(def => def.id === key));
  assert.ok(silver.every(Boolean));
  assert.equal(Object.hasOwn(silver[2], 'template'), false);
  const snapshot = state();
  snapshot.definitions = silver.map((def, i) => ({ ...row(`silver-${i}`, def.id, i + 1), templateKey: 'multi_person', label: def.label, section: def.section }));
  const plan = buildConversionPlan(snapshot, realCatalog);
  assert.deepEqual(plan.candidates.map(c => [c.copyKey, c.status, c.eligible]), [[keys[1], 'identical', true], [keys[2], 'different', false]]);
  const report = { state: snapshot, catalog: realCatalog, plan };
  assert.equal(canonicalHash(JSON.parse(JSON.stringify(report))), canonicalHash(report));
  assert.equal(canonicalHash(JSON.parse(JSON.stringify(plan))), canonicalHash(plan));
});

test('identical built-in repeats convert; report contains catalog, rows, mapping and documented rendering fallback', () => {
  const plan = buildConversionPlan(state(), catalog);
  assert.equal(plan.candidates[0].status, 'identical');
  assert.equal(plan.candidates[0].rootId, 'root');
  assert.equal(plan.candidates[0].copyId, 'copy');
  assert.ok(plan.candidates[0].expectedDifferences.some(d => d.field === 'catalog.section'));
  assert.match(plan.payloadMethod, /config.*mapping.*designation/i);
  assert.deepEqual(plan.candidates[0].differences, []);
  assert.equal(plan.groups.length, 7);
});

test('differing config, mappings, layouts, disabled state or catalog shape remains unchanged', () => {
  for (const patch of [{ config: { title: 'Different' } }, { templateKey: 'multi_person' }, { isEnabled: false }, { masterLayoutId: 'other' }]) {
    const snapshot = state(); Object.assign(snapshot.definitions[1], patch);
    const before = canonicalHash(snapshot);
    // A missing master now lacks effective-layout proof and must be ambiguous.
    assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, patch.masterLayoutId ? 'ambiguous' : 'different');
    assert.equal(canonicalHash(snapshot), before);
  }
  const snapshot = state(); snapshot.mappings.push({ chapterId: 'chapter', slideId: catalog[1].id, roleDefinitionId: 'different', templateKey: 'single_person', displayMode: 'BLANK' });
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'ambiguous');
  const changed = structuredClone(catalog); changed[1].fields.push({ key: 'extra', type: 'text' });
  assert.equal(buildConversionPlan(state(), changed).candidates[0].status, 'different');
});

test('empty vs nonempty config is accepted only if effective rendering is proven equal', () => {
  const snapshot = state(); snapshot.definitions[0].config = { title: 'Custom Title' };
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].status, 'different');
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
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].eligible, false);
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
  assert.equal(buildConversionPlan(snapshot, [], { includeGroups: ['president'] }).candidates[0].eligible, false);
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

test('all six owner groups enumerate built-ins and nested provenance, including Silver and VP', () => {
  const expectedGroups = {
    president: ['slide_04_president_announcement_1', 'slide_10_president_announcement_2', 'slide_16_president_announcement_3',
      'slide_24_president_announcement_4', 'slide_27_president_announcement_5', 'slide_36_president_announcement_6',
      'slide_38_president_announcement_7', 'slide_41_president_announcement_8', 'slide_48_president_announcement_9',
      'slide_64_president_announcement_10', 'slide_68_president_announcement_11', 'slide_75_president_announcement_12', 'slide_91_president_announcement_13'],
    'welcome-visitors': ['slide_51_welcome_visitors', 'slide_69_welcome_visitors_2'],
    'gold-sponsor': ['slide_06_gold_sponsor', 'slide_39_gold_sponsor_2'],
    'silver-sponsors': ['slide_07_silver_sponsors', 'slide_49_silver_sponsor_announce', 'slide_49b_silver_sponsor_video'],
    'title-sponsor': ['slide_05_title_sponsor', 'slide_25_title_sponsor_2'],
    'vp-report': ['slide_52_vp_report_title', 'slide_82_vp_report_2'],
  };
  for (const [name, keys] of Object.entries(expectedGroups)) {
    const group = COPY_GROUPS.find(g => g.name === name);
    assert.ok(group, `missing explicit ${name}`);
    assert.deepEqual(group.keys, keys, `wrong built-in membership for ${name}`);
    const defs = keys.map(id => ({ id, template: 'title_only', fields: [{ key: 'title', default: 'Same' }] }));
    const snapshot = state();
    snapshot.definitions = keys.map((key, i) => ({ ...row(`id-${i}`, key, i + 1, { title: 'Same' }), templateKey: 'title_only' }));
    const cloneKey = keys[0] + '__clone_3__clone_4';
    snapshot.definitions.push({ ...snapshot.definitions[0], id: 'clone', slideKey: cloneKey, isCustom: true, displayOrder: 99 });
    const plan = buildConversionPlan(snapshot, defs);
    assert.equal(plan.groups.find(g => g.name === name).count, snapshot.definitions.length);
    assert.equal(plan.candidates.length, snapshot.definitions.length - 1);
    assert.deepEqual(plan.candidates.map(c => c.copyKey).sort(), [...keys.slice(1), cloneKey].sort());
    assert.ok(plan.candidates.every(c => c.group === name && ['identical', 'different', 'ambiguous'].includes(c.status)));
  }
});

test('visitor effective-layout differences are listed and cannot convert', () => {
  const snapshot = state();
  const keys = ['slide_51_welcome_visitors', 'slide_69_welcome_visitors_2'];
  snapshot.definitions.forEach((r, i) => { r.slideKey = keys[i]; r.templateKey = 'visitor_welcome'; });
  snapshot.definitions[1].appliedLayoutSnapshot = { version: 1, layout: 'different' };
  const plan = buildConversionPlan(snapshot, keys.map(id => ({ id, template: 'visitor_welcome', fields: [] })));
  assert.equal(plan.candidates[0].status, 'different');
  assert.equal(plan.candidates[0].eligible, false);
  assert.ok(plan.candidates[0].differences.some(d => d.field === 'layout.effective'));
});

test('stats rows and stats-containing configs are byte-identical and never eligible, even in a legacy family', () => {
  const snapshot = state();
  snapshot.definitions.forEach(r => { r.config = { stats: [{ value: 'Pinned', label: 'Exact' }], hasOverride: true }; });
  const before = JSON.stringify(snapshot);
  assert.ok(buildConversionPlan(snapshot, catalog).candidates.every(c => c.eligible === false));
  snapshot.definitions.forEach((r, i) => { r.slideKey = 'slide_28_global_stats' + (i ? '__clone_1' : ''); r.isCustom = true; });
  const protectedBefore = JSON.stringify(snapshot);
  assert.ok(buildConversionPlan(snapshot, []).candidates.every(c => c.eligible === false));
  assert.equal(JSON.stringify(snapshot), protectedBefore);
  assert.match(before, /Pinned/);
});

test('safe report lists identities, classification and counts without difference values or member payloads', () => {
  const snapshot = state(); snapshot.definitions[1].config = { name: 'PRIVATE_MEMBER_SENTINEL' };
  const report = { state: snapshot, stateHash: canonicalHash(snapshot), catalogHash: canonicalHash(catalog), plan: buildConversionPlan(snapshot, catalog) };
  const markdown = conversionMarkdown(report);
  assert.doesNotMatch(markdown, /PRIVATE_MEMBER_SENTINEL/);
  assert.match(markdown, /different/);
});

test('UNDO spelling aliases rollback and still requires one mode', () => {
  assert.equal(parseConversionArgs(['--chapter', 'fixture', '--undo', 'backup.json']).mode, 'rollback');
  assert.throws(() => parseConversionArgs(['--chapter', 'fixture', '--apply', '--undo', 'backup.json']), /mode/i);
});

test('archived owner and legacy followers remain listed as ambiguous', () => {
  const snapshot = state(); snapshot.definitions[1].isArchived = true;
  const plan = buildConversionPlan(snapshot, catalog);
  assert.equal(plan.candidates.length, 1);
  assert.equal(plan.candidates[0].status, 'ambiguous');
  snapshot.definitions.forEach((r, i) => { r.slideKey = 'custom' + (i ? '__clone_1' : ''); r.isCustom = true; });
  const legacy = buildConversionPlan(snapshot, []);
  assert.equal(legacy.candidates.length, 1);
  assert.equal(legacy.candidates[0].status, 'ambiguous');
});

test('nested stats groups exclude the entire config writer', () => {
  const snapshot = state();
  snapshot.definitions.forEach(r => { r.config = { groups: [{ stats: [{ label: 'Exact', value: '42' }] }] }; });
  const before = JSON.stringify(snapshot.definitions.map(r => r.config));
  assert.equal(buildConversionPlan(snapshot, catalog).candidates[0].eligible, false);
  assert.equal(JSON.stringify(snapshot.definitions.map(r => r.config)), before);
});

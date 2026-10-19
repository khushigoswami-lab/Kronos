import { createHash } from 'node:crypto';
import { NON_COPYABLE_SLIDE_KEYS, buildCopyIndex } from '../../src/lib/ppt/copy-follows-original.mjs';

export const COPY_GROUPS = [
  { name: 'president', label: 'President', expectedCount: '13', keys: [
    'slide_04_president_announcement_1', 'slide_10_president_announcement_2', 'slide_16_president_announcement_3',
    'slide_24_president_announcement_4', 'slide_27_president_announcement_5', 'slide_36_president_announcement_6',
    'slide_38_president_announcement_7', 'slide_41_president_announcement_8', 'slide_48_president_announcement_9',
    'slide_64_president_announcement_10', 'slide_68_president_announcement_11', 'slide_75_president_announcement_12', 'slide_91_president_announcement_13',
  ] },
  { name: 'gold-sponsor', label: 'Gold Sponsor', expectedCount: '2', keys: ['slide_06_gold_sponsor', 'slide_39_gold_sponsor_2'] },
  { name: 'silver-sponsors', label: 'Silver Sponsors', expectedCount: '2+', keys: ['slide_07_silver_sponsors', 'slide_49_silver_sponsor_announce', 'slide_49b_silver_sponsor_video'] },
  { name: 'vp-report', label: 'VP Report', expectedCount: '2', keys: ['slide_52_vp_report_title', 'slide_82_vp_report_2'] },
  { name: 'title-sponsor', label: 'Title Sponsor', expectedCount: '2', keys: ['slide_05_title_sponsor', 'slide_25_title_sponsor_2'] },
  { name: 'welcome-visitors', label: 'Welcome Visitors', expectedCount: '2–3', keys: ['slide_51_welcome_visitors', 'slide_69_welcome_visitors_2'] },
  { name: 'leadership', label: 'Leadership Team', expectedCount: '2', reportOnly: true, keys: ['slide_11_leadership_team', 'slide_13_leadership_team_2'] },
];
const DEFAULT_INCLUDE_GROUPS = [...COPY_GROUPS.filter(group => !group.reportOnly).map(group => group.name), 'legacy-clones'];

export function canonicalJson(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  // Match JSON's wire contract: undefined object properties disappear, while
  // undefined array elements remain null. Reports must hash identically on reload.
  if (value && typeof value === 'object') return `{${Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
export const canonicalHash = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
const equal = (a, b) => canonicalJson(a) === canonicalJson(b);
/** Whole-config writes on any stats-bearing row are excluded from this protocol. */
export function hasProtectedStats(row) {
  const containsStats = value => value && typeof value === 'object'
    && Object.entries(value).some(([key, nested]) => /stats|override/i.test(key) || containsStats(nested));
  return /^slide_(28_global|29_india)_stats(?:(?:__\d+)|(?:__clone_\d+))*$/.test(row.slideKey)
    || /stats/i.test(row.templateKey ?? '')
    || Boolean(containsStats(row.config));
}
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseConversionArgs(argv) {
  const args = { mode: 'report', includeGroups: [...DEFAULT_INCLUDE_GROUPS], original: {} };
  let modeCount = 0;
  const reportGenerationFlags = [];
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (['--include-groups', '--original', '--output'].includes(key)) reportGenerationFlags.push(key);
    if (['--report', '--dry-run', '--apply'].includes(key)) { args.mode = key.slice(2); modeCount++; continue; }
    if (!['--chapter', '--rollback', '--undo', '--include-groups', '--report-file', '--output', '--backup', '--original'].includes(key)) throw Error(`Unknown option ${key}; --force is unavailable.`);
    const value = argv[++i]; if (!value || value.startsWith('--')) throw Error(`Value required for ${key}`);
    if (key === '--chapter') args.chapter = value;
    if (key === '--rollback' || key === '--undo') { args.mode = 'rollback'; args.rollback = value; modeCount++; }
    if (key === '--include-groups') args.includeGroups = value.split(',');
    if (key === '--report-file') args.reportFile = value;
    if (key === '--output') args.output = value;
    if (key === '--backup') args.backup = value;
    if (key === '--original') { const [group, id, extra] = value.split('='); if (!group || !id || extra) throw Error('--original requires group=exact-slide-key'); args.original[group] = id; }
  }
  if (!args.chapter || modeCount > 1) throw Error('One mode and an exact --chapter slug are required.');
  if (args.mode === 'apply' && reportGenerationFlags.length) throw Error(`Report-generation flags ${reportGenerationFlags.join(', ')} cannot be used during apply. Generate a new report and apply its pinned --report-file.`);
  if (args.includeGroups.some(group => group !== 'legacy-clones' && !COPY_GROUPS.some(g => g.name === group)) || Object.keys(args.original).some(group => group !== 'legacy-clones' && !COPY_GROUPS.some(g => g.name === group))) throw Error('Unknown group; exact group names are required.');
  if (args.includeGroups.includes('leadership')) throw Error('Leadership is report-only.');
  if (args.mode === 'apply' && !args.reportFile) throw Error('--apply requires --report-file from the read-only report.');
  return args;
}

function semanticDefinition(definition) {
  if (!definition) return null;
  return { template: definition.template, recurring_group: definition.recurring_group ?? null,
    fields: (definition.fields ?? []).map(field => { const copy = { ...field }; if (copy.key === 'title') delete copy.default; return copy; }) };
}

function definitionForRow(row, catalogById) {
  const builtin = catalogById.get(row.slideKey);
  if (builtin) return builtin;
  if (!row.isCustom) return null;
  // Exact custom_slide_defs contract in auto-generate. Do not pretend a legacy
  // clone of a built-in has the built-in's list/card field shape.
  const titleDefault = row.templateKey === 'external_pptx' ? row.label
    : /\s*\(Copy\)\s*$/.test(row.label ?? '') ? row.label.replace(/\s*\(Copy\)\s*$/, '') : '';
  return { id: row.slideKey, label: row.label, section: row.section, template: row.templateKey || 'title_only',
    fields: [{ key: 'title', type: 'text', default: titleDefault }, { key: 'image', type: 'photo' },
      { key: 'video_path', type: 'video' }, { key: 'pptx_path', type: 'pptx' },
      { key: 'full_slide', type: 'hidden', default: '' }, { key: 'full_bleed', type: 'hidden', default: '' },
      { key: 'value', type: 'text', default: '' }, { key: 'label', type: 'text', default: '' }] };
}

function fallbackPayload(row, definition, state) {
  // Deliberately documented fallback, never a claim that the live request was rendered.
  // It pins all current role/designation/member/media inputs in the report state.
  const config = structuredClone(row.config ?? {});
  if (!config || typeof config !== 'object' || Array.isArray(config)) return { invalidConfig: config };
  for (const field of definition?.fields ?? []) {
    if (!config[field.key] && field.default) config[field.key] = field.default;
    if (!config[field.key] && field.defaults) config[field.key] = structuredClone(field.defaults);
  }
  const mappings = state.mappings.filter(mapping => mapping.slideId === row.slideKey).map(mapping => {
    const role = state.roles.find(role => role.id === mapping.roleDefinitionId);
    const designations = state.designations.filter(d => d.roleDefinitionId === mapping.roleDefinitionId);
    return { roleDefinitionId: mapping.roleDefinitionId, templateKey: mapping.templateKey ?? definition?.template ?? null,
      displayMode: role?.displayMode ?? mapping.displayMode, role,
      designations: designations.map(d => ({ ...d, member: state.members.find(member => member.id === d.memberId) ?? null })) };
  });
  return { config, mappings };
}

function effectiveLayout(row, state) {
  const known = document => ({ document: document ?? null, unresolved: null });
  const unknown = reason => ({ document: null, unresolved: reason });
  const liveLayout = id => state.layouts.find(layout => layout.id === id && !layout.isArchived)?.document;
  const settings = state.theme?.settings;
  // The renderer resolves BASE_LAYOUT remaps before the published slide snapshot.
  // This offline comparator does not validate/materialize managed override targets.
  if (settings?.chromeMode === 'BASE_LAYOUT' && row.masterLayoutId && settings.layoutOverrides?.[row.masterLayoutId]) {
    return unknown('Chapter theme layout override requires renderer resolution');
  }
  if (row.appliedLayoutSnapshot) return known(row.appliedLayoutSnapshot);
  if (row.masterLayoutId) {
    const document = liveLayout(row.masterLayoutId);
    return document ? known(document) : unknown('Missing or archived slide master layout');
  }
  // resolveChapterLayoutSource: a selected preset replaces the active snapshot.
  // Preset documents are not part of this offline state; never substitute D for P.
  const option = state.chapter.pptLayoutOption ?? 'CUSTOM';
  if (option === 'PPT_STANDARD') return known(null);
  if (option !== 'CUSTOM') return unknown('Selected chapter preset requires renderer resolution');
  if (state.chapter.activeLayoutSnapshot) return known(state.chapter.activeLayoutSnapshot);
  if (state.chapter.activeMasterLayoutId) {
    const document = liveLayout(state.chapter.activeMasterLayoutId);
    return document ? known(document) : unknown('Missing or archived chapter master layout');
  }
  return known(null);
}

export function buildConversionPlan(state, catalog, options = {}) {
  const chapterId = state.chapter.id;
  for (const name of ['definitions', 'mappings', 'roles', 'designations', 'layouts', 'sequences', 'members']) {
    if ((state[name] ?? []).some(row => row.chapterId !== chapterId)) throw Error(`Cross-chapter scope in ${name}`);
  }
  const definitions = state.definitions;
  if (new Set(definitions.map(row => row.id)).size !== definitions.length || new Set(definitions.map(row => row.slideKey)).size !== definitions.length) throw Error('Ambiguous slide identity');
  const index = buildCopyIndex(definitions);
  const catalogById = new Map(catalog.map(def => [def.id, def]));
  const includeGroups = options.includeGroups ?? DEFAULT_INCLUDE_GROUPS;
  const defaultSequences = (state.sequences ?? []).filter(sequence => sequence.isDefault);
  const deckIds = defaultSequences.length === 1 && Array.isArray(defaultSequences[0].orderedSlideDefinitionIds) ? defaultSequences[0].orderedSlideDefinitionIds : [];
  const rank = row => deckIds.includes(row.id) ? deckIds.indexOf(row.id) : deckIds.length + row.displayOrder;
  const groups = [];
  const candidates = [];
  const claimed = new Set();
  for (const group of COPY_GROUPS) {
    const belongs = row => group.keys.includes(row.slideKey) || group.keys.some(key => new RegExp(`^${escape(key)}(?:__clone_\\d+)+$`).test(row.slideKey))
      || (group.name === 'welcome-visitors' && row.label === 'Welcome Visitors' && row.templateKey === 'visitor_welcome');
    const rows = definitions.filter(belongs).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
    rows.forEach(row => claimed.add(row.id));
    const override = options.original?.[group.name];
    const original = override ? rows.find(row => row.slideKey === override) : rows.find(row => !row.isArchived && !row.copyOfSlideId) ?? rows[0];
    if (override && !original) throw Error(`Exact original ${override} not found in ${group.name}`);
    const ambiguousOrder = !override && original && (defaultSequences.length > 1 || rows.some(row => row.id !== original.id && rank(row) === rank(original)));
    groups.push({ name: group.name, label: group.label, expectedCount: group.expectedCount, count: rows.length,
      reportOnly: Boolean(group.reportOnly), original: original ? { id: original.id, slideKey: original.slideKey, label: original.label } : null });
    for (const row of rows) {
      if (!original || row.id === original.id) continue;
      candidates.push(compare(row, original, group.name, Boolean(group.reportOnly) || !includeGroups.includes(group.name), ambiguousOrder));
    }
  }
  // Exact provenance identifies families; saved deck order selects their root.
  // No label matching or key-derived ordering is used.
  const legacyFamilies = new Map();
  for (const row of definitions.filter(row => !claimed.has(row.id) && /__clone_\d+$/.test(row.slideKey))) {
    let source = row; const seen = new Set();
    while (source && /__clone_\d+$/.test(source.slideKey) && !seen.has(source.id)) {
      seen.add(source.id);
      const exactKey = source.slideKey.replace(/__clone_\d+$/, '');
      source = definitions.find(def => def.slideKey === exactKey);
    }
    if (!source || source.id === row.id) {
      candidates.push({ copyId: row.id, copyKey: row.slideKey, label: row.label, rootId: null, rootKey: null, group: 'legacy-clones', status: 'ambiguous', eligible: false, differences: [{ field: 'identity', original: null, copy: 'Missing exact clone source' }], expectedDifferences: [] });
      continue;
    }
    if (!legacyFamilies.has(source.id)) legacyFamilies.set(source.id, { source, rows: new Map([[source.id, source]]) });
    legacyFamilies.get(source.id).rows.set(row.id, row);
  }
  let matchedLegacyOverride = false;
  for (const { source, rows: family } of legacyFamilies.values()) {
    const rows = [...family.values()].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
    const override = rows.find(row => row.slideKey === options.original?.['legacy-clones']);
    if (override) matchedLegacyOverride = true;
    const original = override ?? rows.find(row => !row.isArchived && !row.copyOfSlideId) ?? source;
    const ambiguousOrder = source.isArchived || claimed.has(source.id) || (!override && (defaultSequences.length > 1 || rows.some(row => row.id !== original.id && rank(row) === rank(original))));
    for (const row of rows) {
      if (row.id !== original.id) candidates.push(compare(row, original, 'legacy-clones', !includeGroups.includes('legacy-clones'), ambiguousOrder));
    }
  }
  if (options.original?.['legacy-clones'] && !matchedLegacyOverride) throw Error('Exact original not found in legacy-clones');
  return { groups, candidates, payloadMethod: 'Conservative fallback: catalog defaults plus config, mapping semantics and complete current role/designation/member/profile media inputs. No live request, uploaded bytes, shared service cache or fuzzy identity is used.', options: { includeGroups, original: options.original ?? {} } };

  function compare(row, original, group, reportOnly, ambiguousOrder) {
    const differences = []; const expectedDifferences = [];
    const add = (field, a, b, expected = false) => { if (!equal(a, b)) (expected ? expectedDifferences : differences).push({ field, original: a, copy: b }); };
    const rootDef = definitionForRow(original, catalogById);
    const copyDef = definitionForRow(row, catalogById);
    add('catalog.definition', semanticDefinition(rootDef), semanticDefinition(copyDef));
    for (const field of ['section', 'label', 'order']) add(`catalog.${field}`, rootDef?.[field] ?? null, copyDef?.[field] ?? null, true);
    add('catalog.titleDefault', rootDef?.fields?.find(field => field.key === 'title')?.default ?? null, copyDef?.fields?.find(field => field.key === 'title')?.default ?? null, true);
    for (const field of ['templateKey', 'slideType', 'isEnabled']) add(`row.${field}`, original[field], row[field]);
    for (const field of ['label', 'section', 'displayOrder']) add(`row.${field}`, original[field], row[field], true);
    const emptyConfig = equal(row.config ?? {}, {});
    if (!emptyConfig) add('row.config', original.config ?? {}, row.config ?? {});
    if (row.masterLayoutId) add('row.masterLayoutId', original.masterLayoutId, row.masterLayoutId);
    if (row.appliedLayoutSnapshot) add('row.appliedLayoutSnapshot', original.appliedLayoutSnapshot, row.appliedLayoutSnapshot);
    const rootLayout = effectiveLayout(original, state);
    const copyLayout = effectiveLayout(row, state);
    add('layout.effective', rootLayout.document, copyLayout.document);
    const semantics = r => state.mappings.filter(mapping => mapping.slideId === r.slideKey).map(mapping => ({ roleDefinitionId: mapping.roleDefinitionId, templateKey: mapping.templateKey ?? catalogById.get(r.slideKey)?.template ?? null, displayMode: mapping.displayMode })).sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)));
    add('mapping.semantics', semantics(original), semantics(row));
    add('render.fallbackPayload', fallbackPayload(original, rootDef, state), fallbackPayload(row, copyDef, state));
    const relevantMappings = state.mappings.filter(mapping => [row.slideKey, original.slideKey].includes(mapping.slideId));
    const brokenIdentity = relevantMappings.some(mapping => !state.roles.some(role => role.id === mapping.roleDefinitionId)) || state.designations.some(d => relevantMappings.some(mapping => mapping.roleDefinitionId === d.roleDefinitionId) && !state.members.some(member => member.id === d.memberId));
    const alreadyLinked = row.copyOfSlideId && index.rootFor(row)?.id === original.id;
    let status = alreadyLinked ? 'identical' : differences.length ? 'different' : 'identical';
    if (rootLayout.unresolved || copyLayout.unresolved) {
      status = 'ambiguous'; differences.push({ field: 'layout.unresolved', original: rootLayout.unresolved, copy: copyLayout.unresolved });
    }
    if (ambiguousOrder || brokenIdentity || !rootDef || !copyDef || row.isArchived || original.isArchived || original.copyOfSlideId || (row.copyOfSlideId && !alreadyLinked) || NON_COPYABLE_SLIDE_KEYS.has(original.slideKey)) {
      status = 'ambiguous'; differences.push({ field: 'identity', original: original.id, copy: 'Ambiguous order, missing catalog/rendering evidence or invalid ownership/link' });
    }
    if (hasProtectedStats(row) || hasProtectedStats(original)) {
      status = 'ambiguous'; differences.push({ field: 'protected.stats', original: null, copy: 'Stats protocol owns this row; excluded' });
    }
    const eligible = status === 'identical' && !alreadyLinked && !reportOnly;
    return { copyId: row.id, copyKey: row.slideKey, label: row.label, rootId: original.id, rootKey: original.slideKey, group, status, eligible, differences, expectedDifferences };
  }
}

export function conversionMarkdown(report) {
  const safe = value => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
  const lines = [`# Slide Copy Report: ${safe(report.state.chapter.slug)}`, '', `Chapter: ${report.state.chapter.id}`, `State SHA256: ${report.stateHash}`, `Catalog SHA256: ${report.catalogHash}`, '', report.plan.payloadMethod, '', 'Only identical candidates convert. Every differing or ambiguous candidate remains unchanged. Leadership Team remains report-only.', '', '| Group | Expected Logical Count | Found | Original |', '|---|---|---|---|'];
  for (const group of report.plan.groups) lines.push(`| ${safe(group.label)} | ${group.expectedCount} | ${group.count} | ${safe(group.original?.slideKey ?? 'Missing')} |`);
  for (const candidate of report.plan.candidates) {
    lines.push('', `## ${safe(candidate.copyKey)} — ${candidate.status}`, '', `Original: ${safe(candidate.rootKey)} (${candidate.rootId}). Copy ID: ${candidate.copyId}. Eligible: ${candidate.eligible}.`);
    for (const [name, changes] of [['Content/Identity Differences', candidate.differences], ['Expected Title/Section/Position Metadata', candidate.expectedDifferences]]) {
      lines.push('', `### ${name}`, '', `Count: ${changes.length}. Fields: ${changes.map(change => safe(change.field)).join(', ') || 'None'}.`);
    }
    const mappings = report.state.mappings.filter(row => row.slideId === candidate.copyKey);
    lines.push('', `Mapping Rows Removed Only If Identical: ${mappings.map(row => row.id).join(', ') || 'None'}`);
  }
  lines.push('', 'Backup: chosen at Apply before any mutations; includes complete before/expected-after rows, mappings, scope and integrity hashes. Apply requires this report JSON; any drift aborts.', '');
  return lines.join('\n');
}

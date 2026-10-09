/** Exact logical copies. Own row metadata never becomes rendered content. */
export const NON_COPYABLE_SLIDE_KEYS = new Set([
  'slide_46_weekly_presentation', 'slide_46a_power_slots',
  'slide_66_referrals_testimonials', 'slide_60a_fastest_finger_first',
  'slide_66b_power_slot', 'slide_traffic_lights_board',
]);

export function buildCopyIndex(defs) {
  const byId = new Map();
  const ambiguous = new Set();
  const byKey = new Map();
  const ambiguousKeys = new Set();
  for (const def of defs) {
    if (byKey.has(def.slideKey)) ambiguousKeys.add(def.slideKey);
    byKey.set(def.slideKey, def);
    if (!def.id) continue;
    if (byId.has(def.id)) ambiguous.add(def.id);
    byId.set(def.id, def);
  }
  const roots = new Map();
  const warnings = [];
  const copies = [];
  for (const def of defs) {
    if (!def.copyOfSlideId) continue;
    const seen = new Set();
    let current = def;
    let reason = null;
    while (current) {
      if (!current.id || !current.slideKey) { reason = 'MISSING_COPY_IDENTITY'; break; }
      if (seen.has(current.id)) { reason = 'COPY_CYCLE'; break; }
      if (ambiguous.has(current.id) || ambiguousKeys.has(current.slideKey)) { reason = 'AMBIGUOUS_ORIGINAL'; break; }
      seen.add(current.id);
      if (current.chapterId !== def.chapterId) { reason = 'CROSS_CHAPTER_COPY'; break; }
      if (current.isArchived) { reason = 'ARCHIVED_ORIGINAL'; break; }
      if (!current.copyOfSlideId) break;
      current = byId.get(current.copyOfSlideId);
      if (!current) reason = 'MISSING_ORIGINAL';
    }
    if (current && NON_COPYABLE_SLIDE_KEYS.has(current.slideKey)) reason = 'NON_COPYABLE_SLIDE';
    if (reason || !current) {
      warnings.push({ copyKey: def.slideKey, copyId: def.id, reason: reason || 'MISSING_ORIGINAL' });
      continue;
    }
    roots.set(def.id, current);
    copies.push({ copyKey: def.slideKey, copyId: def.id, rootKey: current.slideKey, rootId: current.id, isEnabled: def.isEnabled });
  }
  return { copies, warnings, rootFor(def) {
    if (!def) return null;
    if (def.copyOfSlideId) return roots.get(def.id) ?? null;
    return def.isArchived ? null : def;
  } };
}

function overflowSuffix(key, base) {
  const prefix = `${base}__`;
  return key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length)) ? key.slice(base.length) : null;
}

export function applyCopiesFollowOriginal(slides, copies) {
  const warnings = [];
  for (const { copyKey, rootKey } of copies) {
    // Snapshot the root before clearing stale copy pages, without sharing any nested data.
    const pages = Object.keys(slides).filter(key => overflowSuffix(key, rootKey));
    for (const key of Object.keys(slides)) {
      if (key === copyKey || overflowSuffix(key, copyKey)) delete slides[key];
    }
    if (!rootKey || !Object.hasOwn(slides, rootKey) || slides[rootKey] == null) {
      warnings.push({ copyKey, reason: 'ORIGINAL_HAS_NO_CONTENT' });
      continue;
    }
    slides[copyKey] = structuredClone(slides[rootKey]);
    for (const key of pages) slides[copyKey + overflowSuffix(key, rootKey)] = structuredClone(slides[key]);
  }
  return warnings;
}

export function withOriginalLayouts(defs) {
  const index = buildCopyIndex(defs);
  return defs.map(def => {
    if (!def.copyOfSlideId) return def;
    const root = index.rootFor(def);
    return { ...def, templateKey: root?.templateKey ?? null,
      effectiveTemplateKey: root?.effectiveTemplateKey ?? null,
      masterLayoutId: root?.masterLayoutId ?? null,
      appliedLayoutSnapshot: root?.appliedLayoutSnapshot ? structuredClone(root.appliedLayoutSnapshot) : null };
  });
}

export function buildSlideCopies(defs, index = buildCopyIndex(defs)) {
  const valid = new Map(index.copies.map(copy => [copy.copyId, copy]));
  // An unavailable link still suppresses its built-in definition in Python.
  // Never substitute a foreign key/name or permit stale recurring content.
  return defs.filter(def => def.copyOfSlideId).map(def => ({
    id: def.slideKey, copy_of: valid.get(def.id)?.rootKey ?? '', label: def.label,
    section: def.section, order: def.displayOrder ?? 10_000,
  }));
}

/** Place newly reused slides using their own chapter order, keeping saved entries stable. */
export function includeCopySlideOrder(order, defs, index, allowedKeys) {
  const out = [...order];
  const sorted = [...defs].sort((a, b) => a.displayOrder - b.displayOrder);
  for (const def of sorted) {
    if (!def.copyOfSlideId || !index.rootFor(def) || out.includes(def.slideKey) || !copyDeckAllowed(def, index, allowedKeys)) continue;
    const predecessor = sorted.filter(row => row.displayOrder <= def.displayOrder && out.includes(row.slideKey)).at(-1);
    const successor = sorted.find(row => row.displayOrder > def.displayOrder && out.includes(row.slideKey));
    const position = predecessor ? out.indexOf(predecessor.slideKey) + 1 : successor ? out.indexOf(successor.slideKey) : out.length;
    out.splice(position, 0, def.slideKey);
  }
  return out;
}

export function copyDeckAllowed(def, index, allowedKeys) {
  if (!allowedKeys) return true;
  return allowedKeys.has(def.slideKey) || Boolean(def.copyOfSlideId && index.rootFor(def) && allowedKeys.has(index.rootFor(def).slideKey));
}

/** Only pass chapter-scoped rows. Avoid foreign FK joins when exposing metadata. */
export function copyDefinitionMetadata(def, defs, index = buildCopyIndex(defs)) {
  const root = def.copyOfSlideId ? index.rootFor(def) : null;
  const summary = row => ({ id: row.id, slideKey: row.slideKey, label: row.label, section: row.section, displayOrder: row.displayOrder });
  return { copyOf: root ? summary(root) : null,
    copies: index.copies.filter(copy => copy.rootId === def.id).map(copy => summary(defs.find(row => row.id === copy.copyId))) };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCopyIndex, applyCopiesFollowOriginal, withOriginalLayouts, buildSlideCopies, copyDeckAllowed, NON_COPYABLE_SLIDE_KEYS } from '../../src/lib/ppt/copy-follows-original.mjs';

const root = { id: 'r', chapterId: 'a', slideKey: 'president', label: 'President', isEnabled: false, templateKey: 'single_person', masterLayoutId: 'layout', appliedLayoutSnapshot: { elements: [{ text: 'Exact' }] } };
const copy = { id: 'c', chapterId: 'a', slideKey: 'slide_copy_abc', copyOfSlideId: 'r', isEnabled: true, displayOrder: 7, label: 'Repeat', section: 'Close', masterLayoutId: 'stale' };

test('disabled root feeds enabled copy and copy of copy resolves to root', () => {
  const index = buildCopyIndex([root, copy, { ...copy, id: 'cc', slideKey: 'third', copyOfSlideId: 'c' }]);
  assert.equal(index.rootFor(copy).id, 'r');
  assert.equal(index.copies[1].rootId, 'r');
  assert.equal(index.copies[0].isEnabled, true);
  const slides = { president: { people: [{ name: 'Exact Fixture', attachments: ['deck.pptx'], video_path: 'video.mp4' }] } };
  applyCopiesFollowOriginal(slides, index.copies);
  assert.deepEqual(slides.third, slides.president);
  slides.slide_copy_abc.people[0].attachments.push('other');
  assert.deepEqual(slides.president.people[0].attachments, ['deck.pptx']);
  assert.deepEqual(slides.third.people[0].attachments, ['deck.pptx']);
});

test('stale copy data and overflow are removed; only trailing numeric root pages propagate', () => {
  const index = buildCopyIndex([root, copy]);
  const slides = { president: { title: 'Current' }, president__2: { page: 2 }, president__clone_17: { title: 'Independent' }, slide_copy_abc: { title: 'Stale' }, slide_copy_abc__9: {} };
  applyCopiesFollowOriginal(slides, index.copies);
  assert.deepEqual(slides.slide_copy_abc, { title: 'Current' });
  assert.deepEqual(slides.slide_copy_abc__2, { page: 2 });
  assert.equal(slides.slide_copy_abc__9, undefined);
  assert.equal(slides.slide_copy_abc__clone_17, undefined);
  delete slides.president;
  assert.deepEqual(applyCopiesFollowOriginal(slides, index.copies), [{ copyKey: copy.slideKey, reason: 'ORIGINAL_HAS_NO_CONTENT' }]);
  assert.equal(slides.slide_copy_abc, undefined);
});

test('invalid cycles, missing, archived and foreign roots fail closed without leaking payloads', () => {
  for (const defs of [
    [{ ...copy, copyOfSlideId: 'c' }],
    [copy],
    [{ ...root, chapterId: 'foreign' }, copy],
    [{ ...root, isArchived: true }, copy],
    [{ ...copy, copyOfSlideId: 'cc' }, { ...copy, id: 'cc', slideKey: 'other', copyOfSlideId: 'c' }],
    [{ ...root, slideKey: [...NON_COPYABLE_SLIDE_KEYS][0] }, copy],
  ]) {
    const index = buildCopyIndex(defs);
    assert.equal(index.copies.length, 0);
    assert.ok(index.warnings.length > 0);
    assert.equal(index.rootFor(copy), null);
  }
});

test('missing and duplicate logical identities never select an ambiguous rendering source', () => {
  for (const defs of [
    [root, { ...copy, id: undefined }],
    [root, { ...root, id: 'other-root' }, copy],
    [root, { ...root, slideKey: 'another' }, copy],
  ]) {
    const index = buildCopyIndex(defs);
    assert.equal(index.copies.length, 0);
    assert.ok(index.warnings.length > 0);
  }
});

test('layouts and content metadata follow root while position, section, label and switch stay independent', () => {
  const defs = withOriginalLayouts([root, copy]);
  assert.equal(defs[1].masterLayoutId, 'layout');
  assert.equal(defs[1].templateKey, 'single_person');
  assert.equal(defs[1].displayOrder, 7);
  assert.equal(defs[1].label, 'Repeat');
  assert.equal(defs[1].section, 'Close');
  defs[1].appliedLayoutSnapshot.elements[0].text = 'Changed';
  assert.equal(root.appliedLayoutSnapshot.elements[0].text, 'Exact');
});

test('all copies including built-in ids get a separate payload; saved deck allows root-linked copies', () => {
  const builtIn = { ...copy, slideKey: 'slide_10_president_announcement_2', isCustom: false };
  const index = buildCopyIndex([root, builtIn]);
  assert.deepEqual(buildSlideCopies([root, builtIn], index), [{ id: builtIn.slideKey, copy_of: root.slideKey, label: copy.label, section: copy.section, order: 7 }]);
  assert.equal(copyDeckAllowed(builtIn, index, new Set(['president'])), true);
  assert.equal(copyDeckAllowed(builtIn, index, new Set(['unrelated'])), false);
});

test('invalid and archived built-in copies are sent as unavailable links, without exposing a foreign root key', () => {
  const invalid = { ...copy, slideKey: 'slide_10_president_announcement_2', copyOfSlideId: 'foreign-id' };
  const archived = { ...copy, id: 'archived', slideKey: 'slide_16_president_announcement_3', isArchived: true };
  const entries = buildSlideCopies([root, invalid, archived]);
  assert.deepEqual(entries.map(entry => [entry.id, entry.copy_of]), [[invalid.slideKey, ''], [archived.slideKey, '']]);
  const slides = { [invalid.slideKey]: { name: 'Stale Person' }, [invalid.slideKey + '__2']: { name: 'Stale Overflow' } };
  applyCopiesFollowOriginal(slides, entries.map(entry => ({ copyKey: entry.id, rootKey: entry.copy_of })));
  assert.deepEqual(slides, {});
});

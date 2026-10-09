// K04 supersedes persisted title/layout fallback: follow the original on every render.
import { describe, expect, it } from 'vitest';
import { mocks, root, reuse } from './linked-copy-fixture';
describe('Use Again stores own metadata and no stale original content/layout', () => {
  it.each([{ title: 'Original Title' }, {}, { title: '' }, { title: 'Different', people: [{ name: 'Synthetic' }] }])('does not persist or invent content from %j', async config => {
    mocks.definitions.mockResolvedValue([{ ...root, config }]);
    const response = await reuse(); expect(response.status).toBe(201);
    const copy = (await response.json()).data;
    expect(copy.config).toEqual({}); expect(copy.label).toBe('President Announcement (Copy)');
    expect(copy.slideKey).toMatch(/^slide_copy_[a-f0-9]{12}$/);
  });
  it('clears layout columns so later original Apply changes reach the copy', async () => {
    mocks.definitions.mockResolvedValue([{ ...root, masterLayoutId: 'layout', appliedLayoutSnapshot: { elements: [] } }]);
    const response = await reuse(); expect(response.status).toBe(201);
    expect((await response.json()).data).toMatchObject({ masterLayoutId: null, copyOfSlideId: root.id });
  });
  it('copy of copy uses root metadata and clicked visibility/position', async () => {
    mocks.definitions.mockResolvedValue([root, { ...root, id: 'copy', slideKey: 'slide_copy_a', copyOfSlideId: root.id, label: 'Repeat', isEnabled: false, displayOrder: 20 }]);
    const response = await reuse('copy'); expect(response.status).toBe(201);
    expect((await response.json()).data).toMatchObject({ copyOfSlideId: root.id, displayOrder: 21, isEnabled: false, label: 'President Announcement (Copy)' });
  });
  it('fails a broken copy link before shifting any positions', async () => {
    mocks.definitions.mockResolvedValue([{ ...root, copyOfSlideId: 'missing' }]);
    expect((await reuse()).status).toBe(409); expect(mocks.shift).not.toHaveBeenCalled();
  });
});

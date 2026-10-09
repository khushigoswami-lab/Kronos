// K04 supersedes mapping replication: one role mapping on the original.
import { describe, expect, it } from 'vitest';
import { mocks, root, reuse } from './linked-copy-fixture';
describe('Use Again follows original role without creating a second link', () => {
  it('stores root reference and neither reads nor duplicates source mappings', async () => {
    mocks.mapRead.mockResolvedValue([{ slideId: root.slideKey, roleDefinitionId: 'president' }]);
    const response = await reuse(); expect(response.status).toBe(201);
    expect((await response.json()).data.copyOfSlideId).toBe(root.id);
    expect(mocks.mapRead).not.toHaveBeenCalled(); expect(mocks.mapCreate).not.toHaveBeenCalled();
  });
  it('keeps unassigned originals unassigned without manufacturing mapping rows', async () => {
    mocks.mapRead.mockResolvedValue([]);
    expect((await reuse()).status).toBe(201); expect(mocks.mapCreate).not.toHaveBeenCalled();
  });
});

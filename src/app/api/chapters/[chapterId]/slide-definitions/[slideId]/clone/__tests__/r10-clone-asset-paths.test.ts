// K04 supersedes physical asset copying: media follows the root at render time.
import { describe, expect, it } from 'vitest';
import { mocks, root, reuse } from './linked-copy-fixture';
describe('Use Again never copies or rewrites original asset files', () => {
  it('stores no source UUID paths, payload or independent media directory', async () => {
    mocks.definitions.mockResolvedValue([{ ...root, config: { image: '/uploads/slide-content/chapter/root/fixture.png', attachments: ['fixture.pptx'] } }]);
    const response = await reuse(); expect(response.status).toBe(201);
    expect((await response.json()).data.config).toEqual({});
    expect(mocks.copyFile).not.toHaveBeenCalled(); expect(mocks.mkdir).not.toHaveBeenCalled();
  });
  it('creates an empty logical copy when original has no assets', async () => {
    expect((await reuse()).status).toBe(201); expect(mocks.copyFile).not.toHaveBeenCalled();
  });
});

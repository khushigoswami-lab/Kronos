import { beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
const hoisted = vi.hoisted(() => ({
  definitions: vi.fn(), shift: vi.fn(), create: vi.fn(), mapRead: vi.fn(), mapCreate: vi.fn(), copyFile: vi.fn(), mkdir: vi.fn(), lock: vi.fn(), transaction: vi.fn(),
}));
export const mocks = hoisted;
vi.mock('@/lib/prisma', () => {
  const tx = { slideDefinition: { findMany: hoisted.definitions, updateMany: hoisted.shift, create: hoisted.create }, roleSlideMapping: { findMany: hoisted.mapRead, createMany: hoisted.mapCreate }, $queryRaw: hoisted.lock };
  hoisted.transaction.mockImplementation(async action => action(tx));
  return { prisma: { ...tx, $transaction: hoisted.transaction } };
});
vi.mock('@/lib/auth', () => ({ auth: async () => ({ user: { id: 'synthetic-operator' } }) }));
vi.mock('@/lib/authorization/chapter-action', () => ({ authorizeChapterAction: async () => ({ ok: true, actor: { userId: 'synthetic-operator' } }) }));
vi.mock('node:fs/promises', () => ({ copyFile: hoisted.copyFile, mkdir: hoisted.mkdir }));
import { POST } from '../route';
export const root = { id: 'root', chapterId: 'chapter', slideKey: 'slide_04_president_announcement_1', label: 'President Announcement', section: 'Opening', templateKey: 'single_person', slideType: 'DESIGNATION', isEnabled: true, isArchived: false, displayOrder: 4, config: {} };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.definitions.mockResolvedValue([root]); mocks.shift.mockResolvedValue({ count: 1 });
  mocks.create.mockImplementation(async ({ data }) => ({ id: 'new-copy', ...data }));
});
export const reuse = (slideId = root.id) => POST(new NextRequest('http://fixture.invalid/reuse', { method: 'POST' }), { params: Promise.resolve({ chapterId: root.chapterId, slideId }) });

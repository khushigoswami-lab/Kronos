import {beforeEach,describe,it,expect,vi} from 'vitest';
const m=vi.hoisted(()=>({user:vi.fn(),chapter:vi.fn(),access:vi.fn(),member:vi.fn(),roles:vi.fn()}));
vi.mock('@/lib/prisma',()=>({prisma:{user:{findUnique:m.user},chapter:{findUnique:m.chapter},userChapterAccess:{findUnique:m.access},member:{findFirst:m.member},chapterDesignation:{findMany:m.roles}}}));
vi.mock('@/lib/authorization/chapter-module-action',()=>({enforceChapterModulePolicy:vi.fn(async actor=>({ok:true,actor}))}));
import {authorizeChapterStatsRead,authorizePlatformAction} from '@/lib/authorization/chapter-action';
const session={user:{id:'operator',role:'SUPER_ADMIN'}};
const actor={id:'operator',role:'CHAPTER_ADMIN',status:'ACTIVE',activationPending:false,chapterId:'fixture',memberId:null,allowedPages:[],updatedAt:new Date(0)};
beforeEach(()=>{vi.clearAllMocks();m.user.mockResolvedValue(actor);m.chapter.mockResolvedValue({id:'fixture',status:'ACTIVE',settings:{},updatedAt:new Date(0)});m.access.mockResolvedValue(null);m.member.mockResolvedValue({id:'member',chapterId:'fixture',status:'ACTIVE'});m.roles.mockResolvedValue([]);});
describe('K61 narrow live stats authority',()=>{
 it('only active Super Admin writes central; no session-role trust',async()=>{
  for(const role of ['CHAPTER_ADMIN','LT_MEMBER','MEMBER']){m.user.mockResolvedValue({...actor,role});expect((await authorizePlatformAction(session,'central-stats.manage')).ok).toBe(false);}
  m.user.mockResolvedValue({...actor,role:'SUPER_ADMIN'});expect((await authorizePlatformAction(session,'central-stats.manage')).ok).toBe(true);
  m.user.mockResolvedValue({...actor,role:'SUPER_ADMIN',status:'INACTIVE'});expect((await authorizePlatformAction(session,'central-stats.manage')).ok).toBe(false);
 });
 it('Chapter Admin and active Showrunner read stats, ordinary LT and revoked Showrunner do not',async()=>{
  expect((await authorizeChapterStatsRead(session,'fixture')).ok).toBe(true);
  m.user.mockResolvedValue({...actor,role:'LT_MEMBER',memberId:'member'});expect((await authorizeChapterStatsRead(session,'fixture')).ok).toBe(false);
  m.roles.mockResolvedValue([{updatedAt:new Date(0),roleDefinition:{slug:'showrunner',isActive:true,updatedAt:new Date(0)}}]);expect((await authorizeChapterStatsRead(session,'fixture')).ok).toBe(true);
  m.roles.mockResolvedValue([]);expect((await authorizeChapterStatsRead(session,'fixture')).ok).toBe(false);
 });
 it('anonymous and revoked chapter access fail before reading stats',async()=>{
  expect((await authorizeChapterStatsRead(null,'fixture')).ok).toBe(false);
  m.user.mockResolvedValue({...actor,chapterId:'foreign'});expect((await authorizeChapterStatsRead(session,'fixture')).ok).toBe(false);
 });
});

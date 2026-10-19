import {beforeEach,describe,it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
const m=vi.hoisted(()=>({auth:vi.fn(),authorize:vi.fn(),find:vi.fn(),update:vi.fn(),create:vi.fn()}));
vi.mock('@/lib/auth',()=>({auth:m.auth}));vi.mock('@/lib/authorization/chapter-action',()=>({authorizeChapterAction:m.authorize}));
vi.mock('@/lib/prisma',()=>({prisma:{chapterPptDraft:{findUnique:m.find,updateMany:m.update,create:m.create},layoutAsset:{findMany:vi.fn().mockResolvedValue([])}}}));
import {GET,PUT} from '../route';
const params={params:Promise.resolve({chapterId:'fixture'})};
const payload={slides:{slide_28_global_stats:{_cards:[{stats:'[{"value":"PRIVATE","label":"EXACT"}]'}]}},enabled:{}};
beforeEach(()=>{vi.clearAllMocks();m.auth.mockResolvedValue({user:{id:'operator'}});m.authorize.mockResolvedValue({ok:true,actor:{userId:'operator'}});m.find.mockResolvedValue({payloadJson:payload,revision:2,updatedAt:new Date(0)});m.update.mockResolvedValue({count:1});});
describe('K61 draft card detection',()=>{
 it('cards_warning_paths draft read and successful save',async()=>{
  const log=vi.spyOn(console,'warn').mockImplementation(()=>{});
  for(const response of [await GET(new NextRequest('http://localhost'),params),await PUT(new NextRequest('http://localhost',{method:'PUT',body:JSON.stringify({revision:2,payload})}),params)]){
   expect(response.status).toBe(200);const body=await response.json();expect(body.payload).toEqual(payload);expect(body.warnings).toEqual([{code:'STATS_CARDS_PRESENT',slideCount:1,cardCount:1}]);
  }
  expect(log.mock.calls.every(call=>JSON.stringify(call)==='[{"code":"STATS_CARDS_PRESENT","slideCount":1,"cardCount":1}]')).toBe(true);log.mockRestore();
 });
 it('keeps draft CAS and does not create history for card-only changes',async()=>{
  m.update.mockResolvedValue({count:0});const response=await PUT(new NextRequest('http://localhost',{method:'PUT',body:JSON.stringify({revision:2,payload})}),params);
  expect(response.status).toBe(409);expect(m.create).not.toHaveBeenCalled();
 });
});

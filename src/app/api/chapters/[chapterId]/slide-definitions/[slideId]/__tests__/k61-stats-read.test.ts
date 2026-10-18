import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const m = vi.hoisted(() => ({ auth:vi.fn(), authorize:vi.fn(), slide:vi.fn(), draft:vi.fn(), central:vi.fn() }));
vi.mock('@/lib/auth',()=>({auth:m.auth}));
vi.mock('@/lib/authorization/chapter-action',()=>({authorizeChapterAction:m.authorize,authorizeChapterStatsRead:m.authorize}));
vi.mock('@/lib/prisma',()=>({prisma:{slideDefinition:{findFirst:m.slide},chapterPptDraft:{findUnique:m.draft}}}));
vi.mock('@/lib/central-stats',()=>({getPlatformCentralStats:m.central}));
import { GET } from '../route';
const key='slide_28_global_stats';
const params={params:Promise.resolve({chapterId:'fixture',slideId:'stats'})};
const request=()=>new NextRequest('http://localhost/api/chapters/fixture/slide-definitions/stats?stats=true');
beforeEach(()=>{
 vi.clearAllMocks();m.auth.mockResolvedValue({user:{id:'operator'}});m.authorize.mockResolvedValue({ok:true});
 m.slide.mockResolvedValue({id:'stats',slideKey:key,config:{},statsConfigVersion:3});
 m.draft.mockResolvedValue(null);m.central.mockResolvedValue({available:false});
});
it('no_cards_parity keeps chapter override readable without central availability',async()=>{
 const config={stats:[{value:' 01,002 ',label:'EXACT'}]};m.slide.mockResolvedValue({slideKey:key,config,statsConfigVersion:3});
 const response=await GET(request(),params);expect(response.status).toBe(200);
 expect((await response.json()).data).toMatchObject({config,statsConfigVersion:3,centralStats:{available:false},cardsPresent:false});
});
it('cards_warning_paths reads saved-draft presence before rejecting central availability',async()=>{
 m.draft.mockResolvedValue({payloadJson:{slides:{[key]:{_cards:[]}}}});
 const response=await GET(request(),params);expect(response.status).toBe(200);
 expect((await response.json()).data).toMatchObject({cardsPresent:true,centralStats:{available:false}});
});
it('refuses inheriting no-card content when the required central source failed',async()=>{
 const response=await GET(request(),params);expect(response.status).toBe(503);
 expect(await response.json()).toMatchObject({code:'STATS_SOURCE_UNAVAILABLE'});
});
it('does not expose metadata after a revoked authorization',async()=>{
 m.authorize.mockResolvedValue({ok:false,response:NextResponse.json({error:'Forbidden'},{status:403})});
 expect((await GET(request(),params)).status).toBe(403);
 expect(m.slide).not.toHaveBeenCalled();expect(m.draft).not.toHaveBeenCalled();expect(m.central).not.toHaveBeenCalled();
});

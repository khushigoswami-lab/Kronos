import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const db = vi.hoisted(() => ({auth:vi.fn(),authorize:vi.fn(),definition:vi.fn(),definitions:vi.fn(),chapter:vi.fn(),central:vi.fn()}));
vi.mock('@/lib/auth',()=>({auth:db.auth}));
vi.mock('@/lib/ppt/jobs/authorization',()=>({authorizePptChapterAction:db.authorize}));
vi.mock('@/lib/central-stats',async()=>({...await import('@/lib/central-stats-resolver'),getPlatformCentralStats:db.central}));
vi.mock('@/lib/prisma',async()=>({prisma:{...(await import('@/lib/ppt/__tests__/fake-theme-db')).fakeThemeDb.client,
 slideDefinition:{findFirst:db.definition,findMany:db.definitions},chapter:{findUnique:db.chapter}}}));
vi.mock('@/lib/ppt/build-chapter-generated-slides',async original=>({...await original<typeof import('@/lib/ppt/build-chapter-generated-slides')>(),
 buildChapterGeneratedSlides:vi.fn().mockImplementation(async()=>({slides:{},warnings:[]}))}));
import { GET,POST } from '../route';
import { fakeThemeDb } from '@/lib/ppt/__tests__/fake-theme-db';
import { resolveEffectiveStatsSlideConfig } from '@/lib/central-stats-resolver';
const key='slide_28_global_stats';
const document={version:1,size:{w:13.333,h:7.5,unit:'in'},background:{type:'color',value:'#FFFFFF'},elements:[],slots:[]};
let definition:Record<string,unknown>; let render:ReturnType<typeof vi.fn>;
async function preview(method:'GET'|'POST') {
 const url=`http://localhost/api/ppt/preview-slide/${key}?chapterId=fixture`;
 return method==='GET' ? GET(new NextRequest(url),{params:Promise.resolve({slideKey:key})}) :
 POST(new NextRequest(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chapterId:'fixture',slideId:'stats',previewMode:'draft',document})}),{params:Promise.resolve({slideKey:key})});
}
beforeEach(()=>{
 vi.clearAllMocks();fakeThemeDb.reset();
 db.auth.mockResolvedValue({user:{id:'admin'}});db.authorize.mockResolvedValue({ok:true,actor:{userId:'admin',chapterId:'fixture',permissionRevision:'r'}});
 db.chapter.mockResolvedValue({name:'Fixture',settings:{},isReferenceChapter:false,pptLayoutOption:'CUSTOM'});
 definition={id:'stats',chapterId:'fixture',slideKey:key,slideType:'DATA_DRIVEN',isCustom:false,isArchived:false,templateKey:'stats',label:'Global',config:{stats:[{value:' 01,002 ',label:'EXACT'}]},statsConfigVersion:3};
 db.definition.mockImplementation(async()=>definition);db.definitions.mockImplementation(async()=>[definition]);
 db.central.mockResolvedValue({available:true,revision:4,globalStats:[{value:'999',label:'Central'}]});
 render=vi.fn().mockImplementation(async()=>new Response(new Uint8Array([1,2,3]),{status:200}));vi.stubGlobal('fetch',render);
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('K61 real preview consumers',()=>{
 it.each(['GET','POST'] as const)('no_cards_parity %s',async method=>{
  const result=await preview(method);expect(result.status).toBe(200);
  const data=JSON.parse(render.mock.calls[0][1].body).data;
  const resolved=resolveEffectiveStatsSlideConfig(key,definition.config,await db.central(),3);
  expect(resolved.ok).toBe(true);if(resolved.ok){expect(data.stats).toEqual(resolved.rows);expect(data.title).toBe(resolved.title);}
 });
 it.each(['GET','POST'] as const)('cards_warning_paths %s',async method=>{
  definition.config={_cards:[{stats:'[{"value":"PRIVATE","label":"unchanged"}]'}],hasOverride:true,stats:'bad root'};db.central.mockResolvedValue({available:false});
  const log=vi.spyOn(console,'warn').mockImplementation(()=>{});const before=structuredClone(definition.config);
  const response=await preview(method);expect(response.status).toBe(200);
  const warning={code:'STATS_CARDS_PRESENT',slideCount:1,cardCount:1};
  expect(JSON.parse(response.headers.get('X-Stats-Warnings')!)).toEqual([warning]);expect(log).toHaveBeenCalledWith(warning);
  expect(JSON.parse(render.mock.calls[0][1].body).data._cards).toEqual((before as {_cards:unknown})._cards);
  expect(definition.config).toEqual(before);
 });
 it.each(['GET','POST'] as const)('refuses invalid no-card root visibly %s',async method=>{
  definition.config={hasOverride:true,stats:[]};const response=await preview(method);
  expect(response.status).toBe(422);expect(await response.json()).toMatchObject({code:'STATS_CONFIG_INVALID'});expect(render).not.toHaveBeenCalled();
 });
});

// @vitest-environment node
import {randomUUID} from "node:crypto";
import {afterEach,describe,expect,it} from "vitest";
import {Prisma} from "@prisma/client";
import {prisma} from "@/lib/prisma";
import {seedDefaultSlides} from "@/lib/seedRoleDefaults";
import {createManagedLayoutDocument} from "../managed-layout-catalog";
import {SLIDE_CATALOG,DEFAULT_STARTER_SLIDE_KEYS} from "@/lib/ppt-slides";

const url=process.env.PPT_LIVE_GUARD_TEST_DATABASE_URL;
if(url && (!['127.0.0.1','localhost','[::1]','::1'].includes(new URL(url).hostname) || process.env.DATABASE_URL!==url)) throw new Error("Starter tests require matching loopback-only fixture URLs");
const pg=url?describe.sequential:describe.skip;
const ids=[randomUUID(),randomUUID()];
const prefix=`starter-fixture-${randomUUID()}`;

pg("ready chapter masters in real PostgreSQL",()=>{
  afterEach(async()=>{ await prisma.chapter.deleteMany({where:{id:{in:ids}}}); });
  it("creates independent chapter-owned defaults, exact base snapshots and the curated enabled deck, then leaves repeated sync unchanged",async()=>{
    await prisma.chapter.createMany({data:ids.map((id,i)=>({id,name:"Owned starter fixture",slug:`${prefix}-${i}`}))});
    const chapterBefore=await prisma.chapter.findMany({where:{id:{in:ids}},orderBy:{id:"asc"}});
    for(const id of ids) await seedDefaultSlides(prisma,id);
    const slides=await prisma.slideDefinition.findMany({where:{chapterId:ids[0]},orderBy:{slideKey:"asc"}});
    expect(slides).toHaveLength(SLIDE_CATALOG.length);
    expect(slides.filter(s=>s.isEnabled).map(s=>s.slideKey).sort()).toEqual([...DEFAULT_STARTER_SLIDE_KEYS].sort());
    const welcome=slides.find(s=>s.slideKey==="slide_01_welcome")!;
    expect(welcome.masterLayoutId).toBeTruthy();
    expect(welcome.appliedLayoutSnapshot).toEqual(createManagedLayoutDocument("bni-welcome-standard"));
    const master=await prisma.masterLayout.findUniqueOrThrow({where:{id:welcome.masterLayoutId!}});
    expect(master.chapterId).toBe(ids[0]);
    expect(master.document).toEqual(welcome.appliedLayoutSnapshot);
    const other=await prisma.slideDefinition.findUniqueOrThrow({where:{chapterId_slideKey:{chapterId:ids[1],slideKey:welcome.slideKey}}});
    expect(other.masterLayoutId).not.toBe(welcome.masterLayoutId);
    expect(other.appliedLayoutSnapshot).toEqual(welcome.appliedLayoutSnapshot);
    expect(await prisma.chapter.findMany({where:{id:{in:ids}},orderBy:{id:"asc"}})).toEqual(chapterBefore);
    const mastersBefore=await prisma.masterLayout.findMany({where:{chapterId:ids[0]},orderBy:{id:"asc"}});
    await seedDefaultSlides(prisma,ids[0]);
    expect(await prisma.slideDefinition.findMany({where:{chapterId:ids[0]},orderBy:{slideKey:"asc"}})).toEqual(slides);
    expect(await prisma.masterLayout.findMany({where:{chapterId:ids[0]},orderBy:{id:"asc"}})).toEqual(mastersBefore);
  });
  it("retains a customized same-name collision without linking it or rewriting its document",async()=>{
    await prisma.chapter.create({data:{id:ids[0],name:"Owned collision fixture",slug:`${prefix}-collision`}});
    const document={...createManagedLayoutDocument("bni-welcome-standard"),background:{type:"color" as const,value:"#112233"}};
    const before=await prisma.masterLayout.create({data:{chapterId:ids[0],name:"BNI — Meeting welcome",document}});
    await seedDefaultSlides(prisma,ids[0]);
    expect(await prisma.masterLayout.findUniqueOrThrow({where:{id:before.id}})).toEqual(before);
    const welcome=await prisma.slideDefinition.findUniqueOrThrow({where:{chapterId_slideKey:{chapterId:ids[0],slideKey:"slide_01_welcome"}}});
    expect(welcome.masterLayoutId).toBeNull();
    expect(welcome.appliedLayoutSnapshot).toBeNull();
    expect(await prisma.slideDefinition.count({where:{chapterId:ids[0],appliedLayoutSnapshot:{not:Prisma.DbNull}}})).toBeGreaterThan(0);
  });
});

import {describe,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";

const mocks=vi.hoisted(()=>({
  slides:vi.fn(),mappings:vi.fn(),
}));
vi.mock("@/lib/auth",()=>({auth:vi.fn().mockResolvedValue({user:{id:"fixture-admin"}})}));
vi.mock("@/lib/authorization/chapter-action",()=>({authorizeChapterAction:vi.fn().mockResolvedValue({ok:true})}));
vi.mock("@/lib/prisma",()=>({prisma:{
  slideDefinition:{count:vi.fn().mockResolvedValue(3),findMany:mocks.slides},
  roleSlideMapping:{findMany:mocks.mappings},chapterDesignation:{findMany:vi.fn().mockResolvedValue([])},
  chapter:{findUnique:vi.fn().mockResolvedValue({lastDeckNumbering:null})},
}}));
import {GET} from "../route";

describe("compatible layout renderer context",()=>{
  it("returns the owned role override and catalog fallback while preserving stored definition fields",async()=>{
    const updatedAt=new Date("2026-10-04T00:00:00Z");
    mocks.slides.mockResolvedValue([
      {id:"one",chapterId:"a",slideKey:"owned",slideType:"DESIGNATION",templateKey:"single_person",section:"test",updatedAt,updatedBy:null},
      {id:"two",chapterId:"a",slideKey:"slide_01_welcome",slideType:"DATA_DRIVEN",templateKey:"",section:"test",updatedAt,updatedBy:null},
      {id:"three",chapterId:"a",slideKey:"unknown",slideType:"STATIC",templateKey:"",section:"test",updatedAt,updatedBy:null},
    ]);
    mocks.mappings.mockResolvedValue([{slideId:"owned",templateKey:"multi_person",roleDefinitionId:"role",updatedAt,updatedBy:null}]);
    const response=await GET(new NextRequest("http://fixture/api/chapters/a/slide-definitions"),{params:Promise.resolve({chapterId:"a"})});
    expect(response.status).toBe(200);
    const result=await response.json();
    expect(result.data[0]).toMatchObject({templateKey:"single_person",effectiveTemplateKey:"multi_person"});
    expect(result.data[1].effectiveTemplateKey).toBe("welcome");
    expect(result.data[2].effectiveTemplateKey).toBeNull();
    expect(mocks.mappings).toHaveBeenCalledWith(expect.objectContaining({where:{chapterId:"a"}}));
  });
});

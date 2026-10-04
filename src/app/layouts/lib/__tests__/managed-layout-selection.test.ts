import {describe,expect,it} from "vitest";
import {createManagedLayoutDocument} from "@/lib/ppt/managed-layout-catalog";
import {managedLayoutInitialSelection} from "../managed-layout-selection";

const slides=[{slideKey:"video-a",slideType:"STATIC",templateKey:"video"},{slideKey:"video-b",slideType:"STATIC",templateKey:"video"},{slideKey:"member",slideType:"DESIGNATION",templateKey:"single_person"}];
describe("managed slide selection",()=>{
  it("keeps the originating slide selected when a new compatible variant is created",()=>{
    expect(managedLayoutInitialSelection(createManagedLayoutDocument("bni-video-split"),{slide:slides[0]},slides)).toEqual({scope:"CUSTOM",selectedSlideKeys:["video-a"]});
  });
  it("preselects compatible slides for a standalone category master",()=>{
    expect(managedLayoutInitialSelection(createManagedLayoutDocument("bni-video-centred"),null,slides)).toEqual({scope:"CUSTOM",selectedSlideKeys:["video-a","video-b"]});
  });
  it("leaves legacy selection policy untouched and never selects an incompatible origin",()=>{
    expect(managedLayoutInitialSelection({version:1,size:{w:13.333,h:7.5,unit:"in"},background:{type:"theme"},elements:[],slots:[]},null,slides)).toBeNull();
    expect(managedLayoutInitialSelection(createManagedLayoutDocument("bni-video-centred"),{slide:slides[2]},slides)?.selectedSlideKeys).toEqual(["video-a","video-b"]);
  });
});

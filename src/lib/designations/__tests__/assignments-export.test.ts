import { describe, expect, it } from "vitest";
import {
  ASSIGNMENTS_CSV_HEADERS,
  assignmentsCsvFileName,
  buildAssignmentsCsv,
  buildAssignmentsExportModel,
  type AssignmentsExportHolder,
  type AssignmentsExportRole,
  type AssignmentsExportSlide,
} from "../assignments-export";

const role = (over: Partial<AssignmentsExportRole> & Pick<AssignmentsExportRole, "id" | "name">): AssignmentsExportRole => ({
  frequency: "TENURE", displayOrder: 1, isActive: true, allowMultiple: false, slideMappings: [], ...over,
});
const holder = (over: Partial<AssignmentsExportHolder> & Pick<AssignmentsExportHolder, "roleDefinitionId" | "memberName">): AssignmentsExportHolder => ({
  isPrimary: false, order: 0, ...over,
});
const slide = (over: Partial<AssignmentsExportSlide> & Pick<AssignmentsExportSlide, "slideKey" | "label">): AssignmentsExportSlide => ({
  isEnabled: true, ...over,
});

describe("D3-MODEL orders roles and holders", () => {
  const roles = [
    role({ id: "inactive", name: "Former Role", frequency: "WEEKLY", displayOrder: 0, isActive: false }),
    role({ id: "tenure", name: "President", frequency: "TENURE", displayOrder: 1 }),
    role({ id: "monthly", name: "Monthly Host", frequency: "MONTHLY", displayOrder: 1 }),
    role({ id: "weekly-b", name: "Weekly B", frequency: "WEEKLY", displayOrder: 2 }),
    role({ id: "weekly-a", name: "Weekly A", frequency: "WEEKLY", displayOrder: 1 }),
    role({ id: "weekly-c", name: "weekly c", frequency: "WEEKLY", displayOrder: 2 }),
  ];

  it("lists weekly, monthly, then tenure by display order, with inactive roles last", () => {
    const names = buildAssignmentsExportModel({ roles, holders: [], slides: [] }).rows.map((row) => row.roleName);
    expect(names).toEqual(["Weekly A", "Weekly B", "weekly c", "Monthly Host", "President", "Former Role"]);
  });

  it("does not change the order of the input arrays", () => {
    const before = roles.map((entry) => entry.id);
    buildAssignmentsExportModel({ roles, holders: [], slides: [] });
    expect(roles.map((entry) => entry.id)).toEqual(before);
  });

  it("lists the primary holder first, then by order, then by name, with the sub-role in brackets", () => {
    const holders = [
      holder({ roleDefinitionId: "tenure", memberName: "Zed Last", order: 1 }),
      holder({ roleDefinitionId: "tenure", memberName: "Mia Second", order: 1, title: "Co-Host" }),
      holder({ roleDefinitionId: "tenure", memberName: "Asha Rao", order: 5, isPrimary: true, title: "  Founder  " }),
      holder({ roleDefinitionId: "tenure", memberName: "Ben First", order: 0 }),
      holder({ roleDefinitionId: "monthly", memberName: "Other Role Holder" }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders, slides: [] }).rows.find((entry) => entry.roleName === "President");
    expect(row?.holders).toEqual(["Asha Rao (Founder)", "Ben First", "Mia Second (Co-Host)", "Zed Last"]);
    expect(row?.holderCount).toBe(4);
    expect(row?.activeHolders).toBe(4);
  });
});

describe("D3-MODEL resolves slide labels", () => {
  it("uses the chapter label first, then the catalog label, then the raw key", () => {
    const roles = [role({
      id: "r", name: "President",
      slideMappings: [
        { slideId: "slide_04_president_announcement_1", displayOrder: 1 },
        { slideId: "slide_05_title_sponsor", displayOrder: 2 },
        { slideId: "custom_welcome", displayOrder: 3 },
        { slideId: "custom_unknown", displayOrder: 4 },
      ],
    })];
    const slides = [
      slide({ slideKey: "slide_04_president_announcement_1", label: "President Spot (Our Name)" }),
      slide({ slideKey: "custom_welcome", label: "Welcome Back" }),
      slide({ slideKey: "slide_05_title_sponsor", label: "   " }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders: [], slides }).rows[0];
    expect(row.linkedSlides).toEqual(["President Spot (Our Name)", "Title Sponsor", "Welcome Back", "custom_unknown"]);
  });

  it("orders links by their display order", () => {
    const roles = [role({ id: "r", name: "President", slideMappings: [
      { slideId: "custom_b", displayOrder: 2 }, { slideId: "custom_a", displayOrder: 1 },
    ] })];
    expect(buildAssignmentsExportModel({ roles, holders: [], slides: [] }).rows[0].linkedSlides).toEqual(["custom_a", "custom_b"]);
  });
});

describe("D3-MODEL omits archived links", () => {
  it("drops archived slide links, keeps the rest, and marks a disabled slide", () => {
    const roles = [role({
      id: "r", name: "President",
      slideMappings: [
        { slideId: "custom_old", displayOrder: 1 },
        { slideId: "custom_off", displayOrder: 2 },
        { slideId: "custom_on", displayOrder: 3 },
      ],
    })];
    const slides = [
      slide({ slideKey: "custom_old", label: "Old Slide", isArchived: true, isEnabled: false }),
      slide({ slideKey: "custom_off", label: "Switched Off", isEnabled: false }),
      slide({ slideKey: "custom_on", label: "Live", isArchived: false }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders: [], slides }).rows[0];
    expect(row.linkedSlides).toEqual(["Switched Off [Disabled]", "Live"]);
  });
});

describe("D3-MODEL marks inactive holders and unassigned roles", () => {
  const roles = [
    role({ id: "empty", name: "Empty Role", frequency: "WEEKLY" }),
    role({ id: "team", name: "Team Role", frequency: "MONTHLY", allowMultiple: true }),
    role({ id: "gone", name: "Gone Role", frequency: "TENURE", isActive: false }),
  ];

  it("shows Unassigned for a role with no holder, for active and inactive roles alike", () => {
    const rows = buildAssignmentsExportModel({ roles, holders: [], slides: [] }).rows;
    expect(rows.map((row) => row.holders)).toEqual([["Unassigned"], ["Unassigned"], ["Unassigned"]]);
    expect(rows.map((row) => row.holderCount)).toEqual([0, 0, 0]);
    expect(rows.map((row) => row.roleStatus)).toEqual(["Active", "Active", "Inactive"]);
    expect(rows.map((row) => row.allowsSeveral)).toEqual(["No", "Yes", "No"]);
    expect(rows.map((row) => row.frequency)).toEqual(["Weekly", "Monthly", "Tenure"]);
  });

  it("flags a holder who is inactive in BNI as not on the slides and counts only active holders", () => {
    const holders = [
      holder({ roleDefinitionId: "team", memberName: "Ravi Menon", memberInactive: true, isPrimary: true }),
      holder({ roleDefinitionId: "team", memberName: "Asha Rao", order: 1, title: "Co-Host" }),
    ];
    const row = buildAssignmentsExportModel({ roles, holders, slides: [] }).rows[1];
    expect(row.holders).toEqual(["Ravi Menon [Inactive in BNI - Not on Slides]", "Asha Rao (Co-Host)"]);
    expect(row.holderCount).toBe(2);
    expect(row.activeHolders).toBe(1);
  });
});

describe("D3-MODEL builds the CSV file text", () => {
  it("writes the header, one line per role, counts, and guards a hostile role name", () => {
    const roles = [
      role({ id: "a", name: "=SUM(1,2)", frequency: "WEEKLY", displayOrder: 1, allowMultiple: true, slideMappings: [
        { slideId: "slide_05_title_sponsor", displayOrder: 1 }, { slideId: "custom_off", displayOrder: 2 },
      ] }),
      role({ id: "b", name: "Treasurer", frequency: "TENURE", displayOrder: 1 }),
    ];
    const holders = [
      holder({ roleDefinitionId: "a", memberName: "Asha Rao", isPrimary: true, title: 'The "Boss", Jr' }),
      holder({ roleDefinitionId: "a", memberName: "@evil", order: 1, memberInactive: true }),
    ];
    const slides = [slide({ slideKey: "custom_off", label: "Off Slide", isEnabled: false })];
    const csv = buildAssignmentsCsv({ roles, holders, slides });
    expect(csv).toBe(
      "\u{FEFF}"
      + `${ASSIGNMENTS_CSV_HEADERS.join(",")}\r\n`
      + `"'=SUM(1,2)",Weekly,Active,Yes,"Asha Rao (The ""Boss"", Jr); @evil [Inactive in BNI - Not on Slides]",2,1,Title Sponsor; Off Slide [Disabled],2\r\n`
      + "Treasurer,Tenure,Active,No,Unassigned,0,0,,0\r\n",
    );
    expect(ASSIGNMENTS_CSV_HEADERS).toHaveLength(9);
  });

  it("guards a holder cell that starts with a formula marker", () => {
    const roles = [role({ id: "a", name: "Treasurer" })];
    const holders = [holder({ roleDefinitionId: "a", memberName: "=cmd|' /C calc'!A0" })];
    const line = buildAssignmentsCsv({ roles, holders, slides: [] }).split("\r\n")[1];
    expect(line).toBe("Treasurer,Tenure,Active,No,'=cmd|' /C calc'!A0,1,1,,0");
  });

  it("keeps member names exactly as stored and adds only the formula guard in the CSV", () => {
    const roles = [
      role({ id: "a", name: "Treasurer", displayOrder: 1 }),
      role({ id: "b", name: "Secretary", displayOrder: 2 }),
    ];
    const holders = [
      holder({ roleDefinitionId: "a", memberName: "  李雷  ", isPrimary: true }),
      holder({ roleDefinitionId: "a", memberName: "નામ Zoë García ", order: 1 }),
      holder({ roleDefinitionId: "b", memberName: "  =Ravi", isPrimary: true }),
    ];
    const input = { roles, holders, slides: [] };
    expect(buildAssignmentsExportModel(input).rows.map((row) => row.holders)).toEqual([
      ["  李雷  ", "નામ Zoë García "],
      ["  =Ravi"],
    ]);
    const lines = buildAssignmentsCsv(input).split("\r\n");
    expect(lines[1]).toBe("Treasurer,Tenure,Active,No,  李雷  ; નામ Zoë García ,2,2,,0");
    expect(lines[2]).toBe("Secretary,Tenure,Active,No,'  =Ravi,1,1,,0");
  });

  it("names the file from the chapter slug and the UTC date", () => {
    const at = new Date(86_399_999); // last millisecond of epoch day 0: the UTC stamp is still that day
    expect(assignmentsCsvFileName("kronos", at)).toBe("assignments-kronos-1970-01-01.csv");
    expect(assignmentsCsvFileName("Kronos / BNI", at)).toBe("assignments-kronos-bni-1970-01-01.csv");
    expect(assignmentsCsvFileName(undefined, at)).toBe("assignments-chapter-1970-01-01.csv");
    expect(assignmentsCsvFileName("நிலா", at)).toBe("assignments-chapter-1970-01-01.csv");
  });
});

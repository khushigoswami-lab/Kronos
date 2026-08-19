import { describe, it, expect } from "vitest";
import { attendanceReportCsv } from "../attendance-report";

describe("attendanceReportCsv", () => {
  it("emits a CSV of present/absent/sub for the meeting date", () => {
    const csv = attendanceReportCsv("2026-08-19", [
      { name: "Ada Lovelace", company: "Tech", status: "PRESENT" },
      { name: "Alan, Turing", company: "Math", status: "ABSENT" },
      { name: "Grace Hopper", company: "Navy", status: "SUB" },
    ]);
    expect(csv).toContain("Meeting date,2026-08-19");
    expect(csv).toContain("Name,Company,Status");
    expect(csv).toContain('"Alan, Turing",Math,ABSENT');
    expect(csv).toContain("Grace Hopper,Navy,SUB");
  });
});

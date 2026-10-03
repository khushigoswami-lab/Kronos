import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const schema = readFileSync(join(process.cwd(), "prisma/schema.prisma"), "utf8");

describe("ProfileAccessGrant schema handoff", () => {
  it("is an add-only retained audit grant bound to one OTP", () => {
    expect(schema).toMatch(/model ProfileAccessGrant[\s\S]*profileOtpId\s+String\s+@unique/);
    expect(schema).toMatch(/model ProfileAccessGrant[\s\S]*nonceHash\s+String\s+@unique/);
    expect(schema).toMatch(/model ProfileAccessGrant[\s\S]*recipientHash\s+String/);
    expect(schema).toMatch(/model ProfileAccessGrant[\s\S]*finalSubmissionId\s+String\?/);
    expect(schema).toMatch(/model ProfileAccessGrant[\s\S]*chapter\s+Chapter\s+@relation\(fields: \[chapterId\], references: \[id\], onDelete: Restrict\)/);
    expect(schema).toMatch(/model ProfileAccessGrant[\s\S]*member\s+Member\s+@relation\(fields: \[memberId\], references: \[id\], onDelete: Restrict\)/);
    expect(schema).toMatch(/model ProfileAccessGrant[\s\S]*profileOtp\s+ProfileOtp\s+@relation\(fields: \[profileOtpId\], references: \[id\], onDelete: Restrict\)/);
    expect(schema).toMatch(/@@index\(\[chapterId, memberId, purpose, expiresAt\]\)/);
    expect(schema).toMatch(/@@index\(\[memberId, createdAt\]\)/);
  });
});

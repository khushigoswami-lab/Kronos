import type { Prisma } from "@prisma/client";

// The deployed MemberProfile columns are NOT NULL.  Keep this as a compiler
// contract: removing either canonical display name must become a type error.
// @ts-expect-error MemberProfile creation requires both canonical display names.
export const firstProfileWithoutDisplayNames: Prisma.MemberProfileCreateInput = {
  member: { connect: { id: "member-first-profile" } },
};
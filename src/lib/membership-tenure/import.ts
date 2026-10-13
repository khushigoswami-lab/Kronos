import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { parseMembershipTenure } from "./parser";

export const tenureRowSchema = z.object({
  firstName: z.string().trim().min(1).max(200),
  lastName: z.string().trim().min(1).max(200),
  cumulativeLength: z.string().max(200),
  sourceLine: z.number().int().positive().optional(),
}).strict();
export type TenureRow = z.infer<typeof tenureRowSchema>;

export const tenureManifestSchema = z.object({
  sourceLine: z.number().int().positive(),
  firstName: z.string(),
  lastName: z.string(),
  cumulativeLength: z.string(),
  memberId: z.string().nullable(),
  previousBniTotalMonths: z.number().int().nullable(),
  previousUpdatedAt: z.string().nullable(),
  importedMonths: z.number().int().nullable(),
  status: z.enum(["matched", "unmatched", "ambiguous", "refused", "duplicate"]),
  candidateMemberIds: z.array(z.string()),
  reason: z.string().nullable(),
}).strict();
export type TenureManifestRow = z.infer<typeof tenureManifestSchema>;

export const tenureImportBodySchema = z.object({
  mode: z.enum(["dryRun", "apply"]),
  rows: z.array(tenureRowSchema).min(1).max(1000),
  reviewedManifest: z.array(tenureManifestSchema).max(1000).optional(),
}).strict().refine(body => body.mode !== "apply" || body.reviewedManifest !== undefined, {
  message: "Apply requires the reviewed dryRun manifest", path: ["reviewedManifest"],
});

type ImportMember = {
  id: string; chapterId: string; status: string; firstName: string; lastName: string;
  bniTotalMonths: number | null; updatedAt: Date;
};

/** House rule: outer trim, case preserved, ACTIVE and chapter only; no aliases. */
export function planMembershipTenureImport(
  chapterId: string, rows: TenureRow[], members: ImportMember[],
): TenureManifestRow[] {
  const active = members.filter(m => m.chapterId === chapterId && m.status === "ACTIVE");
  const manifest = rows.map((row, index): TenureManifestRow => {
    const firstName = row.firstName.trim(), lastName = row.lastName.trim();
    const parsed = parseMembershipTenure(row.cumulativeLength);
    const candidates = active.filter(m => m.firstName.trim() === firstName && m.lastName.trim() === lastName);
    const candidateMemberIds = candidates.map(m => m.id).sort();
    const member = candidates.length === 1 ? candidates[0] : null;
    return {
      sourceLine: row.sourceLine ?? index + 1, firstName, lastName,
      cumulativeLength: row.cumulativeLength, memberId: member?.id ?? null,
      previousBniTotalMonths: member?.bniTotalMonths ?? null,
      previousUpdatedAt: member?.updatedAt.toISOString() ?? null,
      importedMonths: parsed.ok ? parsed.months : null,
      status: !parsed.ok ? "refused" : candidates.length === 0 ? "unmatched" : candidates.length > 1 ? "ambiguous" : "matched",
      candidateMemberIds, reason: parsed.ok ? null : parsed.reason,
    };
  });
  const counts = new Map<string, number>();
  for (const row of manifest) {
    if (row.status === "matched" && row.memberId) counts.set(row.memberId, (counts.get(row.memberId) ?? 0) + 1);
  }
  for (const row of manifest) {
    if (row.status === "matched" && row.memberId && counts.get(row.memberId)! > 1) {
      row.status = "duplicate";
      row.reason = "Multiple source rows target the same member; all skipped";
    }
  }
  return manifest;
}

export class TenureImportConflict extends Error {}

/** Replan inside the serializable transaction and compare the entire reviewed manifest. */
export async function importMembershipTenure(
  db: PrismaClient, chapterId: string, body: z.infer<typeof tenureImportBodySchema>,
) {
  return db.$transaction(async tx => {
    const members = await tx.member.findMany({
      where: { chapterId, status: "ACTIVE" },
      select: { id: true, chapterId: true, status: true, firstName: true, lastName: true, bniTotalMonths: true, updatedAt: true },
    });
    const manifest = planMembershipTenureImport(chapterId, body.rows, members);
    if (body.mode === "apply" && JSON.stringify(body.reviewedManifest) !== JSON.stringify(manifest)) {
      throw new TenureImportConflict("Reviewed manifest no longer matches; run dryRun and review again");
    }
    const undo: Array<{ memberId: string; previousBniTotalMonths: number | null; importedMonths: number; appliedUpdatedAt: string }> = [];
    if (body.mode === "apply") {
      for (const row of manifest) {
        if (row.status !== "matched" || !row.memberId || row.importedMonths === null) continue;
        const member = members.find(m => m.id === row.memberId)!;
        const updated = await tx.member.updateMany({
          where: { id: member.id, chapterId, status: "ACTIVE", firstName: member.firstName, lastName: member.lastName,
            bniTotalMonths: row.previousBniTotalMonths, updatedAt: member.updatedAt },
          data: { bniTotalMonths: row.importedMonths },
        });
        if (updated.count !== 1) throw new TenureImportConflict("Member changed; entire import rolled back");
        const receipt = await tx.member.findUniqueOrThrow({ where: { id: member.id }, select: { updatedAt: true } });
        undo.push({ memberId: member.id, previousBniTotalMonths: row.previousBniTotalMonths,
          importedMonths: row.importedMonths, appliedUpdatedAt: receipt.updatedAt.toISOString() });
      }
    }
    return { chapterId, mode: body.mode, manifest, appliedCount: undo.length, undo };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 });
}

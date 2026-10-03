import { PrismaClient } from "@prisma/client";
import { loadLegacyEntitlementClassifications } from "../../src/lib/billing/legacy-entitlement-loader";
import { buildLegacyEntitlementDryRunReport } from "../../src/lib/billing/legacy-entitlement-report";

function resolveAt(value: string | undefined): Date {
  const at = value ? new Date(value) : new Date();
  if (Number.isNaN(at.getTime())) throw new TypeError("--at must be an ISO timestamp");
  return at;
}

async function main(): Promise<void> {
  const atIndex = process.argv.indexOf("--at");
  const at = resolveAt(atIndex >= 0 ? process.argv[atIndex + 1] : undefined);
  const prisma = new PrismaClient();
  try {
    const settings = await prisma.platformSettings.findUnique({ where: { id: "singleton" }, select: { gracePeriodDays: true } });
    const classifications = await loadLegacyEntitlementClassifications({
      prisma,
      now: at,
      graceDays: settings?.gracePeriodDays ?? 2,
    });
    process.stdout.write(`${JSON.stringify(buildLegacyEntitlementDryRunReport(classifications), null, 2)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "legacy entitlement classification failed"}\n`);
  process.exitCode = 1;
});

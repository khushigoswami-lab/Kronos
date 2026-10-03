import { readFile, writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { HISTORICAL_REFERENCES, historicalRecoveryHash, readHistoricalRecoveryState, recoverHistoricalCheckouts, } from "../../src/lib/billing/historical-checkout-recovery";
/** Operator-only CLI. Provider facts are supplied by a separately reviewed manifest. */
async function main(): Promise<void> {
    const args = process.argv.slice(2);
    const option = (name: string) => {
        const index = args.indexOf(name);
        return index < 0 ? undefined : args[index + 1];
    };
    const allowed = new Set(["--manifest", "--reviewed-hash", "--snapshot-out", "--apply"]);
    for (let i = 0; i < args.length; i++) {
        if (!allowed.has(args[i]) || args.indexOf(args[i]) !== i)
            throw new Error("Invalid or duplicated option");
        if (args[i] !== "--apply" && (!args[++i] || args[i].startsWith("--")))
            throw new Error("Missing option value");
    }
    if (!process.env.DATABASE_URL)
        throw new Error("An explicit DATABASE_URL is required");
    const snapshotOut = option("--snapshot-out");
    const manifestPath = option("--manifest");
    const reviewedHash = option("--reviewed-hash");
    if (snapshotOut ? manifestPath || reviewedHash || args.includes("--apply") : !manifestPath || !/^[a-f0-9]{64}$/.test(reviewedHash ?? "")) {
        throw new Error("Use --snapshot-out alone, or --manifest and --reviewed-hash with optional --apply");
    }
    const db = new PrismaClient();
    try {
        if (snapshotOut) {
            const states = await db.$transaction(async (tx) => {
                const rows = [];
                for (const referenceId of HISTORICAL_REFERENCES) {
                    const state = await readHistoricalRecoveryState(tx, referenceId);
                    rows.push({ referenceId, expectedStateHash: historicalRecoveryHash(state), acceptedPayloadHash: historicalRecoveryHash(state.checkout.payload), state });
                }
                return rows;
            }, { isolationLevel: "RepeatableRead" });
            const snapshot = { version: "HISTORICAL_CHECKOUT_SOURCE_V1", capturedAt: new Date().toISOString(), states };
            // Exclusive creation prevents accidental overwrite; the parent directory must have protected ACLs.
            await writeFile(snapshotOut, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: "wx", mode: 0o600 });
            process.stdout.write(`${JSON.stringify({ state: "SNAPSHOT_WRITTEN", sourceManifestHash: historicalRecoveryHash(snapshot), orders: states.length })}\n`);
            return;
        }
        const manifest: unknown = JSON.parse(await readFile(manifestPath!, "utf8"));
        const result = await recoverHistoricalCheckouts(db, manifest, { expectedManifestHash: reviewedHash!, apply: args.includes("--apply") });
        // Results contain only bounded reason codes, reference IDs, hashes and integer allocations.
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        if (result.state === "HOLD")
            process.exitCode = 2;
    }
    finally {
        await db.$disconnect();
    }
}
void main().catch(() => {
    // Prisma/file errors can include customer records or connection details. Keep them out of stdout/stderr.
    process.stderr.write("Historical recovery failed; no successful transaction is confirmed. Inspect protected evidence before retry.\n");
    process.exitCode = 1;
});

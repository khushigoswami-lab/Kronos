// @vitest-environment node
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, realpathSync, rmSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HISTORICAL_REFERENCES, historicalRecoveryHash as hash, readHistoricalRecoveryState, recoverHistoricalCheckouts, type HistoricalRecoveryManifest } from "../historical-checkout-recovery";
import { settlePurchase } from "../purchase-service";
const url = process.env.BNI_HISTORICAL_RECOVERY_TEST_DATABASE_URL;
if (url) {
    const target = new URL(url);
    if (target.hostname !== "127.0.0.1" || target.port !== "54568" || !/^\/bni_legacy_recovery_review_[a-z0-9_]+$/.test(target.pathname))
        throw new Error("Explicit owned historical review fixture required");
}
const db = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
const now = new Date();
now.setUTCMilliseconds(0);
const end = new Date(now);
end.setUTCMonth(end.getUTCMonth() + 6);
let manifest: HistoricalRecoveryManifest;
let unrelated: unknown;
let preservedPpt: {
    id: string;
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
};
let voucherId: string;
const assess = (value: unknown = manifest, apply = false) => recoverHistoricalCheckouts(db, value, { expectedManifestHash: hash(value), apply, now });
const counts = async () => ({ quote: await db.checkoutQuote.count(), attempts: await db.paymentAttempt.count(), payments: await db.subscriptionPayment.count(), audit: await db.subscriptionEntitlementAudit.count(), event: await db.checkoutEvent.count() });
beforeAll(async () => {
    if (!url)
        return;
    const actor = await db.user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "blocked", firstName: "Fixture", lastName: "Operator", role: "SUPER_ADMIN" } });
    const modules = await Promise.all(["ppt", "traffic-lights"].map(key => db.module.create({ data: { key, name: key, pricePerMemberPerTenure: "99999" } })));
    const orders: HistoricalRecoveryManifest["orders"] = [];
    for (let i = 0; i < 2; i++) {
        const chapter = await db.chapter.create({ data: { name: "Synthetic historical recovery", slug: `history-${randomUUID()}`, seatCeiling: i ? 100 : 90 } });
        const admin = await db.user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "blocked", firstName: "Fixture", lastName: "Customer", chapterId: chapter.id, role: "CHAPTER_ADMIN", status: i ? "INACTIVE" : "ACTIVE", activationPending: !!i } });
        const selected = i ? modules : [modules[0]];
        if (!i) {
            const dates = { currentPeriodStart: new Date("2026-09-25T13:04:12.953Z"), currentPeriodEnd: new Date("2027-03-25T13:04:12.953Z") };
            preservedPpt = await db.chapterModuleSubscription.create({ data: { chapterId: chapter.id, moduleId: modules[0].id, status: "EXPIRED", ...dates } });
            unrelated = await db.chapterModuleSubscription.create({ data: { chapterId: chapter.id, moduleId: modules[1].id, status: "ACTIVE", ...dates } });
        }
        const referenceId = HISTORICAL_REFERENCES[i];
        const sessionId = `synthetic-session-${i}`;
        const payload = { chapterId: chapter.id, moduleKeys: selected.map(m => m.key), seatCount: i ? 100 : 90, isSeatUpgrade: false, newSeatCeiling: null, trialTenureMonths: null, appliedVoucher: i ? "TEST1RS" : "TEST", voucherApplicableModules: null, voucherDiscountType: "FIXED_TOTAL", voucherDiscountValue: 1, unitPrices: selected.map(m => ({ key: m.key, price: m.key === "ppt" ? 150 : 72 })) };
        await db.pendingCheckout.create({ data: { referenceId, chapterId: chapter.id, customerEmail: admin.email, paymentsSessionId: sessionId, payload, totalAmount: "1.00", createdAt: new Date(now.getTime() - 86400000) } });
        const provider = { provider: "zoho" as const, environment: "live" as const, accountId: "synthetic-account", apiBase: "https://payments.zoho.in/api/v1", referenceId, chapterId: chapter.id, customerEmail: admin.email, sessionId, paymentId: `synthetic-payment-${i}`, sessionStatus: "succeeded" as const, paymentStatus: "succeeded" as const, amountPaise: 100 as const, currency: "INR" as const, processedAt: new Date(now.getTime() - 3600000).toISOString(), sessionResponseHash: "1".repeat(64), paymentResponseHash: "2".repeat(64) };
        if (i)
            voucherId = (await db.voucher.create({ data: { code: "TEST1RS", discountType: "FIXED_TOTAL", discountValue: 1, usedCount: 6 } })).id;
        orders.push({ referenceId, expectedStateHash: hash(await readHistoricalRecoveryState(db, referenceId)), acceptedPayloadHash: hash(payload), providerFactsHash: hash(provider), provider, effects: selected.map(m => ({ key: m.key as "ppt" | "traffic-lights", moduleId: m.id, effect: i ? "CREATE_MISSING" : "ACTIVATE_EXISTING_KEEP_PERIOD", subscriptionId: i ? null : preservedPpt.id, periodStart: i ? now.toISOString() : preservedPpt.currentPeriodStart.toISOString(), periodEnd: i ? end.toISOString() : preservedPpt.currentPeriodEnd.toISOString() })), activation: { userId: admin.id, effect: i ? "ACTIVATE_EXISTING" : "PRESERVE" }, voucher: { effect: "PRESERVE", voucherId: null, expectedUsedCount: null, evidenceHash: "3".repeat(64) } });
    }
    orders[1].voucher = { effect: "INCREMENT_ONCE", voucherId, expectedUsedCount: 6, evidenceHash: "3".repeat(64) };
    manifest = { version: "HISTORICAL_CHECKOUT_RECOVERY_V1", actorUserId: actor.id, sourceManifestHash: "4".repeat(64), recoveryAt: now.toISOString(), expiresAt: new Date(now.getTime() + 3600000).toISOString(), policy: { sourceCommit: "5".repeat(40), sourceFileHash: "6".repeat(64), settingsSnapshotHash: "7".repeat(64), tenureMonths: 6, policy: "ORIGINAL_PROVISIONING_AT_REVIEWED_RECOVERY_TIME", allocationPolicy: "LEGACY_RECOVERY_LARGEST_REMAINDER_V1" }, orders };
});
afterAll(() => db.$disconnect());
describe.skipIf(!url).sequential("audited historical recovery on owned PostgreSQL", () => {
    it("dry-runs accepted price snapshots without changing any persisted state", async () => {
        const before = await counts();
        const result = await assess();
        expect(result.state).toBe("READY");
        expect(await counts()).toEqual(before);
        for (const order of manifest.orders)
            expect(hash(await readHistoricalRecoveryState(db, order.referenceId))).toBe(order.expectedStateHash);
        expect((await db.voucher.findUniqueOrThrow({ where: { id: voucherId } })).usedCount).toBe(6);
    });
    it("holds changed reviewed hashes, missing provider facts and foreign authoritative binding", async () => {
        expect((await recoverHistoricalCheckouts(db, manifest, { expectedManifestHash: "0".repeat(64), apply: true, now })).state).toBe("HOLD");
        const incomplete = structuredClone(manifest);
        delete (incomplete.orders[0].provider as Partial<typeof incomplete.orders[0]["provider"]>).accountId;
        expect((await assess(incomplete, true)).state).toBe("HOLD");
        const foreign = structuredClone(manifest);
        foreign.orders[0].provider.chapterId = randomUUID();
        foreign.orders[0].providerFactsHash = hash(foreign.orders[0].provider);
        expect((await assess(foreign, true)).state).toBe("HOLD");
        expect((await counts()).quote).toBe(0);
    });
    it("denies a pending operator and preserves source state on explicit policy mismatch", async () => {
        await db.user.update({ where: { id: manifest.actorUserId }, data: { activationPending: true } });
        try {
            expect((await assess(manifest, true)).state).toBe("HOLD");
        }
        finally {
            await db.user.update({ where: { id: manifest.actorUserId }, data: { activationPending: false } });
        }
        const guessed = structuredClone(manifest);
        guessed.orders[1].effects[0].periodStart = guessed.orders[1].provider.processedAt;
        expect((await assess(guessed, true)).state).toBe("HOLD");
        expect((await counts()).payments).toBe(0);
        const wrongCounter = structuredClone(manifest);
        wrongCounter.orders[1].voucher.expectedUsedCount = 5;
        expect((await assess(wrongCounter, true)).state).toBe("HOLD");
    });
    it("holds missing accepted quantities without guessing and rolls back a reused provider identity", async () => {
        const order = manifest.orders[0];
        const original = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId: order.referenceId } });
        try {
            const payload = { ...(original.payload as Record<string, unknown>), unitPrices: null };
            await db.pendingCheckout.update({ where: { referenceId: order.referenceId }, data: { payload } });
            const missing = structuredClone(manifest);
            missing.orders[0].acceptedPayloadHash = hash(payload);
            missing.orders[0].expectedStateHash = hash(await readHistoricalRecoveryState(db, order.referenceId));
            expect((await assess(missing, true)).state).toBe("HOLD");
        }
        finally {
            await db.pendingCheckout.update({ where: { referenceId: order.referenceId }, data: { payload: original.payload!, updatedAt: original.updatedAt } });
        }
        const reused = structuredClone(manifest);
        reused.orders[1].provider.paymentId = reused.orders[0].provider.paymentId;
        reused.orders[1].providerFactsHash = hash(reused.orders[1].provider);
        expect((await assess(reused, true)).state).toBe("HOLD");
        expect(await counts()).toEqual({ quote: 0, attempts: 0, payments: 0, audit: 0, event: 0 });
        expect((await recoverHistoricalCheckouts(db, manifest, { expectedManifestHash: hash(manifest), apply: true, now: new Date(now.getTime() + 7200000) })).state).toBe("HOLD");
    });
    it("rolls back imported quotes, allocations and grants when the final ledger write fails", async () => {
        await db.$executeRawUnsafe(`CREATE FUNCTION reviewer_reject_recovery_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic receipt failure'; END; $$`);
        await db.$executeRawUnsafe(`CREATE TRIGGER reviewer_reject_recovery_event BEFORE INSERT ON "CheckoutEvent" FOR EACH ROW EXECUTE FUNCTION reviewer_reject_recovery_event()`);
        try {
            await expect(assess(manifest, true)).rejects.toThrow();
            expect(await counts()).toEqual({ quote: 0, attempts: 0, payments: 0, audit: 0, event: 0 });
        }
        finally {
            await db.$executeRawUnsafe(`DROP TRIGGER reviewer_reject_recovery_event ON "CheckoutEvent"`);
            await db.$executeRawUnsafe(`DROP FUNCTION reviewer_reject_recovery_event()`);
        }
    });
    it("serializes competing apply, preserves original periods/unrelated grants and allocates only actual collection", async () => {
        const results = await Promise.all([assess(manifest, true), assess(manifest, true)]);
        expect(results.some(r => r.state === "APPLIED")).toBe(true);
        const replay = await assess(manifest, true);
        expect(replay.state).toBe("REPLAYED");
        expect(await counts()).toEqual({ quote: 2, attempts: 2, payments: 3, audit: 3, event: 2 });
        expect(await db.chapterModuleSubscription.findUnique({ where: { id: preservedPpt.id } })).toMatchObject({ status: "ACTIVE", currentPeriodStart: preservedPpt.currentPeriodStart, currentPeriodEnd: preservedPpt.currentPeriodEnd });
        expect(await db.chapterModuleSubscription.findUnique({ where: { id: (unrelated as {
                    id: string;
                }).id } })).toEqual(unrelated);
        const payments = await db.subscriptionPayment.findMany({ orderBy: { gatewayPaymentId: "asc" } });
        expect(payments.map(p => p.amount.toString())).toEqual(["1", "0.68", "0.32"]);
        expect(await db.user.findUnique({ where: { id: manifest.orders[1].activation.userId }, select: { status: true, activationPending: true } })).toEqual({ status: "ACTIVE", activationPending: false });
        expect((await db.voucher.findUniqueOrThrow({ where: { id: voucherId } })).usedCount).toBe(7);
    });
    it("keeps imported accepted quote immutable and refuses a changed replay manifest", async () => {
        const quote = await db.checkoutQuote.findFirstOrThrow();
        await expect(db.checkoutQuote.update({ where: { id: quote.id }, data: { immutablePayload: {} } })).rejects.toThrow();
        await expect(db.checkoutQuote.delete({ where: { id: quote.id } })).rejects.toThrow();
        const changed = structuredClone(manifest);
        changed.sourceManifestHash = "9".repeat(64);
        expect((await assess(changed, true)).state).toBe("HOLD");
        expect((await counts()).payments).toBe(3);
    });
    it("rejects actual imported quotes in modern settlement without duplicating fulfillment", async () => {
        const before = await counts();
        for (const order of manifest.orders)
            await expect(settlePurchase(db, order.referenceId, undefined, now)).rejects.toMatchObject({ status: 409 });
        expect(await counts()).toEqual(before);
    });
    it("executes the operator CLI with redacted output and exclusive protected snapshot creation", () => {
        const fixtureParent = realpathSync(tmpdir());
        const directory = realpathSync(mkdtempSync(join(fixtureParent, "bni-historical-cli-")));
        try {
        const manifestPath = join(directory, "synthetic-manifest.json");
        const snapshotPath = join(directory, "synthetic-snapshot.json");
        writeFileSync(manifestPath, JSON.stringify(manifest));
        const run = (...args: string[]) => spawnSync(process.execPath, ["node_modules/ts-node/dist/bin.js", "--transpile-only", "--compiler-options", JSON.stringify({ module: "CommonJS", moduleResolution: "node" }), "scripts/billing/recover-historical-checkouts.ts", ...args], { env: { ...process.env, DATABASE_URL: url! }, encoding: "utf8" });
        const replay = run("--manifest", manifestPath, "--reviewed-hash", hash(manifest), "--apply");
        expect(replay.status).toBe(0);
        expect(JSON.parse(replay.stdout).state).toBe("REPLAYED");
        expect(replay.stdout).not.toContain(manifest.orders[0].provider.customerEmail);
        expect(replay.stdout).not.toContain("synthetic-payment");
        expect(replay.stderr).toBe("");
        const wrong = run("--manifest", manifestPath, "--reviewed-hash", "0".repeat(64));
        expect(wrong.status).toBe(2);
        expect(JSON.parse(wrong.stdout).state).toBe("HOLD");
        expect(run("--snapshot-out", snapshotPath).status).toBe(0);
        const snapshot = readFileSync(snapshotPath, "utf8");
        expect(JSON.parse(snapshot).states).toHaveLength(2);
        expect(run("--snapshot-out", snapshotPath).status).toBe(1);
        expect(readFileSync(snapshotPath, "utf8")).toBe(snapshot);
        } finally {
            // Delete only this invocation's captured mkdtemp directory, after verifying its final target.
            const cleanupTarget = realpathSync(directory);
            if (cleanupTarget !== directory || dirname(cleanupTarget) !== fixtureParent || !basename(cleanupTarget).startsWith("bni-historical-cli-")) throw new Error("CLI fixture cleanup ownership mismatch");
            rmSync(cleanupTarget, { recursive: true });
        }
        expect(existsSync(directory)).toBe(false);
    }, 30000);
});

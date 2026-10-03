import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
export const HISTORICAL_REFERENCES = ["ORD-8ECCD00E5137712D", "ORD-6F3D5CCD3EFB7D2B"] as const;
export function historicalRecoveryHash(value: unknown): string {
    const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, x]) => [k, sort(x)])) : v;
    return createHash("sha256").update(JSON.stringify(sort(JSON.parse(JSON.stringify(value))))).digest("hex");
}
function money(value: string | number): bigint {
    const text = String(value);
    if (!/^\d+(\.\d{1,2})?$/.test(text))
        throw new Error("Exact nonnegative INR with at most two decimal places required");
    const [whole, fraction = ""] = text.split(".");
    return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}
export function allocateHistoricalPaise(lines: {
    key: string;
    unitPriceInr: string;
    seats: number;
}[], total: number) {
    if (!lines.length || new Set(lines.map(x => x.key)).size !== lines.length || !Number.isSafeInteger(total) || total < 0)
        throw new Error("Invalid historical allocation");
    const rows = lines.map(line => {
        if (!line.key || !Number.isSafeInteger(line.seats) || line.seats < 1)
            throw new Error("Invalid accepted quantity");
        const weight = money(line.unitPriceInr) * BigInt(line.seats);
        if (weight <= BigInt(0) || weight > BigInt(Number.MAX_SAFE_INTEGER))
            throw new Error("Invalid accepted weight");
        return { key: line.key, weight, paid: BigInt(0), remainder: BigInt(0) };
    }).sort((a, b) => a.key.localeCompare(b.key));
    const sum = rows.reduce((n, r) => n + r.weight, BigInt(0));
    if (BigInt(total) > sum)
        throw new Error("Collected amount exceeds accepted cart");
    for (const row of rows) {
        row.paid = BigInt(total) * row.weight / sum;
        row.remainder = BigInt(total) * row.weight % sum;
    }
    let residual = BigInt(total) - rows.reduce((n, r) => n + r.paid, BigInt(0));
    for (const row of [...rows].sort((a, b) => a.remainder === b.remainder ? a.key.localeCompare(b.key) : a.remainder > b.remainder ? -1 : 1)) {
        if (residual === BigInt(0))
            break;
        row.paid++;
        residual--;
    }
    return rows.map(r => ({ key: r.key, preVoucherPaise: Number(r.weight), paidPaise: Number(r.paid) }));
}
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export function sumHistoricalAcceptedPaise(allocations: { preVoucherPaise: number }[]): bigint {
    return allocations.reduce((sum, allocation) => sum + BigInt(allocation.preVoucherPaise), BigInt(0));
}
const timestamp = z.string().datetime();
const providerSchema = z.object({ provider: z.literal("zoho"), environment: z.literal("live"), accountId: z.string().min(1), apiBase: z.string().url(), referenceId: z.enum(HISTORICAL_REFERENCES), chapterId: z.string().uuid(), customerEmail: z.string().email(), sessionId: z.string().min(1), paymentId: z.string().min(1), sessionStatus: z.literal("succeeded"), paymentStatus: z.literal("succeeded"), amountPaise: z.literal(100), currency: z.literal("INR"), processedAt: timestamp, sessionResponseHash: hash, paymentResponseHash: hash }).strict();
const effectSchema = z.object({ key: z.enum(["ppt", "traffic-lights"]), moduleId: z.string().uuid(), effect: z.enum(["PRESERVE_EXISTING", "ACTIVATE_EXISTING_KEEP_PERIOD", "CREATE_MISSING"]), subscriptionId: z.string().uuid().nullable(), periodStart: timestamp, periodEnd: timestamp }).strict();
const acceptedPayloadSchema = z.object({
    chapterId: z.string().uuid(), moduleKeys: z.array(z.enum(["ppt", "traffic-lights"])).min(1).max(2),
    unitPrices: z.array(z.object({ key: z.enum(["ppt", "traffic-lights"]), price: z.union([z.string(), z.number()]).refine(value => /^\d+(\.\d{1,2})?$/.test(String(value))) })).min(1).max(2),
    seatCount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), isSeatUpgrade: z.literal(false),
    newSeatCeiling: z.null(), trialTenureMonths: z.null(), voucherApplicableModules: z.null(),
    appliedVoucher: z.string().min(1), voucherDiscountType: z.literal("FIXED_TOTAL"),
    voucherDiscountValue: z.union([z.literal(1), z.literal("1"), z.literal("1.00")]),
}).passthrough();
export const historicalRecoveryManifestSchema = z.object({
    version: z.literal("HISTORICAL_CHECKOUT_RECOVERY_V1"), actorUserId: z.string().uuid(), sourceManifestHash: hash,
    recoveryAt: timestamp, expiresAt: timestamp,
    policy: z.object({ sourceCommit: z.string().regex(/^[a-f0-9]{40}$/), sourceFileHash: hash, settingsSnapshotHash: hash, tenureMonths: z.literal(6), policy: z.literal("ORIGINAL_PROVISIONING_AT_REVIEWED_RECOVERY_TIME"), allocationPolicy: z.literal("LEGACY_RECOVERY_LARGEST_REMAINDER_V1") }).strict(),
    orders: z.array(z.object({ referenceId: z.enum(HISTORICAL_REFERENCES), expectedStateHash: hash, acceptedPayloadHash: hash, providerFactsHash: hash, provider: providerSchema, effects: z.array(effectSchema).min(1).max(2), activation: z.object({ userId: z.string().uuid(), effect: z.enum(["PRESERVE", "ACTIVATE_EXISTING"]) }).strict(), voucher: z.object({ effect: z.enum(["PRESERVE", "INCREMENT_ONCE"]), voucherId: z.string().uuid().nullable(), expectedUsedCount: z.number().int().nonnegative().nullable(), evidenceHash: hash }).strict() }).strict()).length(2),
}).strict();
export type HistoricalRecoveryManifest = z.infer<typeof historicalRecoveryManifestSchema>;
export function assessHistoricalRecoveryManifest(value: unknown, expectedHash: string): {
    state: "READY";
    manifest: HistoricalRecoveryManifest;
    manifestHash: string;
} | {
    state: "HOLD";
    reason: string;
} {
    const parsed = historicalRecoveryManifestSchema.safeParse(value);
    if (!parsed.success)
        return { state: "HOLD", reason: "Complete reviewed policy and provider facts are required" };
    const manifestHash = historicalRecoveryHash(value);
    if (manifestHash !== expectedHash)
        return { state: "HOLD", reason: "Reviewed manifest hash mismatch" };
    if (new Set(parsed.data.orders.map(o => o.referenceId)).size !== 2)
        return { state: "HOLD", reason: "Both distinct historical references are required" };
    if (new Date(parsed.data.expiresAt) <= new Date(parsed.data.recoveryAt))
        return { state: "HOLD", reason: "Invalid recovery window" };
    for (const order of parsed.data.orders) {
        if (order.referenceId !== order.provider.referenceId || historicalRecoveryHash(order.provider) !== order.providerFactsHash || new Set(order.effects.map(e => e.key)).size !== order.effects.length)
            return { state: "HOLD", reason: "Provider or effect binding mismatch" };
        for (const effect of order.effects)
            if (new Date(effect.periodEnd) <= new Date(effect.periodStart) || (effect.effect === "CREATE_MISSING") !== (effect.subscriptionId === null))
                return { state: "HOLD", reason: "Invalid explicit entitlement effect" };
    }
    return { state: "READY", manifest: parsed.data, manifestHash };
}
type DB = Prisma.TransactionClient;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
/** Protected manifest input: never print these records in a public receipt. */
export async function readHistoricalRecoveryState(db: DB, referenceId: string) {
    if (!(HISTORICAL_REFERENCES as readonly string[]).includes(referenceId))
        throw new Error("Historical reference is outside the recovery scope");
    const checkout = await db.pendingCheckout.findUniqueOrThrow({ where: { referenceId } });
    const chapter = await db.chapter.findUniqueOrThrow({ where: { id: checkout.chapterId }, select: { id: true, status: true, seatCeiling: true, subscriptionRenewalDate: true, renewalPaymentFailedAt: true } });
    const subscriptions = await db.chapterModuleSubscription.findMany({ where: { chapterId: chapter.id }, include: { module: { select: { id: true, key: true, billingModel: true } }, payments: { orderBy: { id: "asc" } }, entitlementAudits: { orderBy: { id: "asc" } } }, orderBy: { id: "asc" } });
    const users = await db.user.findMany({ where: { chapterId: chapter.id, email: { equals: checkout.customerEmail, mode: "insensitive" } }, select: { id: true, chapterId: true, email: true, role: true, status: true, activationPending: true }, orderBy: { id: "asc" } });
    return { checkout, chapter, subscriptions, users };
}
class RecoveryHold extends Error {
}
function hold(condition: unknown, reason: string): asserts condition { if (!condition)
    throw new RecoveryHold(reason); }
export async function recoverHistoricalCheckouts(db: PrismaClient, input: unknown, options: {
    expectedManifestHash: string;
    apply?: boolean;
    now?: Date;
}) {
    const assessment = assessHistoricalRecoveryManifest(input, options.expectedManifestHash);
    if (assessment.state === "HOLD")
        return assessment;
    const { manifest, manifestHash } = assessment;
    const now = options.now ?? new Date();
    try {
        return await db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT "id" FROM "User" WHERE "id" = ${manifest.actorUserId} FOR SHARE`;
            const actor = await tx.user.findUnique({ where: { id: manifest.actorUserId }, select: { role: true, status: true, activationPending: true } });
            hold(actor?.role === "SUPER_ADMIN" && actor.status === "ACTIVE" && !actor.activationPending, "Recovery operator is not currently authorized");
            const outcomes: {
                referenceId: string;
                state: "READY" | "APPLIED" | "REPLAYED";
                allocations: ReturnType<typeof allocateHistoricalPaise>;
            }[] = [];
            for (const order of [...manifest.orders].sort((a, b) => a.referenceId.localeCompare(b.referenceId))) {
                await tx.$queryRaw `SELECT "referenceId" FROM "PendingCheckout" WHERE "referenceId" = ${order.referenceId} FOR UPDATE`;
                const lockedCheckout = await tx.pendingCheckout.findUnique({ where: { referenceId: order.referenceId } });
                hold(lockedCheckout, "Exact historical checkout is missing");
                const checkout = lockedCheckout;
                const facts = order.provider;
                await tx.$queryRaw `SELECT "id" FROM "Chapter" WHERE "id" = ${checkout.chapterId} FOR UPDATE`;
                await tx.$queryRaw `SELECT "id" FROM "ChapterModuleSubscription" WHERE "chapterId" = ${checkout.chapterId} ORDER BY "id" FOR UPDATE`;
                await tx.$queryRaw `SELECT "id" FROM "User" WHERE "chapterId" = ${checkout.chapterId} AND lower("email") = lower(${checkout.customerEmail}) ORDER BY "id" FOR UPDATE`;
                const source = await readHistoricalRecoveryState(tx, order.referenceId);
                const paymentIdentity = JSON.stringify([facts.provider, facts.environment, facts.paymentId]);
                await tx.$queryRaw `SELECT pg_advisory_xact_lock(hashtextextended(${paymentIdentity}, 0))::text`;
                if (checkout.quoteId) {
                    const quote = await tx.checkoutQuote.findUniqueOrThrow({ where: { id: checkout.quoteId } });
                    const snapshot = quote.immutablePayload as Record<string, unknown>;
                    hold(checkout.status === "completed" && quote.purchaseContext === "LEGACY_RECOVERY" && quote.acceptedCheckoutReferenceId === checkout.referenceId && snapshot.manifestHash === manifestHash && snapshot.immutablePayloadHash === quote.immutablePayloadHash && historicalRecoveryHash({ ...snapshot, immutablePayloadHash: undefined }) === quote.immutablePayloadHash && checkout.paymentId === facts.paymentId, "Existing recovery does not match this reviewed manifest");
                    outcomes.push({ referenceId: order.referenceId, state: "REPLAYED", allocations: snapshot.allocations as ReturnType<typeof allocateHistoricalPaise> });
                    continue;
                }
                hold(now >= new Date(manifest.recoveryAt) && now <= new Date(manifest.expiresAt), "Reviewed recovery window is not current");
                hold(historicalRecoveryHash(source) === order.expectedStateHash && historicalRecoveryHash(checkout.payload) === order.acceptedPayloadHash, "Historical source or entitlement state changed");
                hold(checkout.status === "pending" && !checkout.paymentId && checkout.currency === "INR" && money(checkout.totalAmount.toString()) === BigInt(100), "Checkout is not an unchanged pending historical rupee order");
                hold(checkout.chapterId === facts.chapterId && checkout.customerEmail.trim().toLowerCase() === facts.customerEmail.trim().toLowerCase() && checkout.paymentsSessionId === facts.sessionId, "Authoritative provider binding mismatch");
                const accepted = acceptedPayloadSchema.safeParse(checkout.payload);
                hold(accepted.success, "Accepted historical terms are unsupported or incomplete");
                const payload = accepted.data;
                hold(payload.chapterId === checkout.chapterId, "Accepted historical chapter differs");
                hold(new Date(facts.processedAt) >= checkout.createdAt && new Date(facts.processedAt) <= now, "Authoritative payment timestamp is inconsistent");
                const keys = payload.moduleKeys;
                const units = payload.unitPrices;
                hold(Array.isArray(keys) && Array.isArray(units) && keys.length === units.length && keys.length === order.effects.length && new Set(keys).size === keys.length && new Set(units.map(x => x.key)).size === units.length && keys.every(k => units.some(u => u.key === k) && order.effects.some(e => e.key === k)), "Accepted module set differs from reviewed effects");
                let allocations: ReturnType<typeof allocateHistoricalPaise>;
                try {
                    allocations = allocateHistoricalPaise(units.map(u => ({ key: u.key, unitPriceInr: String(u.price), seats: payload.seatCount })), 100);
                }
                catch {
                    throw new RecoveryHold("Accepted historical allocation cannot be established exactly");
                }
                const selectedUser = source.users.find(u => u.id === order.activation.userId);
                hold(selectedUser && source.users.length === 1 && selectedUser.role === "CHAPTER_ADMIN", "Exact historical customer account is unavailable");
                if (order.activation.effect === "ACTIVATE_EXISTING")
                    hold(selectedUser.status === "INACTIVE", "Activation target state changed");
                const priorAttempt = await tx.paymentAttempt.findUnique({ where: { provider_environment_providerPaymentId: { provider: facts.provider, environment: facts.environment, providerPaymentId: facts.paymentId } } });
                hold(!priorAttempt, "Provider payment identity already recorded; explicit review required");
                for (const effect of order.effects) {
                    const product = await tx.module.findUnique({ where: { id: effect.moduleId } });
                    hold(product?.key === effect.key && product.billingModel === "PER_MEMBER_PER_TENURE", "Historical module identity changed");
                    const existing = source.subscriptions.find(s => s.moduleId === effect.moduleId);
                    if (effect.effect === "CREATE_MISSING") {
                        hold(!existing && effect.periodStart === manifest.recoveryAt, "Missing entitlement requires the exact reviewed recovery start");
                        const end = new Date(effect.periodStart);
                        end.setUTCMonth(end.getUTCMonth() + manifest.policy.tenureMonths);
                        hold(end.toISOString() === effect.periodEnd, "Explicit period does not match reviewed six-month legacy policy");
                    }
                    else {
                        hold(existing?.id === effect.subscriptionId && existing.currentPeriodStart.toISOString() === effect.periodStart && existing.currentPeriodEnd.toISOString() === effect.periodEnd, "Existing period must remain unchanged");
                        if (effect.effect === "ACTIVATE_EXISTING_KEEP_PERIOD")
                            hold(existing.status === "EXPIRED", "Only explicitly reviewed expired state can activate");
                    }
                    hold(!await tx.subscriptionPayment.findUnique({ where: { gatewayPaymentId: `${facts.paymentId}_${effect.key}` } }), "A module payment already exists; explicit review required");
                }
                if (order.voucher.effect === "INCREMENT_ONCE") {
                    hold(order.voucher.voucherId && order.voucher.expectedUsedCount !== null, "Voucher counter evidence missing");
                    await tx.$queryRaw `SELECT "id" FROM "Voucher" WHERE "id" = ${order.voucher.voucherId} FOR UPDATE`;
                    const voucher = await tx.voucher.findUnique({ where: { id: order.voucher.voucherId } });
                    hold(voucher && voucher.code === payload.appliedVoucher && voucher.usedCount === order.voucher.expectedUsedCount, "Voucher counter evidence changed");
                }
                if (!options.apply) {
                    outcomes.push({ referenceId: order.referenceId, state: "READY", allocations });
                    continue;
                }
                const rawSnapshot = { sourceKind: "LEGACY_ACCEPTED", chapterId: checkout.chapterId, currency: "INR", totalPaise: 100, lines: allocations, allocations, manifestHash, sourceManifestHash: manifest.sourceManifestHash, providerFactsHash: order.providerFactsHash, acceptedPayloadHash: order.acceptedPayloadHash, acceptedPayload: checkout.payload, expectedStateHash: order.expectedStateHash, policy: manifest.policy, effects: order.effects, importedAt: now.toISOString() };
                const snapshotHash = historicalRecoveryHash(rawSnapshot);
                const quote = await tx.checkoutQuote.create({ data: { chapterId: checkout.chapterId, actorUserId: manifest.actorUserId, customerEmail: checkout.customerEmail, purchaseContext: "LEGACY_RECOVERY", tenurePolicy: "LEGACY_ACCEPTED_TERMS", status: "ACCEPTED", immutablePayload: json({ ...rawSnapshot, immutablePayloadHash: snapshotHash }), immutablePayloadHash: snapshotHash, catalogVersion: order.acceptedPayloadHash, ruleVersion: manifest.policy.sourceFileHash, preVoucherPaise: sumHistoricalAcceptedPaise(allocations), totalPaise: BigInt(100), currency: "INR", acceptedAt: checkout.createdAt, expiresAt: checkout.createdAt, acceptedCheckoutReferenceId: checkout.referenceId } });
                await tx.paymentAttempt.create({ data: { checkoutReferenceId: checkout.referenceId, provider: facts.provider, environment: facts.environment, providerPaymentId: facts.paymentId, providerSessionId: facts.sessionId, status: "succeeded", amountPaise: BigInt(100), currency: "INR", verifiedAt: now, sanitizedProviderFacts: json(facts) } });
                for (const effect of order.effects) {
                    const allocation = allocations.find(a => a.key === effect.key)!;
                    const subscription = effect.effect === "CREATE_MISSING" ? await tx.chapterModuleSubscription.create({ data: { chapterId: checkout.chapterId, moduleId: effect.moduleId, status: "ACTIVE", currentPeriodStart: new Date(effect.periodStart), currentPeriodEnd: new Date(effect.periodEnd) } }) : effect.effect === "ACTIVATE_EXISTING_KEEP_PERIOD" ? await tx.chapterModuleSubscription.update({ where: { id: effect.subscriptionId! }, data: { status: "ACTIVE" } }) : source.subscriptions.find(s => s.id === effect.subscriptionId)!;
                    await tx.subscriptionPayment.create({ data: { subscriptionId: subscription.id, amount: new Prisma.Decimal(allocation.paidPaise).div(100), currency: "INR", gatewayPaymentId: `${facts.paymentId}_${effect.key}`, status: "SUCCESS", paidAt: new Date(facts.processedAt) } });
                    await tx.subscriptionEntitlementAudit.create({ data: { subscriptionId: subscription.id, chapterId: checkout.chapterId, moduleId: effect.moduleId, provenance: "PAYMENT", state: subscription.status === "ACTIVE" ? "ACTIVE" : "EXPIRED", sourceReference: checkout.referenceId, manifestHash, evidenceHash: snapshotHash, evidence: json({ sourceManifestHash: manifest.sourceManifestHash, providerFactsHash: order.providerFactsHash, actorUserId: manifest.actorUserId, effect, allocation, before: source.subscriptions.find(s => s.moduleId === effect.moduleId) ?? null, after: subscription }) } });
                }
                if (order.activation.effect === "ACTIVATE_EXISTING")
                    await tx.user.update({ where: { id: selectedUser.id }, data: { status: "ACTIVE", activationPending: false } });
                if (order.voucher.effect === "INCREMENT_ONCE")
                    await tx.voucher.update({ where: { id: order.voucher.voucherId! }, data: { usedCount: { increment: 1 } } });
                await tx.pendingCheckout.update({ where: { referenceId: checkout.referenceId }, data: { quoteId: quote.id, paymentId: facts.paymentId, status: "completed" } });
                await tx.checkoutEvent.create({ data: { checkoutReferenceId: checkout.referenceId, actorUserId: manifest.actorUserId, type: "SETTLED", details: json({ sourceKind: "LEGACY_ACCEPTED", manifestHash, sourceManifestHash: manifest.sourceManifestHash, providerFactsHash: order.providerFactsHash, quoteId: quote.id, effects: order.effects, activation: order.activation, voucher: order.voucher }) } });
                outcomes.push({ referenceId: order.referenceId, state: "APPLIED", allocations });
            }
            return { state: outcomes.every(o => o.state === "REPLAYED") ? "REPLAYED" as const : options.apply ? "APPLIED" as const : "READY" as const, manifestHash, orders: outcomes };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
    }
    catch (error) {
        if (error instanceof RecoveryHold)
            return { state: "HOLD" as const, reason: error.message };
        if (error instanceof Prisma.PrismaClientKnownRequestError && (["P2034", "P2002"].includes(error.code) || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code)))))
            return { state: "HOLD" as const, reason: "Concurrent recovery or identity conflict; rerun the same reviewed manifest" };
        throw error;
    }
}

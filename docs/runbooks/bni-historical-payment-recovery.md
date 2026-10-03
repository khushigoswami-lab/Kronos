# Historical collected-payment recovery

This operator-only importer is limited to `ORD-8ECCD00E5137712D` and `ORD-6F3D5CCD3EFB7D2B`. Both orders must appear together in one reviewed manifest. It performs no provider network request, session creation, charge, email, password generation, or ordinary checkout pricing. Deployment, manifest approval, and live application belong to the release coordinator.

## Required evidence

Retain raw evidence and the manifest in the protected campaign directory, outside Git. The directory must already have the approved restrictive ACL; exclusive file creation and Unix mode 0600 do not replace Windows ACLs. Never paste customer email, account/session/payment IDs, database URLs, or raw provider replies into public receipts.

Before preparing a manifest, retain the accepted `PendingCheckout.payload`, all current chapter subscriptions and their payments/audits, the exact matching account, the original successful-provisioning source revision/file hash, and the historical effective settings snapshot/hash. Read the authoritative provider session and payment using existing authorized read credentials. Record exact merchant account, API base/environment, order reference, chapter/customer, session/payment IDs, INR 100 paise, succeeded statuses and processed timestamp, plus canonical SHA256 hashes of the complete authoritative replies. Missing facts or uncertain historical policy mean HOLD.

Use the installed, lockfile-pinned `ts-node` runner with CommonJS compiler options to run `scripts/billing/recover-historical-checkouts.ts`. Supply `DATABASE_URL` securely in the process environment, never as a CLI argument or in a report. The CLI does not load a dotenv file. The read-only `--snapshot-out <new-protected-file>` mode captures the exact two orders and canonical source/state hashes; it refuses to overwrite an existing file. Snapshot mode cannot be combined with apply or manifest options.

## Manifest contract

`historicalRecoveryManifestSchema` in `src/lib/billing/historical-checkout-recovery.ts` is the strict executable schema. All timestamps are explicit UTC ISO timestamps. The manifest includes the current active, non-pending SUPER_ADMIN operator ID, source manifest hash, a bounded recovery window and both order records. Its canonical hash is SHA256 of recursively key-sorted JSON, preserving array order and JSON number/string types. Use `historicalRecoveryHash`; a raw-file SHA256 is different.

Each order pins the exact source-state hash, accepted-payload hash, complete provider facts/hash, module IDs, account activation decision, voucher counter decision/evidence hash, and explicit entitlement effects:

- `PRESERVE_EXISTING`: keep the selected row's status and exact original period, attaching the actual allocated collection and audit only.
- `ACTIVATE_EXISTING_KEEP_PERIOD`: activate only the explicitly selected EXPIRED row, keeping both original period timestamps unchanged.
- `CREATE_MISSING`: require absence of that module entitlement. Start is the exact reviewed recovery timestamp; the explicit end must match the six-month historical provisioning policy. The manifest must identify the original source and historical effective settings. A provider payment date or a modern quote date cannot substitute for this decision.

No policy is inferred from voucher names or account names. The supported accepted snapshot is an ordinary, non-seat-upgrade FIXED_TOTAL ₹1 cart with the original module prices and quantities, no accepted trial-tenure override, and the original all-cart voucher scope. Unsupported or incomplete accepted terms HOLD. `newSeatCeiling` must be null. Current catalog prices, active flags and voucher repricing never change the accepted cart.

The recovery allocation is deliberately labelled `LEGACY_RECOVERY_LARGEST_REMAINDER_V1`: integer proportional weights from accepted price × seats, flooring then distributing residual paise by largest remainder with module-key tie break. The one-module order allocates 100 paise to PPT; the two-module accepted cart allocates 68 paise to PPT and 32 to traffic lights. This is an audited recovery allocation, not a claim that the old settlement algorithm persisted that split.

`PRESERVE` leaves account state or voucher usage unchanged. `ACTIVATE_EXISTING` requires the exact bound inactive chapter admin and clears its activation-pending flag; it does not create credentials. `INCREMENT_ONCE` requires an explicitly reviewed voucher ID, exact current counter and evidence hash. Do not select increment based solely on the global count or code: historical consumption must be resolved from evidence. Missing/deleted vouchers can retain their accepted payload provenance with a reviewed preserve decision.

## Dry-run, apply and replay

Run with `--manifest <protected-file> --reviewed-hash <canonical-sha256>` first. Default is dry-run; it locks and validates current facts but performs no data writes. READY does not mean that payment has been recovered. Review the exact manifest, period timestamps, selected effects, source hashes and authoritative bindings before using the same arguments with `--apply`.

Apply handles both orders in one serializable transaction. It imports append-only accepted quotes with `LEGACY_RECOVERY` / `LEGACY_ACCEPTED_TERMS`, stores the original accepted payload and provenance, records the unique provider payment, records exact subscription payments and entitlement audits, applies only explicit effects, and completes the old checkout. The original payload and unrelated entitlements remain unchanged. Imported quotes use the original order creation timestamp as acceptance evidence, not as a newly issued pricing offer; `importedAt` separately records recovery time. Existing quote immutability protections must be installed.

The transaction validates the live operator, locks the checkout/chapter/customer/subscriptions, checks state hashes and serializes provider identity. Any failure rolls back both orders. Concurrency/identity conflicts return HOLD; retry only the unchanged reviewed manifest after inspecting the committed state. A completed identical import returns REPLAYED with no new payment, period change, account write or voucher increment. A changed manifest against an imported checkout HOLDS. Replays do not require extending the original recovery window.

Modern quote acceptance, webhook verification and reconciliation must reject legacy recovery snapshots through `verifyPurchaseQuote`; this importer is the only approved fulfillment path. It does not convert paid-review orders or missing/unknown provider facts into success.

Exit codes: 0 for READY/APPLIED/REPLAYED or protected snapshot creation, 2 for HOLD, 1 for an unexpected failure. Output excludes customer/provider identities; preserve the protected source evidence separately. A transport or process failure is not permission to issue another provider order. Query the original checkout and replay the same manifest.

## Verification and rollback boundary

Before live application, independently verify the exact source commit and run the native PostgreSQL tests on a newly created, labelled, disposable fixture. Test actual rollback, racing apply/replay, wrong actor/binding/policy, preserved original periods/unrelated entitlements, integer allocation totals, accepted quote UPDATE/DELETE rejection and modern settlement denial. Retain container ownership/ID and database receipts; never reset or truncate protected history.

After application, the coordinator must read back the two completed checkouts, quote/provider/manifest hashes, three exact allocated payments, audits, intended account state, original existing periods and all unrelated subscriptions. Recovery of historically collected orders is not a new cardholder acceptance test. The script has no destructive rollback mode: failed transactions roll back atomically; a committed recovery requires a separately reviewed compensating action with retained payment history, never deletion of accepted quotes or payment evidence.

# S2.2 / S5.1 roster review corrections

Authorized worker scope: source and local synthetic tests only. Controller owns integration, independent Astra review, CI, deploy and staging acceptance. Production is outside this task.

PALMS and slips share deterministic roster normalization: lowercase, punctuation/symbols become token separators, whitespace collapses, and leading Dr/CA/Adv/Mr/Mrs/Ms titles are removed. Spelling, middle tokens and token order remain significant. Scores never select an identity. Multiple exact normalized candidates remain unresolved, including active/inactive collisions. An established member can still be adopted by its generated email without overwriting personal data or removal overrides. A waiting member can be linked only by its unique exact normalized name; email cannot bypass this condition.

Suggestions serve admin review and never block creation. Shared given names, surnames, reordered tokens and spelling similarity cannot link a waiting member or block a genuinely unmatched valid BNI row. A unique normalized exact name links; duplicate normalized exact identities remain unresolved. A generated-email collision with a differently named waiting member also remains unresolved, while existing email adoption for established members is retained.

Any unresolved row, including invalid/ambiguous names or a waiting-email collision, protects the entire roster from deactivation. Successful responses carry `alerts` with `BNI_ROSTER_REVIEW_REQUIRED`, unresolved count and `deactivationSkipped: true`; errors and import-batch review rows persist the reason. The existing fetch-alert transport also receives warning runs as unsuccessful for alert delivery. Imports may still succeed for the resolved rows. Replays return the stored warning receipt without executing writes or alert delivery again.

G50 uses the pre-import established active roster for **both** numerator and denominator, excluding every `waitingForBni` member even when linked during this fetch. With ten established active members, four matched skips deactivation and five matched allows it. Adding twenty waiting members, or matching all twenty, does not change those boundaries. Unresolved identity protection takes precedence over this numerical guard.

The claimed submission transaction and manual member creation explicitly use `maxWait: 15000` and `timeout: 60000` milliseconds. Actual PostgreSQL contention tests prove a blocked importer behind a chapter writer and preserve that writer's committed personal data. These limits bound waiting; they do not promise success behind an indefinitely held lock.

Chapter Admin and Super Admin can Remove in an authorized chapter. Remove uses a conditional write so retries retain the original time/reason. Undo clears the override and retains INACTIVE until the next fetch. The private reason is omitted from member list/detail responses without `chapter.manage`. There is no generic member-action audit table; structured application audit logs record actor user ID, chapter, member, action and override timestamp without the private reason. Existing permission/billing audit tables are not repurposed. Visitor inviter lookup excludes removed identities.

## Migration rollback

The existing migration `20261014122425_s2_2_removed_by_admin` remains the only migration, adding two nullable columns. No schema reset or new migration is required. Its `down.sql` uses `DROP COLUMN IF EXISTS` and can be repeated.

**Rolling down permanently loses all removal timestamps and private reasons.** Reapplying the additive migration creates null overrides; it does not restore protection. Before an owner-approved rollback, privately export each affected member ID, chapter ID, timestamp and reason, pause roster imports, and record the export hash. Roll back the corresponding application code with the schema. Restore override values from the protected export before resuming imports after reapplying; verify removed members are INACTIVE. Do not assume reapplying the migration restores lost values. No staging or production SQL was executed by this worker.

## Offline comparison

Run only against an explicitly provided private JSON file. The command never opens Prisma, an env file, a network connection or a database. Input shape:

```json
{"members":[{"id":"fiction-1","firstName":"Kavish","lastName":"Vora","email":"fiction@example.test","waitingForBni":false}],"rows":[{"fullName":"Kavish Vora","firstName":"Kavish","lastName":"Vora"}],"expectedDeltas":[]}
```

Use the actual parser's first/last name fields, current stored roster and only the same chapter's PALMS rows. Keep the corpus private, outside Git. From a checkout with existing dependencies:

```sh
node scripts/tests/compare-palms-roster-offline.cjs --input /explicit/private/corpus.json --output /explicit/private/new-comparison.json
```

The comparison models the prior case/whitespace matcher, its suggestion-blocked creation and strict email behavior against the corrected decisions. Output contains row/member ordinals, before/after decisions, classified deltas and input SHA256; no names, emails or raw IDs. A delta is never self-approved: only exact owner-enumerated `expectedDeltas` remove it from the unintended count. Without that list every change is unintended. Exit 0 requires zero unintended differences and no missing expected delta; exit 1 means comparison differences, exit 2 means invalid/missing input or output. This models decisions; actual route/transaction tests separately prove writes. The current Kronos comparison remains unproven until the controller supplies the corpus and the command runs.

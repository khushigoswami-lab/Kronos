# MR-K checkpoint: immutable checkout quotes and calendar proration

Base: `b4b557df3463980eb6376eaef8c912e18e45f708`.

## Included

- Pure IST calendar tenure and rational integer-paise `HALF_UP` proration for
  fixed Apr–Sep / Oct–Mar periods. The purchase date is included and the end
  date is exclusive.
- Pure server-side quote assembly with immutable canonical SHA-256 payload
  hash, quote version, bounded expiry (`min(now + 30 minutes, next IST
  midnight)`), server-supplied catalog/rule inputs, no capacity reservation,
  and voucher allocation after proration. Setup remains outside proration and
  voucher eligibility.
- Add-only `CheckoutQuote` model, enums, Chapter/User inverse relations and
  a native Prisma-generated migration. Fiscal records use `ON DELETE RESTRICT`
  for their Chapter relation; actor deletion uses `SET NULL`. No existing
  payment, profile, subscription, or voucher table is modified or backfilled.

## Fresh verification

```text
"/g/Projects/GoGreen/.worktrees/bni-layout-preview-video/node_modules/.bin/vitest" run --config .tmp-pure-vitest.config.ts src/lib/billing/__tests__/calendar-tenure.test.ts src/lib/billing/__tests__/checkout-quote.test.ts src/lib/billing/__tests__/checkout-quote-schema.test.ts --reporter=verbose
# 3 files, 13 tests passed

DATABASE_URL="postgresql://quote_validation:quote_validation@127.0.0.1:5432/quote_validation" "/g/Projects/GoGreen/.worktrees/bni-layout-preview-video/node_modules/.bin/prisma" validate --schema prisma/schema.prisma
# schema valid

DATABASE_URL=... prisma migrate diff --from-schema-datamodel .tmp-k-schema-before.prisma --to-schema-datamodel prisma/schema.prisma --script
# native generated SQL reviewed against prisma/migrations/20261003120000_add_checkout_quote/migration.sql

git diff --check
# clean (only the repository's CRLF conversion warning)
```

The project-wide `npm run test:unit` was also attempted with the installed
toolchain on `PATH`, but cannot load `vitest/config` from this worktree because
its local `node_modules` is an incomplete prior `npm ci` fixture. The focused
tests above run the same lockfile-pinned Vitest executable from the frozen
worktree and import the K worktree sources directly. This checkpoint includes
no workaround in source or lockfiles.

## Remaining MR-K work

This checkpoint does not add quote persistence services, authenticated or
onboarding-capability-bound quote routes, order binding, or UI consumers. It
does not call a payment provider, reserve capacity, fabricate payment success,
or rewrite paid entitlements. Those pieces require the next explicit file
leases; provider settlement remains MR-L.

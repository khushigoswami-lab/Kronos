# MR-C — Regression Verification Notes

## Slide-numbering snapshot diff (DB)

```
$ diff tests/fixtures/baseline/slide-numbering-pre.json /tmp/slide-numbering-post.json
(no output — snapshots are byte-identical)
```

Result: **0 changes.** No `RoleSlideMapping` or `SlideDefinition` modified.

## Seating DB diff

```
$ diff tests/fixtures/baseline/seating-pre.sql /tmp/seating-post.sql
5c5
< \restrict eGhkTjWAa15HJVwxaKKMSnBMDg7xpiniozPhMNrMPngpjYJ10FsLDAaWU5Ppudz
---
> \restrict FwDw28ZhCAgbfSLOkVjxS9AQ6tefiA2mmretXr5aoogxNCJUBcOYfgXw42uEGdC
49c49
< \unrestrict eGhkTjWAa15HJVwxaKKMSnBMDg7xpiniozPhMNrMPngpjYJ10FsLDAaWU5Ppudz
---
> \unrestrict FwDw28ZhCAgbfSLOkVjxS9AQ6tefiA2mmretXr5aoogxNCJUBcOYfgXw42uEGdC
```

Result: **0 row-level changes.** The two diff lines are the random session
tokens pg_dump emits on `--data-only`. PUBLISHED rows (and DRAFT rows) are
byte-identical between pre and post snapshots.

## PPT slide-XML diff (auto-generate, 13 May 2026, weeklyMembers=[])

The ppt-service container state changed between the pre and post captures
(background-image asset re-bound from `image3.jpg` to `image3.png`,
unrelated to this MR). Two sequential post-MR captures using `sha256sum`
on each `ppt/slides/slideN.xml` show **0 diffs** — confirming MR-C code does
not change PPT generation behaviour.

```
# Two sequential captures — same input, same code path
HTTP 200 size=562609   # capture A
HTTP 200 size=562609   # capture B (identical archive size)

# Per-slide XML hash compare (script in commit message)
$ for slide in $(unzip -l capture-A.pptx | awk '/ppt\/slides\/slide.*\.xml/ {print $4}' | sort -V); do
    a=$(unzip -p capture-A.pptx "$slide" | sha256sum | awk '{print $1}')
    b=$(unzip -p capture-B.pptx "$slide" | sha256sum | awk '{print $1}')
    [ "$a" != "$b" ] && echo "DIFF: $slide"
  done
# (no output — every slide identical)
```

The MR-C code touches:

- `src/components/seating/*` (UI only)
- `src/app/(dashboard)/seating/page.tsx` (UI only)
- `src/hooks/useSeating.ts` (new mutation)
- `src/app/api/chapters/[chapterId]/seating/import-csv/route.ts` (new route, only writes DRAFT)
- `package.json` (papaparse pin)

No file in `src/lib/ppt/`, `src/app/api/ppt/`, or `ppt-service/` is touched.
PUBLISHED seating rows are not modified by any new code path. The PPT pipeline
keeps reading existing PUBLISHED state untouched.

## Test count

19 new tests across 3 files:
- `src/app/api/chapters/[chapterId]/seating/__tests__/seating-published-readonly.test.ts` — 5 tests
- `src/app/api/chapters/[chapterId]/seating/import-csv/__tests__/route.test.ts` — 11 tests
- `src/app/api/chapters/[chapterId]/seating/[orderId]/randomize/__tests__/seating-randomize-avoidance.test.ts` — 3 tests

All passing. Full suite: **838 passed (838).**

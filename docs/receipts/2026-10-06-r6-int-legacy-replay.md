# LEGACY replay receipt — r6-int

Date: 2026-10-06

## Purpose

Replace the obsolete negative R6B2 proof with a replay of the frozen LEGACY
payloads against the current `feat/r6-int` head.

## Inputs and controls

- Baseline: `44cbdaa4c4c4d186ccbf3191cc89f7fd0031582c` (`n2base`), clean.
- Candidate: `92415b6bdaca1803b4f6fe18715437a3813bce07`, clean.
- Frozen payload: `job03-16_18-f91a083b.payload.json`.
- Patch variant: `p11base/legacy_patch.json`.
- Runtime: `bni-ppt-hotfix-fixture:20261005-01`
  (`sha256:5bb741399b283d3750a234527a0fcfeb1be668c8d856ff39a5f7cfea32b3a29f`).
- Replay isolation: network disabled; 2 CPUs; 3 GiB memory; CPU set `0-1`;
  `PYTHONHASHSEED=0`; clock frozen at `2026-10-07T10:00:00`.

## Results

| Variant | Baseline / candidate payload SHA-256 | Render result | Normalized comparison |
| --- | --- | --- | --- |
| `LEGACY` plain | `33d75763b226c9c6902bfff0d7ed975c70e55cec4b4f8085f608c9b774205e4a` | 250 slides; exit 0; 0 dropped assets; 0 warnings | 250 identical; 0 changed; 0 inserted; 0 deleted; 0 non-slide changes; `VERDICT: IDENTICAL` |
| `LEGACY` patched | `b1d691f1d981850bb99aee2bdf9b8bb4bdf0dbc541ac4ce9193b444632a42b21` | 250 slides; exit 0; 0 dropped assets; 0 warnings | 250 identical; 0 changed; 0 inserted; 0 deleted; 0 non-slide changes; `VERDICT: IDENTICAL` |

The candidate `ppt-service` tree SHA-256 was
`a7a6f5f88f297365d7a1363dbe55bf453ad731c8054e20219a8b9e77625a12b4`.

## Reproduction

From the planning scratchpad's `harness` directory:

```powershell
python replay.py r6int_head_legacy_plain G:\Projects\GoGreen\.worktrees\r6-int payloads/job03-16_18-f91a083b.payload.json
python replay.py r6int_head_legacy_patch G:\Projects\GoGreen\.worktrees\r6-int payloads/job03-16_18-f91a083b.payload.json --themepatch <SP>\p11base\legacy_patch.json
python normalize_diff.py n2base_legacy_plain r6int_head_legacy_plain
python normalize_diff.py n2base_legacy_patch r6int_head_legacy_patch
```

The machine-readable normalized diff receipts are under the harness outputs
`n2base_legacy_plain__r6int_head_legacy_plain` and
`n2base_legacy_patch__r6int_head_legacy_patch`.

# Requirements gap-close — Phases 12–15 (orchestration gates)

> Date: 2026-08-19  
> Product work: Phases 1–11 on isolated branches (not merged).  
> **Production readiness: NOT READY** until coordinated merge, full pre-commit gate, and a prod smoke on a non-prod chapter.

## Phase 12 — Integration smoke (code-level)

Covered by unit tests on the feature branches. Not a live Docker stack run in this session.

| Path | Evidence |
|------|----------|
| Members UI → connections dialog | Phase 7 page tests |
| Performance `?order=seating` + attendance CSV helper | Phase 8 unit tests |
| Notification create + GET + mark-read | Phase 9 API tests |
| WhatsApp Graph mock + RSVP route + token masking | Phase 10 tests |
| Mark complete → `distributePostMeetingReport` once | Phase 11 meetings route tests |
| Manual distribute still emails + stamps `reportGeneratedAt` | Existing distribute tests (14 passing) |

**Not run here:** real Postgres migrate, SMTP, Meta Graph, Flask PPT generate, Playwright BNI fetch.

## Phase 13 — Journeys + negatives (checklist)

Run after merge onto a single worktree + `npx prisma migrate deploy`.

**Happy paths**

1. Signup → Setup My Site → login → PPT type/layout wizard → dashboard.
2. Members list/detail → Connections dialog → PUT connections.
3. Attendance date → Download CSV / Print.
4. Performance reports → Order by seating.
5. Header bell → list → mark read.
6. Settings WhatsApp: save phone id + token; GET must not show token.
7. RSVP: Cloud send when configured; `wa.me` when 400 `fallback: wa.me`.
8. Post-meeting mark complete → email + notification; second complete does not auto-send again; manual Email report still sends (`resent`).

**Negatives**

- `WHATSAPP_CLOUD_ENABLED` false or missing creds → no Graph call.
- Expired / missing session → 401 on notify/WA/distribute.
- Missing chapter → 404.
- OTP members: email/WhatsApp only, no User bell.

## Phase 14 — Adversarial review

| Topic | Finding |
|-------|---------|
| Secrets | WhatsApp token encrypted with `BNI_ENCRYPTION_KEY`; GET returns `tokenMasked` only. RSVP route keeps token server-side. |
| Duplicate send | Complete auto-distributes only when `reportGeneratedAt` is null. Manual distribute always emails (idempotent stamp, `resent` flag). |
| Dead code | `MemberConnectionsDialog` is now wired. Header bell mounted on dashboard layout. |
| Schema | Additive Notification + WhatsApp columns; DOWN comments in migrations. |
| P0/P1 remaining | Full `lint` / `tsc` / `test:unit` / `build` not executed on a merged tree. Prisma generate on shared `node_modules` will clobber until merge. |

## Phase 15 — Fix / re-test / deliver

No additional product defects found in the Phase 11 meeting tests (14/14).

**Do not claim prod-ready.** Merge order when landing:

1. Phase 1  
2. Phase 2 then Phase 4 (4 sits on 2)  
3. Phase 3 (combine Chapter schema + `20260819_*` migrations)  
4. Phase 5, 6, 7, 8 (independent of 9)  
5. Phase 9 → 10 → 11 (stacked)  
6. Re-run global gate; smoke wizard, generate, complete, email on a non-prod chapter.

Deferred (unchanged): monthly cadence, per-member passwords, live BNI API, payments, PPT cron.

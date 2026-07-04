# Leadership Team Role-Based Logins

> **Plan date**: 2026-07-03
> **Status**: Planning complete — ready for execution.
> **Scope**: A new `/roles` page letting a `CHAPTER_ADMIN` give individual Leadership Team members (President, VP, Secretary, Visitor Host, etc.) their own scoped logins, instead of everyone sharing the one `CHAPTER_ADMIN` account.
> **Feature Log entry**: [2026-07-03-enterprise-multi-chapter-platform.md](2026-07-03-enterprise-multi-chapter-platform.md) §7.2 — this plan promotes that entry from Proposed to Planned.
> **Explicit non-goal**: per-role action permissions (what a VP can do vs. a Visitor Host) are **not** designed here — see §5 Scope boundary.

## Context

Every chapter today has exactly one login (`CHAPTER_ADMIN`) that can do everything. A BNI chapter's real Leadership Team — President, VP, Secretary/Treasurer, Visitor Host, Education Coordinator, Attendance Coordinator, Showrunner, other LT members — has no way to log in individually. This plan builds that capability: an admin assigns a role + login to a roster member, the system generates and emails credentials, and that person can then log in on their own.

Designed via `superpowers:brainstorming`, iterating with the user through several rounds (temp-password security concerns → system-generated passwords → proper email delivery instead of on-screen display) and verifying every architectural claim against the real codebase rather than assuming.

## Confirmed starting facts (verified, not guessed)

- `UserRole` enum today is exactly `SUPER_ADMIN` / `CHAPTER_ADMIN` — confirmed by reading `prisma/schema.prisma` directly. No third tier exists.
- `Member` has **no existing relation to `User`** — confirmed by reading the full `Member` model. Clean to add without conflict.
- Self-service **"Change Password" already fully works** in `src/components/settings/ProfileTab.tsx` — current password + new password (8-char min) + confirm, calls `updateProfile.mutateAsync({ currentPassword, newPassword })`. Confirmed by reading the file. **Zero new work needed** for "the assigned person changes their password after first login" — it already works for any logged-in user.
- `generateRandomPassword()` already exists in `src/lib/auth-utils.ts` and is **already used** by the existing `/admin/users` create-user route (`src/app/api/users/route.ts:137`). However, that route's own code comments flag it as an unfinished shortcut: *"In production, you would send an email with the temp password / For now, we return it in the response (dev only)"* and *"tempPassword, // Remove this in production!"* — confirmed by reading the route in full.

## Locked decisions (confirmed with the user across multiple rounds)

| Decision | Choice |
|---|---|
| Who creates `CHAPTER_ADMIN` accounts | Unaffected by this plan — either self-serve purchase (§7.1) or `SUPER_ADMIN` via `/admin/users`. This plan is about *that* `CHAPTER_ADMIN` assigning logins to their own chapter's LT members. |
| Page location | New, dedicated `/roles` page — explicitly requested as separate from the existing `/assignments` page (which remains for PPT/seating-display-only role assignment). |
| Password source | System-generated (`generateRandomPassword()`), never admin-typed — addresses the security concern with a human choosing/knowing the password. |
| Credential delivery | **Email**, never shown on-screen. New `sendRoleCredentialsEmail()` in `src/lib/email.ts`. The existing `/admin/users` route's "dev only" gap gets the same fix applied, since it's the same underlying mechanism. |
| Phone number field | Contact info only, for now. No SMS delivery, no gateway integration — none exists in this codebase today. |
| Role handoff (e.g. new President each term) | Manual admin action (delete old login, add new) — no automatic cascade. |

## 1. Data model

```prisma
enum UserRole {
  SUPER_ADMIN
  CHAPTER_ADMIN
  LT_MEMBER   // NEW — a login scoped to one roster Member's assigned role(s)
}

model User {
  // ...existing fields unchanged...
  memberId String? @unique   // set only for LT_MEMBER logins
  member   Member? @relation(fields: [memberId], references: [id], onDelete: Cascade)
}

model Member {
  // ...existing fields unchanged...
  phone String?              // NEW — contact info captured on the Roles page
  user  User?                // back-relation
}
```

Schema-additive, explicit DOWN SQL comment per house convention. `memberId @unique` deliberately enforces **one login per Member** — someone holding two roles reuses the same login rather than getting two separate accounts.

## 2. Reuses the existing role-assignment system — does not duplicate it

Creating a role-login on the new `/roles` page also creates/reuses the underlying `ChapterDesignation` row (confirmed: the existing `Member` ↔ `RoleDefinition` join table, already used for PPT slides and seating — fields `chapterId`, `memberId`, `roleDefinitionId`, `title`, `isPrimary`, `order`, with an expression-based uniqueness index per migration `20260417_designation_improvements`). This keeps one source of truth for "who currently holds this role" — the new page is a login-focused *view* onto the same underlying data as the existing Assignments page, not a second, parallel system that could drift out of sync with it.

## 2a. Module-gating classification (added 2026-07-03, during §7.4's gap analysis)

`/roles` is a `CORE_MODULE` — free, always-on for every chapter regardless of which paid modules they've purchased, same tier as `/settings` and `/members`. This wasn't decided when this plan was originally written (it predates §7.1's entitlement system being cross-checked against it); confirmed explicitly: LT-login management is account administration, not a paid tool, so it shouldn't be gateable. See `2026-07-03-real-module-subscription-billing.md` §6 for the corresponding fix in the module catalog.

## 3. `/roles` page (new)

**Add** (`+ Add Role` button → form):
- Select an existing `Member` from the roster (search/dropdown).
- Select a `RoleDefinition` (President, VP, etc. — the existing catalog).
- Login email — defaults to `Member.email`, editable (the roster email used for BNI Connect/profile purposes and the login email aren't required to match).
- Phone number (new `Member.phone` field).

On submit, in one transaction: create/update the `ChapterDesignation` row; create the `LT_MEMBER` `User` with `memberId` set; generate a random password via `generateRandomPassword()`; hash it (existing `hashPassword()`); send it via `sendRoleCredentialsEmail()`. **The plaintext password is never returned in the API response** — this is the entire point of the email-delivery decision above.

**Update**: edit phone number and/or role assignment. A "Regenerate credentials" action creates a fresh random password, emails it, and invalidates the old one — an admin-initiated recovery path, independent of (and complementary to) the general self-service Forgot Password flow being built separately in §7.1.

**Delete**: sets the `LT_MEMBER` `User.status = INACTIVE` (soft — consistent with the existing `UserStatus` enum convention, not a hard delete). This revokes login access only. It does **not** remove the underlying `ChapterDesignation` row — a chapter can still display someone as "VP" on PPT slides even after their login is revoked. Role handoffs are this manual sequence (delete old, add new), not an automatic cascade, per the locked decision above.

## 4. Session/auth plumbing

`src/lib/auth.ts`'s `authorize()` callback and both `jwt`/`session` callbacks currently hardcode the literal union type `"SUPER_ADMIN" | "CHAPTER_ADMIN"` — confirmed by reading the file in full. Extend to include `"LT_MEMBER"` across the same three files this codebase has already mechanically extended twice before (originally for `role`/`chapterId`, again for `chapterModules` in §7.1):
- `src/lib/auth.ts`
- `src/lib/auth.config.ts`
- `src/types/next-auth.d.ts`

No new authentication mechanism — `LT_MEMBER` logs in through the exact same `/login` page and credentials flow as everyone else; only the role value and its downstream authorization checks differ.

## 5. Scope boundary — explicitly flagged, not silently decided

This plan builds the **login + assignment mechanism only**. What an `LT_MEMBER` can actually *do* once logged in — the examples raised during design ("VP approves Profile Reviews," "Visitor Host finalizes Seating") were illustrative only, never confirmed as concrete requirements. Building a full action-level permission matrix now, without real usage data on which permissions chapters actually need, risks over-building the wrong thing.

**In this plan**: a v1 `LT_MEMBER` login successfully authenticates and lands on a minimal personal page — their name, their assigned role(s), nothing more. No page-level or action-level permission differentiation between different LT roles yet.

**Explicitly deferred**: the real per-role permission matrix, as its own future plan once this ships and real chapters have used it.

## 6. Retrofit: existing `/admin/users` route

Same underlying fix, applied to `src/app/api/users/route.ts`'s `POST` handler: remove `tempPassword` from the JSON response entirely, replace the "for now, dev only" behavior with a real call to the shared credential-email function (generalized from `sendRoleCredentialsEmail()`, or a shared `sendTempPasswordEmail()` both flows call). Confirmed via the route's own code comments that this was always intended to happen eventually — this plan just finishes it. Fully independent of the `LT_MEMBER` schema work; can ship on its own.

## Sequencing

1. Schema (§1) first.
2. Session/auth plumbing (§4) depends on §1.
3. `/roles` page + API (§2, §3) depend on §1, reuse existing `ChapterDesignation` + new email infra.
4. `/admin/users` retrofit (§6) is fully independent — no schema dependency, can ship any time, in parallel with everything else.

## Pre-commit gate

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

## Verification

- Creating a role assignment sends a real email; the generated password never appears anywhere in the UI or any API response.
- The assigned person can log in with the emailed password, and is able to change it via the existing Change Password flow in `ProfileTab.tsx` without any new code.
- Deleting a role-login blocks that login (401 / redirected to `/login` on next request) while the associated `ChapterDesignation` row — and therefore PPT/seating data — is untouched.
- The retrofitted `/admin/users` `POST` route no longer returns `tempPassword` in its JSON response, and a real email is sent instead.
- A `CHAPTER_ADMIN` can only manage roles within their own chapter; cross-chapter access attempts are rejected.

## Post-merge cleanup

- Update `docs/plans/2026-07-03-enterprise-multi-chapter-platform.md` §7.2 to `Shipped (date)`.
- Move this file to `docs/plans/archive/2026-07/` once merged and verified in prod, per house convention.

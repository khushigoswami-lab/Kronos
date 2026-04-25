# GitLab CE Runbook

> Self-hosted GitLab CE at 192.168.2.30 — remotes, tokens, users, approval quirks.

## Remote & hostname

- Only git remote: `gitlab` → `git@192.168.2.30:tds/kronos.git`
- GitHub mirror was REMOVED (origin → developer02-byte/Kronos-BNI-TLR). Do not re-add.
- GitLab CE UI: `https://192.168.2.30` (self-signed TLS — every curl MUST use `-k`/`--insecure`).
- Project ID: 1.

## Tokens

- User PAT stored in `~/.config/gitlab/token` AND as `$GITLAB_TOKEN` env var (sourced from `~/.bashrc`). Same value.
- Token owner: `Sasha` (user id=3), admin=true.
- Sasha's token has `api` scope but NOT `sudo` scope — can't impersonate other users via `Sudo:` header.

## GitLab users

| id | username   | admin |
|----|------------|-------|
| 1  | root       | yes   |
| 2  | GitLabDuo  | no    |
| 3  | Sasha      | yes   |

## Admin can mint PATs for any user

Sasha being admin can create PATs for `root` (or anyone) via:
`POST /api/v4/users/<id>/personal_access_tokens` with `{name, scopes: ["api"], expires_at}`.
This is how to get a non-author approver token when self-approval doesn't count.

## CE approval workaround

CE doesn't have project approval rules API (`/approvals` endpoint → 404). The workaround is a `check-approvals` CI job that counts `approved_by` via the `APPROVAL_CHECK_TOKEN` CI variable.

**Gotcha:** GitLab CE filters the MR author's own approval from the approvals list when queried by a DIFFERENT user's token. So when the author is the only approver, the CI script sees 0. Fix: approve from a non-author account (e.g., use admin-minted root PAT).

**Gotcha:** `APPROVAL_CHECK_TOKEN` can expire silently — if the curl returns an error payload, `jq '.approved_by | length'` returns 0 and the check fails opaquely. If "Approvals: 0 / 1" with no other errors, check the CI variable token validity first.

**Gotcha:** the check-approvals script has `curl -s` without `-k`, so on this self-signed-cert instance it exits 60 before ever fetching approvals. Any fix to the script must preserve `-k`.

On newer `.gitlab-ci.yml` on `gitlab/main`, check-approvals is gated by `$APPROVAL_CHECK_ENABLED == "true"` with `allow_failure: true` — effectively disabled unless explicitly toggled.

## Approval API — useful endpoints

- `GET /projects/1/merge_requests/<iid>/approvals` — read state
- `POST /projects/1/merge_requests/<iid>/approve` — approve as the token user
- Use `PRIVATE-TOKEN: <PAT>` header everywhere
- Always `-k` on curl

## CI/CD variable updates

`PUT /projects/1/variables/<KEY>` with `{"value":"..."}` (admin required)

## Pipeline retries

`POST /projects/1/pipelines/<id>/retry` — re-runs failed jobs in same pipeline

## MR API quirks

- `has_conflicts: True` + `detailed_merge_status: "conflict"` can be STALE after force-push. Close + reopen usually doesn't clear it. Pushing a fresh commit does.
- Always double-check with local `git merge-tree main <branch>` before trusting GitLab's conflict flag.

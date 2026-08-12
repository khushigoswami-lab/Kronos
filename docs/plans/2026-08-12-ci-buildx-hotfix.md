# CI Buildx Visibility Hotfix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore the normal GitLab `main` build and production deployment path without changing application behavior or runner infrastructure.

**Architecture:** The Docker executor shares the host Docker socket but not the host Buildx client metadata, so the named `ci-cache` builder is invisible inside jobs. Replace the three named-Builder invocations with the direct `docker build` and `docker push` sequence that previously built and deployed successfully on this same runner; retain image tags, image-size enforcement, migration, rollback, and health gates.

**Tech Stack:** GitLab CI YAML, Docker CLI, GitLab CI Lint/API, existing shell validation scripts.

## Global Constraints

- Do not modify application, Diamond, database migration, or production-host configuration.
- Do not bypass the GitLab build/deploy pipeline or use `FORCE_DEPLOY=1`.
- Build and push `app`, `ppt-service`, and `worker` with both `$CI_COMMIT_SHORT_SHA` and `latest` tags.
- Preserve `scripts/ci/check-image-size.sh`, automatic Prisma migration, automatic rollback, and public health checks.

---

### Task 1: Restore a job-local Docker build path

**Files:**
- Modify: `.gitlab-ci.yml:39-47,138-160`

**Interfaces:**
- Consumes: GitLab registry variables and the Docker socket already mounted by runner `kronos-lane`.
- Produces: Six pushed image tags for the three services, available to the unchanged deploy job.

- [ ] **Step 1: Confirm the failing before-state**

Record that main pipelines 1277 and 1323 fail before any Dockerfile runs with `ERROR: no builder "ci-cache" found`.

- [ ] **Step 2: Apply the minimal CI change**

Remove the comments claiming `ci-cache` is available. For each service, run direct `docker build`, then push the SHA tag and `latest` tag. Preserve the app `IMAGE_TAG` build argument, Dockerfile/context paths, and image-size gate.

- [ ] **Step 3: Validate the configuration**

Run GitLab CI Lint against the complete modified YAML and require `valid: true`. Run:

```bash
bash scripts/tests/test-deploy-helpers.sh
bash scripts/tests/test-check-image-size.sh
git diff --check
```

Confirm the diff contains no application code and no `ci-cache`/`buildx build` invocation.

- [ ] **Step 4: Commit and request review**

```bash
git add .gitlab-ci.yml docs/plans/2026-08-12-ci-buildx-hotfix.md
git commit -m "fix(ci): restore portable Docker image builds"
```

Push `fix/ci-buildx-builder-visibility`, open a merge request to `main`, and require a green MR pipeline plus a clean independent review before merge.

- [ ] **Step 5: Deploy and verify**

Merge the hotfix. Monitor the resulting `main` pipeline through `build` and `deploy`; require the deploy log to confirm all three services at the new hotfix SHA and end with `Zero-downtime deploy complete!`. Verify `https://kronos.letsdoitsmartly.com/api/health` returns `status=ok`, `db=connected`, and the hotfix SHA. Then verify the two Diamond slide definitions and current Triple/Four health counts before generating one acceptance deck.

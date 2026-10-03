#!/usr/bin/env bash
set -euo pipefail
# Native Linux proof: actual Git ancestry, chmod/stat and flock, no Git/stat shims.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
[[ "$(uname -s)" == Linux ]] || { echo 'Native Linux required' >&2; exit 2; }
SANDBOX="$(mktemp -d)"
trap 'rm -rf -- "$SANDBOX"' EXIT
mkdir -p "$SANDBOX/repo/scripts" "$SANDBOX/repo/bin"
cp "$ROOT/scripts/deploy-zero-downtime.sh" "$ROOT/scripts/rollback.sh" "$SANDBOX/repo/scripts/"
cp -R "$ROOT/scripts/lib" "$SANDBOX/repo/scripts/"
cd "$SANDBOX/repo"
git init -q
git config user.email preservation-fixture@example.test
git config user.name 'Preservation Fixture'
printf 'old\n' > history
git add history
git commit -q -m old
old="$(git rev-parse HEAD)"
printf 'floor\n' >> history
git commit -aq -m floor
floor="$(git rev-parse HEAD)"
printf 'candidate\n' >> history
git commit -aq -m candidate
candidate="$(git rev-parse HEAD)"
PROJECT_DIR="$PWD"
log_info() { :; }; log_warn() { :; }; log_error() { :; }
source scripts/lib/release-safety.sh
release_assert_preservation_floor unresolved-legacy-reference
printf 'PASS absent canonical floor preserves legacy behavior\n'
printf 'version=1\nfloor_commit=%s\n' "$floor" > .preservation-release-floor
chmod 600 .preservation-release-floor
[[ "$(stat -c '%a' .preservation-release-floor)" == 600 ]]
release_assert_preservation_floor "$candidate"
printf 'PASS native 0600 floor accepts real descendant\n'
if release_assert_preservation_floor "$old"; then echo 'FAIL old candidate accepted'; exit 1; fi
printf 'PASS real old candidate rejected\n'
if PRESERVATION_RELEASE_FLOOR_FILE="$SANDBOX/missing-floor" release_assert_preservation_floor "$old"; then
    echo 'FAIL malicious absent-path override bypassed canonical floor'; exit 1
fi
printf 'PASS malicious environment cannot redirect canonical floor\n'
# Old HEAD exercises the exact forward deploy boundary. Rollback candidates use
# the same real old commit explicitly and through the accepted receipt.
git checkout -q --detach "$old"
cat > .env.production <<'ENV'
printf 'ENV_REACHED\n' > env.receipt
exit 88
ENV
cat > bin/docker <<'DOCKER'
#!/usr/bin/env bash
printf 'DOCKER_REACHED\n' > docker.receipt
exit 89
DOCKER
chmod +x bin/docker
printf 'previous_tag=%s\n' "$old" > .release-accepted
for mode in deploy rollback-explicit rollback-default; do
    args=(bash ./scripts/rollback.sh)
    if [[ "$mode" == deploy ]]; then args=(bash ./scripts/deploy-zero-downtime.sh "$old"); fi
    if [[ "$mode" == rollback-explicit ]]; then args+=("$old"); fi
    if PATH="$PWD/bin:$PATH" PRESERVATION_RELEASE_FLOOR_FILE="$SANDBOX/missing-floor" "${args[@]}" > "$SANDBOX/$mode.log" 2>&1; then
        echo "FAIL $mode accepted old candidate"; exit 1
    fi
    [[ ! -e env.receipt && ! -e docker.receipt && ! -d backups && ! -e .last-deploy-attempt ]]
    grep -q 'older than the preservation release floor' "$SANDBOX/$mode.log"
    printf 'PASS %s ignores malicious override before environment/registry/backup/migration/traffic\n' "$mode"
done
git checkout -q --detach "$candidate"
git branch mutable-image-alias "$candidate"
git branch deadbeef "$candidate"
for tag in "$old" "${old:0:8}" mutable-image-alias 00000000 deadbeef; do
    status=0
    PATH="$PWD/bin:$PATH" bash ./scripts/deploy-zero-downtime.sh "$tag" > "$SANDBOX/image-tag.log" 2>&1 || status=$?
    if [[ "$status" == 88 || -e env.receipt ]]; then
        echo 'FAIL compatible HEAD allowed unsafe image tag to source production environment'; exit 1
    fi
    [[ "$status" -ne 0 && "$status" -ne 88 ]]
    [[ ! -e env.receipt && ! -e docker.receipt && ! -d backups && ! -e .last-deploy-attempt ]]
    printf 'PASS compatible HEAD rejects unsafe image tag before every sensitive action\n'
done
git checkout -q --detach "$old"
status=0
PATH="$PWD/bin:$PATH" bash ./scripts/deploy-zero-downtime.sh "$candidate" > "$SANDBOX/old-head.log" 2>&1 || status=$?
[[ "$status" -ne 0 && "$status" -ne 88 && ! -e env.receipt && ! -e docker.receipt ]]
printf 'PASS compatible image does not bypass old checkout HEAD\n'
git checkout -q --detach "$candidate"
for tag in "$candidate" "${candidate:0:8}" "${floor:0:8}"; do
    status=0
    PATH="$PWD/bin:$PATH" bash ./scripts/deploy-zero-downtime.sh "$tag" > "$SANDBOX/compatible.log" 2>&1 || status=$?
    [[ "$status" == 88 && -e env.receipt && ! -e docker.receipt && ! -d backups && ! -e .last-deploy-attempt ]]
    rm -- env.receipt
    printf 'PASS authoritative full/prefix compatible image reaches environment boundary\n'
done
# Absent floor keeps the existing tag contract, including legacy mutable tags.
rm -- .preservation-release-floor
status=0
PATH="$PWD/bin:$PATH" bash ./scripts/deploy-zero-downtime.sh mutable-image-alias > "$SANDBOX/absent.log" 2>&1 || status=$?
[[ "$status" == 88 && -e env.receipt && ! -e docker.receipt ]]
printf 'PASS absent floor preserves legacy image-tag behavior\n'
printf 'Ran 17 native preservation floor checks\n'

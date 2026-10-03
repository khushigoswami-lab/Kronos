#!/usr/bin/env bash

# Shared release state and host-serialization helpers.  Callers set
# PROJECT_DIR and provide log_info/log_warn/log_error before sourcing this file.

release_lock_acquire() {
    local lock_file="${RELEASE_LOCK_FILE:-$PROJECT_DIR/.release.lock}"

    if ! command -v flock >/dev/null 2>&1; then
        log_error "flock is required for release serialization but is not available"
        return 1
    fi

    # A deploy may invoke rollback after a post-drain assertion failure. The
    # child inherits FD 9, so it reuses the parent's lock instead of racing it.
    if [[ "${RELEASE_LOCK_HELD:-}" == "1" ]]; then
        if flock -n 9; then
            log_info "reusing inherited release lock $lock_file"
            return 0
        fi
        log_error "inherited release lock is unavailable"
        return 1
    fi

    # FD 9 intentionally remains open for the whole script lifetime.
    # Keep an existing lock path's inode intact for operational inspection.
    exec 9>>"$lock_file"
    if ! flock -n 9; then
        log_error "another deploy, rollback, or catalog seed already owns $lock_file"
        return 1
    fi
    export RELEASE_LOCK_HELD=1
    log_info "acquired release lock $lock_file"
}

release_atomic_write() {
    local target="$1"
    local content="$2"
    local tmp
    tmp="$(mktemp "${target}.tmp.XXXXXX")"
    printf '%s\n' "$content" > "$tmp"
    mv -f "$tmp" "$target"
}

release_record_attempt() {
    local tag="$1"
    local phase="$2"
    local tmp
    tmp="$(mktemp "$PROJECT_DIR/.last-deploy-attempt.tmp.XXXXXX")"
    {
        printf 'tag=%s\n' "$tag"
        printf 'phase=%s\n' "$phase"
        printf 'recorded_at=%s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    } > "$tmp"
    mv -f "$tmp" "$PROJECT_DIR/.last-deploy-attempt"
}

release_receipt_value() {
    local key="$1"
    local receipt="$PROJECT_DIR/.release-accepted"
    [[ -f "$receipt" ]] || return 1
    awk -F= -v key="$key" '$1 == key { print substr($0, length(key) + 2); exit }' "$receipt"
}

release_current_tag() {
    local tag
    tag="$(release_receipt_value current_tag 2>/dev/null || true)"
    if [[ -n "$tag" ]]; then
        printf '%s\n' "$tag"
    elif [[ -f "$PROJECT_DIR/.last-deploy-tag" ]]; then
        cat "$PROJECT_DIR/.last-deploy-tag"
    else
        return 1
    fi
}

release_previous_tag() {
    local tag
    tag="$(release_receipt_value previous_tag 2>/dev/null || true)"
    if [[ -n "$tag" ]]; then
        printf '%s\n' "$tag"
    elif [[ -f "$PROJECT_DIR/.last-deploy-tag.prev" ]]; then
        cat "$PROJECT_DIR/.last-deploy-tag.prev"
    else
        return 1
    fi
}

# A root-owned preservation capture can establish the oldest Git commit that
# this host may deploy or roll back to. The file is intentionally local policy
# rather than a repository artifact: a capture predates the release that
# enforces it, and no signing secret is needed inside the application checkout.
#
# Contract when present: a regular, non-symlink 0600 file with exactly:
#   version=1
#   floor_commit=<40 lowercase hex SHA>
# The absent-file path intentionally preserves legacy release behavior.
release_assert_preservation_floor() {
    local candidate_ref="$1"
    # Host policy has one canonical location; caller environment cannot bypass it.
    local floor_file="$PROJECT_DIR/.preservation-release-floor"
    local floor_line_count
    local floor_mode
    local -a floor_lines=()
    local floor_commit
    local resolved_floor
    local resolved_candidate

    if [[ ! -e "$floor_file" && ! -L "$floor_file" ]]; then
        return 0
    fi

    if [[ -L "$floor_file" || ! -f "$floor_file" ]]; then
        log_error "preservation release floor must be a regular non-symlink file"
        return 1
    fi

    if ! floor_mode="$(stat -c '%a' -- "$floor_file" 2>/dev/null)" || [[ "$floor_mode" != "600" ]]; then
        log_error "preservation release floor must have mode 0600"
        return 1
    fi

    if ! floor_line_count="$(wc -l < "$floor_file" 2>/dev/null)"; then
        log_error "preservation release floor cannot be read"
        return 1
    fi
    floor_line_count="$(tr -d '[:space:]' <<< "$floor_line_count")"
    if [[ "$floor_line_count" != "2" ]] || ! mapfile -t floor_lines < "$floor_file" \
        || [[ "${#floor_lines[@]}" -ne 2 ]] || [[ "${floor_lines[0]}" != "version=1" ]] \
        || [[ ! "${floor_lines[1]}" =~ ^floor_commit=([0-9a-f]{40})$ ]]; then
        log_error "preservation release floor is malformed"
        return 1
    fi
    floor_commit="${BASH_REMATCH[1]}"

    if ! resolved_floor="$(git rev-parse --verify --end-of-options "${floor_commit}^{commit}" 2>/dev/null)"; then
        log_error "preservation release floor commit cannot be resolved locally"
        return 1
    fi
    if ! resolved_candidate="$(git rev-parse --verify --end-of-options "${candidate_ref}^{commit}" 2>/dev/null)"; then
        log_error "preservation release candidate commit cannot be resolved locally"
        return 1
    fi
    if ! git merge-base --is-ancestor "$resolved_floor" "$resolved_candidate"; then
        log_error "release candidate is older than the preservation release floor"
        return 1
    fi

    log_info "release candidate $resolved_candidate descends from preservation floor $resolved_floor"
}

release_newest_container_id() {
    local svc="$1"
    local ids
    # shellcheck disable=SC2086
    ids=$(docker compose $COMPOSE_FILES ps -q "$svc")
    [[ -n "$ids" ]] || return 1
    echo "$ids" | xargs -r docker inspect --format '{{.Created}} {{.Id}}' \
        | sort -r \
        | head -1 \
        | awk '{print $2}'
}

release_assert_container_image() {
    local container_id="$1"
    local expected_image="$2"
    local expected_image_id="$3"
    local running_image
    local running_image_id
    running_image="$(docker inspect --format '{{.Config.Image}}' "$container_id")"
    if [[ "$running_image" != "$expected_image" ]]; then
        log_error "container $container_id is running $running_image but expected $expected_image"
        return 1
    fi
    running_image_id="$(docker inspect --format '{{.Image}}' "$container_id")"
    if [[ "$running_image_id" != "$expected_image_id" ]]; then
        log_error "container $container_id has image ID $running_image_id but expected $expected_image_id"
        return 1
    fi
}

release_commit_accepted() {
    local current_tag="$1"
    local digest_file="$2"
    local previous_tag=""
    local receipt_tmp

    previous_tag="$(release_current_tag 2>/dev/null || true)"
    receipt_tmp="$(mktemp "$PROJECT_DIR/.release-accepted.tmp.XXXXXX")"
    {
        printf 'current_tag=%s\n' "$current_tag"
        printf 'previous_tag=%s\n' "$previous_tag"
        printf 'accepted_at=%s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
        if [[ -f "$digest_file" ]]; then
            sed 's/^/image_/' "$digest_file"
        fi
    } > "$receipt_tmp"

    # This is the authoritative atomic pointer transition.  The two older
    # tag files are compatibility views for existing operators and scripts.
    mv -f "$receipt_tmp" "$PROJECT_DIR/.release-accepted"
    release_atomic_write "$PROJECT_DIR/.last-deploy-tag" "$current_tag"
    release_atomic_write "$PROJECT_DIR/.last-deploy-tag.prev" "$previous_tag"
    if [[ -f "$digest_file" ]]; then
        local digest_tmp
        digest_tmp="$(mktemp "$PROJECT_DIR/.last-deploy-digests.tmp.XXXXXX")"
        cp "$digest_file" "$digest_tmp"
        mv -f "$digest_tmp" "$PROJECT_DIR/.last-deploy-digests"
    fi
    release_record_attempt "$current_tag" accepted
}

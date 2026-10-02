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

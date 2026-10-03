#!/usr/bin/env bash
set -euo pipefail
set +x
: "${PAYMENTS_RECONCILE_SECRET:?Missing reconciliation secret}"
: "${PAYMENTS_INTERNAL_ORIGIN:?Missing loopback or internal application origin}"
case "$PAYMENTS_INTERNAL_ORIGIN" in
  http://127.0.0.1:*|http://localhost:*|http://app:*|https://*) ;;
  *) echo 'Unsupported internal origin' >&2; exit 2 ;;
esac
# Secret is fed through stdin config, never a process argument or log line.
printf 'header = "Authorization: Bearer %s"\n' "$PAYMENTS_RECONCILE_SECRET" |
  curl --config - --fail-with-body --silent --show-error --max-time 240 \
    --request POST "${PAYMENTS_INTERNAL_ORIGIN%/}/api/internal/payments/reconcile"

#!/usr/bin/env bash
set -euo pipefail
set +x
: "${PAYMENTS_RECONCILE_SECRET:?Missing reconciliation secret}"
: "${PAYMENTS_INTERNAL_ORIGIN:?Missing loopback or internal application origin}"
origin=${PAYMENTS_INTERNAL_ORIGIN%/}
if [[ ! "$origin" =~ ^http://(127\.0\.0\.1|localhost|app):[0-9]+$ && ! "$origin" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
  echo 'Unsupported internal origin' >&2
  exit 2
fi
case "$PAYMENTS_RECONCILE_SECRET" in
  *$'\n'*|*$'\r'*) echo 'Invalid reconciliation credential' >&2; exit 2 ;;
esac
# Quote the curl config value without exposing it as a process argument.
credential=${PAYMENTS_RECONCILE_SECRET//\\/\\\\}
credential=${credential//\"/\\\"}
# Secret is fed through stdin config, never a process argument or log line.
printf 'header = "Authorization: Bearer %s"\n' "$credential" |
  curl --disable --config - --fail-with-body --silent --show-error --max-time 240 \
    --request POST "$origin/api/internal/payments/reconcile"

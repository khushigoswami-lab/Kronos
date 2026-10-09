#!/usr/bin/env bash
set -euo pipefail

DESELECT_FILE="${1:-ppt-service/ci-deselect.txt}"

if [ ! -f "$DESELECT_FILE" ]; then
  echo "Error: deselect file $DESELECT_FILE not found" >&2
  exit 1
fi

# Extract max-entries
MAX_ENTRIES=$(grep -E '^#\s*max-entries:\s*[0-9]+' "$DESELECT_FILE" | sed -E 's/^#\s*max-entries:\s*([0-9]+)/\1/')

if [ -z "$MAX_ENTRIES" ]; then
  echo "Error: # max-entries: N header missing in $DESELECT_FILE" >&2
  exit 1
fi

# Count actual deselect entries (lines starting with --deselect)
ACTUAL_COUNT=$(grep -c '^--deselect ' "$DESELECT_FILE" || true)

echo "ci-deselect.txt check: max-entries = $MAX_ENTRIES, actual = $ACTUAL_COUNT"

if [ "$ACTUAL_COUNT" -gt "$MAX_ENTRIES" ]; then
  echo "FAILURE: ci-deselect.txt has $ACTUAL_COUNT entries, exceeding max-entries limit of $MAX_ENTRIES!" >&2
  echo "Do not add new test failures to deselect without explicit approval." >&2
  exit 1
fi

echo "OK: deselect count ($ACTUAL_COUNT) is within budget ($MAX_ENTRIES)"

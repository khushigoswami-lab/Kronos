#!/usr/bin/env bash
set -euo pipefail
set +x
dry_run=false
release_dir=''
environment_file=''
service_user=''
while (($#)); do
  case "$1" in
    --dry-run) dry_run=true; shift ;;
    --release-dir|--environment-file|--user)
      (($# >= 2)) || { echo 'Missing installer argument' >&2; exit 2; }
      case "$1" in
        --release-dir) release_dir=$2 ;;
        --environment-file) environment_file=$2 ;;
        --user) service_user=$2 ;;
      esac
      shift 2 ;;
    *) echo 'Usage: install-reconciliation.sh [--dry-run] --release-dir /pinned/release --environment-file /protected/file --user application-user' >&2; exit 2 ;;
  esac
done
# Unit substitutions are deliberately limited to unambiguous absolute paths.
for path in "$release_dir" "$environment_file"; do
  [[ "$path" =~ ^/[A-Za-z0-9_./-]+$ ]] || { echo 'Use an absolute path without spaces or systemd specifiers' >&2; exit 2; }
done
[[ "$service_user" =~ ^[a-z_][a-z0-9_-]*[$]?$ ]] || { echo 'Invalid service user' >&2; exit 2; }
[[ -d "$release_dir" && -f "$release_dir/scripts/billing/reconcile-checkouts.sh" && -f "$environment_file" ]] || { echo 'Release or protected environment file is missing' >&2; exit 2; }
release_dir=$(cd -- "$release_dir" && pwd -P)
unit_source="$release_dir/ops/systemd"
[[ -f "$unit_source/bni-payments-reconcile.service" && -f "$unit_source/bni-payments-reconcile.timer" ]] || { echo 'Release has no reconciliation unit templates' >&2; exit 2; }
render_service() {
  sed -e "s|@RELEASE_DIR@|$release_dir|g" -e "s|@ENVIRONMENT_FILE@|$environment_file|g" -e "s|@SERVICE_USER@|$service_user|g" "$unit_source/bni-payments-reconcile.service"
}
if $dry_run; then
  render_service
  cat "$unit_source/bni-payments-reconcile.timer"
  exit 0
fi
((EUID == 0)) || { echo 'Installation requires the release operator with root privileges' >&2; exit 2; }
id "$service_user" >/dev/null
[[ $(stat -c '%u' "$environment_file") == 0 ]] || { echo 'Environment file must be root-owned' >&2; exit 2; }
mode=$(stat -c '%a' "$environment_file")
[[ "$mode" == 600 || "$mode" == 640 ]] || { echo 'Environment file must have mode600 or640' >&2; exit 2; }
temporary_dir=$(mktemp -d)
trap 'rm -f -- "$temporary_dir/bni-payments-reconcile.service" "$temporary_dir/bni-payments-reconcile.timer"; rmdir -- "$temporary_dir"' EXIT
render_service > "$temporary_dir/bni-payments-reconcile.service"
cp -- "$unit_source/bni-payments-reconcile.timer" "$temporary_dir/bni-payments-reconcile.timer"
systemd-analyze verify "$temporary_dir/bni-payments-reconcile.service" "$temporary_dir/bni-payments-reconcile.timer"
install -m 0644 -- "$temporary_dir/bni-payments-reconcile.service" /etc/systemd/system/bni-payments-reconcile.service
install -m 0644 -- "$temporary_dir/bni-payments-reconcile.timer" /etc/systemd/system/bni-payments-reconcile.timer
systemctl daemon-reload
systemctl enable --now bni-payments-reconcile.timer
systemctl list-timers bni-payments-reconcile.timer --no-pager

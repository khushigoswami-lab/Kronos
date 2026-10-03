#!/usr/bin/env python3
"""Verify the precondition for starting the temporary profile-write floor.

This script deliberately refuses to infer a drain from elapsed time.  A caller
must provide a Traefik service metric and a separate worker-quiescence command;
both must be affirmative in the same observation before the gate can start.
"""

from __future__ import annotations

import argparse
import json
import re
import shlex
import subprocess
import time
from pathlib import Path
from typing import Sequence
from urllib.request import Request, urlopen


# This is both the reviewed surface inventory and the source for the Traefik
# rule in gate-docker.sh.  It names only mutating preservation-sensitive paths;
# read, HEAD, OPTIONS, and public OTP send/verify are intentionally absent.
PROFILE_WRITE_PATH_AUDIT = (
    # Legacy profile writers.
    "/api/profile",
    "/api/profile/{token}",
    "/api/profile/upload",
    # Current public profile writers.  OTP endpoints deliberately stay open.
    "/api/public/{token}/members/{memberId}/profile",
    "/api/public/{token}/members/{memberId}/profile/draft",
    "/api/public/{token}/members/{memberId}/profile/review-decision/{submissionId}/ack",
    "/api/public/{token}/upload",
    # Chapter-admin member, profile, review, import, and media writers.
    "/api/chapters/{chapterId}",
    "/api/chapters/{chapterId}/members",
    "/api/chapters/{chapterId}/members/{memberId}",
    "/api/chapters/{chapterId}/members/{memberId}/profile",
    "/api/chapters/{chapterId}/members/{memberId}/connections",
    "/api/chapters/{chapterId}/profiles",
    "/api/chapters/{chapterId}/profile-submissions/{submissionId}",
    "/api/chapters/{chapterId}/import",
    "/api/chapters/{chapterId}/import/detect",
    "/api/chapters/{chapterId}/import/preview",
    "/api/chapters/{chapterId}/slide-content/{slideId}/upload",
    "/api/chapters/{chapterId}/audio-tracks",
    "/api/chapters/{chapterId}/audio-tracks/{trackId}",
    "/api/chapters/{chapterId}/theme",
    "/api/uploads/layout-asset",
    "/api/ppt/upload-photo",
    # Internal writers used by workers and the legacy BNI importer.
    "/api/internal/bni-fetch/submit-profile",
    "/api/internal/bni-fetch/submit",
)

_SERVICE_METRIC = re.compile(
    r'^traefik_service_open_connections\{(?P<labels>[^}]*)\}\s+(?P<value>[-+0-9.eE]+)\s*$'
)
_SERVICE_LABEL = re.compile(r'(?:^|,)service="(?P<service>(?:\\.|[^"\\])*)"(?:,|$)')


def profile_write_path_audit() -> tuple[str, ...]:
    """Return the reviewed writer paths without deriving them from requests."""

    return PROFILE_WRITE_PATH_AUDIT


def service_open_connections(metrics: str, service: str) -> float:
    """Return the exact Traefik service's current open connection total.

    The metric can be split across protocol labels, so every matching series is
    summed.  A missing target metric is a failed precondition, not a zero.
    """

    values: list[float] = []
    for line in metrics.splitlines():
        match = _SERVICE_METRIC.match(line.strip())
        if not match:
            continue
        label = _SERVICE_LABEL.search(match.group("labels"))
        if not label or label.group("service") != service:
            continue
        values.append(float(match.group("value")))
    if not values:
        raise ValueError(f"No Traefik service open-connection metric for {service}")
    return sum(values)


def fetch_metrics(metrics_url: str, timeout_seconds: float) -> str:
    request = Request(metrics_url, headers={"Cache-Control": "no-cache"})
    with urlopen(request, timeout=timeout_seconds) as response:  # nosec B310: operator supplied local endpoint
        return response.read().decode("utf-8")


def worker_is_quiescent(command: str, timeout_seconds: float) -> bool:
    if not command.strip():
        raise ValueError("A worker-quiescence command is required")
    result = subprocess.run(
        shlex.split(command),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=timeout_seconds,
        check=False,
    )
    return result.returncode == 0


def wait_for_drain(
    *,
    metrics_url: str,
    service: str,
    worker_command: str,
    timeout_seconds: float,
    poll_seconds: float,
) -> dict[str, object]:
    """Require metric-zero and worker-quiescence together before returning."""

    deadline = time.monotonic() + timeout_seconds
    last_connections: float | None = None
    last_worker_quiescent = False
    while True:
        metrics = fetch_metrics(metrics_url, min(5.0, max(0.1, deadline - time.monotonic())))
        last_connections = service_open_connections(metrics, service)
        last_worker_quiescent = worker_is_quiescent(
            worker_command,
            min(5.0, max(0.1, deadline - time.monotonic())),
        )
        if last_connections == 0 and last_worker_quiescent:
            return {
                "service": service,
                "openConnections": 0,
                "workerQuiescent": True,
            }
        if time.monotonic() >= deadline:
            raise TimeoutError(
                "Writer drain did not reach both Traefik service zero and worker quiescence "
                f"(connections={last_connections}, workerQuiescent={last_worker_quiescent})"
            )
        time.sleep(min(poll_seconds, max(0.01, deadline - time.monotonic())))


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify a profile writer drain before starting its retry gate")
    parser.add_argument("--metrics-url", required=True)
    parser.add_argument("--service", required=True)
    parser.add_argument("--worker-check-command", required=True)
    parser.add_argument("--timeout-seconds", type=float, default=60.0)
    parser.add_argument("--poll-seconds", type=float, default=0.25)
    parser.add_argument("--receipt", type=Path)
    args = parser.parse_args(argv)
    if args.timeout_seconds <= 0 or args.poll_seconds <= 0:
        parser.error("timeout and poll values must be positive")

    receipt = wait_for_drain(
        metrics_url=args.metrics_url,
        service=args.service,
        worker_command=args.worker_check_command,
        timeout_seconds=args.timeout_seconds,
        poll_seconds=args.poll_seconds,
    )
    encoded = json.dumps(receipt, separators=(",", ":"))
    if args.receipt:
        args.receipt.write_text(encoded + "\n", encoding="utf-8")
    print(encoded)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""A stateless retry gate for the temporary profile-write floor.

Traefik decides which paths reach this process.  The process deliberately has
no database, media, credential, or upstream dependencies so it cannot expose
or mutate application state while a writer floor is active.
"""

from __future__ import annotations

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


RETRY_AFTER_SECONDS = 15
RESPONSE_BODY = json.dumps(
    {
        "error": "Profile write floor active",
        "retryAfterSeconds": RETRY_AFTER_SECONDS,
    },
    separators=(",", ":"),
).encode("utf-8")


class ProfileWriteFloorHandler(BaseHTTPRequestHandler):
    """Return a bounded, non-cacheable retry response without logging input."""

    protocol_version = "HTTP/1.1"

    def _respond(self) -> None:
        self.send_response(503)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Retry-After", str(RETRY_AFTER_SECONDS))
        self.send_header("Connection", "close")
        self.send_header("Content-Length", str(len(RESPONSE_BODY)))
        self.end_headers()
        self.wfile.write(RESPONSE_BODY)
        self.close_connection = True

    def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self._respond()

    def do_PUT(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self._respond()

    def do_PATCH(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self._respond()

    def do_DELETE(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self._respond()

    def do_OPTIONS(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        self.send_response(405)
        self.send_header("Allow", "POST, PUT, PATCH, DELETE")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, _format: str, *_args: object) -> None:
        # Do not record paths, query strings, or request-derived data.
        return


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve temporary profile write-floor retries")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), ProfileWriteFloorHandler)
    try:
        server.serve_forever()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

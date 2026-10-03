import importlib.util
import json
import subprocess
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from socketserver import ThreadingMixIn
from http.server import HTTPServer

ROOT = Path(__file__).resolve().parents[1]


def load_gate():
    spec = importlib.util.spec_from_file_location("profile_write_floor_gate", ROOT / "gate.py")
    if spec is None or spec.loader is None:
        raise RuntimeError("Unable to load gate")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True


class GateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.gate = load_gate()
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), cls.gate.ProfileWriteFloorHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def request(self, method):
        connection = HTTPConnection("127.0.0.1", self.server.server_port, timeout=2)
        connection.request(method, "/api/public/token/members/member/profile")
        response = connection.getresponse()
        body = response.read()
        headers = dict(response.getheaders())
        connection.close()
        return response.status, headers, body

    def test_returns_non_cacheable_retryable_json_for_a_mutating_request(self):
        status, headers, body = self.request("POST")
        self.assertEqual(status, 503)
        self.assertEqual(headers["Retry-After"], "15")
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(headers["Connection"].lower(), "close")
        self.assertEqual(headers["Content-Type"], "application/json")
        self.assertEqual(json.loads(body), {
            "error": "Profile write floor active",
            "retryAfterSeconds": 15,
        })

    def test_never_echoes_a_request_path_or_payload(self):
        status, _headers, body = self.request("PUT")
        self.assertEqual(status, 503)
        self.assertNotIn(b"/api/", body)
        self.assertNotIn(b"member", body)

    def test_indexed_shell_blob_uses_lf_only_for_linux_execution(self):
        result = subprocess.run(
            ["git", "show", ":scripts/profile-write-floor/gate-docker.sh"],
            cwd=ROOT.parents[1],
            check=True,
            capture_output=True,
        )
        self.assertNotIn(b"\r", result.stdout)


if __name__ == "__main__":
    unittest.main()

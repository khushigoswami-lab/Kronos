import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SELF_PATH = Path(__file__).resolve()
WINDOWS_GIT_BASH = Path(r"C:\Program Files\Git\bin\bash.exe")
LIVE_TRAEFIK_IMAGE = "traefik@sha256:c925e2d50595aeef7e09379ac9479f124335dde280406509921bffd015bdb3b9"


class _UpstreamState:
    old_started = threading.Event()
    release_old = threading.Event()


class _UpstreamHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _reply(self, status: int, payload: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/state":
            self._reply(200, json.dumps({"oldStarted": _UpstreamState.old_started.is_set()}).encode())
            return
        self._reply(200, b"upstream-get")

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        if length:
            self.rfile.read(length)
        if self.path == "/api/profile":
            _UpstreamState.old_started.set()
            if not _UpstreamState.release_old.wait(30):
                self._reply(504, b"old-write-timeout")
                return
            self._reply(200, b"old-write-complete")
            return
        if self.path == "/release":
            _UpstreamState.release_old.set()
            self._reply(200, b"released")
            return
        self._reply(200, b"upstream-post")

    def log_message(self, _format: str, *_args: object) -> None:
        return


def serve_upstream() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", 8080), _UpstreamHandler)
    server.serve_forever()


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def docker(*args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["docker", *args],
        check=check,
        capture_output=True,
        text=True,
    )


def http(method: str, url: str, *, body: bytes | None = None, timeout: float = 4) -> tuple[int, dict[str, str], bytes]:
    request = Request(url, data=body, method=method, headers={"Host": "floor.test"})
    try:
        with urlopen(request, timeout=timeout) as response:  # nosec B310: isolated loopback fixture
            return response.status, dict(response.headers.items()), response.read()
    except HTTPError as error:
        return error.code, dict(error.headers.items()), error.read()


@unittest.skipUnless(
    os.environ.get("RUN_PROFILE_WRITE_FLOOR_TRAEFIK") == "1",
    "set RUN_PROFILE_WRITE_FLOOR_TRAEFIK=1 for the disposable Docker/Traefik topology",
)
class IsolatedTraefikFloorTests(unittest.TestCase):
    """Exercise the real Docker provider and metric gate, never live Traefik."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.bash = str(WINDOWS_GIT_BASH) if os.name == "nt" and WINDOWS_GIT_BASH.is_file() else shutil.which("bash")
        if not cls.bash:
            raise unittest.SkipTest("bash is required to run gate-docker.sh")
        cls.owner = f"mr-h-floor-selftest-{os.getpid()}"
        cls.network = f"mr-h-floor-net-{os.getpid()}"
        cls.traefik = f"mr-h-floor-traefik-{os.getpid()}"
        cls.upstream = f"mr-h-floor-upstream-{os.getpid()}"
        cls.gate = f"mr-h-floor-gate-{os.getpid()}"
        cls.web_port = free_port()
        cls.metrics_port = free_port()
        cls.traefik_image = os.environ.get("TEST_TRAEFIK_IMAGE", LIVE_TRAEFIK_IMAGE)
        _UpstreamState.old_started.clear()
        _UpstreamState.release_old.clear()

        cls.network_id = docker("network", "create", "--label", f"profile-write-floor.owner={cls.owner}", cls.network).stdout.strip()
        try:
            cls.traefik_id = docker(
                "run", "--detach", "--name", cls.traefik,
                "--network", cls.network,
                "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "128", "--memory", "128m", "--cpus", "0.25",
                "--publish", f"127.0.0.1:{cls.web_port}:80",
                "--publish", f"127.0.0.1:{cls.metrics_port}:8082",
                "--mount", "type=bind,src=/var/run/docker.sock,dst=/var/run/docker.sock,readonly",
                "--env", "GOMAXPROCS=2",
                "--label", f"profile-write-floor.owner={cls.owner}",
                cls.traefik_image,
                "--log.level=DEBUG",
                "--providers.docker=true",
                "--providers.docker.exposedbydefault=false",
                f"--providers.docker.constraints=Label(`profile-write-floor.owner`, `{cls.owner}`)",
                f"--providers.docker.network={cls.network}",
                "--entrypoints.web.address=:80",
                "--entrypoints.metrics.address=:8082",
                "--metrics.prometheus=true",
                "--metrics.prometheus.entryPoint=metrics",
            ).stdout.strip()
            cls.traefik_image_identity = docker("image", "inspect", "--format", "{{json .RepoDigests}}", cls.traefik_image).stdout.strip()
            print(f"fixture Traefik image={cls.traefik_image} digests={cls.traefik_image_identity}")
            cls.upstream_id = docker(
                "run", "--detach", "--name", cls.upstream,
                "--network", cls.network,
                "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64", "--memory", "128m", "--cpus", "0.25",
                "--expose", "8080",
                "--mount", f"type=bind,src={SELF_PATH},dst=/fixture/test_traefik_integration.py,readonly",
                "--label", f"profile-write-floor.owner={cls.owner}",
                "--label", "traefik.enable=true",
                "--label", f"traefik.docker.network={cls.network}",
                "--label", "traefik.http.routers.floor-upstream.rule=Host(`floor.test`)",
                "--label", "traefik.http.routers.floor-upstream.entrypoints=web",
                "--label", "traefik.http.routers.floor-upstream.service=floor-upstream",
                "--label", "traefik.http.services.floor-upstream.loadbalancer.server.port=8080",
                "python:3.12-alpine", "python", "/fixture/test_traefik_integration.py", "--serve-upstream",
            ).stdout.strip()
            try:
                cls.wait_for(lambda: docker("exec", cls.upstream, "python", "-c", "import socket; s=socket.create_connection(('127.0.0.1',8080),timeout=2); s.close()", check=False).returncode == 0, "upstream socket readiness", timeout=30)
                cls.wait_for(lambda: http("GET", f"http://127.0.0.1:{cls.web_port}/health")[0] == 200, "upstream router", timeout=20)
            except AssertionError as error:
                upstream_logs = docker("logs", cls.upstream, check=False)
                traefik_logs = docker("logs", cls.traefik, check=False)
                labels = docker("inspect", "--format", "{{json .Config.Labels}}", cls.upstream, check=False).stdout
                upstream_state = docker("inspect", "--format", "{{json .State}}", cls.upstream, check=False).stdout
                traefik_state = docker("inspect", "--format", "{{json .State}}", cls.traefik, check=False).stdout
                raise AssertionError(
                    f"{error}; labels={labels}; upstreamState={upstream_state}; traefikState={traefik_state}; "
                    f"upstreamStdout={upstream_logs.stdout}; upstreamStderr={upstream_logs.stderr}; "
                    f"traefikStdout={traefik_logs.stdout}; traefikStderr={traefik_logs.stderr}"
                ) from error
        except Exception:
            cls.tearDownClass()
            raise

    @classmethod
    def tearDownClass(cls) -> None:
        for container, expected_id in ((getattr(cls, "gate", ""), getattr(cls, "gate_id", "")), (getattr(cls, "upstream", ""), getattr(cls, "upstream_id", "")), (getattr(cls, "traefik", ""), getattr(cls, "traefik_id", ""))):
            if not container or not expected_id:
                continue
            inspect = docker("inspect", "--format", "{{json .}}", container, check=False)
            if inspect.returncode == 0 and json.loads(inspect.stdout)["Id"] == expected_id and json.loads(inspect.stdout)["Config"]["Labels"].get("profile-write-floor.owner") == getattr(cls, "owner", ""):
                docker("rm", "--force", container, check=False)
        network = getattr(cls, "network", "")
        if network:
            label = docker("network", "inspect", "--format", "{{json .}}", network, check=False)
            if label.returncode == 0 and json.loads(label.stdout)["Id"] == getattr(cls, "network_id", "") and json.loads(label.stdout)["Labels"].get("profile-write-floor.owner") == getattr(cls, "owner", ""):
                docker("network", "rm", network, check=False)

    @classmethod
    def wait_for(cls, predicate, description: str, timeout: float = 12) -> None:
        deadline = time.monotonic() + timeout
        last_error: Exception | None = None
        while time.monotonic() < deadline:
            try:
                if predicate():
                    return
            except Exception as error:  # router discovery is asynchronous
                last_error = error
            time.sleep(0.1)
        raise AssertionError(f"Timed out waiting for {description}: {last_error}")

    def gate_command(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [self.bash, str(ROOT / "gate-docker.sh"), *args],
            check=False,
            capture_output=True,
            text=True,
        )

    def test_old_write_finishes_before_metric_and_worker_drain_can_start_the_floor(self):
        with ThreadPoolExecutor(max_workers=1) as executor:
            old_write = executor.submit(
                http,
                "POST",
                f"http://127.0.0.1:{self.web_port}/api/profile",
                body=b"old-writer-request",
                timeout=35,
            )
            self.wait_for(
                lambda: json.loads(http("GET", f"http://127.0.0.1:{self.web_port}/state")[2])["oldStarted"],
                "old mutating request to reach the upstream",
            )
            self.wait_for(
                lambda: b'floor-upstream@docker' in urlopen(  # nosec B310: local fixture
                    f"http://127.0.0.1:{self.metrics_port}/metrics", timeout=2
                ).read(),
                "Traefik service metric publication",
            )

            start = subprocess.Popen(
                [self.bash, str(ROOT / "gate-docker.sh"),
                "start", "--name", self.gate, "--network", self.network, "--host", "floor.test",
                "--owner", self.owner,
                "--metrics-url", f"http://127.0.0.1:{self.metrics_port}/metrics",
                "--service", "floor-upstream@docker",
                "--worker-check-command", f'"{sys.executable}" -c "import sys; sys.exit(0)"',
                "--drain-timeout-seconds", "12"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            self.wait_for(
                lambda: docker("inspect", self.gate, check=False).returncode == 0 or start.poll() is not None,
                "gate container creation",
            )
            if start.poll() is not None:
                stdout, stderr = start.communicate(timeout=2)
                self.fail(f"gate activation exited before creation: {stdout}{stderr}")
            self.gate_id = docker("inspect", "--format", "{{.Id}}", self.gate).stdout.strip()
            try:
                self.wait_for(
                    lambda: http("POST", f"http://127.0.0.1:{self.web_port}/api/profile", body=b"new")[0] == 503,
                    "high-priority retry gate discovery before drain",
                )
            except AssertionError as error:
                gate_state = docker("inspect", "--format", "{{json .State}}", self.gate, check=False).stdout
                gate_logs = docker("logs", self.gate, check=False)
                gate_labels = docker("inspect", "--format", "{{json .Config.Labels}}", self.gate, check=False).stdout
                traefik_logs = docker("logs", self.traefik, check=False)
                direct = docker("exec", self.upstream, "python", "-c", "import urllib.request,urllib.error; r=urllib.request.Request('http://" + self.gate + ":8080/api/profile',data=b'x',method='POST');\ntry:\n print(urllib.request.urlopen(r,timeout=2).status)\nexcept urllib.error.HTTPError as e:\n print(e.code,e.read().decode())", check=False)
                if start.poll() is not None:
                    start_stdout, start_stderr = start.communicate(timeout=2)
                else:
                    start_stdout, start_stderr = "", "activation still waiting for drain"
                raise AssertionError(
                    f"{error}; gateState={gate_state}; gateStdout={gate_logs.stdout}; gateStderr={gate_logs.stderr}; "
                    f"activationStdout={start_stdout}; activationStderr={start_stderr}; gateLabels={gate_labels}; "
                    f"directStdout={direct.stdout}; directStderr={direct.stderr}; traefikStdout={traefik_logs.stdout}; traefikStderr={traefik_logs.stderr}"
                ) from error
            get_status, _headers, get_body = http("GET", f"http://127.0.0.1:{self.web_port}/api/profile")
            self.assertEqual((get_status, get_body), (200, b"upstream-get"))

            self.assertEqual(http("POST", f"http://127.0.0.1:{self.web_port}/release")[0], 200)
            old_status, _old_headers, old_body = old_write.result(timeout=10)
            self.assertEqual((old_status, old_body), (200, b"old-write-complete"))
            stdout, stderr = start.communicate(timeout=15)
            self.assertEqual(start.returncode, 0, stdout + stderr)

        status, headers, body = http("POST", f"http://127.0.0.1:{self.web_port}/api/profile", body=b"new")
        self.assertEqual(status, 503)
        self.assertEqual(headers["Retry-After"], "15")
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(json.loads(body), {"error": "Profile write floor active", "retryAfterSeconds": 15})
        get_status, _headers, get_body = http("GET", f"http://127.0.0.1:{self.web_port}/api/profile")
        self.assertEqual((get_status, get_body), (200, b"upstream-get"))

        protected_paths = [
            "/api/profile", "/api/profile/upload", "/api/profile/member",
            "/api/public/token/members/member/profile",
            "/api/public/token/members/member/profile/draft",
            "/api/public/token/members/member/profile/review-decision/decision/ack",
            "/api/public/token/upload", "/api/chapters/chapter", "/api/chapters/chapter/members",
            "/api/chapters/chapter/members/member",
            "/api/chapters/chapter/members/member/profile",
            "/api/chapters/chapter/members/member/connections",
            "/api/chapters/chapter/profiles",
            "/api/chapters/chapter/profile-submissions/submission",
            "/api/chapters/chapter/import", "/api/chapters/chapter/import/detect",
            "/api/chapters/chapter/import/preview",
            "/api/chapters/chapter/slide-content/slide/upload",
            "/api/chapters/chapter/audio-tracks",
            "/api/chapters/chapter/audio-tracks/track", "/api/chapters/chapter/theme",
            "/api/uploads/layout-asset", "/api/ppt/upload-photo",
            "/api/internal/bni-fetch/submit-profile", "/api/internal/bni-fetch/submit",
        ]
        for path in protected_paths:
            for suffix in ("", "/"):
                for method in ("POST", "PUT", "PATCH", "DELETE"):
                    with self.subTest(path=path + suffix, method=method):
                        status, _, _ = http(method, f"http://127.0.0.1:{self.web_port}{path}{suffix}", body=b"new")
                        self.assertEqual(status, 503)
                self.assertEqual(http("GET", f"http://127.0.0.1:{self.web_port}{path}{suffix}")[0], 200)
        for path in (
            "/api/public/token/members/member/profile/otp/send",
            "/api/public/token/members/member/profile/otp/verify",
            "/api/auth/callback/credentials", "/api/presentations",
        ):
            with self.subTest(unaffected_path=path):
                self.assertEqual(http("POST", f"http://127.0.0.1:{self.web_port}{path}", body=b"allowed")[0], 200)
        for method in ("HEAD", "OPTIONS"):
            # The fixture upstream has no implementation for these methods:
            # 501 proves they reached it instead of the 503 gate.
            self.assertEqual(http(method, f"http://127.0.0.1:{self.web_port}/api/profile")[0], 501)
            self.assertEqual(http(method, f"http://127.0.0.1:{self.web_port}/api/chapters/chapter")[0], 501)


if __name__ == "__main__":
    if "--serve-upstream" in sys.argv:
        serve_upstream()
    else:
        unittest.main()

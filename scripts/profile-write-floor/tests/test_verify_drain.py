import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_verifier():
    spec = importlib.util.spec_from_file_location("profile_write_floor_verify", ROOT / "verify-drain.py")
    if spec is None or spec.loader is None:
        raise RuntimeError("Unable to load verifier")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class DrainMetricTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.verifier = load_verifier()

    def test_reads_only_the_target_traefik_service_open_connection_metric(self):
        metrics = """# HELP traefik_service_open_connections How many open connections exist
traefik_service_open_connections{service=\"old-app@docker\"} 1
traefik_service_open_connections{service=\"new-app@docker\"} 0
traefik_entrypoint_open_connections{entrypoint=\"web\"} 99
"""
        self.assertEqual(self.verifier.service_open_connections(metrics, "old-app@docker"), 1)
        self.assertEqual(self.verifier.service_open_connections(metrics, "new-app@docker"), 0)

    def test_refuses_to_claim_a_drain_when_the_target_metric_is_absent(self):
        with self.assertRaisesRegex(ValueError, "No Traefik service open-connection metric"):
            self.verifier.service_open_connections("traefik_entrypoint_open_connections 0\n", "old-app@docker")

    def test_path_audit_covers_legacy_public_admin_media_and_worker_writers(self):
        audit = self.verifier.profile_write_path_audit()
        expected = {
            "/api/profile",
            "/api/profile/{token}",
            "/api/profile/upload",
            "/api/public/{token}/members/{memberId}/profile",
            "/api/public/{token}/upload",
            "/api/chapters/{chapterId}",
            "/api/chapters/{chapterId}/members/{memberId}/profile",
            "/api/chapters/{chapterId}/profile-submissions/{submissionId}",
            "/api/chapters/{chapterId}/slide-content/{slideId}/upload",
            "/api/ppt/upload-photo",
            "/api/internal/bni-fetch/submit-profile",
            "/api/internal/bni-fetch/submit",
        }
        self.assertTrue(expected.issubset(set(audit)))


if __name__ == "__main__":
    unittest.main()

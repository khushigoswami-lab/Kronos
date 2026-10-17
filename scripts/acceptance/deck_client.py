"""Narrow, non-redirecting HTTP transport and bounded deck generation."""
import os
from contextlib import nullcontext
import re
import tempfile
import time
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

import requests
from proof_common import ProofError, atomic_json, extract_deck, guard_url, invalidate_deck, local_path, sha256

OMIT = object()


class RequestPolicy:
    def __init__(self, base, chapter, *, test_only_localhost=False):
        guard_url(base, origin_only=True, test_only_localhost=test_only_localhost)
        self.test_only_localhost = test_only_localhost
        self.base, self.chapter = base.rstrip('/'), chapter

    def url(self, method, path):
        parts = urlsplit(path)
        if parts.scheme or parts.netloc or parts.fragment or '%' in parts.path or '\\' in path:
            raise ProofError('Only pinned relative request paths allowed')
        fixed = {('GET', '/api/health'), ('GET', '/api/auth/csrf'),
                 ('POST', '/api/auth/callback/credentials'), ('GET', '/api/auth/session'),
                 ('POST', '/api/ppt/auto-generate')}
        query = parse_qsl(parts.query, keep_blank_values=True)
        if (method, parts.path) in fixed and not parts.query:
            return guard_url(self.base + path, test_only_localhost=self.test_only_localhost)
        if method == 'GET' and re.fullmatch(r'/api/ppt/jobs/[A-Za-z0-9_-]{1,128}(?:/download)?', parts.path):
            if query in ([], [('chapterId', self.chapter)]):
                return guard_url(self.base + path, test_only_localhost=self.test_only_localhost)
        raise ProofError('Request outside the hard-coded allowed list')


def credentials(environment):
    if environment != 'staging':
        raise ProofError('Only staging credentials are supported')
    pair = os.environ.get('STAGING_CA_EMAIL', ''), os.environ.get('STAGING_CA_PASSWORD', '')
    if not all(pair):
        raise ProofError('Set STAGING_CA_EMAIL and STAGING_CA_PASSWORD in the process environment')
    return pair


def validate_generation(output, meeting, sequence, timeout):
    """Local preflight shared by the CLI and reusable generation method."""
    output = local_path(output)
    if output.exists():
        raise ProofError('Use a fresh output directory')
    if not 0 < timeout <= 1500 or not meeting.strip():
        raise ProofError('Meeting and timeout (1 to 1500 seconds) required')
    if sequence is not OMIT and sequence is not None:
        if not isinstance(sequence, str) or not re.fullmatch('[A-Za-z0-9_-]{1,128}', sequence):
            raise ProofError('Invalid saved sequence identifier')
    return output


class DeckClient:
    def __init__(self, base, chapter, guard, session=None, expected_version=None, *, test_only_localhost=False, observe_health=None, health_transaction=None, completion_guard=None):
        if not re.fullmatch('[A-Za-z0-9_-]{1,128}', chapter):
            raise ProofError('Chapter ID must be an explicit safe identifier')
        if test_only_localhost and session is None:
            raise ProofError('TEST-ONLY localhost requires an explicit transport double')
        self.policy = RequestPolicy(base, chapter, test_only_localhost=test_only_localhost)
        self.chapter, self.guard = chapter, guard
        self.expected_version = expected_version
        self.observe_health = observe_health
        self.health_transaction = health_transaction
        self.completion_guard = completion_guard
        self.session = session or requests.Session()
        # Ignore proxy/netrc environment configuration; auth comes only from explicit env fields.
        self.session.trust_env = False

    def close(self):
        self.session.close()

    def request(self, method, path, *, _guard=True, **kwargs):
        url = self.policy.url(method, path)
        if _guard:
            self.guard()  # Before every authentication, generation, poll and download call.
        try:
            response = self.session.request(method, url, allow_redirects=False, timeout=kwargs.pop('timeout', 30), **kwargs)
        except requests.RequestException:
            raise ProofError('HTTP transport failed; private details suppressed') from None
        if not 200 <= response.status_code < 300:
            code = response.status_code
            try:
                if 300 <= code < 400 and response.headers.get('Location'):
                    from urllib.parse import urljoin
                    guard_url(urljoin(url, response.headers['Location']))
            finally:
                response.close()
            raise ProofError(f'HTTP request refused with status {code}; body suppressed')
        return response

    def json_request(self, method, path, **kwargs):
        response = self.request(method, path, **kwargs)
        try:
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError()
            return data
        except ValueError:
            raise ProofError('HTTP response is not an object') from None
        finally:
            response.close()

    def health(self):
        self.guard()
        transaction = self.health_transaction() if self.health_transaction else nullcontext(self.observe_health)
        with transaction as observe:
            response = self.request('GET', '/api/health', _guard=False)
            try:
                try:
                    data = response.json()
                    if not isinstance(data, dict):
                        raise ValueError()
                except ValueError:
                    raise ProofError('HTTP response is not an object') from None
                version = data.get('version')
                if observe is not None and isinstance(version, str) and re.fullmatch('[a-f0-9]{8}', version):
                    # Record before mutex contention, semantic rejection or close
                    # can discard a response we have actually parsed.
                    observe(version)
            finally:
                response.close()
        if data.get('status') != 'ok' or data.get('db') != 'connected' or not isinstance(version, str) or not re.fullmatch('[a-f0-9]{8}', version):
            raise ProofError('Health/version validation failed')
        if self.expected_version is not None and data['version'] != self.expected_version:
            raise ProofError('Health differs from the pinned authorized version')
        self.guard()  # Includes response cleanup after the observation's write.
        return data['version']

    def login(self, pair):
        csrf = self.json_request('GET', '/api/auth/csrf').get('csrfToken')
        if not isinstance(csrf, str) or not csrf:
            raise ProofError('Login CSRF token unavailable')
        response = self.request('POST', '/api/auth/callback/credentials', headers={'X-Auth-Return-Redirect': '1'}, data={
            'csrfToken': csrf, 'email': pair[0], 'password': pair[1],
            'json': 'true', 'callbackUrl': self.policy.base + '/'})
        response.close()
        user = self.json_request('GET', '/api/auth/session').get('user') or {}
        if user.get('role') != 'CHAPTER_ADMIN' or user.get('chapterId') != self.chapter or not user.get('id'):
            raise ProofError('Session is not the expected chapter admin')

    def generate(self, output, meeting, sequence=OMIT, timeout=900, poll_seconds=3):
        output = validate_generation(output, meeting, sequence, timeout)
        checkpoint = output.with_name(output.name + '.job-status.json')
        if checkpoint.exists():
            raise ProofError('Admission checkpoint exists; stop for controller inspection')
        before = self.health()
        start = time.monotonic()
        body = {'chapterId': self.chapter, 'meetingDate': meeting, 'weeklyMembers': []}
        if sequence is not OMIT:
            body['sequenceId'] = sequence
        submitted = self.json_request('POST', '/api/ppt/auto-generate', json=body, timeout=min(timeout, 180))
        job_id = submitted.get('jobId', '')
        if not isinstance(job_id, str) or not re.fullmatch('[A-Za-z0-9_-]{1,128}', job_id):
            raise ProofError('Invalid job identifier')
        admission = {'job_id': job_id, 'status': 'ADMITTED', 'version_before': before, 'evidence_valid': False}
        atomic_json(checkpoint, admission)
        status_path = f'/api/ppt/jobs/{job_id}?chapterId={self.chapter}'
        download_path = f'/api/ppt/jobs/{job_id}/download?chapterId={self.chapter}'
        # Do not trust response-provided URLs, even same-origin URLs for another job.
        for field, expected in [('statusUrl', status_path), ('downloadUrl', download_path)]:
            value = submitted.get(field)
            if value is not None and value not in (expected, expected.split('?')[0]):
                raise ProofError('Job returned an unapproved request URL')
        polls = 0
        while True:
            remaining = timeout - (time.monotonic() - start)
            if remaining <= 0:
                raise ProofError('Generation timeout; no automatic resubmission')
            status = self.json_request('GET', status_path, timeout=min(60, remaining))
            polls += 1
            if status.get('jobId', job_id) != job_id:
                raise ProofError('Job identifier changed during polling')
            if status.get('status') in ('QUEUED', 'RUNNING', 'READY', 'FAILED'):
                atomic_json(checkpoint, admission | {'status': status['status']})
            if status.get('status') == 'READY':
                break
            if status.get('status') not in ('QUEUED', 'RUNNING'):
                raise ProofError('Job failed or returned an unknown state; no resubmission')
            time.sleep(min(poll_seconds, remaining))
        # The app's READY read triggers the numbering-cache side effect.
        final = self.json_request('GET', status_path)
        if final.get('status') != 'READY' or final.get('jobId', job_id) != job_id:
            raise ProofError('Final READY confirmation failed')
        output.parent.mkdir(parents=True, exist_ok=True)
        archive = None
        receipt = None
        try:
            descriptor, archive = tempfile.mkstemp(prefix='.download-', suffix='.zip', dir=output.parent)
            os.close(descriptor)
            response = self.request('GET', download_path, timeout=300, stream=True)
            count = 0
            try:
                with open(archive, 'wb') as stream:
                    for chunk in response.iter_content(1024 * 1024):
                        self.guard()
                        count += len(chunk)
                        if count > 512 * 1024 * 1024:
                            raise ProofError('Download byte budget exceeded')
                        stream.write(chunk)
            finally:
                response.close()
            zip_hash = sha256(archive)
            hashes = extract_deck(archive, output)
            after = self.health()
            receipt = {'job_id': job_id, 'chapter_id': self.chapter, 'request_origin': self.policy.base, 'polls': polls,
                       'sequence_mode': 'saved-default' if sequence is OMIT else ('current-order' if sequence is None else 'saved-id'),
                       'version_before': before, 'version_after': after,
                       'evidence_valid': before == after and self.completion_guard is None, 'zip_sha256': zip_hash,
                       'download_bytes': count, 'files_sha256': hashes, 'completed_at': time.time()}
            if self.completion_guard is not None:
                # A bound generation cannot witness its own future return. This
                # receipt is inspection data, even if the process dies after
                # publication and its kernel exclusion disappears completely.
                receipt.update(acceptance_status='UNKNOWN', requires_controller_reconciliation=True)
            atomic_json(output / 'deck-receipt.json', receipt)
            # Cleanup is part of completion, including failures AFTER unlink.
            Path(archive).unlink(missing_ok=True)
            archive = None
            if self.completion_guard is not None:
                self.completion_guard()  # Local validation after bound receipt fsync/replace.
            if before != after:
                raise ProofError('Health version changed; deck evidence void')
            # A lease-bound caller gets no provisional receipt as a successful
            # return value. The entrypoint must finish its own cleanup and signal
            # reconciliation; the persisted receipt is inspection data only.
            return receipt if self.completion_guard is None else None
        except BaseException:
            try:
                if archive is not None:
                    Path(archive).unlink(missing_ok=True)
            finally:
                invalidate_deck(output)
            raise


def deck_arguments(parser):
    parser.add_argument('--chapter-id', required=True)
    parser.add_argument('--meeting', required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--sequence', default='default', help='default omits sequenceId; current sends null; otherwise saved deck ID')
    parser.add_argument('--timeout', type=int, default=900)


def sequence_argument(value):
    if value == 'default':
        return OMIT
    if value == 'current':
        return None
    if not re.fullmatch('[A-Za-z0-9_-]{1,128}', value):
        raise ProofError('Invalid saved sequence identifier')
    return value

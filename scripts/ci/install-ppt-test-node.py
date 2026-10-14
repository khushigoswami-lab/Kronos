#!/usr/bin/env python3
"""Install only the verified glibc Node runtime needed by Python's JS/TS tests.

Pin updates must refresh both digests from the official manifest and rerun the
Linux generator tests. No npm packages or production images are involved.
"""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, build_opener


VERSION = '24.22.0'
# Provenance: https://nodejs.org/dist/v24.22.0/SHASUMS256.txt
ARCHIVES = {
    'x86_64': ('x64', 'cc2f601cee82d9a5a233302fe307abc600727035fd7d2c3a3571755989e95008'),
    'aarch64': ('arm64', 'fef00bb4d36e1c50104a9775a10359beee98f162b4104dd12472c75065c6a143'),
}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise HTTPError(req.full_url if req else newurl, code,
                        'Node download redirects are forbidden', headers, fp)


def download(url):
    # TLS certificate validation stays enabled; no redirected download origins.
    return build_opener(NoRedirect()).open(url, timeout=60)


def validate_runtime(executable, arch, directory):
    typed_module = directory / 'native-typescript.ts'
    typed_module.write_text('export const answer: number = 42;\n', encoding='utf-8')
    source = (
        f'import {{ answer }} from {json.dumps(typed_module.as_uri())};'
        'console.log(JSON.stringify({version: process.version, '
        'platform: process.platform, arch: process.arch, answer}));'
    )
    result = subprocess.run([str(executable), '--input-type=module', '-e', source],
                            check=True, capture_output=True, text=True, timeout=30)
    expected = {'version': f'v{VERSION}', 'platform': 'linux', 'arch': arch, 'answer': 42}
    if json.loads(result.stdout) != expected:
        raise RuntimeError('Node version/architecture/native TypeScript verification failed')


def install(destination=Path('/usr/local/bin/node')):
    system, machine = platform.system(), platform.machine()
    if system != 'Linux' or machine not in ARCHIVES:
        raise RuntimeError(f'Unsupported Node CI platform: {system}/{machine}')
    arch, expected_digest = ARCHIVES[machine]
    archive_name = f'node-v{VERSION}-linux-{arch}'
    url = f'https://nodejs.org/dist/v{VERSION}/{archive_name}.tar.xz'
    started = time.monotonic()
    destination = Path(destination).resolve()
    with tempfile.TemporaryDirectory(prefix='.ppt-test-node-', dir=destination.parent) as work:
        directory = Path(work)
        archive_path = directory / 'node.tar.xz'
        digest = hashlib.sha256()
        downloaded_bytes = 0
        with download(url) as response, archive_path.open('wb') as archive:
            while chunk := response.read(1024 * 1024):
                digest.update(chunk)
                downloaded_bytes += len(chunk)
                archive.write(chunk)
        if digest.hexdigest() != expected_digest:
            raise RuntimeError('Node archive SHA-256 mismatch; refusing installation')
        executable = directory / 'node'
        # Extract only this regular file after verifying the entire archive.
        with tarfile.open(archive_path, 'r:xz') as archive:
            member = archive.getmember(f'{archive_name}/bin/node')
            if not member.isfile():
                raise RuntimeError('Node executable is not a regular archive member')
            with archive.extractfile(member) as source, executable.open('wb') as target:
                shutil.copyfileobj(source, target)
        executable.chmod(0o755)
        validate_runtime(executable, arch, directory)
        installed_bytes = executable.stat().st_size
        # Do not expose an unchecked runtime or overwrite a prior one on failure.
        os.replace(executable, destination)
    print(json.dumps({'node': f'v{VERSION}', 'platform': 'linux', 'arch': arch,
                      'archive_url': url, 'sha256': expected_digest,
                      'download_bytes': downloaded_bytes, 'installed_bytes': installed_bytes,
                      'install_seconds': round(time.monotonic() - started, 3)}))


if __name__ == '__main__':
    try:
        install()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, tarfile.TarError) as error:
        print(f'Node CI setup failed: {error}', file=sys.stderr)
        sys.exit(1)

"""Shared campaign paths, private errors, atomic files and ZIP validation."""
import contextlib
import hashlib
import json
import os
import re
import shutil
import stat
import tempfile
import time
import uuid
import zipfile
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

STAGING = 'https://staging.letsdoitsmartly.com'


class ProofError(Exception):
    """Only fixed, non-sensitive diagnostic strings may reach the CLI."""


def guard_url(url, origin_only=False, *, test_only_localhost=False):
    """Validate before any HTTP call. Diagnostics never echo credential-bearing URLs."""
    try:
        if not isinstance(url, str) or re.search(r'[\x00-\x20\x7f\\%]', url):
            raise ValueError()
        parts = urlsplit(url)
        if (parts.scheme not in ('http', 'https') or
                parts.hostname not in (('staging.letsdoitsmartly.com', 'localhost') if test_only_localhost else ('staging.letsdoitsmartly.com',)) or
                parts.username is not None or parts.password is not None or parts.fragment or
                (origin_only and (parts.path not in ('', '/') or parts.query))):
            raise ValueError()
        port = parts.port
        if port is not None and not 1 <= port <= 65535:
            raise ValueError()
        if parts.hostname == 'staging.letsdoitsmartly.com' and (parts.scheme != 'https' or port not in (None, 443)):
            raise ValueError()
    except (ValueError, TypeError):
        raise ProofError('Host/URL refused: only exact HTTPS staging host allowed (localhost is TEST-ONLY)') from None
    return url


def local_path(value):
    """File tools accept local paths only, never HTTP URLs or SMB/UNC targets."""
    raw = str(value)
    if (raw.replace('\\', '/').startswith('//') or
            (re.match(r'^[A-Za-z][A-Za-z0-9+.-]*:', raw) and
             not re.match(r'^[A-Za-z]:[/\\]', raw))):
        raise ProofError('Local file path required; URLs and UNC/network paths refused')
    return Path(value)


def lock_root():
    """Require one explicit absolute local directory shared by sessions on this PC."""
    raw = os.environ.get('GG_PROOF_LOCK_ROOT')
    if not raw or not raw.strip() or raw != raw.strip() or re.search(r'[\x00-\x1f\x7f]', raw):
        raise ProofError('Set GG_PROOF_LOCK_ROOT to a shared absolute local directory')
    path = local_path(raw)
    tail = re.sub(r'^[A-Za-z]:', '', raw)
    if re.search(r'[<>:"|?*]', tail):
        raise ProofError('GG_PROOF_LOCK_ROOT contains unsafe path characters')
    if not path.is_absolute() or any(part in ('.', '..') for part in raw.replace('\\', '/').split('/')):
        raise ProofError('GG_PROOF_LOCK_ROOT must be an absolute local directory without traversal')
    # Resolving an already validated local path also rejects links to UNC targets.
    path = local_path(path.resolve())
    return path


def redact(value):
    value = re.sub(r'\x1b\[[0-9;]*m', '', str(value))
    value = re.sub(r'(https?://)[^\s/@]+:[^\s/@]+@', r'\1[REDACTED]@', value)
    value = re.sub(r'(?i)[\w.+-]+@[\w.-]+\.[a-z]{2,}', '[EMAIL REDACTED]', value)
    value = re.sub(r'(?<![\w])\+?\d[\d ()-]{8,}\d(?![\w])', '[NUMBER REDACTED]', value)
    value = re.sub(r'''(?i)(["']?(?:password|token|secret|authorization|cookie|api[_-]?key)["']?[\s:=]+)(?:"[^"]*"|'[^']*'|[^\s,;]+)''', r'\1[REDACTED]', value)
    return value


def atomic_json(path, value):
    path = local_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    try:
        with temporary.open('x', encoding='utf-8') as stream:
            json.dump(value, stream, indent=2, ensure_ascii=False)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def read_json(path):
    path = local_path(path)
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        raise ProofError('State or receipt is unreadable; stop for controller inspection') from None


@contextlib.contextmanager
def exclusive_lock(path):
    """All copies lock one absolute path. Stale locks require controller inspection."""
    path = local_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    owner = uuid.uuid4().hex
    try:
        with path.open('x', encoding='utf-8') as stream:
            json.dump({'owner': owner, 'pid': os.getpid(), 'created_at': time.time()}, stream)
    except FileExistsError:
        raise ProofError('Central lock is occupied; never reclaim it automatically') from None
    try:
        yield
    finally:
        # A replacement must never be removed by the previous owner.
        if path.exists() and read_json(path).get('owner') == owner:
            path.unlink()


def sha256(path):
    path = local_path(path)
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def extract_deck(archive_path, output, max_bytes=1024 * 1024 * 1024):
    """Validate all entries before writing; publish a complete sibling directory."""
    archive_path, output = local_path(archive_path), local_path(output)
    if output.exists():
        raise ProofError('Deck output must not exist; choose a fresh run directory')
    scratch = None
    try:
        with zipfile.ZipFile(archive_path) as archive:
            entries = archive.infolist()
            if not entries or len(entries) > 5000:
                raise ProofError('ZIP entry count outside bounds')
            names = set()
            total = 0
            for entry in entries:
                name = entry.filename
                path = PurePosixPath(name)
                parts = path.parts
                if (not parts or path.is_absolute() or '\\' in name or
                        any(p in ('.', '..') or ':' in p or p.rstrip(' .') != p for p in parts) or
                        any(re.match(r'(?i)^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)', p) for p in parts) or
                        stat.S_ISLNK(entry.external_attr >> 16) or entry.flag_bits & 1):
                    raise ProofError('Unsafe ZIP entry')
                canonical = '/'.join(parts).casefold()
                if canonical in names:
                    raise ProofError('Duplicate ZIP path')
                names.add(canonical)
                total += entry.file_size
                if total > max_bytes or entry.file_size / max(entry.compress_size, 1) > 1000:
                    raise ProofError('ZIP expansion budget exceeded')
            if not any(e.filename == 'main.pptx' and not e.is_dir() for e in entries):
                raise ProofError('ZIP has no main.pptx')
            output.parent.mkdir(parents=True, exist_ok=True)
            scratch = Path(tempfile.mkdtemp(prefix='.deck-', dir=output.parent))
            hashes = {}
            for entry in entries:
                target = scratch.joinpath(*PurePosixPath(entry.filename).parts)
                if entry.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as source, target.open('xb') as dest:
                    shutil.copyfileobj(source, dest, 1024 * 1024)
                hashes[entry.filename] = sha256(target)
            scratch.rename(output)
            scratch = None
            return hashes
    except (zipfile.BadZipFile, OSError, RuntimeError):
        raise ProofError('ZIP extraction failed; no completed deck published') from None
    finally:
        if scratch is not None:
            shutil.rmtree(scratch)


def cli_entry(main):
    try:
        return main() or 0
    except ProofError as error:
        print('STOP: ' + str(error))
        return 2
    except Exception:
        # HTTP/COM exception messages and tracebacks can contain credentials or PII.
        print('STOP: operation failed; sensitive exception details suppressed')
        return 3

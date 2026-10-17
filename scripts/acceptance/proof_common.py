"""Shared campaign paths, private errors, atomic files and ZIP validation."""
import contextlib
import ctypes
import hashlib
import json
import math
import mmap
import os
import re
import shutil
import stat
import struct
import tempfile
import time
import uuid
import zipfile
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

STAGING = 'https://staging.letsdoitsmartly.com'
_CLOCK_WITNESSES = {}
_OPERATION_LOCKS = {}


class ProofError(Exception):
    """Only fixed, non-sensitive diagnostic strings may reach the CLI."""


class ReconciliationRequired(ProofError):
    """Preparation ended without an acceptance witness; never a successful proof."""


def boot_clock():
    """Windows boot identity and sleep-inclusive, unadjustable interrupt time.

    QueryInterruptTimePrecise returns 100 ns units. No wall-derived boot ID or
    per-process epoch fallback is safe here. API failure is an admission failure.
    """
    if os.name != 'nt':
        raise ProofError('Boot-bound clock unavailable; controller inspection required')
    try:
        # Server 2022 build 20348 exports this from KernelBase, not Kernel32.
        kernel = ctypes.WinDLL('kernelbase', use_last_error=True)
        query = kernel.QueryInterruptTimePrecise
        query.argtypes = [ctypes.POINTER(ctypes.c_ulonglong)]
        query.restype = None
        # SYSTEM_BOOT_ENVIRONMENT_INFORMATION begins with GUID BootIdentifier.
        data, length = ctypes.create_string_buffer(64), ctypes.c_ulong()
        information = ctypes.WinDLL('ntdll').NtQuerySystemInformation
        information.argtypes = [ctypes.c_ulong, ctypes.c_void_p, ctypes.c_ulong,
                               ctypes.POINTER(ctypes.c_ulong)]
        information.restype = ctypes.c_long
        if information(90, data, len(data), ctypes.byref(length)) != 0 or length.value != 32:
            raise ValueError()
        ticks = ctypes.c_ulonglong()
        query(ctypes.byref(ticks))  # Last: include the boot-identity query interval.
        return {'boot_id': data.raw[:16].hex(), 'ticks_ns': ticks.value * 100}
    except (AttributeError, OSError, ValueError):
        raise ProofError('Boot-bound clock unavailable; controller inspection required') from None


class ClockWitness:
    """Exact same-boot clock floor, coherent even after a writer process exits.

    File mappings on the same local machine are coherent with other mappings.
    VirtualLock makes this page resident before any observation is sampled.
    A named kernel mutex serializes the tiny memory publication, never HTTP.
    Dirty-page power-loss persistence is unnecessary: lease boot ID must match.
    """
    def __init__(self, path, state, *, create=False):
        if os.name != 'nt':
            raise ProofError('Shared clock witness requires Windows')
        self.mapping, self.mutex, self.address = None, None, None
        self.kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        for name, arguments, result in (
            ('CreateMutexW', [ctypes.c_void_p, ctypes.c_int, ctypes.c_wchar_p], ctypes.c_void_p),
            ('WaitForSingleObject', [ctypes.c_void_p, ctypes.c_ulong], ctypes.c_ulong),
            ('ReleaseMutex', [ctypes.c_void_p], ctypes.c_int),
            ('CloseHandle', [ctypes.c_void_p], ctypes.c_int),
            ('VirtualLock', [ctypes.c_void_p, ctypes.c_size_t], ctypes.c_int),
            ('VirtualUnlock', [ctypes.c_void_p, ctypes.c_size_t], ctypes.c_int),
        ):
            function = getattr(self.kernel, name)
            function.argtypes, function.restype = arguments, result
        binding = hashlib.sha256(json.dumps(state, sort_keys=True).encode('utf-8')).digest()
        path.parent.mkdir(parents=True, exist_ok=True)
        if not create:
            stream = path.open('r+b')
        else:
            try:
                stream = path.open('x+b')
            except FileExistsError:
                raise ProofError('Clock witness already exists; never replay acquisition') from None
        try:
            with stream:
                if create:
                    stream.write(b'\0' * 8 + binding + b'\0' * (4096 - 40))
                    stream.flush()
                    os.fsync(stream.fileno())
                if os.fstat(stream.fileno()).st_size != 4096:
                    raise ProofError('Clock witness incomplete; controller reconciliation required')
                self.mapping = mmap.mmap(stream.fileno(), 4096, access=mmap.ACCESS_WRITE)
            if self.mapping[8:40] != binding:
                raise ProofError('Clock witness binding changed; evidence void')
            # Fault in writable residency before pinning, before any wall sample.
            self.mapping[40:41] = b'\0'  # Never overwrite a concurrent clock floor.
            self.buffer = (ctypes.c_char * 4096).from_buffer(self.mapping)
            self.address = ctypes.addressof(self.buffer)
            if not self.kernel.VirtualLock(self.address, 4096):
                self.address = None
                raise ProofError('Clock witness cannot be pinned; admission refused')
            identity = hashlib.sha256(str(path.resolve()).casefold().encode('utf-8')).hexdigest()
            self.mutex = self.kernel.CreateMutexW(None, False, 'Global\\GGProofClock-' + identity)
            if not self.mutex:
                raise ProofError('Clock witness mutex unavailable; admission refused')
        except BaseException:
            self.close()
            raise

    def remember(self, wall):
        if not isinstance(wall, (int, float)) or not math.isfinite(wall) or wall <= 0:
            raise ProofError('Clock observation is invalid; evidence void')
        result = self.kernel.WaitForSingleObject(self.mutex, 0)
        if result != 0:
            if result == 0x80:  # Abandoned mutex grants ownership, never acceptance.
                self.kernel.ReleaseMutex(self.mutex)
            raise ProofError('Clock witness occupied or abandoned; admission refused')
        try:
            previous = struct.unpack('<d', self.mapping[0:8])[0]
            if not math.isfinite(previous) or previous < 0:
                raise ProofError('Clock witness unreadable; evidence void')
            if wall < previous:
                raise ProofError('Staging lease clock moved backwards; evidence void')
            self.mapping[0:8] = struct.pack('<d', wall)
        finally:
            if not self.kernel.ReleaseMutex(self.mutex):
                raise ProofError('Clock witness publication uncertain; admission refused')

    def close(self):
        if self.mutex:
            self.kernel.CloseHandle(self.mutex)
            self.mutex = None
        if self.address:
            self.kernel.VirtualUnlock(self.address, 4096)
            self.address = None
        if hasattr(self, 'buffer'):
            del self.buffer
        if self.mapping is not None:
            self.mapping.close()
            self.mapping = None


def clock_witness(root, state, *, create=False):
    path = local_path(root).resolve() / 'lease-clock-floor' / (state['lease_id'] + '.bin')
    key = str(path)
    value = _CLOCK_WITNESSES.get(key)
    binding = hashlib.sha256(json.dumps(state, sort_keys=True).encode('utf-8')).digest()
    if value is None:
        try:
            value = ClockWitness(path, state, create=create)
        except OSError:
            raise ProofError('Clock witness unavailable; admission refused') from None
        _CLOCK_WITNESSES[key] = value
    if value.mapping[8:40] != binding:
        raise ProofError('Clock witness binding changed; evidence void')
    return value


def invalidate_deck(output):
    """Independent attempts: a failed invalid marker must not leave a valid receipt.

    Retain receipt history even if its publisher is broken. A lease-bound receipt
    is UNKNOWN from its initial write, and durable operation exclusion is primary.
    Persistent filesystem refusal still raises; the lease operation remains
    blocked for controller reconciliation.
    """
    output = local_path(output)
    if not output.exists():
        return
    receipt = output / 'deck-receipt.json'
    errors = []
    try:
        if receipt.exists():
            value = read_json(receipt)
            atomic_json(receipt, value | {'evidence_valid': False})
    except BaseException as error:
        errors.append(error)
    try:
        atomic_json(output / 'INVALID.json', {'evidence_valid': False, 'reason': 'operation incomplete'})
    except BaseException as error:
        errors.append(error)
    if errors:
        raise ProofError('Evidence invalidation incomplete; controller inspection required') from errors[0]


class OperationLock:
    """Nonreentrant cross-process exclusion, with no file cleanup when released."""
    def __init__(self, path):
        if os.name != 'nt':
            raise ProofError('Kernel operation exclusion unavailable')
        self.kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        for name, arguments, result in (
            ('CreateSemaphoreW', [ctypes.c_void_p, ctypes.c_long, ctypes.c_long, ctypes.c_wchar_p], ctypes.c_void_p),
            ('WaitForSingleObject', [ctypes.c_void_p, ctypes.c_ulong], ctypes.c_ulong),
            ('ReleaseSemaphore', [ctypes.c_void_p, ctypes.c_long, ctypes.c_void_p], ctypes.c_int),
            ('CloseHandle', [ctypes.c_void_p], ctypes.c_int),
        ):
            function = getattr(self.kernel, name)
            function.argtypes, function.restype = arguments, result
        identity = hashlib.sha256(str(local_path(path).resolve()).casefold().encode('utf-8')).hexdigest()
        self.handle = self.kernel.CreateSemaphoreW(None, 1, 1, 'Global\\GGProofOperation-' + identity)
        if not self.handle:
            raise ProofError('Kernel operation exclusion unavailable')

    def acquire(self):
        if self.kernel.WaitForSingleObject(self.handle, 0) != 0:
            raise ProofError('Lease operation still executing; controller reconciliation required')

    def release(self):
        if not self.kernel.ReleaseSemaphore(self.handle, 1, None):
            raise ProofError('Operation completion transition uncertain; controller reconciliation required')

    def close(self):
        if self.handle:
            self.kernel.CloseHandle(self.handle)
            self.handle = None


@contextlib.contextmanager
def operation_lock(path, *, completion_guard=None, failure_guard=None):
    """Hold through all blocking cleanup/validation; final release does not wait.

    RESERVED/FAILED records survive death independently of this semaphore. A
    callback may use the control mutex while this separate exclusion stays held.
    """
    key = str(local_path(path).resolve())
    lock = _OPERATION_LOCKS.get(key)
    if lock is None:
        lock = OperationLock(path)
        _OPERATION_LOCKS[key] = lock
    lock.acquire()
    try:
        try:
            yield
            if completion_guard is not None:
                completion_guard()
        except BaseException:
            if failure_guard is not None:
                failure_guard()
            raise
    finally:
        lock.release()  # Terminal non-waiting transition; no descriptor cleanup.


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
    except ReconciliationRequired as error:
        # Distinguish clean preparation from both proof success and a known
        # failure. An observer must wait on the actual child and reconcile the
        # bound durable facts; exit 4 alone is never evidence acceptance.
        print('RECONCILE: ' + str(error))
        return 4
    except ProofError as error:
        print('STOP: ' + str(error))
        return 2
    except Exception:
        # HTTP/COM exception messages and tracebacks can contain credentials or PII.
        print('STOP: operation failed; sensitive exception details suppressed')
        return 3

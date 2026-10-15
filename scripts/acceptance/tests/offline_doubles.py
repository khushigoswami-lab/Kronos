"""Exercise the original HTTP fixture handler without sockets or server processes."""
import io
import json
import tempfile
from urllib.parse import urlencode, urlsplit


def close_clock_witnesses(root):
    """Dispose fixture-owned pinned views before deleting Windows temp files."""
    from pathlib import Path
    import proof_common
    registry = getattr(proof_common, '_CLOCK_WITNESSES', {})
    for key in list(registry):
        if Path(key).is_relative_to(Path(root).resolve()):
            registry.pop(key).close()
    registry = getattr(proof_common, '_OPERATION_LOCKS', {})
    for key in list(registry):
        if Path(key).is_relative_to(Path(root).resolve()):
            registry.pop(key).close()


class FixtureTemporaryDirectory(tempfile.TemporaryDirectory):
    def cleanup(self):
        close_clock_witnesses(self.name)
        super().cleanup()


class _FixtureTempfile:
    TemporaryDirectory = FixtureTemporaryDirectory

    def __getattr__(self, name):
        return getattr(tempfile, name)


fixture_tempfile = _FixtureTempfile()

class HandlerSession:
    trust_env = False
    def __init__(self, handler):
        self.handler = handler
    def close(self): pass
    def request(self, method, url, **kwargs):
        assert kwargs['allow_redirects'] is False
        assert urlsplit(url).hostname == 'staging.letsdoitsmartly.com'
        body = json.dumps(kwargs['json']).encode() if 'json' in kwargs else urlencode(kwargs.get('data', {})).encode()
        handler = object.__new__(self.handler)
        handler.path = urlsplit(url).path + ('?' + urlsplit(url).query if urlsplit(url).query else '')
        handler.headers = {'Content-Length': str(len(body)), **kwargs.get('headers', {})}
        handler.rfile, handler.wfile = io.BytesIO(body), io.BytesIO()
        handler.send_response = lambda code: setattr(handler, 'code', code)
        handler.end_headers = lambda: None
        handler.send_header = lambda *args: None
        getattr(handler, 'do_' + method)()
        payload = handler.wfile.getvalue()
        class Response:
            status_code = handler.code
            headers = {}
            def json(self): return json.loads(payload)
            def close(self): pass
            def iter_content(self, size):
                for index in range(0, len(payload), size): yield payload[index:index+size]
        return Response()

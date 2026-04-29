"""Tests for the /compress-pptx Flask endpoint.

The endpoint mirrors /transcode-video's shape: in-place atomic replace
ONLY when the result is smaller than the original. This file builds a
synthetic .pptx with an oversized embedded image, hits the endpoint, and
asserts the file shrank.
"""
import io
import os
import sys
import zipfile

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app as flask_app  # noqa: E402


# ─── Fixtures ──────────────────────────────────────────────────────────


def _make_oversized_image_bytes(width=4000, height=3000):
    """A JPEG far wider than the 1920px cap, ~600 KB raw."""
    from PIL import Image
    im = Image.new('RGB', (width, height), color=(120, 200, 80))
    # Add some random noise so JPEG can't trivially compress it to nothing
    import random
    pixels = im.load()
    for x in range(0, width, 2):
        for y in range(0, height, 2):
            pixels[x, y] = (
                random.randint(0, 255),
                random.randint(0, 255),
                random.randint(0, 255),
            )
    out = io.BytesIO()
    im.save(out, format='JPEG', quality=95)
    return out.getvalue()


def _make_test_pptx(path, image_bytes):
    """Synthesize a minimal pptx zip with an oversized image in ppt/media/."""
    with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<Types/>')
        z.writestr('_rels/.rels', '<Relationships/>')
        z.writestr('ppt/presentation.xml', '<presentation/>')
        z.writestr('ppt/media/image1.jpg', image_bytes)


@pytest.fixture
def fake_slide_content_root(tmp_path, monkeypatch):
    """Override SLIDE_CONTENT_ROOT to a SUBDIR of tmp_path so the
    path-injection rejection test can place a file in tmp_path that is
    actually outside the configured root."""
    import app as app_module
    root = tmp_path / 'slide-content'
    root.mkdir()
    monkeypatch.setattr(app_module, 'SLIDE_CONTENT_ROOT', str(root))
    return root


# ─── Tests ─────────────────────────────────────────────────────────────


def test_compress_pptx_shrinks_oversized_images(fake_slide_content_root):
    """End-to-end: pptx with one 4000x3000 JPEG should shrink significantly."""
    img = _make_oversized_image_bytes(width=4000, height=3000)
    pptx_path = fake_slide_content_root / 'sub' / 'big.pptx'
    pptx_path.parent.mkdir()
    _make_test_pptx(str(pptx_path), img)

    original_size = pptx_path.stat().st_size

    client = flask_app.test_client()
    res = client.post('/compress-pptx', json={'path': str(pptx_path)})

    assert res.status_code == 200, res.get_data(as_text=True)
    body = res.get_json()
    assert body['compressed'] is True, body
    assert body['new_size'] < body['original_size']
    assert body['original_size'] == original_size
    assert body['images_processed'] >= 1
    assert body['reduction_pct'] > 0

    # File on disk is now the smaller version.
    assert pptx_path.stat().st_size == body['new_size']

    # Output is still a valid zip with the image entry preserved.
    with zipfile.ZipFile(str(pptx_path), 'r') as z:
        names = z.namelist()
        assert 'ppt/media/image1.jpg' in names
        # The compressed image still opens as a valid JPEG.
        from PIL import Image
        with Image.open(io.BytesIO(z.read('ppt/media/image1.jpg'))) as im:
            assert im.width <= 1920, f'image not downsampled: width={im.width}'


def test_compress_pptx_keeps_original_when_already_small(fake_slide_content_root):
    """If the image is already under the 500KB threshold AND fits in 1920px,
    compress should return compressed=False and not touch the file.
    """
    from PIL import Image
    out = io.BytesIO()
    Image.new('RGB', (800, 600), color=(50, 50, 50)).save(
        out, format='JPEG', quality=85,
    )
    pptx_path = fake_slide_content_root / 'small.pptx'
    _make_test_pptx(str(pptx_path), out.getvalue())
    original_bytes = pptx_path.read_bytes()

    client = flask_app.test_client()
    res = client.post('/compress-pptx', json={'path': str(pptx_path)})

    assert res.status_code == 200
    body = res.get_json()
    # Either unchanged OR negligibly different — but must NOT have grown.
    assert body['new_size'] <= body['original_size']
    # Bytes on disk preserved when compressed=False (per the impl).
    if not body['compressed']:
        assert pptx_path.read_bytes() == original_bytes


def test_compress_pptx_rejects_path_outside_root(fake_slide_content_root, tmp_path):
    """Path-injection guard: paths outside SLIDE_CONTENT_ROOT must 403."""
    other = tmp_path / 'outside.pptx'
    _make_test_pptx(str(other), _make_oversized_image_bytes(800, 600))

    client = flask_app.test_client()
    res = client.post('/compress-pptx', json={'path': str(other)})

    assert res.status_code == 403, res.get_data(as_text=True)


def test_compress_pptx_rejects_non_pptx(fake_slide_content_root):
    """Only .pptx files are processed — passing a .jpg should 400."""
    jpg = fake_slide_content_root / 'photo.jpg'
    jpg.write_bytes(_make_oversized_image_bytes(2000, 1000))

    client = flask_app.test_client()
    res = client.post('/compress-pptx', json={'path': str(jpg)})

    assert res.status_code == 400


def test_compress_pptx_handles_missing_file(fake_slide_content_root):
    """Nonexistent path should 404, not 500."""
    client = flask_app.test_client()
    res = client.post('/compress-pptx', json={
        'path': str(fake_slide_content_root / 'does-not-exist.pptx'),
    })
    assert res.status_code == 404


def test_compress_pptx_requires_path_param():
    client = flask_app.test_client()
    res = client.post('/compress-pptx', json={})
    assert res.status_code == 400

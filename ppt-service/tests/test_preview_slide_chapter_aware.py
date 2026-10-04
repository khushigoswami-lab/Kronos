"""Regression tests: /preview-slide must be chapter-aware.

Background: /generate-bundle (the real deck download) was made chapter-aware
in the chapter-branding-layouts plan (MR-E), but /preview-slide - the
separate endpoint /slide-manager uses to show a quick per-slide PNG
thumbnail - was never touched by that plan. It always called
build_full_presentation() with no chapter_id/kronos_chapter_id/
resolved_layouts, so every chapter's preview thumbnail fell back to
Kronos's baked theme regardless of the chapter's own applied layout (or
lack of one). These tests confirm the fix: chapter identity and the
resolved layout reach build_full_presentation, and the preview cache key
accounts for chapter identity so two different chapters previewing the
same slide_key+data don't serve each other's cached PNG.
"""
import os
import sys
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app as flask_app  # noqa: E402


def _mock_soffice_success(png_dir_holder):
    """Returns a subprocess.run replacement that writes a fake PNG into
    whatever --outdir was passed, mimicking a successful LibreOffice run."""

    def _run(cmd, **kwargs):
        outdir_index = cmd.index('--outdir') + 1
        png_dir = cmd[outdir_index]
        png_dir_holder.append(png_dir)
        with open(os.path.join(png_dir, 'preview.png'), 'wb') as f:
            f.write(b'\x89PNG\r\n\x1a\n')
        result = MagicMock()
        result.returncode = 0
        result.stderr = ''
        return result

    return _run


def test_preview_slide_passes_chapter_id_and_resolved_layout_through():
    doc = {
        'version': 1,
        'size': {'w': 13.333, 'h': 7.5, 'unit': 'in'},
        'background': {'type': 'color', 'value': '#CF202E'},
        'elements': [],
        'slots': [],
    }
    client = flask_app.test_client()
    png_dirs = []

    with patch('app.build_full_presentation') as mock_build, \
         patch('subprocess.run', side_effect=_mock_soffice_success(png_dirs)):
        mock_build.side_effect = lambda slides_config, pptx_path, **kwargs: open(pptx_path, 'wb').close()

        response = client.post('/preview-slide', json={
            'slideKey': 'slide_01_welcome',
            'data': {'date': '11 - July - 2026'},
            'chapter_id': 'other-chapter-id',
            'kronos_chapter_id': 'kronos-chapter-id',
            'resolved_layouts': {'slide_01_welcome': doc},
        })

        assert response.status_code == 200
        mock_build.assert_called_once()
        _, kwargs = mock_build.call_args
        assert kwargs.get('chapter_id') == 'other-chapter-id'
        assert kwargs.get('kronos_chapter_id') == 'kronos-chapter-id'
        assert kwargs.get('resolved_layouts') == {'slide_01_welcome': doc}
        # Omission is a legacy contract: the renderer must distinguish it
        # from a modern caller explicitly selecting no linked layouts.
        assert kwargs.get('linked_layout_keys') is None


def test_preview_slide_cache_key_differs_by_chapter():
    """Same slideKey + same data, two different chapters -> must not share
    a cache entry (the pre-fix cache_key was computed from slides_config
    alone, which is identical across chapters for the same slide/data)."""
    client = flask_app.test_client()
    png_dirs = []

    with patch('app.build_full_presentation') as mock_build, \
         patch('subprocess.run', side_effect=_mock_soffice_success(png_dirs)):
        mock_build.side_effect = lambda slides_config, pptx_path, **kwargs: open(pptx_path, 'wb').close()

        client.post('/preview-slide', json={
            'slideKey': 'slide_01_welcome', 'data': {'date': 'X'},
            'chapter_id': 'chapter-a', 'resolved_layouts': {'slide_01_welcome': None},
        })
        client.post('/preview-slide', json={
            'slideKey': 'slide_01_welcome', 'data': {'date': 'X'},
            'chapter_id': 'chapter-b', 'resolved_layouts': {'slide_01_welcome': None},
        })

        # build_full_presentation must run twice - a shared cache hit on the
        # second call would mean chapter-b silently got chapter-a's PNG.
        assert mock_build.call_count == 2


def test_preview_slide_distinguishes_omitted_from_explicit_empty_layout_selection():
    """Legacy omission and a modern empty selection need separate previews."""
    import app as app_module

    doc = {
        'version': 1,
        'size': {'w': 13.333, 'h': 7.5, 'unit': 'in'},
        'background': {'type': 'color', 'value': '#CF202E'},
        'elements': [],
        'slots': [],
    }
    client = flask_app.test_client()
    png_dirs = []
    app_module._preview_cache.clear()
    base_payload = {
        'slideKey': 'slide_01_welcome',
        'data': {'date': '11 - July - 2026'},
        'resolved_layouts': {'slide_01_welcome': doc},
    }

    with patch('app.build_full_presentation') as mock_build, \
         patch('subprocess.run', side_effect=_mock_soffice_success(png_dirs)):
        mock_build.side_effect = lambda slides_config, pptx_path, **kwargs: open(pptx_path, 'wb').close()

        assert client.post('/preview-slide', json=base_payload).status_code == 200
        assert client.post(
            '/preview-slide',
            json={**base_payload, 'linked_layout_keys': []},
        ).status_code == 200

    assert mock_build.call_count == 2
    assert mock_build.call_args_list[0].kwargs['linked_layout_keys'] is None
    assert mock_build.call_args_list[1].kwargs['linked_layout_keys'] == []

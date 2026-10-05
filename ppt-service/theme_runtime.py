"""Chapter theme runtime: chrome modes for the deck build.

The Node app sends ``payload["chapter_theme"]`` (see ``ChapterThemePayload`` in
``src/lib/ppt/chapter-theme-payload-types.ts``).  ``chromeMode`` decides how a
deck is built:

* ``LEGACY`` (or no ``chapter_theme`` at all) -- today's behaviour, byte for
  byte.  Nothing in this module touches the deck.
* ``BASE_LAYOUT`` -- the theme's header / footer / background / logos are
  painted into the base slide layout so every slide inherits them, the finished
  deck is recoloured / re-fonted from the theme palette, and page numbers are
  added.

The theme of the build in progress is carried in a ``ContextVar`` set by
``theme_build_context`` -- never a module global -- so two builds in one process
(worker threads, Flask request threads) cannot leak into each other.  Code deep
inside the slide builders (e.g. the countdown badge) reads it through
``current_chapter_theme()``, which returns ``None`` unless the build is in
BASE_LAYOUT mode.
"""
from __future__ import annotations

import contextlib
import contextvars
from typing import Any, Iterator, Optional

BASE_LAYOUT = "BASE_LAYOUT"

_BUILD_THEME: contextvars.ContextVar[Optional[dict]] = contextvars.ContextVar(
    "ppt_service_build_chapter_theme", default=None
)


def is_base_layout(chapter_theme: Any) -> bool:
    """True only for a theme dict whose ``chromeMode`` is exactly ``BASE_LAYOUT``."""
    return isinstance(chapter_theme, dict) and chapter_theme.get("chromeMode") == BASE_LAYOUT


def current_chapter_theme() -> Optional[dict]:
    """The BASE_LAYOUT theme of the build running in this context, else ``None``."""
    return _BUILD_THEME.get()


@contextlib.contextmanager
def theme_build_context(chapter_theme: Any) -> Iterator[Optional[dict]]:
    """Make ``chapter_theme`` the build theme for the duration of the ``with``.

    Only a BASE_LAYOUT theme is exposed; LEGACY and unusable values leave the
    build theme ``None`` so legacy code paths cannot see (or react to) it.
    """
    token = _BUILD_THEME.set(chapter_theme if is_base_layout(chapter_theme) else None)
    try:
        yield _BUILD_THEME.get()
    finally:
        _BUILD_THEME.reset(token)

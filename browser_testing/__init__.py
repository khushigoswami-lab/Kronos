"""
Browser Testing Extension - Reusable Playwright-based browser automation.

This module provides a reusable framework for browser testing that can be
copied to any Python project.

Usage:
    from browser_testing import BrowserTest, WebUITestCase
"""

from .framework import BrowserTest, WebUITestCase
from .utils import wait_for_element, take_screenshot, fill_form

__all__ = [
    'BrowserTest',
    'WebUITestCase',
    'wait_for_element',
    'take_screenshot',
    'fill_form',
]

__version__ = '1.0.0'

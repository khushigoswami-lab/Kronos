"""
Core framework for browser testing with Playwright.

This module provides base classes and utilities for writing browser tests.
"""

import os
import pytest
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, Any, Generator
from dataclasses import dataclass, field
from contextlib import contextmanager

try:
    from playwright.sync_api import (
        sync_playwright,
        Page,
        Browser,
        BrowserContext,
        Playwright,
        expect,
    )
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    PLAYWRIGHT_AVAILABLE = False
    Page = Any
    Browser = Any
    BrowserContext = Any
    Playwright = Any


@dataclass
class BrowserConfig:
    """Configuration for browser testing."""

    # Browser settings
    browser_type: str = "firefox"  # firefox, chromium, webkit
    headless: bool = True
    slow_mo: int = 0  # Slow down actions by this many ms

    # Viewport
    viewport_width: int = 1280
    viewport_height: int = 720

    # Timeouts (in ms)
    default_timeout: int = 30000
    navigation_timeout: int = 30000

    # Screenshots
    screenshot_on_failure: bool = True
    screenshot_dir: str = "screenshots"

    # Video recording
    record_video: bool = False
    video_dir: str = "videos"

    # Tracing (for debugging)
    trace_on_failure: bool = False
    trace_dir: str = "traces"

    # Base URL for relative navigation
    base_url: Optional[str] = None

    # Authentication
    storage_state: Optional[str] = None  # Path to saved auth state

    # Extra browser args
    browser_args: list = field(default_factory=list)

    @classmethod
    def from_env(cls) -> "BrowserConfig":
        """Create config from environment variables."""
        return cls(
            browser_type=os.getenv("BROWSER_TYPE", "chromium"),
            headless=os.getenv("HEADLESS", "true").lower() == "true",
            slow_mo=int(os.getenv("SLOW_MO", "0")),
            base_url=os.getenv("BASE_URL"),
            screenshot_on_failure=os.getenv("SCREENSHOT_ON_FAILURE", "true").lower() == "true",
            record_video=os.getenv("RECORD_VIDEO", "false").lower() == "true",
        )


class BrowserTest:
    """
    Base class for browser tests.

    Provides setup/teardown, page access, and common utilities.

    Usage:
        class TestMyApp(BrowserTest):
            def test_login(self, page):
                page.goto("/login")
                page.fill("#username", "admin")
                page.fill("#password", "password")
                page.click("button[type=submit]")
                expect(page).to_have_url("/dashboard")
    """

    config: BrowserConfig = None
    _playwright: Playwright = None
    _browser: Browser = None
    _context: BrowserContext = None

    @classmethod
    def setup_class(cls):
        """Set up browser for test class."""
        if not PLAYWRIGHT_AVAILABLE:
            pytest.skip("Playwright not installed. Run: pip install playwright && playwright install")

        cls.config = cls.config or BrowserConfig.from_env()
        cls._playwright = sync_playwright().start()

        # Launch browser
        browser_launcher = getattr(cls._playwright, cls.config.browser_type)
        cls._browser = browser_launcher.launch(
            headless=cls.config.headless,
            slow_mo=cls.config.slow_mo,
            args=cls.config.browser_args,
        )

    @classmethod
    def teardown_class(cls):
        """Clean up browser after test class."""
        if cls._browser:
            cls._browser.close()
        if cls._playwright:
            cls._playwright.stop()

    def setup_method(self, method):
        """Set up context for each test method."""
        context_options = {
            "viewport": {
                "width": self.config.viewport_width,
                "height": self.config.viewport_height,
            },
        }

        if self.config.base_url:
            context_options["base_url"] = self.config.base_url

        if self.config.storage_state and os.path.exists(self.config.storage_state):
            context_options["storage_state"] = self.config.storage_state

        if self.config.record_video:
            os.makedirs(self.config.video_dir, exist_ok=True)
            context_options["record_video_dir"] = self.config.video_dir

        self._context = self._browser.new_context(**context_options)
        self._context.set_default_timeout(self.config.default_timeout)
        self._context.set_default_navigation_timeout(self.config.navigation_timeout)

    def teardown_method(self, method):
        """Clean up context after each test method."""
        if self._context:
            self._context.close()

    @property
    def page(self) -> Page:
        """Get or create the main page."""
        pages = self._context.pages
        if pages:
            return pages[0]
        return self._context.new_page()

    def new_page(self) -> Page:
        """Create a new page in the context."""
        return self._context.new_page()

    def take_screenshot(self, name: str = None) -> str:
        """Take a screenshot and return the path."""
        os.makedirs(self.config.screenshot_dir, exist_ok=True)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        name = name or f"screenshot_{timestamp}"
        path = os.path.join(self.config.screenshot_dir, f"{name}.png")
        self.page.screenshot(path=path)
        return path

    def save_auth_state(self, path: str = None):
        """Save authentication state for reuse."""
        path = path or "auth_state.json"
        self._context.storage_state(path=path)
        return path

    @contextmanager
    def expect_popup(self) -> Generator[Page, None, None]:
        """Context manager for handling popups."""
        with self.page.expect_popup() as popup_info:
            yield
        popup = popup_info.value
        yield popup


class WebUITestCase(BrowserTest):
    """
    Extended test case with common web UI testing patterns.

    Provides:
    - Login helpers
    - Form filling
    - Table parsing
    - Alert handling
    - File upload/download
    """

    def login(self, username: str, password: str, login_url: str = "/login",
              username_selector: str = "#username", password_selector: str = "#password",
              submit_selector: str = "button[type=submit]"):
        """
        Perform login with given credentials.

        Args:
            username: Username to enter
            password: Password to enter
            login_url: URL of login page
            username_selector: CSS selector for username field
            password_selector: CSS selector for password field
            submit_selector: CSS selector for submit button
        """
        self.page.goto(login_url)
        self.page.fill(username_selector, username)
        self.page.fill(password_selector, password)
        self.page.click(submit_selector)
        self.page.wait_for_load_state("networkidle")

    def fill_form(self, fields: Dict[str, str], submit: bool = False,
                  submit_selector: str = "button[type=submit]"):
        """
        Fill a form with multiple fields.

        Args:
            fields: Dictionary of {selector: value}
            submit: Whether to submit the form
            submit_selector: CSS selector for submit button
        """
        for selector, value in fields.items():
            element = self.page.locator(selector)
            tag = element.evaluate("el => el.tagName.toLowerCase()")

            if tag == "select":
                element.select_option(value)
            elif tag == "input":
                input_type = element.get_attribute("type") or "text"
                if input_type == "checkbox":
                    if value:
                        element.check()
                    else:
                        element.uncheck()
                elif input_type == "radio":
                    element.check()
                elif input_type == "file":
                    element.set_input_files(value)
                else:
                    element.fill(value)
            else:
                element.fill(value)

        if submit:
            self.page.click(submit_selector)
            self.page.wait_for_load_state("networkidle")

    def get_table_data(self, table_selector: str = "table") -> list:
        """
        Extract data from an HTML table.

        Returns:
            List of dictionaries with header keys
        """
        table = self.page.locator(table_selector)

        # Get headers
        headers = table.locator("thead th").all_text_contents()
        if not headers:
            headers = table.locator("tr:first-child th, tr:first-child td").all_text_contents()

        # Get rows
        rows = table.locator("tbody tr").all()
        data = []
        for row in rows:
            cells = row.locator("td").all_text_contents()
            if len(cells) == len(headers):
                data.append(dict(zip(headers, cells)))

        return data

    def wait_for_toast(self, timeout: int = 5000) -> str:
        """Wait for and return toast/notification message."""
        toast_selectors = [
            ".toast",
            ".notification",
            ".alert",
            "[role=alert]",
            ".flash-message",
        ]
        for selector in toast_selectors:
            try:
                toast = self.page.wait_for_selector(selector, timeout=timeout)
                if toast:
                    return toast.text_content()
            except:
                continue
        return ""

    def accept_dialog(self):
        """Set up handler to accept dialogs/alerts."""
        self.page.on("dialog", lambda dialog: dialog.accept())

    def dismiss_dialog(self):
        """Set up handler to dismiss dialogs/alerts."""
        self.page.on("dialog", lambda dialog: dialog.dismiss())

    def wait_for_navigation(self, url_pattern: str = None):
        """Wait for navigation to complete."""
        if url_pattern:
            self.page.wait_for_url(url_pattern)
        else:
            self.page.wait_for_load_state("networkidle")

    def assert_element_visible(self, selector: str, message: str = None):
        """Assert that an element is visible."""
        from playwright.sync_api import expect
        expect(self.page.locator(selector)).to_be_visible()

    def assert_element_hidden(self, selector: str):
        """Assert that an element is hidden."""
        from playwright.sync_api import expect
        expect(self.page.locator(selector)).to_be_hidden()

    def assert_text_present(self, text: str):
        """Assert that text is present on the page."""
        from playwright.sync_api import expect
        expect(self.page.locator(f"text={text}")).to_be_visible()

    def assert_url_contains(self, path: str):
        """Assert that URL contains the given path."""
        from playwright.sync_api import expect
        expect(self.page).to_have_url(f"*{path}*")

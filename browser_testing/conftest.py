"""
Pytest fixtures for browser testing.

Copy this file to your tests directory or import fixtures from it.
"""

import os
import pytest
from typing import Generator

try:
    from playwright.sync_api import sync_playwright, Page, Browser, BrowserContext
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    PLAYWRIGHT_AVAILABLE = False


def pytest_configure(config):
    """Register custom markers."""
    config.addinivalue_line("markers", "browser: mark test as requiring browser")
    config.addinivalue_line("markers", "slow_browser: mark test as slow browser test")


@pytest.fixture(scope="session")
def browser_type() -> str:
    """Get browser type from environment or default to chromium."""
    return os.getenv("BROWSER_TYPE", "chromium")


@pytest.fixture(scope="session")
def headless() -> bool:
    """Get headless mode from environment."""
    return os.getenv("HEADLESS", "true").lower() == "true"


@pytest.fixture(scope="session")
def slow_mo() -> int:
    """Get slow motion delay from environment."""
    return int(os.getenv("SLOW_MO", "0"))


@pytest.fixture(scope="session")
def browser(browser_type: str, headless: bool, slow_mo: int) -> Generator[Browser, None, None]:
    """Create a browser instance for the test session."""
    if not PLAYWRIGHT_AVAILABLE:
        pytest.skip("Playwright not installed")

    playwright = sync_playwright().start()
    browser_launcher = getattr(playwright, browser_type)
    browser = browser_launcher.launch(headless=headless, slow_mo=slow_mo)

    yield browser

    browser.close()
    playwright.stop()


@pytest.fixture(scope="function")
def context(browser: Browser, base_url: str = None) -> Generator[BrowserContext, None, None]:
    """Create a browser context for each test."""
    context_options = {
        "viewport": {"width": 1280, "height": 720},
    }

    if base_url:
        context_options["base_url"] = base_url

    context = browser.new_context(**context_options)
    context.set_default_timeout(30000)

    yield context

    context.close()


@pytest.fixture(scope="function")
def page(context: BrowserContext) -> Generator[Page, None, None]:
    """Create a page for each test."""
    page = context.new_page()
    yield page
    page.close()


@pytest.fixture(scope="function")
def authenticated_page(context: BrowserContext, login_url: str, username: str, password: str) -> Generator[Page, None, None]:
    """Create a page that's already logged in."""
    page = context.new_page()

    # Perform login
    page.goto(login_url)
    page.fill("#username", username)
    page.fill("#password", password)
    page.click("button[type=submit]")
    page.wait_for_load_state("networkidle")

    yield page
    page.close()


@pytest.fixture
def screenshot_on_failure(page: Page, request):
    """Take screenshot if test fails."""
    yield

    if request.node.rep_call.failed:
        os.makedirs("screenshots", exist_ok=True)
        path = f"screenshots/{request.node.name}.png"
        page.screenshot(path=path)
        print(f"Screenshot saved: {path}")


@pytest.hookimpl(tryfirst=True, hookwrapper=True)
def pytest_runtest_makereport(item, call):
    """Hook to capture test result for screenshot_on_failure fixture."""
    outcome = yield
    rep = outcome.get_result()
    setattr(item, f"rep_{rep.when}", rep)

"""
Utility functions for browser testing.

These can be used independently of the test classes.
"""

import os
import time
from datetime import datetime
from typing import Optional, Dict, Any, Callable

try:
    from playwright.sync_api import Page, Locator, expect
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    PLAYWRIGHT_AVAILABLE = False
    Page = Any
    Locator = Any


def wait_for_element(page: Page, selector: str, timeout: int = 30000,
                     state: str = "visible") -> Locator:
    """
    Wait for an element to appear.

    Args:
        page: Playwright page object
        selector: CSS selector
        timeout: Max wait time in ms
        state: Expected state (visible, hidden, attached, detached)

    Returns:
        Locator for the element
    """
    locator = page.locator(selector)
    locator.wait_for(state=state, timeout=timeout)
    return locator


def take_screenshot(page: Page, name: str = None, directory: str = "screenshots") -> str:
    """
    Take a screenshot of the current page.

    Args:
        page: Playwright page object
        name: Screenshot name (default: timestamp)
        directory: Directory to save screenshots

    Returns:
        Path to the saved screenshot
    """
    os.makedirs(directory, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    name = name or f"screenshot_{timestamp}"
    path = os.path.join(directory, f"{name}.png")
    page.screenshot(path=path, full_page=True)
    return path


def fill_form(page: Page, fields: Dict[str, str], submit_selector: str = None):
    """
    Fill a form with multiple fields.

    Args:
        page: Playwright page object
        fields: Dictionary of {selector: value}
        submit_selector: Optional selector for submit button
    """
    for selector, value in fields.items():
        element = page.locator(selector)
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
            elif input_type == "file":
                element.set_input_files(value)
            else:
                element.fill(value)
        else:
            element.fill(value)

    if submit_selector:
        page.click(submit_selector)
        page.wait_for_load_state("networkidle")


def wait_for_ajax(page: Page, timeout: int = 30000):
    """Wait for all AJAX requests to complete."""
    page.wait_for_load_state("networkidle", timeout=timeout)


def retry(func: Callable, attempts: int = 3, delay: float = 1.0) -> Any:
    """
    Retry a function multiple times.

    Args:
        func: Function to call
        attempts: Number of attempts
        delay: Delay between attempts in seconds

    Returns:
        Result of the function
    """
    last_error = None
    for i in range(attempts):
        try:
            return func()
        except Exception as e:
            last_error = e
            if i < attempts - 1:
                time.sleep(delay)
    raise last_error


def scroll_to_element(page: Page, selector: str):
    """Scroll an element into view."""
    page.locator(selector).scroll_into_view_if_needed()


def hover_element(page: Page, selector: str):
    """Hover over an element."""
    page.locator(selector).hover()


def get_element_text(page: Page, selector: str) -> str:
    """Get text content of an element."""
    return page.locator(selector).text_content() or ""


def get_element_value(page: Page, selector: str) -> str:
    """Get value of an input element."""
    return page.locator(selector).input_value()


def is_element_visible(page: Page, selector: str) -> bool:
    """Check if an element is visible."""
    try:
        return page.locator(selector).is_visible()
    except:
        return False


def is_element_enabled(page: Page, selector: str) -> bool:
    """Check if an element is enabled."""
    try:
        return page.locator(selector).is_enabled()
    except:
        return False


def count_elements(page: Page, selector: str) -> int:
    """Count elements matching selector."""
    return page.locator(selector).count()


def get_all_text(page: Page, selector: str) -> list:
    """Get text content of all matching elements."""
    return page.locator(selector).all_text_contents()


def clear_and_type(page: Page, selector: str, text: str):
    """Clear an input and type new text."""
    page.locator(selector).fill("")
    page.locator(selector).type(text)


def select_by_text(page: Page, selector: str, text: str):
    """Select a dropdown option by visible text."""
    page.locator(selector).select_option(label=text)


def select_by_value(page: Page, selector: str, value: str):
    """Select a dropdown option by value."""
    page.locator(selector).select_option(value=value)


def upload_file(page: Page, selector: str, file_path: str):
    """Upload a file to a file input."""
    page.locator(selector).set_input_files(file_path)


def download_file(page: Page, trigger_selector: str, download_path: str = None) -> str:
    """
    Click a download link and wait for download.

    Args:
        page: Playwright page object
        trigger_selector: Selector for download trigger
        download_path: Path to save file (optional)

    Returns:
        Path to downloaded file
    """
    with page.expect_download() as download_info:
        page.click(trigger_selector)
    download = download_info.value

    if download_path:
        download.save_as(download_path)
        return download_path
    else:
        return download.path()


def wait_for_url(page: Page, url_pattern: str, timeout: int = 30000):
    """Wait for URL to match pattern."""
    page.wait_for_url(url_pattern, timeout=timeout)


def get_cookies(page: Page) -> list:
    """Get all cookies."""
    return page.context.cookies()


def set_cookie(page: Page, name: str, value: str, **kwargs):
    """Set a cookie."""
    page.context.add_cookies([{"name": name, "value": value, **kwargs}])


def clear_cookies(page: Page):
    """Clear all cookies."""
    page.context.clear_cookies()


def execute_script(page: Page, script: str, arg: Any = None) -> Any:
    """Execute JavaScript in the page."""
    if arg is not None:
        return page.evaluate(script, arg)
    return page.evaluate(script)


def wait_for_function(page: Page, expression: str, timeout: int = 30000):
    """Wait for a JavaScript expression to return true."""
    page.wait_for_function(expression, timeout=timeout)


def mock_route(page: Page, url_pattern: str, handler: Callable):
    """
    Mock network requests matching pattern.

    Example:
        def handle_api(route):
            route.fulfill(json={"success": True})

        mock_route(page, "**/api/**", handle_api)
    """
    page.route(url_pattern, handler)


def intercept_requests(page: Page) -> list:
    """
    Start intercepting all requests.

    Returns a list that will be populated with request info.
    """
    requests = []

    def handle_request(request):
        requests.append({
            "url": request.url,
            "method": request.method,
            "headers": request.headers,
        })

    page.on("request", handle_request)
    return requests


def measure_page_load(page: Page, url: str) -> Dict[str, float]:
    """
    Measure page load performance.

    Returns timing metrics in seconds.
    """
    start = time.time()
    page.goto(url)
    page.wait_for_load_state("networkidle")
    end = time.time()

    # Get browser timing
    timing = page.evaluate("""() => {
        const timing = performance.timing;
        return {
            dns: (timing.domainLookupEnd - timing.domainLookupStart) / 1000,
            tcp: (timing.connectEnd - timing.connectStart) / 1000,
            ttfb: (timing.responseStart - timing.requestStart) / 1000,
            download: (timing.responseEnd - timing.responseStart) / 1000,
            dom: (timing.domComplete - timing.domLoading) / 1000,
        };
    }""")

    timing["total"] = end - start
    return timing

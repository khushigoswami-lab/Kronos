# Browser Testing Extension

A reusable Playwright-based browser automation framework for Python projects.

## Features

- **Easy Setup**: Simple installation and configuration
- **Reusable**: Copy to any project or use as a submodule
- **Pytest Integration**: Works seamlessly with pytest
- **Common Utilities**: Form filling, screenshots, downloads, etc.
- **Base Classes**: `BrowserTest` and `WebUITestCase` for structured tests

---

## Quick Start

### 1. Install Dependencies

```bash
pip install playwright pytest-playwright
playwright install chromium
```

### 2. Copy to Your Project

Copy the `browser_testing/` folder to your project:

```
your_project/
├── browser_testing/
│   ├── __init__.py
│   ├── framework.py
│   ├── utils.py
│   └── conftest.py
├── tests/
│   └── test_browser/
│       ├── conftest.py    # Your test fixtures
│       └── test_ui.py     # Your browser tests
└── ...
```

### 3. Write Your First Test

```python
# tests/test_browser/test_ui.py
import pytest
from playwright.sync_api import Page, expect

class TestMyApp:
    def test_homepage_loads(self, page: Page):
        page.goto("http://localhost:5000")
        expect(page).to_have_title("My App")

    def test_login(self, page: Page):
        page.goto("http://localhost:5000/login")
        page.fill("#username", "admin")
        page.fill("#password", "password")
        page.click("button[type=submit]")
        expect(page).to_have_url("**/dashboard**")
```

### 4. Run Tests

```bash
# Run all browser tests
pytest tests/test_browser/ -v

# Run with visible browser
HEADLESS=false pytest tests/test_browser/ -v

# Run specific test
pytest tests/test_browser/test_ui.py::TestMyApp::test_login -v
```

---

## Using the Framework Classes

### BrowserTest Base Class

```python
from browser_testing import BrowserTest

class TestMyApp(BrowserTest):
    # Optional: Override config
    config = BrowserConfig(
        base_url="http://localhost:5000",
        headless=True,
        screenshot_on_failure=True,
    )

    def test_something(self):
        self.page.goto("/")
        self.take_screenshot("homepage")
        assert "Welcome" in self.page.title()
```

### WebUITestCase for Common Patterns

```python
from browser_testing import WebUITestCase

class TestLoginFlow(WebUITestCase):
    def test_login_logout(self):
        # Built-in login helper
        self.login(
            username="admin",
            password="password",
            login_url="/login",
            username_selector="#username",
            password_selector="#password",
        )

        # Verify logged in
        self.assert_url_contains("/dashboard")

        # Fill a form
        self.fill_form({
            "#name": "John Doe",
            "#email": "john@example.com",
            "#department": "Engineering",  # Works with select dropdowns too
        }, submit=True)

        # Get table data
        users = self.get_table_data("#users-table")
        assert len(users) > 0
```

---

## Utility Functions

```python
from browser_testing.utils import (
    wait_for_element,
    take_screenshot,
    fill_form,
    wait_for_ajax,
    download_file,
    measure_page_load,
)

def test_with_utilities(page):
    # Wait for element
    element = wait_for_element(page, "#loading-complete")

    # Take screenshot
    path = take_screenshot(page, "after_load")

    # Fill form
    fill_form(page, {
        "#name": "Test",
        "#email": "test@example.com",
    }, submit_selector="button[type=submit]")

    # Wait for AJAX
    wait_for_ajax(page)

    # Download file
    file_path = download_file(page, "#download-btn")

    # Measure performance
    timing = measure_page_load(page, "http://localhost:5000")
    print(f"Page load: {timing['total']:.2f}s")
```

---

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `BROWSER_TYPE` | `chromium` | Browser: chromium, firefox, webkit |
| `HEADLESS` | `true` | Run headless |
| `SLOW_MO` | `0` | Slow down actions (ms) |
| `BASE_URL` | None | Base URL for relative navigation |
| `SCREENSHOT_ON_FAILURE` | `true` | Take screenshot on test failure |
| `RECORD_VIDEO` | `false` | Record test videos |

### BrowserConfig Class

```python
from browser_testing.framework import BrowserConfig

config = BrowserConfig(
    browser_type="chromium",
    headless=True,
    slow_mo=100,              # Slow down for debugging
    viewport_width=1920,
    viewport_height=1080,
    default_timeout=30000,
    screenshot_dir="screenshots",
    record_video=True,
    video_dir="videos",
    base_url="http://localhost:5000",
)
```

---

## Pytest Fixtures

The `conftest.py` provides these fixtures:

### `browser` (session-scoped)
```python
def test_something(browser):
    context = browser.new_context()
    page = context.new_page()
    # ...
```

### `context` (function-scoped)
```python
def test_something(context):
    page = context.new_page()
    # ...
```

### `page` (function-scoped)
```python
def test_something(page):
    page.goto("/")
    # ...
```

### `authenticated_page` (with login)
```python
@pytest.fixture
def authenticated_page(context):
    page = context.new_page()
    page.goto("/login")
    page.fill("#username", "admin")
    page.fill("#password", "password")
    page.click("button[type=submit]")
    yield page
    page.close()
```

---

## Common Patterns

### Testing Forms

```python
def test_form_validation(page):
    page.goto("/register")

    # Submit empty form
    page.click("button[type=submit]")

    # Check validation errors
    expect(page.locator(".error")).to_be_visible()

    # Fill form correctly
    page.fill("#email", "valid@email.com")
    page.fill("#password", "SecurePass123")
    page.click("button[type=submit]")

    # Should succeed
    expect(page).to_have_url("**/dashboard**")
```

### Testing Tables

```python
def test_table_data(page):
    page.goto("/users")

    # Wait for table to load
    page.wait_for_selector("table tbody tr")

    # Count rows
    rows = page.locator("table tbody tr").count()
    assert rows > 0

    # Get specific cell
    first_name = page.locator("table tbody tr:first-child td:first-child").text_content()
    assert first_name
```

### Testing File Upload

```python
def test_file_upload(page):
    page.goto("/upload")

    # Upload file
    page.locator('input[type="file"]').set_input_files("test.pdf")
    page.click("button[type=submit]")

    # Verify upload success
    expect(page.locator(".success-message")).to_be_visible()
```

### Testing Downloads

```python
def test_file_download(page):
    page.goto("/reports")

    with page.expect_download() as download_info:
        page.click("#download-report")

    download = download_info.value
    assert download.suggested_filename.endswith(".csv")
```

### Testing Modals/Dialogs

```python
def test_confirm_dialog(page):
    page.goto("/items")

    # Set up dialog handler
    page.on("dialog", lambda dialog: dialog.accept())

    # Click delete (triggers confirm)
    page.click("#delete-item")

    # Verify deleted
    expect(page.locator("#item-1")).not_to_be_visible()
```

### Testing API Responses

```python
def test_api_call(page):
    # Intercept API call
    with page.expect_response("**/api/users**") as response_info:
        page.goto("/users")

    response = response_info.value
    assert response.status == 200
    data = response.json()
    assert len(data) > 0
```

---

## Debugging

### Run with Visible Browser

```bash
HEADLESS=false pytest tests/test_browser/ -v
```

### Run in Slow Motion

```bash
SLOW_MO=500 pytest tests/test_browser/ -v
```

### Pause on Failure

```python
def test_something(page):
    page.goto("/")
    # ... test steps ...
    page.pause()  # Opens Playwright Inspector
```

### Enable Tracing

```python
def test_with_trace(context):
    context.tracing.start(screenshots=True, snapshots=True)

    page = context.new_page()
    page.goto("/")
    # ... test steps ...

    context.tracing.stop(path="trace.zip")
    # Open with: playwright show-trace trace.zip
```

---

## CI/CD Integration

### GitHub Actions

```yaml
name: Browser Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Set up Python
        uses: actions/setup-python@v5
        with:
          python-version: '3.11'

      - name: Install dependencies
        run: |
          pip install -r requirements.txt
          pip install playwright pytest-playwright
          playwright install chromium --with-deps

      - name: Run browser tests
        run: pytest tests/test_browser/ -v

      - name: Upload screenshots
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: screenshots
          path: screenshots/
```

---

## Troubleshooting

### Browser Not Found

```bash
playwright install chromium
# Or install all browsers:
playwright install
```

### Timeout Errors

Increase timeout:
```python
page.set_default_timeout(60000)  # 60 seconds
```

### Element Not Found

Use more specific selectors:
```python
# Instead of:
page.click("button")

# Use:
page.click("button[type=submit]")
page.click("button:has-text('Submit')")
page.click("#submit-btn")
```

### Flaky Tests

Add explicit waits:
```python
page.wait_for_selector("#content")
page.wait_for_load_state("networkidle")
```

---

## License

MIT License - feel free to use in any project.

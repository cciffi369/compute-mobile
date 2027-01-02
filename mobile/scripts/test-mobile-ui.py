# SPDX-License-Identifier: GPL-3.0-only
# Headless mobile viewport (390x844) smoke test for mobile/www/.

import functools
import http.server
import os
import threading
from playwright.sync_api import sync_playwright

WWW_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "www"))


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=WWW_DIR)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def main():
    server, port = start_server()
    console_errors = []
    page_errors = []
    failed_requests = []

    try:
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch()
            except Exception:
                browser = p.chromium.launch(channel="chrome")
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                color_scheme="dark",
                has_touch=True,
                is_mobile=True,
            )
            page = context.new_page()

            # Simulate Android Chromium WebView where requestMIDIAccess EXISTS alongside BLE.
            page.add_init_script(
                """
                if (!navigator.requestMIDIAccess) {
                  Object.defineProperty(navigator, 'requestMIDIAccess', {
                    value: async () => ({ inputs: new Map(), outputs: new Map(), addEventListener() {} }),
                    configurable: true
                  });
                }
                Object.defineProperty(navigator, 'bluetooth', {
                  value: { requestDevice: async () => { throw new Error('mock'); } },
                  configurable: true
                });
                """
            )

            page.on(
                "console",
                lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "response",
                lambda res: failed_requests.append(f"{res.status} {res.url}")
                if res.status >= 400
                else None,
            )

            page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="domcontentloaded")
            page.wait_for_function(
                "() => document.getElementById('transport')?.value === 'Bluetooth' && "
                "document.getElementById('state')?.textContent === 'Waiting for Bluetooth'",
                timeout=10000,
            )

            transport = page.locator("#transport").input_value()
            assert transport == "Bluetooth", f"Expected Bluetooth default, got {transport!r}"
            cp_transport = page.locator("#cp-transport").input_value()
            assert cp_transport == "Bluetooth", f"Expected #cp-transport Bluetooth, got {cp_transport!r}"
            state_text = page.locator("#state").text_content() or ""
            assert state_text == "Waiting for Bluetooth", f"Expected 'Waiting for Bluetooth', got {state_text!r}"

            # Check initial Tone view & UI fixes
            assert page.locator("#live-scenes").is_visible(), "Scene bar not visible in Tone view"
            assert page.locator("#m-tap-tempo").is_visible(), "Tap Tempo button not visible"
            assert page.locator("#m-ble-tip").is_visible(), "BLE connection tip not visible"
            before_content = page.evaluate("getComputedStyle(document.getElementById('state'), '::before').display")
            assert before_content == "none", f"Duplicate .pill::before dot still visible: {before_content!r}"

            def check_no_overflow(label):
                sw = page.evaluate("document.documentElement.scrollWidth")
                iw = page.evaluate("window.innerWidth")
                assert sw <= iw + 1, f"Horizontal overflow on {label}: scrollWidth={sw} > innerWidth={iw}"

            check_no_overflow("tone")

            # Click Stage / Scenes tab (#copilot)
            page.locator('#mobile-nav [data-m-nav="scenes"]').click()
            page.wait_for_timeout(200)
            assert page.locator("#copilot").is_visible(), "Stage/Scenes view (#copilot) not visible"
            for i in range(4):
                assert page.locator(f"#cp-scene-{i}").is_visible(), f"Stage scene {i} missing"
            check_no_overflow("scenes")

            # Click Presets tab
            page.locator('#mobile-nav [data-m-nav="presets"]').click()
            page.wait_for_timeout(200)
            assert page.locator(".presets").is_visible(), "Presets panel not visible"
            assert page.locator("#m-preset-list").is_visible(), "Touch preset cards list not visible"
            check_no_overflow("presets")

            # Click Library tab + Memory Map sub-tab
            page.locator('#mobile-nav [data-m-nav="library"]').click()
            page.wait_for_timeout(200)
            assert page.locator("#module-library").is_visible(), "Library view not visible"
            assert page.locator("#m-lib-switch").is_visible(), "Library/Memory switch not visible"
            check_no_overflow("library")

            page.locator("#m-sub-memory").click()
            page.wait_for_timeout(200)
            assert page.locator("#memory-view").is_visible(), "Memory view not visible"
            check_no_overflow("memory")

            # Click Advanced tab
            page.locator('#mobile-nav [data-m-nav="advanced"]').click()
            page.wait_for_timeout(200)
            assert page.locator("#settings").is_visible(), "Advanced settings view not visible"
            assert page.locator("#m-upd-editor").is_visible(), "Offline editor status missing"
            assert page.locator("#m-upd-library").is_visible(), "Factory Library status missing"
            assert page.locator("#m-upd-check").is_visible(), "Check for updates button missing"
            assert page.locator("#panel-global").is_visible(), "Global settings missing"
            assert page.locator("#system-controls").is_visible(), "Performance & Clock missing"
            check_no_overflow("advanced")

            # Return to Tone
            page.locator('#mobile-nav [data-m-nav="tone"]').click()
            page.wait_for_timeout(150)
            assert page.locator(".sound").is_visible(), "Tone view did not reopen"
            check_no_overflow("tone-return")

            browser.close()
    finally:
        server.shutdown()

    assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
    assert not page_errors, f"Uncaught page errors: {page_errors}"
    assert not console_errors, f"Console errors: {console_errors}"
    print("OK: Mobile 390x844 UI smoke test passed across all 5 tabs + Memory sub-tab with 0 errors and 0 overflow.")


if __name__ == "__main__":
    main()

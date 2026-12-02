"""Run with Python, Playwright and its Chromium browser installed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def drag(page, cdp, x, y, dx, dy, *, cancel=False):
    def touch(kind, points):
        cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

    touch("touchStart", [{"x": x, "y": y}])
    for i in range(1, 9):
        touch("touchMove", [{"x": x + dx * i / 8, "y": y + dy * i / 8}])
        page.wait_for_timeout(16)
    touch("touchCancel" if cancel else "touchEnd", [])
    page.wait_for_timeout(180)


def seed_pair(page, vertical):
    # Put the first 2 in the top left and the second to its right or below it.
    page.evaluate("""vertical => {
        const values = [0, 0, vertical ? 0.22 : 0, 0];
        Math.random = () => values.shift() ?? 0;
    }""", vertical)


def play_on_phone(browser, url, width, height, theme):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  has_touch=True, is_mobile=True, color_scheme=theme)
    context.route("https://**/*", lambda route: route.abort())
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    page.goto(url)
    assert page.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(16, 20, 31)"
    assert not page.locator("[data-direction], .direction-button").count()

    # Make the page genuinely scrollable, even on phones where the board fits.
    extra_height = 'body::after {content: ""; display: block; height: 150vh}'
    page.add_style_tag(content=extra_height)
    drag(page, cdp, 5, height * 0.65, 0, -85)
    assert page.evaluate("scrollY") > 0, "the test page should scroll before play"
    # Use a fresh page so momentum from the control gesture cannot consume the start tap.
    page.close()
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    page.goto(url)
    page.add_style_tag(content=extra_height)
    page.evaluate("""() => {
        window.scrolls = [];
        window.addEventListener('scroll', () => scrolls.push(scrollY));
    }""")
    for direction, vertical, dest, dx, dy in [
        ("left", False, 0, -85, 0), ("right", False, 3, 85, 0),
        ("up", True, 0, 0, -85), ("down", True, 12, 0, 85),
    ]:
        seed_pair(page, vertical)
        page.locator("#primaryButton" if direction == "left" else "#resetButton").tap()
        page.locator('html[data-phase="playing"] #scoreValue').filter(has_text="0").wait_for(timeout=3000)
        page.evaluate("y => scrollTo(0, y)", 0 if direction in ("up", "right") else 40)
        page.wait_for_timeout(100)
        viewport = "[scrollX, scrollY, visualViewport.pageTop, visualViewport.offsetTop]"
        before = page.evaluate(viewport)
        page.evaluate("scrolls.length = 0")
        board = page.locator("#board").bounding_box()
        x = board["x"] + board["width"] / 2
        y = board["y"] + board["height"] / 2
        if direction == "left":
            tile = page.locator("#board .tile-2").last.bounding_box()
            x, y = tile["x"] + tile["width"] / 2, tile["y"] + tile["height"] / 2
        elif direction == "up":
            x = board["x"] - 4  # Start on the rim outside the grid.
        elif direction == "right":
            x = board["x"] + board["width"] - 30  # End outside the grid.
            dx = min(dx, width - x - 2)
        elif direction == "down":
            x = 5  # Empty page margin, away from the board entirely.
        drag(page, cdp, x, y, dx, dy)
        assert page.locator("#scoreValue").inner_text() == "4", (width, direction)
        assert page.locator("#board .cell").nth(dest).inner_text() == "4", direction
        assert page.locator("#board .tile").count() == 2
        assert page.evaluate(viewport) == before and not page.evaluate("scrolls.length"), direction
    # A tap, a tiny drag and an interrupted swipe must not move a tile.
    tiles = page.locator("#board .cell").all_text_contents()
    for distance, cancel in [(0, False), (5, False), (80, True)]:
        drag(page, cdp, board["x"] + 30, y, distance, 0, cancel=cancel)
        assert page.locator("#board .cell").all_text_contents() == tiles
    # Another swipe immediately after an interruption uses a fresh starting point.
    drag(page, cdp, board["x"] + 30, y, 85, 0)
    assert page.locator("#board .cell").all_text_contents() != tiles
    assert page.evaluate(viewport) == before and not page.evaluate("scrolls.length")
    print(f"PASS {width}x{height}, system theme {theme}")
    context.close()


def main():
    root = Path(__file__).resolve().parents[3]
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/games/2048/"
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(headless=True)
                for width, height, theme in [(320, 568, "light"), (390, 844, "dark"),
                                             (667, 375, "dark"), (844, 390, "light")]:
                    play_on_phone(browser, url, width, height, theme)
                page = browser.new_page(viewport={"width": 1440, "height": 900})
                page.route("https://**/*", lambda route: route.abort())
                page.goto(url)
                for key in ["ArrowLeft", "a"]:
                    seed_pair(page, False)
                    page.locator("#primaryButton" if key == "ArrowLeft" else "#resetButton").click()
                    page.keyboard.press(key)
                    assert page.locator("#scoreValue").inner_text() == "4"
                print("PASS desktop keyboard")
                browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()

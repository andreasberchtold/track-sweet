#!/usr/bin/env python3
"""Browser check of the Arena game (3D, three.js) in demo mode.

Usage:  python3 tests/e2e_arena.py [folder-for-screenshots]
Needs:  Node.js, Python with Playwright, and Chrome (WebGL in software is enough).
"""
import json
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8805
BASE = f"http://localhost:{PORT}/apps/games/"
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
STATE = "document.querySelector('.ar-root').arena.state"


def shot(page, name):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / f"{name}.png"))


def wait_until(page, expression, timeout=25000):
    """Poll an expression (wait_for_function would need eval, which the page's CSP forbids)."""
    end = time.time() + timeout / 1000
    while time.time() < end:
        if page.evaluate(expression):
            return
        page.wait_for_timeout(150)
    raise AssertionError(f"timed out waiting for {expression}: {page.evaluate(f'JSON.stringify({STATE})')}")


def main():
    server = subprocess.Popen(["node", str(ROOT / "scripts" / "serve.mjs"), str(PORT)], stdout=subprocess.DEVNULL)
    time.sleep(0.8)
    errors = []
    requests = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
            demo_config = "export default { googleClientId: '', driveFolder: 'Personal Apps' };"
            context = browser.new_context(viewport={"width": 412, "height": 860}, device_scale_factor=2, has_touch=True)
            context.route("**/site.config.js", lambda r: r.fulfill(content_type="text/javascript", body=demo_config))
            page = context.new_page()
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("request", lambda r: requests.append(r.url))

            # 1. The start screen shows the card without loading the 3D engine.
            page.goto(BASE)
            card = page.get_by_role("link", name="Arena")
            expect(card).to_contain_text("Not played yet")
            page.wait_for_timeout(300)
            assert not any("three.module" in u for u in requests), "three.js loaded on the start screen"

            # 2. Open the game: a canvas fills the space, the hero stands in the middle.
            card.click()
            expect(page).to_have_url(BASE + "#arena")
            expect(page.locator(".ar-canvas canvas")).to_be_visible()
            expect(page.locator(".ar-hint")).to_be_visible()
            box = page.locator(".ar-root").bounding_box()
            assert box["height"] > 500, box
            assert page.evaluate("document.documentElement.scrollHeight") <= 860 + 1, "page scrolls"

            # 3. Keys move the hero (physical W = up = -z).
            page.keyboard.down("KeyW")
            page.wait_for_timeout(700)
            page.keyboard.up("KeyW")
            z = page.evaluate(f"{STATE}.player.z")
            assert z < -2, f"hero did not move up: z={z}"
            expect(page.locator(".ar-hint")).to_be_hidden()

            # 4. Dragging works as a joystick.
            x0 = page.evaluate(f"{STATE}.player.x")
            page.mouse.move(200, 500)
            page.mouse.down()
            page.mouse.move(260, 500, steps=4)
            expect(page.locator(".ar-stick")).to_be_visible()
            page.wait_for_timeout(600)
            page.mouse.up()
            expect(page.locator(".ar-stick")).to_be_hidden()
            assert page.evaluate(f"{STATE}.player.x") > x0 + 2, "drag did not move the hero"

            # 5. Enemies come; the hero attacks on its own and defeats them.
            wait_until(page, f"{STATE}.kills >= 2", 25000)
            shot(page, "1-fight")
            expect(page.locator(".ar-score")).to_contain_text("defeated")

            # 6. Level up after enough experience.
            wait_until(page, f"{STATE}.level >= 2", 40000)
            expect(page.locator(".ar-level")).to_have_text("Lv 2")

            # 7. Pause stops the clock; continue goes on.
            page.get_by_role("button", name="Pause").click()
            expect(page.get_by_role("heading", name="Paused")).to_be_visible()
            t1 = page.evaluate(f"{STATE}.time")
            page.wait_for_timeout(500)
            assert page.evaluate(f"{STATE}.time") == t1, "time ran while paused"
            shot(page, "2-paused")
            page.locator(".ar-overlay").get_by_role("button", name="Continue").click()
            expect(page.locator(".ar-overlay")).to_be_hidden()

            # 8. Defeat: stand still with almost no health; the best run is saved.
            page.evaluate(f"{STATE}.hp = 1")
            expect(page.get_by_role("heading", name="Defeated")).to_be_visible(timeout=20000)
            shot(page, "3-defeated")
            for _ in range(30):
                doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
                best = next((x for x in (doc or {}).get("content", {}).get("collections", {}).get("plays", []) if x["id"] == "arena-best"), None)
                if best:
                    break
                page.wait_for_timeout(100)
            assert best and best["bestLevel"] >= 2 and best["bestKills"] >= 2 and best["runs"] == 1, best

            # 9. Play again starts fresh.
            page.get_by_role("button", name="Play again").click()
            expect(page.locator(".ar-level")).to_have_text("Lv 1")
            assert page.evaluate(f"{STATE}.kills") == 0

            # 10. Back to the start screen: the engine stops, the card shows the best run.
            page.get_by_role("link", name="All games").click()
            expect(page).to_have_url(BASE)
            expect(page.get_by_role("link", name="Arena")).to_contain_text("Best: level")
            expect(page.locator("canvas")).to_have_count(0)

            # 11. Wide screen (PC) look.
            page.set_viewport_size({"width": 1280, "height": 800})
            page.goto(BASE + "#arena")
            expect(page.locator(".ar-canvas canvas")).to_be_visible()
            page.keyboard.down("KeyD")
            page.wait_for_timeout(400)
            page.keyboard.up("KeyD")
            wait_until(page, f"{STATE}.kills >= 1", 25000)
            shot(page, "4-wide")

            context.close()
            browser.close()
        errors = [e for e in errors if "GPU stall" not in e and "WebGL" not in e]
        assert not errors, errors
        print("Arena browser check passed.")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

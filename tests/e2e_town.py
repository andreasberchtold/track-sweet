#!/usr/bin/env python3
"""Browser check of Pocket Town (the city builder) in demo mode.

Usage:  python3 tests/e2e_town.py [folder-for-screenshots]
Needs:  Node.js, Python with Playwright, and Chrome (software 3D is fine).

Real time is the game's clock: the test moves it on with the game's test
hook (skip) instead of waiting minutes for a build.
"""
import json
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8806
BASE = f"http://localhost:{PORT}/apps/games/"
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
T = "document.querySelector('.tw-root').town"
MAP = 36


def shot(page, name):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / f"{name}.png"))


def wait_until(page, js, timeout=15000):
    page.wait_for_function(js, timeout=timeout)


def ready(page):
    wait_until(page, "!!document.querySelector('.tw-root')?.town", 40000)


def stored(page):
    """The saved town in demo storage (saving is debounced)."""
    for _ in range(50):
        doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
        plays = doc["content"]["collections"]["plays"] if doc else []
        town = next((p for p in plays if p["id"] == "town-save"), None)
        if town:
            return town
        page.wait_for_timeout(100)
    raise AssertionError("the town was not saved")


def at(page, tile):
    """Where a tile is on the screen."""
    p = page.evaluate(f"{T}.tileScreen({tile})")
    box = page.locator(".tw-canvas").bounding_box()
    return box["x"] + p["x"], box["y"] + p["y"]


def drag(page, a, b):
    x0, y0 = at(page, a)
    x1, y1 = at(page, b)
    page.mouse.move(x0, y0)
    page.mouse.down()
    for k in range(1, 9):
        page.mouse.move(x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8)
        page.wait_for_timeout(30)
    page.mouse.up()


def main():
    server = subprocess.Popen(["node", str(ROOT / "scripts" / "serve.mjs"), str(PORT)], stdout=subprocess.DEVNULL)
    time.sleep(0.8)
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
            context = browser.new_context(viewport={"width": 412, "height": 860}, device_scale_factor=2, has_touch=True, bypass_csp=True)
            context.route("**/site.config.js", lambda r: r.fulfill(content_type="text/javascript", body="export default { googleClientId: '', driveFolder: 'Personal Apps' };"))
            page = context.new_page()
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            requests = []
            page.on("request", lambda r: requests.append(r.url))

            # 1. The card, and the game only loads when opened.
            page.goto(BASE)
            card = page.get_by_role("link", name="Pocket Town")
            expect(card).to_contain_text("Not played yet")
            assert not any("/town/game.js" in u for u in requests), "the game loaded with the start screen"
            card.click()
            ready(page)
            welcome = page.get_by_role("dialog", name="Welcome to Pocket Town")
            expect(welcome).to_be_visible()
            page.wait_for_timeout(1200)
            shot(page, "1-welcome")
            welcome.get_by_role("button", name="See the first goal").click()
            goals = page.get_by_role("dialog", name="Goals")
            expect(goals).to_contain_text("Build two houses")
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).to_have_count(0)
            # Nothing scrolls; the bars fit a phone.
            assert page.evaluate("document.documentElement.scrollHeight - innerHeight") <= 0
            assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0

            # 2. Build a house: from the menu, placed by the road.
            page.get_by_role("button", name="Build", exact=True).click()
            build = page.get_by_role("dialog", name="Build")
            expect(build.locator(".tw-card")).to_have_count(4)
            expect(build.locator(".tw-card").nth(1)).to_be_disabled()  # townhouses: a village first
            wait_until(page, "[...document.querySelectorAll('.tw-card__pic')].every((i) => i.complete && i.naturalWidth > 0)")
            shot(page, "2-build-menu")
            build.locator(".tw-card").first.click()
            expect(page.get_by_role("button", name="Build here")).to_be_enabled()
            assert page.evaluate(f"{T}.mode") == "place"
            shot(page, "3-placing")
            page.get_by_role("button", name="Build here").click()
            wait_until(page, f"{T}.town.buildings.length === 2")
            expect(page.locator(".tw-chip--builders")).to_contain_text("1/2")
            expect(page.locator(".tw-chip--coins")).to_contain_text("550")
            expect(page.locator(".tw-timer")).to_have_count(1)

            # 3. A speed-up finishes it at once.
            page.locator(".tw-timer").click()
            info = page.get_by_role("dialog", name="House")
            expect(info).to_contain_text("Being built")
            info.get_by_role("button", name="Finish now").click()
            wait_until(page, f"{T}.town.buildings[1].level === 1")
            expect(page.get_by_role("dialog", name="House, level 1")).to_be_visible()
            assert page.evaluate(f"{T}.town.rush") == 0
            page.keyboard.press("Escape")

            # 4. A second house; real time moves on (5 minutes); people move in; the goal is reached.
            page.get_by_role("button", name="Build", exact=True).click()
            page.get_by_role("dialog", name="Build").locator(".tw-card").first.click()
            page.get_by_role("button", name="Build here").click()
            wait_until(page, f"{T}.town.buildings.length === 3")
            page.evaluate(f"{T}.skip(6 * 60000)")
            wait_until(page, f"{T}.town.buildings.every((b) => b.level >= 1)")
            page.evaluate(f"{T}.skip(2 * 3600000)")
            wait_until(page, f"{T}.town.population >= 7")
            expect(page.locator(".tw-badge")).to_have_text("1")
            coins = page.evaluate(f"{T}.town.coins")
            page.get_by_role("button", name="Goals").click()
            page.get_by_role("dialog", name="Goals").get_by_role("button", name="Claim").click()
            expect(page.get_by_role("dialog", name="Goals")).to_contain_text("workshop")
            assert page.evaluate(f"{T}.town.coins") > coins
            page.keyboard.press("Escape")

            # 5. Roads: drag to lay a straight road, then remove part of it.
            page.get_by_role("button", name="Roads").click()
            start = 18 * MAP + 20  # the end of the town hall's road
            end = 18 * MAP + 23
            roads = page.evaluate(f"{T}.town.roads.length")
            page.evaluate(f"{T}.view.focus(21, 18.5)")
            drag(page, start, end)
            wait_until(page, f"{T}.town.roads.length === {roads + 4}")
            expect(page.locator(".tw-toast").last).to_contain_text("4 road tiles laid")
            shot(page, "4-roads")
            page.get_by_role("button", name="Remove").click()
            page.mouse.click(*at(page, 18 * MAP + 23))  # a tap takes one tile
            wait_until(page, f"{T}.town.roads.length === {roads + 3}")
            page.get_by_role("button", name="Done").click()
            assert page.evaluate(f"{T}.mode") == "view"

            # 6. A building's information: upgrade a house.
            house = page.evaluate(f"(() => {{ const b = {T}.town.buildings[1]; {T}.view.focus(b.x + 0.5, b.z + 0.5); return b.z * {MAP} + b.x; }})()")
            page.mouse.click(*at(page, house))
            info = page.get_by_role("dialog", name="House, level 1")
            expect(info).to_contain_text("4 residents")
            info.get_by_role("button", name="Upgrade to level 2").click()
            wait_until(page, f"{T}.town.buildings[1].job !== null")
            expect(info).to_contain_text("Upgrading to level 2")
            shot(page, "5-info")

            # 6b. Move it, while it is being upgraded: free on open ground, the upgrade goes on.
            info.get_by_role("button", name="Move", exact=True).click()
            expect(page.get_by_role("dialog")).to_have_count(0)
            assert page.evaluate(f"{T}.placing.moving") == page.evaluate(f"{T}.town.buildings[1].id")
            expect(page.locator(".tw-bar__note")).to_have_text("This is where it stands now.")
            expect(page.get_by_role("button", name="Move here")).to_be_disabled()
            spot = page.evaluate(
                "(async () => { const R = await import('./town/rules.js'); const t = " + T + ".town; const land = R.landOf(t.seed);"
                "const b = t.buildings[1]; const links = R.connectivity(t);"
                "for (let z = 14; z < 24; z += 1) for (let x = 12; x < 24; x += 1) {"
                "  if (x === b.x && z === b.z) continue;"
                "  const c = R.canPlace(t, land, 'house', x, z, 0, b.id);"
                "  if (c.ok && !c.trees.length && [...R.edgeTiles({ x, z, w: 1, d: 1 })].some((e) => links.roads.has(e))) return { x, z };"
                "} return null; })()"
            )
            assert spot, "a free spot by the road"
            page.evaluate(f"{T}.view.focus({spot['x']} + 0.5, {spot['z']} + 0.5)")
            page.mouse.click(*at(page, spot["z"] * MAP + spot["x"]))
            expect(page.locator(".tw-bar__note")).to_have_text("Moving is free.")
            shot(page, "5b-moving")
            page.get_by_role("button", name="Move here").click()
            wait_until(page, f"{T}.town.buildings[1].x === {spot['x']} && {T}.town.buildings[1].z === {spot['z']}")
            expect(page.locator(".tw-toast").last).to_contain_text("House moved")
            assert page.evaluate(f"{T}.mode") == "view"
            assert page.evaluate(f"{T}.town.buildings[1].job?.to") == 2
            # Cancel leaves it where it is.
            page.mouse.click(*at(page, spot["z"] * MAP + spot["x"]))
            page.get_by_role("dialog", name="House, level 1").get_by_role("button", name="Move", exact=True).click()
            page.keyboard.press("Escape")
            assert page.evaluate(f"{T}.mode") == "view" and page.evaluate(f"{T}.placing") is None
            assert page.evaluate(f"{T}.town.buildings[1].x") == spot["x"]

            # 7. Land: plots for sale with their price; buy one.
            page.evaluate(f"{T}.town.coins = 5000; {T}.town.materials = 1000")
            page.get_by_role("button", name="Land").click()
            expect(page.locator(".tw-saleprice").first).to_be_visible()
            shot(page, "6-land")
            plot = 2 * 6 + 4  # east of the start
            tile = (plot // 6) * 6 * MAP * 1 + (plot % 6) * 6 + 2 * MAP + 3
            page.evaluate(f"{T}.view.focus({(plot % 6) * 6 + 3}, {(plot // 6) * 6 + 3})")
            page.mouse.click(*at(page, tile))
            buy = page.get_by_role("dialog", name="Buy this land?")
            buy.get_by_role("button", name="Buy").click()
            wait_until(page, f"{T}.town.plots.includes({plot})")
            page.get_by_role("button", name="Done").click()

            # 8. The town: happiness and what makes it.
            page.get_by_role("button", name="Your town").click()
            town = page.get_by_role("dialog")
            expect(town).to_contain_text("Happiness")
            expect(town).to_contain_text("Power used")
            shot(page, "7-town")
            page.keyboard.press("Escape")

            # 9. Saved; back later: the town has worked meanwhile.
            saved = stored(page)
            assert len(saved["buildings"]) == 3 and saved["plots"].count(plot) == 1
            page.get_by_role("button", name="Back to the games").click()
            expect(page.get_by_role("link", name="Pocket Town")).to_contain_text("residents")
            page.wait_for_timeout(1500)  # the last save is written
            page.evaluate(
                "(() => { const k = 'pa:demo:games'; const d = JSON.parse(localStorage.getItem(k));"
                "const t = d.content.collections.plays.find((p) => p.id === 'town-save');"
                "t.last -= 3 * 3600000; for (const b of t.buildings) if (b.job) { b.job.start -= 3 * 3600000; b.job.end -= 3 * 3600000; }"
                "localStorage.setItem(k, JSON.stringify(d)); })()"
            )
            page.reload()
            page.get_by_role("link", name="Pocket Town").click()
            ready(page)
            back = page.get_by_role("dialog", name="Welcome back")
            expect(back).to_contain_text("You were away 3 h")
            expect(back).to_contain_text("Finished: House (level 2)")
            shot(page, "8-welcome-back")
            back.get_by_role("button", name="Back to town").click()

            # 10. Evening: lights on in the windows (the time of day follows the clock).
            page.clock.set_system_time(datetime(2026, 12, 14, 21, 0))
            page.wait_for_timeout(1500)
            assert page.evaluate(f"{T}.view.night") == 1
            shot(page, "9-night")

            # 11. A PC screen.
            page.set_viewport_size({"width": 1280, "height": 800})
            page.wait_for_timeout(800)
            assert page.evaluate("document.documentElement.scrollHeight - innerHeight") <= 0
            shot(page, "10-pc")

            browser.close()
        assert not errors, errors
        print("Town browser check passed.")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

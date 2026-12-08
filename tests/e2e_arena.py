#!/usr/bin/env python3
"""Browser check of the Arena game (3D, three.js) in demo mode.

Usage:  python3 tests/e2e_arena.py [folder-for-screenshots]
Needs:  Node.js, Python with Playwright, and Chrome (WebGL in software is enough).

The test moves the hero around through a small hook on the game element
(.ar-root.arena) instead of steering for minutes.
"""
import json
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8805
BASE = f"http://localhost:{PORT}/apps/games/"
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
GAME = "document.querySelector('.ar-root').arena"


def shot(page, name):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / f"{name}.png"))


def wait_until(page, expression, timeout=20000):
    """Poll an expression (wait_for_function would need eval, which the page's CSP forbids)."""
    end = time.time() + timeout / 1000
    while time.time() < end:
        if page.evaluate(expression):
            return
        page.wait_for_timeout(150)
    raise AssertionError(f"timed out waiting for {expression}: {page.evaluate(f'JSON.stringify({GAME}.save)')}")


def stored_save(page):
    doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
    plays = doc["content"]["collections"]["plays"] if doc else []
    return next((p for p in plays if p["id"] == "arena-save"), None)


def go_near(page, kind, gap):
    """Put the hero `gap` metres from the nearest idle enemy of a kind, on the side away from its camp."""
    return page.evaluate(
        f"""(() => {{
          const g = {GAME};
          const me = g.save.player;
          const list = g.enemies.filter((e) => e.kind === '{kind}' && e.state === 'idle');
          list.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
          const e = list[0];
          const r = Math.hypot(e.x, e.z);
          me.x = e.x - (e.x / r) * {gap};
          me.z = e.z - (e.z / r) * {gap};
          return e.id;
        }})()"""
    )


def main():
    server = subprocess.Popen(["node", str(ROOT / "scripts" / "serve.mjs"), str(PORT)], stdout=subprocess.DEVNULL)
    time.sleep(0.8)
    errors = []
    requests = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
            demo_config = "export default { googleClientId: '', driveFolder: 'Personal Apps' };"
            context = browser.new_context(viewport={"width": 412, "height": 860}, device_scale_factor=2, has_touch=True, accept_downloads=True)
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

            # 2. Full screen: the game covers everything, including the app's title bar.
            card.click()
            expect(page).to_have_url(BASE + "#arena")
            expect(page.locator(".ar-canvas canvas")).to_be_visible()
            box = page.locator(".ar-root").bounding_box()
            assert box == {"x": 0, "y": 0, "width": 412, "height": 860}, box
            assert page.evaluate("document.elementFromPoint(200, 30).closest('.ar-root') !== null"), "title bar shows above the game"
            expect(page.get_by_role("button", name="‹ Games")).to_be_visible()

            # 3. Enemies wait in their camps: standing in the clearing, nobody comes.
            page.wait_for_timeout(2500)
            assert page.evaluate(f"{GAME}.enemies.every((e) => e.state === 'idle')"), "an enemy left its camp"
            assert page.evaluate(f"{GAME}.save.hp") == 100

            # 4. Keys move the hero (physical W = up = -z).
            page.keyboard.down("KeyW")
            page.wait_for_timeout(1500)
            page.keyboard.up("KeyW")
            assert page.evaluate(f"{GAME}.save.player.z") < -1, page.evaluate(f"JSON.stringify([{GAME}.save.player, {GAME}.menuOpen, document.activeElement.outerHTML.slice(0, 60), {GAME}.save.playTime])")

            # 5. Close enough to attack but not to be noticed: the hero's attack wakes the camp.
            go_near(page, "slime", 7)
            wait_until(page, f"{GAME}.enemies.some((e) => e.state === 'chase')", 8000)
            wait_until(page, f"{GAME}.save.kills >= 2", 25000)
            shot(page, "1-fight")
            assert page.evaluate(f"{GAME}.save.gold") > 0

            # 6. Defeated enemies leave a countdown at their camp.
            wait_until(page, f"{GAME}.camps.some((c) => c.timer.sprite.visible)", 5000)
            shot(page, "2-respawn-timer")

            # 7. Run far away from an angry enemy: it gives up and walks home.
            go_near(page, "slime", 7)
            wait_until(page, f"{GAME}.enemies.some((e) => e.state === 'chase')", 8000)
            page.evaluate(f"(() => {{ const me = {GAME}.save.player; me.x = 0; me.z = 0; }})()")
            wait_until(page, f"{GAME}.enemies.some((e) => e.state === 'return')", 15000)
            wait_until(page, f"{GAME}.enemies.every((e) => e.state !== 'chase')", 20000)

            # 8. Menu: pauses; upgrade the first staff with gold.
            page.evaluate(f"{GAME}.save.gold = 100")
            page.get_by_role("button", name="Menu").click()
            menu = page.get_by_role("dialog", name="Game menu")
            expect(menu).to_be_visible()
            t1 = page.evaluate(f"{GAME}.save.playTime")
            page.wait_for_timeout(400)
            assert page.evaluate(f"{GAME}.save.playTime") == t1, "time ran while the menu was open"
            menu.get_by_role("button", name="Upgrade Apprentice staff for 15 gold").click()
            expect(menu.get_by_text("Apprentice staff is now +1.")).to_be_visible()
            expect(menu.get_by_text("Apprentice staff +1")).to_be_visible()
            expect(menu.get_by_text("Not found yet. Dropped by golems.").first).to_be_visible()
            shot(page, "3-menu")

            # 9. Load a savegame (a later point of the game) and equip the Ember staff.
            later = {"game": "arena", "version": 1, "save": {"version": 1, "level": 9, "xp": 5, "gold": 300, "kills": 120, "playTime": 4000, "hp": 50,
                     "player": {"x": 30, "z": 5, "facing": 0}, "weapons": {"spark": 2, "twin": 1, "ember": 0, "storm": 3}, "equipped": "twin", "misses": {}}}
            with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
                json.dump(later, f)
            menu.locator("input[type=file]").set_input_files(f.name)
            expect(menu.get_by_text("Savegame loaded: level 9.")).to_be_visible()
            item = menu.locator(".ar-weapon", has_text="Ember staff")
            item.get_by_role("button", name="Equip").click()
            expect(menu.locator(".ar-weapon.is-equipped")).to_contain_text("Ember staff")
            # A file that is not a savegame is refused.
            with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as g:
                json.dump({"hello": "world"}, g)
            menu.locator("input[type=file]").set_input_files(g.name)
            expect(menu.get_by_text("That file is not an Arena savegame.")).to_be_visible()
            assert page.evaluate(f"{GAME}.save.level") == 9
            menu.get_by_role("button", name="Continue").click()
            expect(menu).to_have_count(0)
            expect(page.locator(".ar-weaponpill")).to_contain_text("Ember staff")

            # 10. The Ember staff splashes: several enemies of a boar camp get hurt from one fireball.
            go_near(page, "boar", 7.5)
            wait_until(page, f"{GAME}.enemies.filter((e) => e.kind === 'boar' && e.hp < e.maxHp && e.hp > -1e9).length >= 2", 15000)
            shot(page, "4-ember")

            # 11. Export: a file with the whole save.
            page.keyboard.press("Escape")
            expect(menu).to_be_visible()
            with page.expect_download() as download:
                menu.get_by_role("button", name="Export savegame").click()
            exported = json.loads(Path(download.value.path()).read_text())
            assert exported["game"] == "arena" and exported["save"]["level"] >= 9 and exported["save"]["equipped"] == "ember", exported
            page.keyboard.press("Escape")
            expect(menu).to_have_count(0)

            # 12. Leave and come back: position and progress are kept.
            where = page.evaluate(f"(() => {{ const me = {GAME}.save.player; me.x = -12; me.z = 9; return [me.x, me.z]; }})()")
            page.get_by_role("button", name="‹ Games").click()
            expect(page).to_have_url(BASE)
            expect(page.get_by_role("link", name="Arena")).to_contain_text("Level 9, Ember staff")
            expect(page.locator("canvas")).to_have_count(0)
            for _ in range(40):  # saving to storage happens a moment later
                saved = stored_save(page)
                if saved and abs(saved["player"]["x"] - where[0]) < 0.5:
                    break
                page.wait_for_timeout(100)
            assert saved and abs(saved["player"]["x"] - where[0]) < 0.5 and abs(saved["player"]["z"] - where[1]) < 0.5, saved
            page.reload()
            page.get_by_role("link", name="Arena").click()
            expect(page.locator(".ar-canvas canvas")).to_be_visible()
            pos = page.evaluate(f"[{GAME}.save.player.x, {GAME}.save.player.z, {GAME}.save.level, {GAME}.save.equipped]")
            assert abs(pos[0] - where[0]) < 0.5 and abs(pos[1] - where[1]) < 0.5 and pos[2] >= 9 and pos[3] == "ember", pos

            # 13. Reset progress (asks twice).
            page.get_by_role("button", name="Menu").click()
            menu.get_by_role("button", name="Reset progress").click()
            assert page.evaluate(f"{GAME}.save.level") >= 9, "reset without the second tap"
            menu.get_by_role("button", name="Tap again to reset everything").click()
            expect(menu.get_by_text("Progress reset.")).to_be_visible()
            state = page.evaluate(f"[{GAME}.save.level, {GAME}.save.gold, {GAME}.save.player.x, {GAME}.save.equipped]")
            assert state == [1, 0, 0, "spark"], state
            menu.get_by_role("button", name="Leave to games").click()
            expect(page).to_have_url(BASE)
            expect(page.get_by_role("link", name="Arena")).to_contain_text("Level 1, Apprentice staff")

            # 14. Wide screen (PC) look, with a fight going on.
            page.set_viewport_size({"width": 1280, "height": 800})
            page.get_by_role("link", name="Arena").click()
            expect(page.locator(".ar-canvas canvas")).to_be_visible()
            go_near(page, "slime", 6)
            wait_until(page, f"{GAME}.save.kills >= 1", 20000)
            page.wait_for_timeout(300)
            shot(page, "5-wide")

            context.close()
            browser.close()
        errors = [e for e in errors if "GPU stall" not in e and "WebGL" not in e]
        assert not errors, errors
        print("Arena browser check passed.")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

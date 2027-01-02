#!/usr/bin/env python3
"""Browser check of Warhorn (the army on the road) in demo mode.

Usage:  python3 tests/e2e_warhorn.py [folder-for-screenshots]
Needs:  Node.js, Python with Playwright, and Chrome (software 3D is fine).

A bot steers for most of it (the game's test hook `pilot`), and `skip` plays
on without drawing, because software 3D is slow.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8808
BASE = f"http://localhost:{PORT}/apps/games/"
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
G = "document.querySelector('.wh-root').warhorn"


def shot(page, name):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / f"{name}.png"))


def wait_until(page, js, timeout=30000):
    page.wait_for_function(js, timeout=timeout)


def stored(page, check=lambda s: True):
    """The saved game in demo storage (saving is debounced)."""
    for _ in range(60):
        doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
        plays = doc["content"]["collections"]["plays"] if doc else []
        save = next((p for p in plays if p["id"] == "warhorn-save"), None)
        if save and check(save):
            return save
        page.wait_for_timeout(100)
    raise AssertionError("the game was not saved as expected")


def put_save(page, save):
    """Put a saved game into the demo storage and open the game with it."""
    page.goto(BASE)
    expect(page.locator(".gm-card--warhorn")).to_be_visible()
    page.evaluate(
        """(save) => {
          const doc = JSON.parse(localStorage.getItem('pa:demo:games'));
          const plays = doc.content.collections.plays.filter((p) => p.id !== 'warhorn-save');
          const now = new Date().toISOString();
          doc.content.collections.plays = [...plays, { id: 'warhorn-save', game: 'warhorn', version: 1, createdAt: now, updatedAt: now, ...save }];
          localStorage.setItem('pa:demo:games', JSON.stringify(doc));
        }""",
        save,
    )
    page.reload()
    page.locator(".gm-card--warhorn").click()
    wait_until(page, f"!!document.querySelector('.wh-root')?.warhorn", 40000)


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
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)

            # 1. The card, and the camp of a new game.
            page.goto(BASE)
            card = page.locator(".gm-card--warhorn")
            expect(card).to_contain_text("Not played yet", timeout=20000)
            card.click()
            wait_until(page, f"!!document.querySelector('.wh-root')?.warhorn", 40000)
            expect(page.get_by_role("heading", name="Stage 1")).to_be_visible()
            expect(page.get_by_text("Win stage 5 to open the endless march")).to_be_visible()
            expect(page.locator(".wh-upgrade")).to_have_count(6)
            expect(page.locator(".wh-price:not(:disabled)")).to_have_count(0)  # no coins yet
            dock = page.locator(".wh-upgrades")
            assert dock.evaluate("(e) => e.scrollHeight <= e.clientHeight + 1"), "the camp fits without scrolling"
            page.wait_for_timeout(1200)
            shot(page, "1-camp")

            # 2. Into battle: a drag moves the army, and so do the keys.
            page.get_by_role("button", name="March").click()
            expect(page.get_by_text("Drag left and right")).to_be_visible()
            page.mouse.move(206, 700)
            page.mouse.down()
            page.mouse.move(300, 700, steps=4)
            wait_until(page, f"{G}.battle.army.x > 1.5")
            page.mouse.move(110, 700, steps=4)
            wait_until(page, f"{G}.battle.army.x < -1.5")
            page.mouse.up()
            page.keyboard.down("ArrowRight")
            wait_until(page, f"{G}.battle.army.x > 0")
            page.keyboard.up("ArrowRight")

            # 3. Pause: nothing moves, Escape carries on.
            page.get_by_role("button", name="Pause").click()
            expect(page.get_by_role("dialog", name="Paused")).to_be_visible()
            at = page.evaluate(f"{G}.battle.time")
            page.wait_for_timeout(500)
            assert page.evaluate(f"{G}.battle.time") == at
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).to_have_count(0)

            # 4. A bot that decides wins stage 1; the reward is saved and stage 2 opens.
            page.evaluate(f"{G}.pilot('decide')")
            page.evaluate(f"{G}.skip(3)")
            page.wait_for_timeout(700)
            shot(page, "2-battle")
            page.evaluate(f"{G}.skip(12)")
            page.wait_for_timeout(700)
            shot(page, "3-battle")
            page.evaluate(f"{G}.skip(120)")
            assert page.evaluate(f"{G}.battle.over") == "won"
            result = page.get_by_role("dialog", name="Stage 1 won")
            expect(result).to_be_visible(timeout=20000)
            expect(result).to_contain_text("Soldiers left")
            shot(page, "4-won")
            save = stored(page, lambda s: s["stage"] == 2)
            assert save["wins"] == 1 and save["coins"] > 20, save

            # 5. Spend the coins: the price goes, the level comes, both are saved.
            result.get_by_role("button", name="Spend coins").click()
            expect(page.get_by_role("heading", name="Stage 2")).to_be_visible()
            page.get_by_role("button", name="Muster").click()
            after = stored(page, lambda s: s["upgrades"].get("recruits") == 1)
            assert after["coins"] == save["coins"] - 30, after
            assert page.evaluate(f"{G}.battle.army.count") == 12

            # 6. Only building, with the horde left alone, loses; coins are kept and the stage stays.
            page.evaluate(f"{G}.pilot('build')")
            page.get_by_role("button", name="March").click()
            page.evaluate(f"{G}.skip(200)")
            assert page.evaluate(f"{G}.battle.over") == "lost"
            lost = page.get_by_role("dialog", name="Your army has fallen")
            expect(lost).to_be_visible(timeout=20000)
            shot(page, "5-lost")
            assert stored(page, lambda s: s["battles"] == 2)["stage"] == 2
            lost.get_by_role("button", name="Try again").click()
            assert page.evaluate(f"{G}.screen") == "battle"
            # Giving up counts as a battle too.
            page.get_by_role("button", name="Pause").click()
            page.get_by_role("button", name="Back to camp").click()
            stored(page, lambda s: s["battles"] == 3)

            # 7. Later on: every region with its big boss, the endless march, other window shapes.
            strong = {"stage": 41, "coins": 123456, "battles": 60, "wins": 50, "bestArmy": 180, "endless": 812, "upgrades": {"recruits": 20, "damage": 48, "rate": 18, "recruiting": 15, "armour": 10, "loot": 10}}
            put_save(page, strong)
            expect(page.get_by_role("button", name="Endless")).to_contain_text("Record 812 m")
            for stage, boss in ((10, "Grumbold"), (20, "The Dune Ram"), (30, "Old Mother Rime"), (40, "The Cinder King")):
                page.evaluate(f"{G}.pick({stage})")
                expect(page.get_by_text(f"{boss} waits at the end")).to_be_visible()
                page.evaluate(f"{G}.pilot('decide')")
                page.get_by_role("button", name="March").click()
                page.evaluate(f"{G}.skip(24)")
                page.wait_for_timeout(600)
                shot(page, f"6-stage-{stage}")
                page.evaluate(f"(() => {{ const g = {G}; for (let i = 0; i < 400 && !(g.battle.boss && g.battle.boss.act) && !g.battle.over; i += 1) g.skip(0.25); g.skip(0.5); g.battle.boss.hp = g.battle.boss.maxHp * 0.7; }})()")
                expect(page.locator(".wh-boss")).to_contain_text(boss)
                page.wait_for_timeout(500)
                shot(page, f"7-boss-{stage}")
                page.evaluate(f"{G}.open()")
            page.evaluate(f"{G}.pick(41)")
            page.set_viewport_size({"width": 1280, "height": 760})
            page.wait_for_timeout(700)
            shot(page, "8-camp-wide")
            page.get_by_role("button", name="Endless").click()
            page.evaluate(f"{G}.skip(40)")
            page.wait_for_timeout(700)
            shot(page, "9-endless-wide")
            page.evaluate(f"{G}.pilot('middle')")
            page.evaluate(f"{G}.skip(900)")
            expect(page.get_by_role("dialog")).to_be_visible(timeout=20000)
            stored(page, lambda s: s["battles"] == 61)
            page.keyboard.press("Escape")
            page.set_viewport_size({"width": 740, "height": 360})
            page.wait_for_timeout(600)
            shot(page, "10-camp-low")
            page.set_viewport_size({"width": 360, "height": 640})
            page.wait_for_timeout(600)
            shot(page, "11-camp-small")
            assert page.evaluate("document.documentElement.scrollWidth") <= 360

            # 8. Back to the start screen: the card tells where you are.
            page.get_by_role("button", name="Games", exact=True).click()
            expect(page.locator(".gm-card--warhorn")).to_contain_text("Stage 41, Green Mile")
            assert not errors, errors
            context.close()
            browser.close()
        print("Warhorn browser check passed.")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Browser check of the Arena game (3D, three.js) in demo mode.

Usage:  python3 tests/e2e_arena.py [folder-for-screenshots]
Needs:  Node.js, Python with Playwright, and Chrome (WebGL in software is enough).

The test moves the hero around through a small hook on the game element
(.ar-root.arena) instead of steering for minutes.
"""
import json
import re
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
    shot(page, "failed")
    raise AssertionError(f"timed out waiting for {expression}: {page.evaluate(f'JSON.stringify({{world: {GAME}.world, save: {GAME}.save}})')}")


def ready(page):
    wait_until(page, f"!!document.querySelector('.ar-root') && !!{GAME} && !{GAME}.loading", 30000)


def stored_save(page):
    doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
    plays = doc["content"]["collections"]["plays"] if doc else []
    return next((p for p in plays if p["id"] == "arena-save"), None)


def put(page, x, z):
    page.evaluate(f"(() => {{ const me = {GAME}.save.player; me.x = {x}; me.z = {z}; }})()")


def go_near(page, kind, gap):
    """Put the hero `gap` metres from the nearest idle enemy of a kind, towards the middle (or away from it, to stay out of the clearing)."""
    return page.evaluate(
        f"""(() => {{
          const g = {GAME};
          const me = g.save.player;
          const list = g.enemies.filter((e) => e.kindId === '{kind}' && e.state === 'idle');
          list.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
          const e = list[0];
          const r = Math.hypot(e.x, e.z);
          const side = r - {gap} < 11.5 ? -1 : 1; // never inside the clearing, where enemies give up
          me.x = e.x - side * (e.x / r) * {gap};
          me.z = e.z - side * (e.z / r) * {gap};
          return e.id;
        }})()"""
    )


def load_file(page, data):
    page.get_by_role("button", name="Settings").click()
    dialog = page.get_by_role("dialog", name="Settings")
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(data, f)
    dialog.locator("input[type=file]").set_input_files(f.name)
    return dialog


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

            # 1. The start screen does not load the 3D engine or any world.
            page.goto(BASE)
            card = page.get_by_role("link", name="Arena")
            expect(card).to_contain_text("Not played yet")
            page.wait_for_timeout(300)
            scenes = [u for u in requests if "three.module" in u or ("/worlds/" in u and not u.endswith("/worlds/index.js"))]
            assert not scenes, f"3D code loaded on the start screen: {scenes}"

            # 2. Full screen, in the forest; only the forest's module is loaded.
            card.click()
            ready(page)
            # A new game starts with choosing the hero.
            creator = page.get_by_role("dialog", name="Your hero")
            expect(creator.locator(".ar-preview canvas")).to_be_visible()
            creator.get_by_role("button", name="Female").click()
            creator.get_by_role("button", name="Ponytail").click()
            creator.get_by_role("button", name="Auburn").click()
            expect(creator.get_by_role("button", name="Ponytail")).to_have_attribute("aria-pressed", "true")
            shot(page, "0-hero")
            creator.get_by_role("button", name="Start the adventure").click()
            expect(creator).to_have_count(0)
            assert page.evaluate(f"[{GAME}.save.appearance.body, {GAME}.save.appearance.hair, {GAME}.save.appearance.hairColour]") == ["f", "ponytail", "#b4462f"]
            box = page.locator(".ar-root").bounding_box()
            assert box == {"x": 0, "y": 0, "width": 412, "height": 860}, box
            # On a tall phone screen the camera stands back so the staff's reach fits.
            wait_until(page, f"1.7 < {GAME}.zoom && {GAME}.zoom < 2.2", 20000)  # the camera eases into place
            assert page.evaluate(f"{GAME}.world") == "forest"
            loaded = [u.split("/worlds/")[1] for u in requests if "/worlds/" in u]
            assert "forest.js" in loaded and not any(w in loaded for w in ["desert.js", "frozen.js", "swamp.js", "volcano.js"]), loaded
            expect(page.locator(".ar-worldname")).to_have_text("Whispering Forest")
            assert page.evaluate(f"{GAME}.enemies.every((e) => e.state === 'idle')")

            # 3. Settings and the Hero screen are separate.
            page.get_by_role("button", name="Settings").click()
            settings = page.get_by_role("dialog", name="Settings")
            expect(settings.get_by_role("switch", name="Sound effects")).to_have_attribute("aria-checked", "true")
            expect(settings.get_by_text("Staff")).to_have_count(0)
            settings.get_by_role("switch", name="Map in the corner").click()
            expect(page.locator(".ar-minimap")).to_be_hidden()
            settings.get_by_role("switch", name="Map in the corner").click()
            expect(page.locator(".ar-minimap")).to_be_visible()
            # Light mode: light panels (the same switch as in the Games menu).
            settings.get_by_role("switch", name="Light mode").click()
            expect(page.locator("html")).to_have_attribute("data-theme", "light")
            panel_bg = page.evaluate("getComputedStyle(document.querySelector('.ar-settings')).backgroundColor")
            assert panel_bg.startswith("rgba(250, 248, 255"), panel_bg
            settings.get_by_role("switch", name="Light mode").click()
            expect(page.locator("html")).not_to_have_attribute("data-theme", "light")
            # The hero is changed again from the settings.
            settings.get_by_role("button", name="Change your hero").click()
            creator = page.get_by_role("dialog", name="Your hero")
            creator.get_by_role("button", name="Bun").click()
            creator.get_by_role("button", name="Done").click()
            assert page.evaluate(f"{GAME}.save.appearance.hair") == "bun"
            page.get_by_role("button", name="Settings").click()
            settings = page.get_by_role("dialog", name="Settings")
            page.keyboard.press("Escape")
            expect(settings).to_have_count(0)
            page.get_by_role("button", name="Hero").click()
            hero = page.get_by_role("dialog", name="Hero")
            expect(hero.locator(".ar-slot")).to_have_count(5)
            expect(hero.get_by_text("Sound effects")).to_have_count(0)
            height = hero.bounding_box()["height"]
            hero.locator(".ar-slot").nth(2).click()
            assert hero.bounding_box()["height"] == height, "the Hero screen changed its height"
            expect(hero.locator(".ar-preview canvas")).to_be_visible()  # the hero in 3D above the slots
            hero.get_by_role("tab", name="Looks").click()
            expect(hero.locator(".ar-looks__slot")).to_have_count(4)
            # Only the options scroll: the figure stays in view, and choosing keeps the place.
            options = hero.locator(".ar-looks__scroll")
            expect(options.locator(".ar-preview")).to_have_count(0)
            expect(hero.get_by_role("button", name="Full beard")).to_have_count(0)  # the hero itself is changed in the settings
            options.evaluate("(e) => (e.scrollTop = 120)")
            scrolled = options.evaluate("(e) => e.scrollTop")
            top = hero.locator(".ar-preview").bounding_box()["y"]
            hero.locator(".ar-looks__slot", has_text="Amulet").get_by_role("button", name="No amulet").evaluate("(b) => b.click()")  # a tap where the list is
            assert page.evaluate(f"{GAME}.save.looks.amulet") == "none"
            assert hero.locator(".ar-looks__scroll").evaluate("(e) => e.scrollTop") == scrolled
            assert hero.locator(".ar-preview").bounding_box()["y"] == top
            # The 3D figure turns when dragged.
            box = hero.locator(".ar-preview__canvas").bounding_box()
            page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            page.mouse.down()
            page.mouse.move(box["x"] + box["width"] / 2 + 80, box["y"] + box["height"] / 2, steps=5)
            page.mouse.up()
            # Nothing wider than the screen on a narrow phone (no sideways scrolling).
            page.set_viewport_size({"width": 340, "height": 860})
            page.wait_for_timeout(400)
            widths = page.evaluate("[...document.querySelectorAll('.ar-panel__body, .ar-looks__scroll')].map((b) => b.scrollWidth - b.clientWidth)")
            assert all(w <= 0 for w in widths), widths
            page.set_viewport_size({"width": 412, "height": 860})
            hero.locator(".ar-looks__slot", has_text="Hat").get_by_role("button", name="No hat").evaluate("(b) => b.click()")
            assert page.evaluate(f"{GAME}.save.looks.hat") == "none"
            page.wait_for_timeout(300)
            shot(page, "2-looks")
            assert hero.bounding_box()["height"] == height, "the Hero screen changed its height"
            hero.get_by_role("tab", name="Stats").click()
            expect(hero.get_by_text("One enemy, damage per second")).to_be_visible()
            assert hero.bounding_box()["height"] == height, "the Hero screen changed its height"
            expect(hero.locator(".ar-slot")).to_have_count(0)
            hero.get_by_role("tab", name="Equipment").click()
            # Closing: the ✕, or a tap beside the screen.
            hero.get_by_role("button", name="Close").click()
            expect(hero).to_have_count(0)
            page.get_by_role("button", name="Hero").click()
            page.mouse.click(406, 855)
            expect(page.get_by_role("dialog", name="Hero")).to_have_count(0)

            # 4. A fight near the clearing.
            go_near(page, "slime", 7)
            wait_until(page, f"{GAME}.save.kills >= 2", 25000)
            assert page.evaluate(f"{GAME}.save.gold") > 0

            # 5. Loot: walking near picks it up; a look button leads to the item.
            put(page, 0, 0)
            page.evaluate(f"{GAME}.dropLoot('forest-hat-rare')")
            wait_until(page, f"{GAME}.save.items.includes('forest-hat-rare')", 8000)
            notice = page.locator(".ar-notice__card")
            expect(notice).to_contain_text("Ranger hood")
            power_before = page.evaluate(f"{GAME}.stats.hit")
            notice.get_by_role("button", name="Look").click()
            hero = page.get_by_role("dialog", name="Hero")
            row = hero.locator(".ar-item.is-highlight")
            expect(row).to_contain_text("Ranger hood")
            expect(row).to_contain_text("Power +6 %")
            row.get_by_role("button", name="Equip").click()
            expect(hero.locator(".ar-itemcard")).to_contain_text("Ranger hood")
            assert page.evaluate(f"{GAME}.save.gear.hat") == "forest-hat-rare"
            assert page.evaluate(f"{GAME}.stats.hit") > power_before, "the hat's power did not count"
            page.keyboard.press("Escape")
            # A second copy is sold on the spot.
            gold = page.evaluate(f"{GAME}.save.gold")
            page.evaluate(f"{GAME}.dropLoot('forest-hat-rare')")
            wait_until(page, f"!{GAME}.loot.includes('forest-hat-rare')", 8000)  # other random drops may lie around
            # A quarter of its price of 75 (a slime still chasing may add a little).
            assert page.evaluate(f"{GAME}.save.gold") >= gold + 19, (gold, page.evaluate(f"{GAME}.save.gold"))
            assert page.evaluate(f"{GAME}.save.items.filter((i) => i === 'forest-hat-rare').length") == 1

            # 6. Upgrading a staff: what the step gives, then the celebration.
            page.evaluate(f"{GAME}.save.gold = 500")
            page.get_by_role("button", name="Hero").click()
            hero = page.get_by_role("dialog", name="Hero")
            forge = hero.locator(".ar-forge")
            expect(forge.locator(".ar-forge__step")).to_have_text("What +1 gives you")
            expect(forge.locator("tr", has_text="Damage per hit")).to_be_visible()
            forge.get_by_role("button", name="Upgrade to +1 for 8 gold").click()
            expect(forge.get_by_role("status")).to_have_text("Upgraded to +1.")
            expect(forge.locator("td.is-bumped").first).to_be_visible()  # the numbers roll up in place
            expect(forge.locator(".ar-forge__gained")).to_have_count(0)
            expect(forge.locator(".ar-forge__level")).to_have_text("+1")
            expect(forge.locator(".ar-forge__step")).to_have_text("What +2 gives you")
            assert page.evaluate(f"{GAME}.save.weapons.spark") == 1 and page.evaluate(f"{GAME}.save.gold") == 492
            shot(page, "1-upgrade")
            hero.get_by_role("button", name="Close").click()
            expect(page.locator(".ar-banner")).to_have_text("Apprentice staff +1")

            # 7. The merchant: buy and equip.
            put(page, -4.6, 0)
            interact = page.get_by_role("button", name="Trade with the merchant")
            expect(interact).to_be_visible()
            interact.click()
            shop = page.get_by_role("dialog", name="Merchant")
            shop.get_by_role("button", name="Buy Bark boots for 25 gold").click()
            expect(shop.get_by_role("status")).to_contain_text("Bought: Bark boots")
            shop.locator(".ar-item", has_text="Bark boots").get_by_role("button", name="Equip").click()
            assert page.evaluate(f"{GAME}.save.gear.boots") == "forest-boots-common"
            expect(shop.get_by_role("tab")).to_have_count(0)  # buying only: looks are in the Hero screen
            # A sword from the merchant: melee.
            page.evaluate(f"{GAME}.save.gold = 200")
            shop.get_by_role("button", name="Buy Iron sword for 60 gold").click()
            expect(shop.get_by_role("status")).to_contain_text("Bought: Iron sword")
            page.keyboard.press("Escape")
            expect(shop).to_have_count(0)
            page.keyboard.press("KeyI")
            hero = page.get_by_role("dialog", name="Hero")
            hero.locator(".ar-slot").first.click()
            hero.locator(".ar-item", has_text="Iron sword").get_by_role("button", name="Equip").click()
            expect(hero.locator(".ar-forge__name")).to_have_text("Iron sword")
            expect(hero.locator("tr", has_text="Damage blocked")).to_be_visible()
            page.keyboard.press("Escape")
            assert page.evaluate(f"{GAME}.stats.melee") and page.evaluate(f"{GAME}.stats.block") > 0
            expect(page.locator(".ar-weaponpill")).to_contain_text("Iron sword")
            kills = page.evaluate(f"{GAME}.save.kills")
            go_near(page, "slime", 3)
            wait_until(page, f"{GAME}.save.kills >= {kills + 1}", 25000)
            shot(page, "2b-sword")

            # 7b. Chasing: anger builds out of reach; back in the clearing they give up,
            # walk home with their damage, and only heal once they are home.
            put(page, 0, 0)
            wait_until(page, f"{GAME}.enemies.every((e) => e.state !== 'chase')", 15000)
            target = go_near(page, "slime", 4)
            wait_until(page, f"{GAME}.enemies.some((e) => e.state === 'chase')", 5000)
            page.evaluate(f"(() => {{ const e = {GAME}.enemies.find((x) => x.id === '{target}'); e.hp = Math.round(e.maxHp / 2); }})()")
            # Stay about 12 m ahead of it (out of its reach) until it gets angry.
            keep_away = f"(() => {{ const me = {GAME}.save.player; const e = {GAME}.enemies.find((x) => x.id === '{target}'); const d = Math.hypot(me.x - e.x, me.z - e.z) || 1; if (d < 11) {{ const r = Math.hypot(e.x, e.z); me.x = e.x * (r + 12) / r; me.z = e.z * (r + 12) / r; }} return e.rage > 0.4; }})()"
            end = time.time() + 30
            while not page.evaluate(keep_away):
                assert time.time() < end, "the enemy never got angry"
                page.wait_for_timeout(200)
            assert page.evaluate(f"{GAME}.enemies.find((x) => x.id === '{target}').state") == "chase", "gave up while the hero was close"
            put(page, 0, 0)
            wait_until(page, f"{GAME}.enemies.find((x) => x.id === '{target}').state !== 'chase'", 30000)
            # Walking home (unless it gave up right at its camp, next to the clearing): still hurt.
            state, hp, maxhp = page.evaluate(f"(() => {{ const e = {GAME}.enemies.find((x) => x.id === '{target}'); return [e.state, e.hp, e.maxHp]; }})()")
            if state == "return":
                assert hp <= maxhp * 0.55, f"healed while walking home: {hp} of {maxhp}"
            wait_until(page, f"{GAME}.enemies.find((x) => x.id === '{target}').state === 'idle'", 20000)
            wait_until(page, f"(() => {{ const e = {GAME}.enemies.find((x) => x.id === '{target}'); return e.hp === e.maxHp; }})()", 20000)

            # 7c. Chests open when walked up to; the map shows what was explored.
            chest = page.evaluate(f"{GAME}.chests[0]")
            gold = page.evaluate(f"{GAME}.save.gold")
            put(page, chest["x"] * 0.97, chest["z"] * 0.97)
            wait_until(page, f"{GAME}.chests[0].opened", 8000)
            assert page.evaluate(f"{GAME}.save.gold") > gold
            assert page.evaluate(f"{GAME}.save.chests.forest") == [chest["id"]]
            put(page, 0, 0)
            page.locator(".ar-minimap").click()
            big_map = page.get_by_role("dialog", name="Map")
            expect(big_map.locator("canvas")).to_be_visible()
            shot(page, "2c-map")
            big_map.get_by_role("button", name="Close").click()
            page.wait_for_timeout(500)
            assert stored_save(page)["maps"].get("forest"), "the explored map is not saved"

            # 8. The boss: strong hero from a savegame. It ignores you outside its
            # ring; inside, the ring is sealed and it fights with its moves.
            strong = {"game": "arena", "version": 2, "save": {"version": 2, "level": 30, "gold": 100, "world": "forest", "player": {"x": 0, "z": -24},
                      "weapons": {"spark": 0, "ember": 10}, "equipped": "ember", "items": ["forest-hat-rare"], "gear": {"hat": "forest-hat-rare"},
                      "appearance": {"body": "m", "hair": "spiky", "beard": "full", "glasses": True}}}
            dialog = load_file(page, strong)
            expect(dialog.get_by_role("status")).to_contain_text("Savegame loaded: level 30 in the Whispering Forest")
            dialog.get_by_role("button", name="Close").click()
            ready(page)
            expect(page.locator(".ar-weaponpill")).to_contain_text("Ember staff +10")
            boss = page.evaluate(f"(() => {{ const l = {GAME}.layout; return {{ x: l.boss.x, z: l.boss.z, entry: l.boss.entry }}; }})()")
            import math
            # Outside the ring, beside the pass: no fight yet.
            put(page, boss["x"] + math.cos(boss["entry"]) * 14, boss["z"] + math.sin(boss["entry"]) * 14)
            page.wait_for_timeout(1500)
            assert not page.evaluate(f"{GAME}.fight.active")
            expect(page.locator(".ar-bossbar")).to_be_hidden()
            # In the ring: the fight starts.
            put(page, boss["x"] + math.cos(boss["entry"]) * 7, boss["z"] + math.sin(boss["entry"]) * 7)
            wait_until(page, f"{GAME}.fight.active", 5000)
            expect(page.locator(".ar-bossbar")).to_be_visible(timeout=10000)
            expect(page.locator(".ar-bossbar__name")).to_have_text("Thornback, level 14")
            page.wait_for_timeout(2500)
            shot(page, "3-boss")
            # The ring holds the hero in.
            put(page, boss["x"] + math.cos(boss["entry"]) * 16, boss["z"] + math.sin(boss["entry"]) * 16)
            page.wait_for_timeout(300)
            hero_at = page.evaluate(f"[{GAME}.save.player.x, {GAME}.save.player.z]")
            assert math.hypot(hero_at[0] - boss["x"], hero_at[1] - boss["z"]) < 11, "walked out of the boss's ring"
            # Stumps in the ring: a charge into one smashes it and stuns Thornback.
            props = page.evaluate(f"{GAME}.fight.props")
            assert [p["kind"] for p in props] == ["stump"] * 4 and not any(p["broken"] for p in props), props
            full = page.evaluate(f"(() => {{ const b = {GAME}.boss; const keep = b.maxHp; b.maxHp = b.hp = 1e12; return keep; }})()")
            wait_until(page, f"!{GAME}.boss.busy && !{GAME}.fight.busyWith.warnings", 20000)
            st = props[0]
            dx, dz = st["x"] - boss["x"], st["z"] - boss["z"]
            d = math.hypot(dx, dz)
            put(page, st["x"] + dx / d * 2.2, st["z"] + dz / d * 2.2)
            page.evaluate(f"(() => {{ const g = {GAME}; g.boss.x = g.layout.boss.x; g.boss.z = g.layout.boss.z; g.fight.perform('charge'); }})()")
            wait_until(page, f"{GAME}.fight.props[0].broken", 20000)
            expect(page.locator(".ar-banner")).to_have_text("Stunned!")
            assert page.evaluate(f"{GAME}.boss.dazed > 0")
            assert page.evaluate(f"{GAME}.obstacles.filter((o) => o.kind === 'stump').length") == 3  # no longer in the way
            page.evaluate(f"(() => {{ const b = {GAME}.boss; b.maxHp = {full}; b.hp = {full}; }})()")
            wait_until(page, f"{GAME}.fight.phase >= 2", 40000)
            wait_until(page, f"{GAME}.save.bosses.forest === 1", 40000)
            expect(page.locator(".ar-banner")).to_contain_text("Thornback defeated!")
            wait_until(page, f"{GAME}.loot.length >= 1", 3000)
            shot(page, "4-boss-loot")
            # Thornback opens the daily dungeon's portal at once (no need to leave the forest first).
            assert page.evaluate(f"{GAME}.dungeonGate.open"), "the dungeon portal stayed closed after Thornback"
            expect(page.locator(".ar-notice")).to_contain_text("daily dungeon", timeout=10000)

            assert not page.evaluate(f"{GAME}.fight.active"), "the ring stayed sealed"

            # 9. Through the gate to the desert: the forest is freed, the desert loaded.
            gate = page.evaluate(f"{GAME}.layout.gate")
            put(page, gate["x"], gate["z"])
            page.keyboard.down("KeyW")  # gates take you through when you step into them
            wait_until(page, f"{GAME}.world === 'desert' && !{GAME}.loading", 20000)
            page.keyboard.up("KeyW")
            assert any(u.endswith("/worlds/desert.js") for u in requests)
            kinds = page.evaluate(f"[...new Set({GAME}.enemies.map((e) => e.kindId))].sort()")
            assert kinds == ["cobra", "mummy", "pharaoh", "scorpion"], kinds
            assert page.evaluate(f"{GAME}.enemies.every((e) => e.level >= 13)")
            expect(page.locator(".ar-worldname")).to_have_text("Desert Ruins")
            page.wait_for_timeout(800)
            shot(page, "5-desert")

            # 10. Home again through the gate in the clearing; the desert gate in the stone circle is open now.
            put(page, 3.6, -1.8)
            page.keyboard.down("KeyD")
            page.keyboard.down("KeyW")
            wait_until(page, f"{GAME}.world === 'forest' && !{GAME}.loading", 20000)
            page.keyboard.up("KeyD")
            page.keyboard.up("KeyW")
            pos = page.evaluate(f"[{GAME}.save.player.x, {GAME}.save.player.z]")
            assert pos[0] > 2 and pos[1] > 2, f"not next to the desert gate: {pos}"

            # 11. Leave and come back: the world, the gear and the open gate are kept.
            page.get_by_role("button", name="‹ Games").click()
            expect(page).to_have_url(BASE)
            expect(page.get_by_role("link", name="Arena")).to_contain_text("Level 30 in the Whispering Forest, Ember staff +10")
            expect(page.locator("canvas")).to_have_count(0)
            for _ in range(40):
                saved = stored_save(page)
                if saved and saved["bosses"].get("forest") == 1:
                    break
                page.wait_for_timeout(100)
            assert saved["bosses"] == {"forest": 1} and saved["gear"]["hat"] == "forest-hat-rare", saved
            page.get_by_role("link", name="Arena").click()
            ready(page)
            assert page.evaluate(f"{GAME}.save.level") == 30
            assert page.evaluate(f"[{GAME}.save.appearance.hair, {GAME}.save.appearance.glasses]") == ["spiky", True]
            expect(page.get_by_role("dialog", name="Your hero")).to_have_count(0)  # only for a new hero

            # 11a. Perks: one choice every 5 levels; level 30 has six waiting.
            expect(page.locator(".ar-herobtn__badge")).to_have_text("6")
            page.get_by_role("button", name="Hero").click()
            hero = page.get_by_role("dialog", name="Hero")
            hero.get_by_role("tab", name="Stats").click()
            hero.get_by_role("button", name="Choose a perk (6 waiting)").click()
            perks = page.get_by_role("dialog", name="Choose a perk")
            expect(perks.locator(".ar-perk")).to_have_count(3)
            shot(page, "8-perks")
            perks.locator(".ar-perk").first.click()
            assert page.evaluate(f"Object.values({GAME}.save.perks).reduce((a, b) => a + b, 0)") == 1
            expect(page.locator(".ar-herobtn__badge")).to_have_text("5")
            if page.get_by_role("dialog").count():
                page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).to_have_count(0)
            # A perk with all three ranks is not offered again; the last rank says so.
            keep = page.evaluate(f"JSON.stringify([{GAME}.save.level, {GAME}.save.perks])")
            ids = ["might", "haste", "vigor", "mending", "swift", "keen", "leech", "slayer", "greed", "wisdom", "fortune", "reach", "blast", "iron", "thorns", "second"]
            page.evaluate(f"(() => {{ const s = {GAME}.save; s.level = 240; s.perks = Object.fromEntries({ids}.map((id) => [id, 3])); s.perks.might = 2; delete s.perks.haste; {GAME}.refresh(); }})()")
            page.get_by_role("button", name="Hero").click()
            hero = page.get_by_role("dialog", name="Hero")
            hero.get_by_role("tab", name="Stats").click()
            expect(hero.locator(".ar-perk__max").first).to_have_text("Complete")
            hero.get_by_role("button", name="Choose a perk (4 waiting)").click()
            perks = page.get_by_role("dialog", name="Choose a perk")
            expect(perks.locator(".ar-perk")).to_have_count(2)  # only the two not yet complete
            assert sorted(perks.locator(".ar-perk__name").all_inner_texts()) == ["Might", "Quick hands"]
            might = perks.locator(".ar-perk", has_text="Might")
            expect(might.get_by_role("img", name="Rank 3 of 3")).to_be_visible()
            expect(might.locator(".ar-perk__text")).to_have_text("+24 % damage")
            expect(might).to_contain_text("Now: +16 % damage")
            expect(perks.locator(".ar-perk", has_text="Quick hands").get_by_role("img", name="Rank 1 of 3")).to_be_visible()
            shot(page, "8b-perks-last")
            might.click()
            expect(page.get_by_role("dialog", name="Choose a perk").locator(".ar-perk")).to_have_count(1)  # Might is complete now
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).to_have_count(0)
            page.evaluate(f"(() => {{ const [level, perks] = JSON.parse({keep!r}); {GAME}.save.level = level; {GAME}.save.perks = perks; {GAME}.refresh(); }})()")

            # 11a. Elites: a ring, a star on the label, three times the health, and a better drop.
            elite = page.evaluate(f"(() => {{ const g = {GAME}; const me = g.save.player; return g.spawn('slime', me.x + 3, me.z, 30, 'armoured'); }})()")
            info = page.evaluate(f"(() => {{ const e = {GAME}.enemies.find((x) => x.id === '{elite}'); return [e.elite, e.maxHp]; }})()")
            assert info[0] == "armoured", info
            page.evaluate(f"{GAME}.enemies.find((x) => x.id === '{elite}').hp = 1")
            wait_until(page, f"{GAME}.enemies.find((x) => x.id === '{elite}').hp <= 0", 60000)

            # 11a. The daily dungeon: a portal in the clearing, open after the forest's boss.
            portal = page.evaluate(f"(() => {{ const g = {GAME}.dungeonGate; return [g.x, g.z, g.open]; }})()")
            assert portal[2], portal
            put(page, portal[0], portal[1] - 1.5)
            page.keyboard.down("KeyS")  # the portal is south of the middle
            wait_until(page, f"{GAME}.world === 'dungeon' && !{GAME}.loading", 30000)
            page.keyboard.up("KeyS")
            run = page.evaluate(f"{GAME}.run")
            assert run["dungeonWorld"] in ("forest", "desert") and not run["done"], run
            expect(page.locator(".ar-timer")).to_be_visible()
            expect(page.locator(".ar-worldname")).to_contain_text("Daily dungeon")
            expect(page.locator(".ar-notice")).to_contain_text("Beat the boss")
            page.wait_for_timeout(600)
            shot(page, "9-dungeon")
            # Straight to the boss (kept alive by the test), and down it goes.
            page.evaluate(f"(() => {{ const g = {GAME}; const b = g.layout.boss; g.save.player.x = b.x + Math.cos(b.entry) * 6; g.save.player.z = b.z + Math.sin(b.entry) * 6; window.__keep = setInterval(() => {{ g.save.hp = g.save.hp > 0 ? 9999 : g.save.hp; }}, 50); }})()")
            wait_until(page, f"{GAME}.fight.active", 60000)
            page.evaluate(f"{GAME}.boss.hp = 1")
            wait_until(page, f"{GAME}.boss.hp <= 0", 90000)
            done = page.get_by_role("dialog", name="Dungeon cleared")
            expect(done).to_be_visible(timeout=20000)
            page.evaluate("clearInterval(window.__keep)")
            expect(done).to_contain_text("Best ever")
            shot(page, "9-dungeon-done")
            record = page.evaluate(f"{GAME}.save.dungeon")
            assert record["clears"] == 1 and record["best"] > 0 and record["day"] == run["key"], record
            done.get_by_role("button", name="Back to the forest").click()
            wait_until(page, f"{GAME}.world === 'forest' && !{GAME}.loading", 30000)
            expect(page.locator(".ar-timer")).to_be_hidden()
            assert page.evaluate(f"{GAME}.dungeonGate.open")

            # 11b. New Game+ after the last boss: same worlds, stronger enemies.
            beaten = {"game": "arena", "version": 3, "save": {"version": 3, "level": 60, "gold": 1000, "world": "volcano", "player": {"x": 0, "z": 0},
                      "weapons": {"spark": 0, "ember": 10}, "equipped": "ember", "bosses": {"forest": 1, "desert": 1, "frozen": 1, "swamp": 1, "volcano": 1},
                      "chests": {"forest": ["c0", "c1"]}}}
            dialog = load_file(page, beaten)
            expect(dialog.get_by_role("status")).to_contain_text("level 60 in the Volcanic Wastes")
            dialog.get_by_role("button", name="Start New Game+ 1").click()
            ready(page)
            wait_until(page, f"{GAME}.world === 'forest' && !{GAME}.loading", 20000)
            expect(page.locator(".ar-worldname")).to_have_text("Whispering Forest NG+1")
            state = page.evaluate(f"[{GAME}.save.cycle, Object.keys({GAME}.save.bosses).length, Object.keys({GAME}.save.chests).length, {GAME}.save.level, {GAME}.save.gold]")
            assert state == [1, 0, 0, 60, 1000], state
            assert page.evaluate(f"Math.min(...{GAME}.enemies.map((e) => e.level))") >= 46
            assert page.evaluate(f"{GAME}.dungeonGate.open"), "New Game+ closed the daily dungeon"
            expect(page.locator(".ar-bossbar")).to_be_hidden()
            page.wait_for_timeout(500)
            shot(page, "7-ngplus")

            # 11c. Weapons grow: a second weapon one tap away, mastery and a skill,
            # runes, and upgrades past +10 at a higher tier.
            assert page.evaluate(f"{GAME}.save.tiers.ember") == 1  # from before tiers: the forest of round 0
            page.evaluate(f"(() => {{ const s = {GAME}.save; Object.assign(s.weapons, {{ frost: 0, spear: 0, daggers: 0, flail: 0, reaper: 0 }}); Object.assign(s.tiers, {{ frost: 6, spear: 6, daggers: 6, flail: 6, reaper: 6 }}); s.second = 'frost'; s.mastery.ember = 299; s.runes = {{ fire1: 3 }}; s.shards = 1; s.gold = 1e9; {GAME}.refresh(); }})()")
            # Every new weapon shape can be held.
            for wid in ["spear", "daggers", "flail", "reaper", "ember"]:
                page.evaluate(f"(() => {{ {GAME}.save.equipped = '{wid}'; {GAME}.refresh(); }})()")
                page.wait_for_timeout(150)
            swap = page.locator(".ar-swap")
            expect(swap).to_have_attribute("aria-label", "Switch to Frost staff")
            swap.click()
            assert page.evaluate(f"[{GAME}.save.equipped, {GAME}.save.second]") == ["frost", "ember"]
            expect(page.locator(".ar-weaponpill")).to_contain_text("Frost staff")
            expect(swap).to_have_attribute("aria-label", "Switch to Ember staff")
            # The frost staff slows what it hits.
            me = page.evaluate(f"{GAME}.save.player")
            target = page.evaluate(f"{GAME}.spawn('slime', {me['x'] + 5}, {me['z']}, 75, false)")
            wait_until(page, f"{GAME}.enemies.find((e) => e.id === '{target}').slowLeft > 0", 10000)
            shot(page, "7b-frost")
            # Q switches back; a kill with the ember staff reaches mastery 3: a skill to choose.
            page.keyboard.press("KeyQ")
            assert page.evaluate(f"{GAME}.save.equipped") == "ember"
            page.evaluate(f"(() => {{ const e = {GAME}.enemies.find((x) => x.id === '{target}'); e.hp = 1; }})()")
            wait_until(page, f"{GAME}.save.mastery.ember >= 300", 10000)
            notice = page.locator(".ar-notice")
            expect(notice).to_contain_text("Mastery 3: choose a skill for the Ember staff")
            notice.get_by_role("button", name="Choose").click()
            hero = page.get_by_role("dialog", name="Hero")
            expect(hero.locator(".ar-forge__name")).to_have_text("Ember staff")
            hero.get_by_role("radio", name="Wildfire").click()
            expect(hero.get_by_role("radio", name="Wildfire")).to_have_attribute("aria-checked", "true")
            assert page.evaluate(f"[{GAME}.save.skills.ember, {GAME}.stats.dot.kind]") == ["wildfire", "burn"]
            # Three fire runes make a better one, which goes into the socket.
            hero.get_by_role("button", name="Combine three Fire rune I into one better rune").click()
            hero.get_by_role("button", name="Put Fire rune II into the Ember staff").click()
            assert page.evaluate(f"[{GAME}.save.sockets.ember, Object.keys({GAME}.save.runes).length]") == ["fire2", 0]
            expect(hero.locator(".ar-runes__socket")).to_contain_text("Fire rune II")
            # +10 is the limit at tier 1; a higher tier goes further, with star shards.
            expect(hero.locator(".ar-forge__step")).to_have_text("Fully upgraded: +10")
            hero.get_by_role("button", name="Close").click()
            page.evaluate(f"{GAME}.save.tiers.ember = 6")
            page.get_by_role("button", name="Hero").click()
            hero = page.get_by_role("dialog", name="Hero")
            hero.get_by_role("tab", name="Equipment").click()  # the screen remembers the last tab (Stats, for the perks)
            hero.locator(".ar-slot").first.click()
            expect(hero.locator(".ar-forge__tier")).to_contain_text("Tier 6")
            hero.get_by_role("button", name="Upgrade to +11").click()
            assert page.evaluate(f"[{GAME}.save.weapons.ember, {GAME}.save.shards]") == [11, 0]
            expect(hero.get_by_role("button", name="Upgrade to +12")).to_have_count(0)  # the limit at tier 6 is +11
            expect(hero.locator(".ar-wrow", has_text="Frost staff")).to_contain_text("Tier 6")
            shot(page, "7c-weapons")
            hero.get_by_role("button", name="Close").click()

            # 11d. Behind the last boss, once beaten: a portal into the next New Game+ round.
            dialog = load_file(page, {"game": "arena", "version": 5, "save": {"version": 5, "level": 160, "cycle": 3, "world": "volcano", "player": {"x": 0, "z": 0}, "weapons": {"spark": 0}, "equipped": "spark", "bosses": {"forest": 1, "desert": 1, "frozen": 1, "swamp": 1, "volcano": 1}}})
            dialog.get_by_role("button", name="Close").click()
            ready(page)
            portal = page.evaluate(f"{GAME}.gates.find((g) => g.to === 'ngplus')")
            assert portal and portal["open"], portal
            # It stands on the camera's side of the world: the cliffs in front of it are drawn low.
            put(page, portal["x"] + 3, portal["z"] - 3)
            page.wait_for_timeout(1500)
            shot(page, "7d-ngplus-portal")
            put(page, portal["x"], portal["z"])
            page.keyboard.down("KeyW")  # gates are checked while walking
            page.wait_for_timeout(150)
            page.keyboard.up("KeyW")
            ng = page.get_by_role("dialog", name="New Game+")
            expect(ng).to_contain_text("Start New Game+ 4")
            ng.get_by_role("button", name="Not yet").click()
            page.wait_for_timeout(600)
            expect(page.get_by_role("dialog", name="New Game+")).to_have_count(0)  # no asking again while standing in it

            # 11e. New Game+ 9 is the last round: behind its last boss an arch that stays shut, and the settings say so.
            dialog = load_file(page, {"game": "arena", "version": 5, "save": {"version": 5, "level": 300, "cycle": 9, "world": "volcano", "player": {"x": 0, "z": 0}, "weapons": {"spark": 0}, "equipped": "spark", "bosses": {"forest": 1, "desert": 1, "frozen": 1, "swamp": 1, "volcano": 1}}})
            expect(dialog).to_contain_text("New Game+ 9 was the last round, and you have beaten all of it: you finished the game.")
            expect(dialog.get_by_role("button", name=re.compile("Start New Game"))).to_have_count(0)
            dialog.get_by_role("button", name="Close").click()
            ready(page)
            gates = page.evaluate(f"{GAME}.gates.map((g) => [g.to, g.open])")
            assert ["finale", False] in gates and not any(g[0] == "ngplus" for g in gates), gates
            arch = page.evaluate(f"{GAME}.gates.find((g) => g.to === 'finale')")
            put(page, arch["x"] + 3, arch["z"] - 3)
            page.wait_for_timeout(1500)
            shot(page, "7e-last-round")

            # 12. A version 1 savegame still loads (from before worlds and gear).
            dialog = load_file(page, {"game": "arena", "version": 1, "save": {"version": 1, "level": 6, "gold": 40, "player": {"x": 15, "z": 3}, "weapons": {"spark": 2, "twin": 0}, "equipped": "twin"}})
            expect(dialog.get_by_role("status")).to_contain_text("level 6 in the Whispering Forest")
            assert page.evaluate(f"[{GAME}.save.equipped, {GAME}.save.player.x]") == ["twin", 15]

            # 13. Reset progress (asks twice).
            dialog.get_by_role("button", name="Reset progress").click()
            dialog.get_by_role("button", name="Tap again to reset everything").click()
            expect(dialog.get_by_role("status")).to_contain_text("Progress reset.")
            state = page.evaluate(f"[{GAME}.save.level, {GAME}.save.gold, {GAME}.save.world, Object.keys({GAME}.save.gear).length]")
            assert state == [1, 0, "forest", 0], state
            dialog.get_by_role("button", name="Leave to games").click()
            expect(page.get_by_role("link", name="Arena")).to_contain_text("Level 1 in the Whispering Forest")

            # 14. Wide screen (PC) look.
            page.set_viewport_size({"width": 1280, "height": 800})
            page.get_by_role("link", name="Arena").click()
            ready(page)
            page.get_by_role("dialog", name="Your hero").get_by_role("button", name="Start the adventure").click()  # after the reset
            go_near(page, "slime", 6)
            wait_until(page, f"{GAME}.save.kills >= 1", 60000)
            shot(page, "6-wide")

            context.close()
            browser.close()
        errors = [e for e in errors if "GPU stall" not in e and "WebGL" not in e]
        assert not errors, errors
        print("Arena browser check passed.")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

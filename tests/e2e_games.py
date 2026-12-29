#!/usr/bin/env python3
"""Browser check of the Games app (Daily Word) in demo mode.

Usage:  python3 tests/e2e_games.py [folder-for-screenshots]
Needs:  Node.js, Python with Playwright, and Chrome.

The clock is fixed to a known day, and the answer for that day is read from
the same word list the app uses.
"""
import json
import re
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8803
BASE = f"http://localhost:{PORT}/apps/games/"
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
DAY = "2026-12-10"


def shot(page, name, full=False):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / f"{name}.png"), full_page=full)


def puzzle(day, lang="en"):
    words = "words.js" if lang == "en" else f"words-{lang}.js"
    script = (
        "import('./apps/games/daily-word/logic.js').then(async (m) => {"
        f"const w = await import('./apps/games/daily-word/{words}');"
        f"const p = m.puzzleFor('{day}', '{lang}');"
        "const others = w.ANSWERS.filter((x) => x !== p.answer && [...x].every((c) => !p.answer.includes(c))).slice(0, 6);"
        "const umlaut = w.ANSWERS.find((x) => x !== p.answer && /[äöü]/.test(x) && [...x].every((c) => !p.answer.includes(c)))"
        " ?? w.ANSWERS.find((x) => x !== p.answer && /[äöü]/.test(x));"
        "console.log(JSON.stringify({ ...p, others, umlaut }));})"
    )
    out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def no_scroll(page):
    over = page.evaluate("document.documentElement.scrollHeight - window.innerHeight")
    assert over <= 0, f"the page scrolls by {over}px"


def type_word(page, word):
    expect(page.locator(".dw-board")).to_have_attribute("aria-busy", "false")  # previous reveal done
    for letter in word:
        press(page, letter)
    page.keyboard.press("Enter")


def press(page, key):
    """A key press; Playwright knows only US keys, so others (ö, ß) are sent as the event a German keyboard makes."""
    if re.fullmatch(r"[a-z]", key):
        page.keyboard.press(key)
    else:
        page.evaluate("(k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))", key)


def play_of(page, day, guesses=None, lang="en"):
    """The stored play of a day; waits until it has that many guesses (saving is debounced)."""
    wanted = f"daily-word-{day}" if lang == "en" else f"daily-word-{lang}-{day}"
    for _ in range(40):
        doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
        plays = doc["content"]["collections"]["plays"] if doc else []
        play = next((p for p in plays if p["id"] == wanted), None)
        if play and (guesses is None or len(play["guesses"]) == guesses):
            return play
        page.wait_for_timeout(100)
    raise AssertionError(f"play of {day} with {guesses} guesses not saved: {play}")


def sudoku_game(page, ready=None):
    """The saved Sudoku in progress (saving is debounced)."""
    for _ in range(50):
        doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
        plays = doc["content"]["collections"]["plays"] if doc else []
        game = next((p for p in plays if p["id"] == "sudoku-game"), None)
        if game and (ready is None or ready(game)):
            return game
        page.wait_for_timeout(100)
    raise AssertionError(f"sudoku game not saved: {game}")


def main():
    today = puzzle(DAY)
    tomorrow = puzzle("2026-12-11")
    third = puzzle("2026-12-12")
    german = puzzle("2026-12-12", "de")
    server = subprocess.Popen(["node", str(ROOT / "scripts" / "serve.mjs"), str(PORT)], stdout=subprocess.DEVNULL)
    time.sleep(0.8)
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            demo_config = "export default { googleClientId: '', driveFolder: 'Personal Apps' };"
            context = browser.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, reduced_motion="reduce")
            context.route("**/site.config.js", lambda r: r.fulfill(content_type="text/javascript", body=demo_config))
            page = context.new_page()
            page.clock.set_fixed_time(datetime.fromisoformat(f"{DAY}T10:00:00"))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))

            # 1. Start screen lists the game with today's puzzle.
            page.goto(BASE)
            card = page.get_by_role("link", name="Daily Word")
            expect(card).to_contain_text("#3: EN: not played yet · DE: not played yet")
            shot(page, "1-hub")

            # 2. Open it; the URL changes so the phone's back button works.
            card.click()
            expect(page).to_have_url(BASE + "#daily-word")
            expect(page.get_by_text("Puzzle #3")).to_be_visible()
            tiles = page.locator(".dw-tile")
            expect(tiles).to_have_count(30)

            # 3. Too short, and not a word: refused, nothing saved.
            type_word(page, "abc")
            expect(page.locator(".pa-toast")).to_contain_text("Not enough letters")
            for _ in range(3):
                page.keyboard.press("Backspace")
            type_word(page, "qzxjv")
            expect(page.locator(".pa-toast").last).to_contain_text("Not in the word list")
            expect(page.locator(".dw-tile.is-absent")).to_have_count(0)
            for _ in range(5):
                page.keyboard.press("Backspace")

            # 4. A wrong guess with the on-screen keyboard: all letters absent, keys greyed.
            wrong = today["others"][0]
            for letter in wrong:
                page.get_by_role("button", name=letter.upper(), exact=True).click()
            page.get_by_role("button", name="Enter").click()
            expect(page.locator(".dw-row").nth(0).locator(".dw-tile.is-absent")).to_have_count(5)
            expect(page.get_by_role("button", name=wrong[0].upper(), exact=True)).to_have_class("dw-key is-absent")
            shot(page, "2-playing")

            # 5. Resume after a reload (the guess was saved).
            play_of(page, DAY, 1)
            page.reload()
            expect(page.get_by_text("Puzzle #3")).to_be_visible()
            expect(page.locator(".dw-row").nth(0)).to_contain_text(wrong.upper())
            assert play_of(page, DAY)["guesses"] == [wrong]

            # 6. Solve it: the statistics open in a panel; the keyboard makes room for a short result.
            no_scroll(page)
            type_word(page, today["answer"])
            expect(page.locator(".dw-row").nth(1).locator(".dw-tile.is-correct")).to_have_count(5)
            stats = page.get_by_role("dialog", name="Statistics")
            expect(stats).to_be_visible()
            expect(stats.locator(".dw-result__title")).to_have_text("Brilliant! Solved in 2.")
            expect(stats.locator(".dw-stat").nth(0)).to_contain_text("1")
            expect(stats.locator(".dw-stat").nth(1)).to_contain_text("100%")
            expect(stats.get_by_text("Next word in 14 h 0 min")).to_be_visible()
            shot(page, "3-won-stats")
            stats.get_by_role("button", name="Close").click()
            expect(page.locator("dialog")).to_have_count(0)
            expect(page.locator(".dw-key")).to_have_count(0)
            expect(page.locator(".dw-result__title")).to_have_text("Brilliant! Solved in 2.")
            no_scroll(page)
            shot(page, "3-won")
            # Reopen from the result and from the chart button at the top.
            page.locator(".dw-result").get_by_role("button", name="Statistics").click()
            expect(stats).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.locator("dialog")).to_have_count(0)
            page.locator(".dw-statsbtn").click()
            expect(stats).to_be_visible()
            page.keyboard.press("Escape")
            play = play_of(page, DAY, 2)
            assert play["status"] == "won" and play["guesses"] == [wrong, today["answer"]], play

            # 7. Typing after the end does nothing; back to the start screen.
            type_word(page, wrong)
            page.wait_for_timeout(600)
            assert play_of(page, DAY)["guesses"] == [wrong, today["answer"]]
            page.get_by_role("link", name="All games").click()
            expect(page).to_have_url(BASE)
            expect(page.get_by_role("link", name="Daily Word")).to_contain_text("#3: EN: solved in 2 · DE: not played yet")

            # 8. Next day: a new word. Lose it; the answer is shown and the streak ends.
            page.clock.set_fixed_time(datetime.fromisoformat("2026-12-11T21:30:00"))
            page.goto(BASE + "#daily-word")
            expect(page.get_by_text("Puzzle #4")).to_be_visible()
            for i, word in enumerate(tomorrow["others"][:6]):
                type_word(page, word)
                expect(page.locator(".dw-row").nth(i).locator(".dw-tile.is-absent")).to_have_count(5)
            expect(stats.locator(".dw-result__title")).to_have_text(f"The word was {tomorrow['answer'].upper()}.")
            expect(stats.locator(".dw-stat").nth(0)).to_contain_text("2")
            expect(stats.locator(".dw-stat").nth(1)).to_contain_text("50%")
            expect(stats.locator(".dw-stat").nth(2)).to_contain_text("0")
            shot(page, "4-lost")
            page.mouse.click(10, 10)  # a tap beside the panel closes it
            expect(page.locator("dialog")).to_have_count(0)
            expect(page.locator(".dw-result__title")).to_have_text(f"The word was {tomorrow['answer'].upper()}.")

            # 9. Back from a game opened directly goes to the start screen, not off the app.
            page.get_by_role("link", name="All games").click()
            expect(page).to_have_url(BASE)
            expect(page.get_by_role("link", name="Daily Word")).to_contain_text("#4: EN: not solved")

            # 10. Settings: QWERTY layout and orange/blue tiles.
            page.get_by_role("button", name="Menu").click()
            page.get_by_role("button", name="QWERTY", exact=True).click()
            page.get_by_role("button", name="Menu").click()
            expect(page.get_by_role("button", name="QWERTY", exact=True)).to_have_attribute("aria-pressed", "true")
            page.get_by_role("button", name="Orange and blue").click()
            page.clock.set_fixed_time(datetime.fromisoformat("2026-12-12T08:00:00"))
            page.goto(BASE + "#daily-word")
            expect(page.locator(".dw-keyrow").first).to_contain_text("QWERTY")
            expect(page.locator("body")).to_have_class("dw-contrast")
            shot(page, "5-qwerty")

            # 11. Phone with a short screen: board and keyboard fit without scrolling
            # (measured without the demo-mode notice, which the real app does not show).
            page.evaluate("document.querySelectorAll('.pa-notice').forEach((n) => n.remove())")
            page.set_viewport_size({"width": 360, "height": 640})
            page.wait_for_timeout(200)
            bottom = page.evaluate("document.querySelector('.dw-keys').getBoundingClientRect().bottom")
            assert bottom <= 640, f"keyboard ends at {bottom}px on a 640px screen"
            no_scroll(page)
            shot(page, "6-small")
            # Finished on the small screen: still no scrolling.
            type_word(page, third["answer"])
            expect(page.get_by_role("dialog", name="Statistics")).to_be_visible()
            shot(page, "6-small-stats")
            page.keyboard.press("Escape")
            no_scroll(page)
            shot(page, "6-small-done")

            # 11b. German, on the small screen: its own word of the day, Ü Ö Ä on the keyboard.
            langs = page.get_by_role("group", name="Language")
            langs.get_by_role("button", name="Deutsch").click()
            expect(langs.get_by_role("button", name="Deutsch")).to_have_attribute("aria-pressed", "true")
            expect(page.get_by_text("Puzzle #5")).to_be_visible()
            expect(page.locator(".dw-tile.is-filled")).to_have_count(0)
            for key in ("Ü", "Ö", "Ä"):
                expect(page.get_by_role("button", name=key, exact=True)).to_be_visible()
            width = page.evaluate("Math.min(...[...document.querySelectorAll('.dw-key')].map((k) => k.getBoundingClientRect().width))")
            assert width >= 24, f"keys only {width}px wide"
            no_scroll(page)
            type_word(page, "crane")
            expect(page.locator(".pa-toast").last).to_contain_text("Not in the word list")
            for _ in range(5):
                page.keyboard.press("Backspace")
            for key in ("m", "a", "ß"):  # ß is written SS
                press(page, key)
            expect(page.locator(".dw-row").nth(0)).to_contain_text("MASS")
            for _ in range(4):
                page.keyboard.press("Backspace")
            for letter in german["umlaut"]:
                page.get_by_role("button", name=letter.upper(), exact=True).click()
            page.get_by_role("button", name="Enter").click()
            expect(page.locator(".dw-row").nth(0)).to_contain_text(german["umlaut"].upper())
            shot(page, "6-small-de")
            type_word(page, german["answer"])
            stats_de = page.get_by_role("dialog", name="Statistics (Deutsch)")
            expect(stats_de.locator(".dw-result__title")).to_have_text("Brilliant! Solved in 2.")
            expect(stats_de.locator(".dw-stat").nth(0)).to_contain_text("1")  # German counts on its own
            page.keyboard.press("Escape")
            play = play_of(page, "2026-12-12", 2, "de")
            assert play["lang"] == "de" and play["guesses"] == [german["umlaut"], german["answer"]], play
            # Back to English: today's English game is as it was; the choice is remembered.
            langs.get_by_role("button", name="English").click()
            expect(page.locator(".dw-row").nth(0).locator(".dw-tile.is-filled")).to_have_count(5)
            page.reload()
            expect(page.get_by_role("group", name="Language").get_by_role("button", name="English")).to_have_attribute("aria-pressed", "true")
            page.get_by_role("group", name="Language").get_by_role("button", name="Deutsch").click()
            page.reload()
            expect(page.get_by_role("group", name="Language").get_by_role("button", name="Deutsch")).to_have_attribute("aria-pressed", "true")
            expect(page.locator(".dw-result__title")).to_have_text("Brilliant! Solved in 2.")
            page.get_by_role("link", name="All games").click()
            expect(page.get_by_role("link", name="Daily Word")).to_contain_text("DE: solved in 2")
            page.get_by_role("link", name="Daily Word").click()
            page.get_by_role("group", name="Language").get_by_role("button", name="English").click()
            page.set_viewport_size({"width": 412, "height": 915})

            # 12. Dark mode look.
            page.emulate_media(color_scheme="dark")
            page.evaluate("localStorage.removeItem('pa:demo:games')")
            page.goto(BASE + "#daily-word")
            type_word(page, today["others"][1])
            shot(page, "7-dark")

            context.close()

            # 13. Sudoku: choose a difficulty, play with the number pad, notes, undo, a hint, pause.
            context = browser.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, reduced_motion="reduce")
            context.route("**/site.config.js", lambda r: r.fulfill(content_type="text/javascript", body=demo_config))
            page = context.new_page()
            page.clock.set_fixed_time(datetime.fromisoformat(f"{DAY}T10:00:00"))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(BASE)
            card = page.get_by_role("link", name="Sudoku")
            expect(card).to_contain_text("Not played yet")
            card.click()
            expect(page).to_have_url(BASE + "#sudoku")
            page.evaluate("document.querySelectorAll('.pa-notice').forEach((n) => n.remove())")
            levels = page.locator(".sd-level")
            expect(levels).to_have_count(4)
            no_scroll(page)
            shot(page, "8-sudoku-home")
            levels.filter(has_text="Easy").click()
            game = sudoku_game(page)
            assert 34 <= sum(c != "0" for c in game["puzzle"]) <= 41, game["puzzle"]
            cells = page.locator(".sd-cell")
            expect(cells).to_have_count(81)
            empties = [i for i, c in enumerate(game["puzzle"]) if c == "0"]
            sol = game["solution"]
            pad = page.locator(".sd-pad")
            # A wrong number: marked, counted; Undo takes it back (the mistake stays counted).
            first = empties[0]
            cells.nth(first).click()
            expect(cells.nth(first)).to_have_class(re.compile("is-selected"))
            wrong = str(int(sol[first]) % 9 + 1)
            pad.get_by_role("button", name=re.compile(f"^{wrong},")).click()
            expect(cells.nth(first)).to_have_class(re.compile("is-wrong"))
            expect(page.locator(".sd-mistakes")).to_have_text("1 mistake")
            page.get_by_role("button", name="Undo").click()
            expect(cells.nth(first)).to_have_text("")
            # Notes: small numbers in the square, then cleared when the right number goes in nearby.
            page.get_by_role("button", name="Notes").click()
            expect(page.get_by_role("button", name="Notes on")).to_have_attribute("aria-pressed", "true")
            pad.get_by_role("button", name=re.compile(f"^{sol[first]},")).click()
            expect(cells.nth(first).locator(".sd-note")).to_have_count(9)
            page.get_by_role("button", name="Notes on").click()
            shot(page, "8-sudoku-play")
            # Pause hides the numbers and stops the clock.
            page.locator(".sd-clock").click()
            expect(page.locator(".sd-paused")).to_be_visible()
            page.locator(".sd-paused").click()
            expect(page.locator(".sd-paused")).to_be_hidden()
            # A hint fills the chosen square.
            cells.nth(empties[1]).click()
            page.get_by_role("button", name="Hint").click()
            expect(cells.nth(empties[1])).to_have_text(sol[empties[1]])
            # Saved as you go: a reload comes back to the same puzzle (paused until a tap).
            sudoku_game(page, lambda g: g["values"][empties[1]] == sol[empties[1]])
            page.reload()
            page.evaluate("document.querySelectorAll('.pa-notice').forEach((n) => n.remove())")
            expect(page.locator(".sd-paused")).to_be_visible()
            expect(cells.nth(empties[1])).to_have_text(sol[empties[1]])
            page.locator(".sd-paused").click()
            # The keyboard: arrows move, digits fill.
            cells.nth(empties[2]).click()
            page.keyboard.press(sol[empties[2]])
            expect(cells.nth(empties[2])).to_have_text(sol[empties[2]])
            page.keyboard.press("ArrowRight")
            expect(page.locator(".sd-cell.is-selected")).to_have_count(1)
            # Number help (on by default): counts on the pad, the same number lit up on the board.
            given = next(i for i, c in enumerate(game["puzzle"]) if c != "0")
            cells.nth(given).click()
            expect(page.locator(".sd-cell.is-same").first).to_be_visible()
            expect(pad.locator(".sd-key__left").first).to_be_visible()
            # Switched off in the menu: a plain pad and board; the puzzle carries on.
            page.get_by_role("button", name="Menu").click()
            page.get_by_role("group", name="Number help").get_by_role("button", name="Off").click()
            expect(page.locator(".sd-cell").nth(empties[2])).to_have_text(sol[empties[2]])
            expect(page.locator(".sd-paused")).to_be_hidden()
            expect(pad.locator(".sd-key__left")).to_have_count(0)
            cells.nth(given).click()
            expect(page.locator(".sd-cell.is-same")).to_have_count(0)
            shot(page, "8-sudoku-plain")
            page.get_by_role("button", name="Menu").click()
            page.get_by_role("group", name="Number help").get_by_role("button", name="Number help on").click()
            expect(pad.locator(".sd-key__left").first).to_be_visible()
            page.evaluate("document.querySelectorAll('.pa-notice').forEach((n) => n.remove())")
            # Small phone and a phone on its side: everything fits without scrolling.
            for w, hgt in [(360, 640), (800, 360)]:
                page.set_viewport_size({"width": w, "height": hgt})
                page.wait_for_timeout(200)
                no_scroll(page)
                bottom = page.evaluate("Math.max(...[...document.querySelectorAll('.sd-pad, .sd-tools, .sd-boardwrap')].map((e) => e.getBoundingClientRect().bottom))")
                assert bottom <= hgt, f"the controls end at {bottom}px on a {hgt}px screen"
                shot(page, f"8-sudoku-{w}")
            page.set_viewport_size({"width": 412, "height": 915})
            # Solve the rest: the result, then the statistics.
            for i in empties[3:] + [first]:
                cells.nth(i).click()
                page.keyboard.press(sol[i])
            solved = page.get_by_role("dialog", name="Solved!")
            expect(solved).to_be_visible()
            expect(solved).to_contain_text("Hints")
            shot(page, "8-sudoku-solved")
            solved.get_by_role("button", name="Other difficulty").click()
            expect(levels.filter(has_text="Easy")).to_contain_text("1 solved, best")
            page.get_by_role("button", name="Statistics").click()
            stats = page.get_by_role("dialog", name="Statistics")
            expect(stats.locator(".sd-tile").first).to_contain_text("1")
            expect(stats).to_contain_text("Days in a row")
            stats.get_by_role("button", name="Hard").click()
            expect(stats.locator(".sd-tile").first).to_contain_text("0")
            shot(page, "8-sudoku-stats")
            page.keyboard.press("Escape")
            page.get_by_role("link", name="‹ All games").click()
            expect(page.get_by_role("link", name="Sudoku")).to_contain_text("1 solved")
            context.close()

            # 14. Light mode per game: on a device in dark mode, only the games switched on are light.
            context = browser.new_context(viewport={"width": 412, "height": 915}, color_scheme="dark")
            context.route("**/site.config.js", lambda r: r.fulfill(content_type="text/javascript", body=demo_config))
            page = context.new_page()
            page.clock.set_fixed_time(datetime.fromisoformat(f"{DAY}T10:00:00"))
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(BASE)
            bg = lambda: page.evaluate("getComputedStyle(document.body).backgroundColor")
            dark = bg()
            page.get_by_role("button", name="Menu").click()
            switch = page.get_by_role("switch", name="Sudoku")
            expect(switch).to_have_attribute("aria-checked", "false")
            switch.click()
            expect(switch).to_have_attribute("aria-checked", "true")
            page.keyboard.press("Escape")
            assert bg() == dark, "the start screen follows the device"
            page.get_by_role("link", name="Sudoku").click()
            expect(page.locator("html")).to_have_attribute("data-theme", "light")
            assert bg() == "rgb(242, 240, 250)", bg()
            page.get_by_role("link", name="‹ All games").click()
            page.get_by_role("link", name="Daily Word").click()
            expect(page.locator(".dw-board")).to_be_visible()
            assert bg() == dark, "Daily Word was left dark"
            context.close()
            browser.close()
        assert not errors, errors
        print("Games e2e: all checks passed")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

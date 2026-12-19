#!/usr/bin/env python3
"""Browser check of Word Bloom (in the Games app) in demo mode.

Usage:  python3 tests/e2e_bloom.py [folder-for-screenshots]
Needs:  Node.js, Python with Playwright, and Chrome.

The clock is fixed to a known day; the letters and words of each puzzle are
read from the same files the game uses.
"""
import json
import subprocess
import urllib.parse
import sys
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8807
BASE = f"http://localhost:{PORT}/apps/games/"
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
DAY = "2026-12-10"  # puzzle #10
EARLIER = "2026-12-03"  # puzzle #3


def shot(page, name):
    if SHOTS:
        SHOTS.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(SHOTS / f"{name}.png"))


def puzzle(day, lang):
    script = (
        "import('./apps/games/bloom/logic.js').then(async (m) => {"
        f"const w = await import('./apps/games/bloom/words-{lang}.js');"
        f"const p = m.puzzleFor('{day}', '{lang}');"
        "const answers = m.answersFor(p, w.WORDS);"
        "console.log(JSON.stringify({ number: p.number, centre: p.centre, outer: p.outer, answers, blooms: answers.filter((x) => m.isBloom(x, p)),"
        " points: Object.fromEntries(answers.map((x) => [x, m.points(x, p)])) }));})"
    )
    out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def no_scroll(page):
    over = page.evaluate("document.documentElement.scrollHeight - window.innerHeight")
    assert over <= 0, f"the page scrolls by {over}px"


def play_of(page, lang, day, ready=lambda p: True):
    """The stored play (saving is debounced)."""
    play = None
    for _ in range(50):
        doc = json.loads(page.evaluate("localStorage.getItem('pa:demo:games')") or "null")
        plays = doc["content"]["collections"]["plays"] if doc else []
        play = next((p for p in plays if p["id"] == f"bloom-{lang}-{day}"), None)
        if play and ready(play):
            return play
        page.wait_for_timeout(100)
    raise AssertionError(f"bloom play {lang} {day} not saved: {play}")


WIKI = {"offline": False}


def wiktionary(route):
    """A stand-in for de.wiktionary.org: every word has one made-up meaning."""
    if WIKI["offline"]:
        return route.abort()
    titles = urllib.parse.parse_qs(urllib.parse.urlparse(route.request.url).query)["titles"][0].split("|")
    text = f"== {titles[0]} ({{{{Sprache|Deutsch}}}}) ==\n=== {{{{Wortart|Substantiv|Deutsch}}}} ===\n{{{{Bedeutungen}}}}\n:[1] {{{{K|Test}}}} ein [[Wort]] zum Testen\n:[2] noch eine Bedeutung\n"
    pages = [{"title": titles[0], "revisions": [{"slots": {"main": {"content": text}}}]}] + [{"title": t, "missing": True} for t in titles[1:]]
    route.fulfill(content_type="application/json", body=json.dumps({"query": {"pages": pages}}), headers={"Access-Control-Allow-Origin": "*"})


def enter(page, word):
    page.keyboard.type(word.lower())
    page.keyboard.press("Enter")


def main():
    de = puzzle(DAY, "de")
    en = puzzle(DAY, "en")
    old = puzzle(EARLIER, "de")
    server = subprocess.Popen(["node", str(ROOT / "scripts" / "serve.mjs"), str(PORT)], stdout=subprocess.DEVNULL)
    time.sleep(0.8)
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            demo_config = "export default { googleClientId: '', driveFolder: 'Personal Apps' };"
            context = browser.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, reduced_motion="reduce")
            context.route("**/site.config.js", lambda r: r.fulfill(content_type="text/javascript", body=demo_config))
            context.route("https://de.wiktionary.org/**", wiktionary)
            context.add_init_script("navigator.vibrate = (p) => ((window.__buzz ??= []).push(p), true);")
            page = context.new_page()
            page.clock.set_fixed_time(datetime.fromisoformat(f"{DAY}T10:00:00"))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "ERR_FAILED" not in m.text else None)
            page.on("pageerror", lambda e: errors.append(str(e)))

            # 1. The card, then the game: German first, today's letters, nothing scrolls.
            page.goto(BASE)
            card = page.get_by_role("link", name="Word Bloom")
            expect(card).to_contain_text("#10: DE: not started · EN: not started")
            card.click()
            expect(page.locator(".wb-day")).to_contain_text("Today")
            expect(page.locator(".wb-day")).to_contain_text("#10")
            expect(page.get_by_role("button", name="Deutsch")).to_have_attribute("aria-pressed", "true")
            expect(page.locator(".wb-centre")).to_have_text(de["centre"])
            assert sorted(page.locator(".wb-petal__letter").all_inner_texts()) == sorted(de["outer"])
            expect(page.locator(".wb-found__count")).to_have_text(f"0 of {len(de['answers'])}")
            no_scroll(page)
            shot(page, "1-start")

            # 2. Mistakes: too short, without the middle letter, not a word; letters not in the bloom are ignored.
            enter(page, de["centre"] * 2)
            expect(page.locator(".pa-toast").last).to_have_text("Too short: at least 4 letters")
            page.keyboard.press("Backspace")
            page.keyboard.press("Backspace")
            no_centre = (de["outer"][0] * 4)
            enter(page, no_centre)
            expect(page.locator(".pa-toast").last).to_have_text(f"Every word needs {de['centre']}")
            nonsense = de["centre"] + de["outer"][0] + de["centre"] + de["outer"][1] + de["outer"][2] + de["centre"] * 3
            assert nonsense not in de["answers"]
            enter(page, nonsense)
            expect(page.locator(".pa-toast").last).to_have_text("Not in the word list")
            outside = next(c for c in "QXJYZVW" if c != de["centre"] and c not in de["outer"])
            page.keyboard.type(outside.lower())
            expect(page.locator(".wb-word")).not_to_contain_text(outside)

            # 3. A word typed on the keyboard, one tapped on the bloom, and a bloom (all six letters).
            first = next(w for w in de["answers"] if w not in de["blooms"])
            enter(page, first)
            expect(page.locator(".wb-found__count")).to_have_text(f"1 of {len(de['answers'])}")
            second = next(w for w in de["answers"] if w not in de["blooms"] and w != first)
            assert page.evaluate("window.__buzz.length") == 4  # the mistakes above: a double buzz each
            page.evaluate("window.__buzz = []")
            for c in second:
                (page.locator(".wb-centre") if c == de["centre"] else page.locator(".wb-petal", has_text=c)).click()
            assert page.evaluate("window.__buzz.length") == len(second), "a tap buzzes like a keyboard"
            expect(page.locator(f".wb-petal[data-letter='{second[-1]}'].is-pressed, .wb-centre[data-letter='{second[-1]}'].is-pressed")).to_have_count(1)
            expect(page.locator(".wb-word .is-new")).to_have_count(1)
            page.get_by_role("button", name="Enter").click()
            bloom = de["blooms"][0]
            enter(page, bloom)
            party = page.locator(".wb-party__banner")  # a party instead of a small message
            expect(party).to_contain_text("Bloom!")
            expect(party).to_contain_text(bloom.capitalize())
            expect(party).to_contain_text(f"+{de['points'][bloom]} points")
            expect(page.locator(".wb-party")).to_have_count(0, timeout=5000)  # and gone again
            enter(page, first)
            expect(page.locator(".pa-toast").last).to_have_text("Already found")
            score = de["points"][first] + de["points"][second] + de["points"][bloom]
            expect(page.locator(".wb-rank__dot.is-now")).to_have_text(str(score))
            saved = play_of(page, "de", DAY, lambda p: len(p["found"]) == 3)
            assert saved["score"] == score and saved["count"] == len(de["answers"]) and not saved["revealed"], saved
            shot(page, "2-words")

            # 3b. What a found word means (from Wiktionary), and back to the list; offline: try again.
            page.locator(".wb-found").click()
            words = page.get_by_role("dialog", name="Your words")
            words.get_by_role("button", name=first.capitalize()).click()
            meaning = page.get_by_role("dialog", name=first.capitalize())
            expect(meaning.locator(".wb-entry__senses li")).to_have_text(["Test: ein Wort zum Testen", "noch eine Bedeutung"])
            expect(meaning.locator(".wb-entry__kind")).to_have_text("Substantiv")
            expect(meaning.get_by_role("link", name=f"{first.capitalize()} on Wiktionary")).to_have_attribute("href", f"https://de.wiktionary.org/wiki/{first.capitalize()}")
            shot(page, "2b-meaning")
            expect(meaning.locator(".pa-sheet__title")).to_have_text(first.capitalize())  # as Wiktionary writes it
            meaning.get_by_role("button", name="‹ All the words").click()
            WIKI["offline"] = True
            page.get_by_role("dialog", name="Your words").get_by_role("button", name=second.capitalize()).click()
            meaning = page.get_by_role("dialog", name=second.capitalize())
            expect(meaning).to_contain_text("Wiktionary could not be reached")
            WIKI["offline"] = False
            meaning.get_by_role("button", name="Try again").click()
            expect(meaning.locator(".wb-entry__senses li")).to_have_count(2)
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).to_have_count(0)

            # 4. Shuffle: the same letters in another order.
            before = page.locator(".wb-petal__letter").all_inner_texts()
            page.get_by_role("button", name="Shuffle the letters").click()
            after = page.locator(".wb-petal__letter").all_inner_texts()
            assert sorted(before) == sorted(after) and before != after, (before, after)

            # 5. Word counts: by first letter and length, what is left to find.
            page.get_by_role("button", name="Word counts").click()
            counts = page.get_by_role("dialog", name="Word counts")
            expect(counts).to_contain_text(f"{len(de['answers']) - 3} of {len(de['answers'])} words left to find")
            sum_row = counts.locator(".wb-counts__sum td").last
            expect(sum_row).to_have_text(str(len(de["answers"]) - 3))
            rows = counts.locator("tbody th[scope='row']").all_inner_texts()
            assert rows[:-1] == sorted({w[0] for w in de["answers"]}, key=lambda c: c.replace("Ä", "AZ").replace("Ö", "OZ").replace("Ü", "UZ")), rows
            shot(page, "3-counts")
            page.keyboard.press("Escape")

            # 6. English: other letters, its own progress; the choice is kept.
            page.get_by_role("button", name="English").click()
            expect(page.locator(".wb-centre")).to_have_text(en["centre"])
            expect(page.locator(".wb-found__count")).to_have_text(f"0 of {len(en['answers'])}")
            enter(page, en["answers"][0])
            expect(page.locator(".wb-found__count")).to_have_text(f"1 of {len(en['answers'])}")
            play_of(page, "en", DAY)
            page.reload()
            expect(page.locator(".wb-centre")).to_have_text(en["centre"])
            page.get_by_role("button", name="Deutsch").click()
            expect(page.locator(".wb-found__count")).to_have_text(f"3 of {len(de['answers'])}")

            # 7. Earlier puzzles: open one, play on, then look at its solution (which ends it).
            page.get_by_role("button", name="Earlier puzzles").click()
            archive = page.get_by_role("dialog", name="Earlier puzzles (Deutsch)")
            expect(archive.locator(".wb-dayrow")).to_have_count(10)
            expect(archive.locator(".wb-dayrow").first).to_contain_text("3 of")
            archive.locator(".wb-dayrow", has_text="#3").click()
            expect(page.locator(".wb-day")).to_contain_text("#3")
            expect(page.locator(".wb-centre")).to_have_text(old["centre"])
            enter(page, old["answers"][0])
            expect(page.locator(".wb-found__count")).to_have_text(f"1 of {len(old['answers'])}")
            page.get_by_role("button", name="Show the solution").click()
            page.get_by_role("dialog", name="Show the solution?").get_by_role("button", name="Show the solution").click()
            words = page.get_by_role("dialog", name="All the words")
            expect(words.locator(".wb-list li")).to_have_count(len(old["answers"]))
            expect(words.locator(".wb-list li.is-missed")).to_have_count(len(old["answers"]) - 1)
            shot(page, "4-solution")
            page.keyboard.press("Escape")
            expect(page.locator(".wb-centre")).to_be_disabled()
            expect(page.get_by_role("button", name="Enter")).to_have_count(0)
            assert play_of(page, "de", EARLIER, lambda p: p["revealed"])["found"] == [old["answers"][0]]
            page.get_by_role("button", name="Earlier puzzles").click()
            expect(page.get_by_role("dialog", name="Earlier puzzles (Deutsch)").locator(".wb-dayrow", has_text="#3")).to_contain_text("Solution shown")
            page.keyboard.press("Escape")
            page.get_by_role("button", name="Back to today").click()
            expect(page.locator(".wb-found__count")).to_have_text(f"3 of {len(de['answers'])}")

            # 8. Back on the start screen: today's progress in both languages.
            page.get_by_role("link", name="‹ All games").click()
            expect(page.get_by_role("link", name="Word Bloom")).to_contain_text("DE: ")
            expect(page.get_by_role("link", name="Word Bloom")).to_contain_text("3 words")
            expect(page.get_by_role("link", name="Word Bloom")).to_contain_text("EN: ")
            context.close()

            # 9. A computer screen, in dark mode: still no scrolling.
            context = browser.new_context(viewport={"width": 1280, "height": 720}, color_scheme="dark")
            context.route("**/site.config.js", lambda r: r.fulfill(content_type="text/javascript", body=demo_config))
            page = context.new_page()
            page.clock.set_fixed_time(datetime.fromisoformat(f"{DAY}T10:00:00"))
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(BASE + "#bloom")
            expect(page.locator(".wb-centre")).to_have_text(de["centre"])
            no_scroll(page)
            # With motion: confetti and a wave through the honeycomb.
            enter(page, de["blooms"][0])
            expect(page.locator(".wb-party__confetti")).to_have_count(1)
            expect(page.locator(".wb-bloom.is-party")).to_have_count(1)
            page.wait_for_timeout(500)
            shot(page, "5-party")
            expect(page.locator(".wb-party")).to_have_count(0, timeout=5000)
            shot(page, "5-computer")
            context.close()
            browser.close()
        assert not errors, errors
        print("Word Bloom e2e: all checks passed")
    finally:
        server.terminate()


if __name__ == "__main__":
    main()

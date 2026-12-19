#!/usr/bin/env python3
"""Build the word lists and the daily puzzles for Word Bloom.

Usage:
  python3 scripts/word-bloom-lists.py TH_DE IGERMAN_DIC EN_DIC TH_EN FREQ_DE FREQ_EN

  TH_DE        th_de_DE_v2.dat, the German OpenThesaurus file from the
               LibreOffice dictionaries (github.com/LibreOffice/dictionaries, de/)
  IGERMAN_DIC  index.dic of the German hunspell dictionary igerman98
               (github.com/wooorm/dictionaries, dictionaries/de/; the .aff
               next to it is read too)
  EN_DIC       en_US.dic of the hunspell-en-us package (/usr/share/hunspell)
  TH_EN        th_en_US_v2.dat, the English thesaurus (from WordNet) of the
               LibreOffice dictionaries (en/)
  FREQ_DE/_EN  de_50k.txt and en_50k.txt of FrequencyWords
               (github.com/hermitdave/FrequencyWords, content/2018/): used to
               pick puzzles whose words are mostly well known, and (English) to
               keep everyday words the thesaurus lacks

Writes apps/games/bloom/words-de.js, words-en.js and puzzles.js.

Words: dictionary entries only (no plurals or other inflected forms), at
least four letters, without names, abbreviations or offensive words, and
only those that can ever be played (no more than seven different letters).
German: the single words of OpenThesaurus (its entries are base forms),
less plurals it lists on their own (checked against the hunspell rules),
with ß written as SS and Ä, Ö, Ü as letters of their own. English: the
lowercase entries of the hunspell dictionary (base forms), if the WordNet
thesaurus has them or they are among the 50,000 most used words (which
leaves out abbreviations like ATTN or ENCL).

Puzzles: one per day and language from FIRST_DAY on, for YEARS years:
seven letters (one in the middle, six around it) that a well-known word uses
all of, with a fair number of well-known words (every word in the list
counts, rare ones too), and no letter set used twice within a year.
"""
import random, re, sys
from datetime import date, timedelta
from pathlib import Path

FIRST_DAY = date(2026, 12, 1)  # puzzle #1: some earlier days to play from the start
YEARS = 5
OUT = Path(__file__).resolve().parent.parent / 'apps' / 'games' / 'bloom'

# Words that never count, whatever the dictionary says.
BLOCK = {
    'en': '''anal anus arse arsehole asshole bastard bitch bitchy boner boob boobs bollocks bugger chink cock
             cocksucker coon crap cunt damn dick dickhead dildo dyke fagot faggot fuck fucker gook honky jizz
             kike nigga nigger paki piss pissed porn porno prick pube pubes pussy rape raper rapist retard
             schmuck scrotum shag shit shite shitty skank slut slutty smut spic spunk tits titty tranny turd
             twat wank wanker whore wetback'''.split(),
    'de': '''arsch arschloch fick ficken ficker fotze hure hurensohn kanake kacke mongo missgeburt neger
             nutte pisse pissen scheisse scheissen schlampe schwuchtel spast titte titten wichsen wichser
             vergewaltigen vergewaltigung'''.split(),
}
OFFENSIVE = re.compile(r'vulgär|derb|abwertend|beleidigend|Schimpfwort|diskriminierend|menschenverachtend')
COMMON = 30000  # the most frequent words count as well known
LETTERS = 7  # one in the middle, six around it
RANGE = {'en': (15, 50), 'de': (12, 45)}  # well-known words per puzzle
MAX_WORDS = 110  # all words per puzzle


def german(th_path, dic_path):
    clean, flagged, nouns = set(), set(), set()
    for line in open(th_path, encoding='utf-8'):
        if not line.startswith('-|'):
            continue
        for term in line.rstrip('\n').split('|')[1:]:
            notes = ' '.join(re.findall(r'\(([^)]*)\)', term))
            t = re.sub(r'\([^)]*\)', '', term).strip()
            if ' ' in t or not re.fullmatch(r'[A-Za-zÄÖÜäöüß]+', t):
                continue
            if t.isupper() and len(t) > 1:
                continue  # abbreviations
            w = t.replace('ß', 'ss').upper()
            if len(w) < 4:
                continue
            (flagged if OFFENSIVE.search(notes) else clean).add(w)
            if t[0].isupper():
                nouns.add(w)
    words = set(clean)  # a word only ever used offensively is left out

    # Plurals listed on their own (Argumente, Meldungen): forms the hunspell
    # rules make from a noun that is in the list too. Not -e: Decke, Sekte,
    # Tiefe are words of their own.
    aff = open(dic_path.replace('.dic', '.aff'), encoding='utf-8').read().splitlines()
    rules, i = {}, 0
    while i < len(aff):
        p = aff[i].split()
        if len(p) == 4 and p[0] == 'SFX' and p[3].isdigit():
            n = int(p[3])
            lst = []
            for j in range(n):
                q = aff[i + 1 + j].split()
                lst.append(('' if q[2] == '0' else q[2], '' if q[3] == '0' else q[3].split('/')[0], re.compile((q[4] if len(q) > 4 else '.') + '$')))
            rules[p[1]] = lst
            i += n + 1
        else:
            i += 1
    stems, forms = set(), set()
    for line in open(dic_path, encoding='utf-8').read().splitlines()[1:]:
        word, _, flags = line.strip().partition('/')
        if not word:
            continue
        stems.add(word.replace('ß', 'ss').upper())
        if not word[0].isupper():
            continue  # only nouns
        for f in flags:
            if f == 'F':
                continue  # female forms (Lehrerin) are entries of their own
            for strip, add, rx in rules.get(f, []):
                if rx.search(word) and (not strip or word.endswith(strip)):
                    forms.add(((word[: len(word) - len(strip)] if strip else word) + add).replace('ß', 'ss').upper())
    suffixes = ('NEN', 'ERN', 'EN', 'ER', 'N', 'S')
    plurals = {w for w in words if w in forms and w not in stems and w in nouns and any(w.endswith(x) and w[: -len(x)] in words for x in suffixes)}
    return words - plurals


def suffix_rules(aff_path):
    """flag -> [(strip, add, condition)] for the SFX rules of a hunspell .aff file."""
    aff = open(aff_path, encoding='utf-8').read().splitlines()
    rules, i = {}, 0
    while i < len(aff):
        p = aff[i].split()
        if len(p) == 4 and p[0] == 'SFX' and p[3].isdigit():
            n = int(p[3])
            lst = []
            for j in range(n):
                q = aff[i + 1 + j].split()
                lst.append(('' if q[2] == '0' else q[2], '' if q[3] == '0' else q[3].split('/')[0], re.compile((q[4] if len(q) > 4 else '.') + '$')))
            rules[p[1]] = lst
            i += n + 1
        else:
            i += 1
    return rules


def english(dic_path, th_path, freq_path):
    thesaurus = set()
    for line in open(th_path, encoding='utf-8'):
        head = line.split('|')[0]
        if not line.startswith('(') and re.fullmatch(r'[a-z]+', head):
            thesaurus.add(head.upper())
    known = thesaurus | {line.split()[0].upper() for line in open(freq_path, encoding='utf-8') if line.strip()}
    rules = suffix_rules(dic_path.replace('.dic', '.aff'))
    words, forms = set(), set()
    for line in open(dic_path, encoding='utf-8').read().splitlines()[1:]:
        w, _, flags = line.partition('/')
        if re.fullmatch(r'[a-z]+', w) and len(w) >= 4 and w.upper() in known:  # lowercase: no names
            words.add(w.upper())
        for f in flags:
            for strip, add, rx in rules.get(f, []):
                if rx.search(w) and (not strip or w.endswith(strip)):
                    forms.add(((w[: len(w) - len(strip)] if strip else w) + add).upper())
    # Some forms are entries of their own in the dictionary (amended, named):
    # not dictionary entries unless the thesaurus has them as a headword.
    return {w for w in words if w not in forms or w in thesaurus}


def playable(words, lang):
    block = {w.upper() for ws in BLOCK.values() for w in ws}  # both lists: German has English swear words too
    return sorted(w for w in words if len(set(w)) <= LETTERS and w not in block)


def frequent(path):
    out = set()
    for i, line in enumerate(open(path, encoding='utf-8')):
        if i >= COMMON:
            break
        out.add(line.split()[0].replace('ß', 'ss').upper())
    return out


def puzzles(words, lang, days, common):
    low, high = RANGE[lang]
    sets = sorted({''.join(sorted(set(w))) for w in words if len(set(w)) == LETTERS and w in common})
    by_letters = {}
    for w in words:
        by_letters.setdefault(frozenset(w), []).append(w)
    subsets = {}

    def answers(letters, centre):
        key = (letters, centre)
        if key not in subsets:
            s = set(letters)
            subsets[key] = [w for k, ws in by_letters.items() if centre in k and k <= s for w in ws]
        return subsets[key]

    rng = random.Random(f'word-bloom-{lang}')
    out, recent = [], []
    for _ in range(days):
        while True:
            letters = rng.choice(sets)
            if letters in recent:
                continue
            centre = rng.choice(letters)
            found = answers(letters, centre)
            if low <= sum(w in common for w in found) <= high and len(found) <= MAX_WORDS:
                break
        recent = (recent + [letters])[-365:]
        outer = [c for c in letters if c != centre]
        rng.shuffle(outer)
        out.append(centre + ''.join(outer))
    return out


def main():
    th, igerman, en, th_en, freq_de, freq_en = sys.argv[1:7]
    common = {'de': frequent(freq_de), 'en': frequent(freq_en)}
    days = (date(FIRST_DAY.year + YEARS, FIRST_DAY.month, FIRST_DAY.day) - FIRST_DAY).days
    lists = {'de': playable(german(th, igerman), 'de'), 'en': playable(english(en, th_en, freq_en), 'en')}
    OUT.mkdir(parents=True, exist_ok=True)
    source = {
        'de': 'OpenThesaurus (LGPL 2.1+) checked against igerman98 (GPL 2 or 3)',
        'en': 'the SCOWL-based en_US hunspell dictionary, checked against WordNet',
    }
    for lang, words in lists.items():
        (OUT / f'words-{lang}.js').write_text(
            f'// Word Bloom: every word that can count in a {"German" if lang == "de" else "English"} puzzle\n'
            f'// ({len(words)} words, from {source[lang]}; see LICENSE-words.txt).\n'
            f'// Made by scripts/word-bloom-lists.py.\n'
            f"export const WORDS = '{' '.join(words)}';\n",
            encoding='utf-8',
        )
        print(lang, len(words), 'words')
    plan = {lang: puzzles(words, lang, days, common[lang]) for lang, words in lists.items()}
    (OUT / 'puzzles.js').write_text(
        '// Word Bloom: the letters of each day\'s puzzle, one per language, from\n'
        f'// FIRST_DAY on: the letter in the middle first, then the six around it.\n'
        '// Made by scripts/word-bloom-lists.py.\n'
        f"export const FIRST_DAY = '{FIRST_DAY.isoformat()}';\n"
        + ''.join(f"export const {lang.upper()} = '{' '.join(p)}';\n" for lang, p in plan.items()),
        encoding='utf-8',
    )
    print(days, 'days of puzzles')


if __name__ == '__main__':
    main()

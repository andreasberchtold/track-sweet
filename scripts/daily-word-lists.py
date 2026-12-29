#!/usr/bin/env python3
"""Build the word lists for Daily Word.

English:  python3 scripts/daily-word-lists.py
  Needs the hunspell-en-us package (/usr/share/hunspell/en_US.aff and .dic).
  Writes valid5.txt in the current folder (lowercase five-letter words, with
  plurals and other forms the dictionary's rules produce). Paste the words
  into apps/games/daily-word/words.js. The daily answers there are a
  hand-picked list of common words, kept as they are.

German:   python3 scripts/daily-word-lists.py de IGERMAN_DIC FREQ_DE
  IGERMAN_DIC  index.dic of the German hunspell dictionary igerman98
               (github.com/wooorm/dictionaries, dictionaries/de/; the .aff
               next to it is read too)
  FREQ_DE      de_50k.txt of FrequencyWords (github.com/hermitdave/FrequencyWords,
               content/2018/de/), to put the best-known words first
  Writes apps/games/daily-word/words-de.js. Guesses: every five-letter form
  the dictionary makes (nouns lowercased, ss for ß, Ä, Ö and Ü as letters of
  their own, as in Word Bloom). Answers: the five-letter words of Word
  Bloom's German list (dictionary entries, no plurals or offensive words) that
  are entries of the hunspell dictionary too (which leaves out more forms)
  and among the 50,000 most used words, less the ones in SKIP (inflected
  forms, names, English words, the obscure ones), plus EXTRA; shuffled
  in a fixed order. Changing the lists changes the order of later days, so
  only append to EXTRA once the game is out.
"""
import random, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def affix_rules(aff_path):
    """flag -> (kind, cross, [(strip, add, condition)]) from a hunspell .aff file."""
    aff = open(aff_path, encoding='utf-8').read().splitlines()
    rules, i = {}, 0
    while i < len(aff):
        parts = aff[i].split()
        if len(parts) == 4 and parts[0] in ('SFX', 'PFX') and parts[3].isdigit():
            kind, flag, cross, n = parts[0], parts[1], parts[2] == 'Y', int(parts[3])
            lst = []
            for j in range(n):
                p = aff[i + 1 + j].split()
                strip = '' if p[2] == '0' else p[2]
                add = '' if p[3] == '0' else p[3].split('/')[0]
                cond = p[4] if len(p) > 4 else '.'
                lst.append((strip, add, re.compile((cond + '$') if kind == 'SFX' else ('^' + cond))))
            rules[flag] = (kind, cross, lst)
            i += n + 1
        else:
            i += 1
    return rules


def all_forms(dic_path, rules):
    """Every word of a hunspell .dic with the forms its flags make: (entry, forms)."""
    for line in open(dic_path, encoding='utf-8').read().splitlines()[1:]:
        word, _, flags = line.strip().partition('/')
        if not word:
            continue
        forms, sfx = {word}, set()
        for f in flags:
            r = rules.get(f)
            if not r or r[0] != 'SFX':
                continue
            for strip, add, rx in r[2]:
                if rx.search(word) and (not strip or word.endswith(strip)):
                    sfx.add((word[: len(word) - len(strip)] if strip else word) + add)
        forms |= sfx
        for f in flags:
            r = rules.get(f)
            if not r or r[0] != 'PFX':
                continue
            for strip, add, rx in r[2]:
                for base in [word] + (list(sfx) if r[1] else []):
                    if rx.search(base):
                        forms.add(add + base[len(strip):])
        yield word, forms


def english():
    rules = affix_rules('/usr/share/hunspell/en_US.aff')
    out = set()
    for _, forms in all_forms('/usr/share/hunspell/en_US.dic', rules):
        for w in forms:
            if len(w) == 5 and re.fullmatch('[a-z]{5}', w):
                out.add(w)
    print(len(out))
    open('valid5.txt', 'w').write('\n'.join(sorted(out)) + '\n')


# Not daily answers (they can still be guessed): inflected forms, names and
# places, English words, words with an unkind or sexual meaning, and words
# hardly anyone knows.
SKIP = set('''
einen würde wurde waren getan läuft schau tagen steig zähne teile brach hosen mäuse hexen gäste väter
wölfe flöhe güter häfen löwen werte noten unsre solch warte huren älter öfter geübt quere antun nahen
orten mühen tönen düsen übers rings sacht
wovon wofür womit woran wobei davon dafür davor dabei daher dahin indem desto zumal somit indes zudem
circa zirka allzu
paris roger louis china japan oscar diana queen polen sofia satan cäsar fritz venus erika horst asien
athen kairo chile tibet kongo rhein donau kenia jemen pluto kabul sudan delhi burma mekka udssr kreta
adria nepal malta minsk linux hanoi tunis verdi seoul alpen hades bambi islam koran bibel dolly molly
teddy stasi gulag römer russe türke brite ungar tokio
first power royal sound image flyer cover order after smart patch photo dummy dress stack gully blues
dandy rowdy jumbo gusto telex suite sauce yacht disco mikro kripo kodex
penis lesbe hoden busen luder vulva dirne mieze zicke opium
wacht marge greif dekan getue faxen kombi fusel viola lakai senil modul fidel seher lauer fugen lunte
anbot vikar lumen radon legat finte kader nager trott stunk ebnen abtun laben geiss spreu anbei untat
salve skalp genom nomen chlor chrom enzym kubus fixer final tutor wagon flugs schah famos lasch stuss
gicht korps lepra sippe bahre spann prüde kokon mixen abruf quell trunk pacht fuhre stuck ekeln wüten
fixen klamm heuer apart prosa gilde lotse kniff vlies leger kraus laube waten rinne salut harem teint
zutun äther weihe geber furie pulle getto fötus rubel hexer freak level biker
'''.split())
EXTRA = '''
katze decke liste halle herde träne ochse buche hecke echse würze kerbe harke plage backe wiege kürze
marke tiefe ferne feige hacke spüle knete prise klaue weile gerne lange wegen danke etwas alles vorne
kühle hetze träge trübe milde frühe reife kebab donut snack timer chili retro sonar aorta rasur sakko
popel penne basta wicht rüpel totem muhen bürge hocke pampa plane locke
'''.split()


def german(dic_path, freq_path):
    rules = affix_rules(dic_path.replace('.dic', '.aff'))
    clean = lambda w: w.replace('ß', 'ss').lower()
    valid, stems = set(), set()
    for entry, forms in all_forms(dic_path, rules):
        if entry.isupper() and len(entry) > 1:
            continue  # abbreviations
        stems.add(clean(entry))
        valid |= {clean(w) for w in forms if re.fullmatch('[a-zäöü]{5}', clean(w))}
    rank = {}
    for i, line in enumerate(open(freq_path, encoding='utf-8')):
        rank.setdefault(clean(line.split()[0]), i)
    bloom = (ROOT / 'apps/games/bloom/words-de.js').read_text(encoding='utf-8')
    entries = re.search(r"WORDS = '([^']*)'", bloom).group(1).lower().split()
    answers = sorted({w for w in entries if len(w) == 5 and w in rank and w in stems and w not in SKIP} | set(EXTRA), key=lambda w: (rank.get(w, 10**6), w))
    valid |= set(answers)
    random.Random(5).shuffle(answers)
    print(len(answers), 'answers,', len(valid), 'guesses')
    out = ROOT / 'apps/games/daily-word/words-de.js'
    out.write_text(
        '// German word lists for Daily Word, made by scripts/daily-word-lists.py.\n'
        '//\n'
        '// VALID: every five-letter form of the igerman98 hunspell dictionary\n'
        '// (GPL, see LICENSE-words.txt), lowercase, ss for ß, Ä Ö Ü as letters of\n'
        '// their own. ANSWERS: well-known dictionary entries, in a fixed shuffled order.\n\n'
        f"export const ANSWERS = '{' '.join(answers)}'.split(' ');\n\n"
        f"export const VALID = new Set('{' '.join(sorted(valid))}'.split(' '));\n",
        encoding='utf-8',
    )


if __name__ == '__main__':
    if sys.argv[1:2] == ['de']:
        german(sys.argv[2], sys.argv[3])
    else:
        english()

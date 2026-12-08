#!/usr/bin/env python3
"""Build the valid-word list for Daily Word from the en_US hunspell dictionary.

Usage:  python3 scripts/daily-word-lists.py
Needs:  the hunspell-en-us package (/usr/share/hunspell/en_US.aff and .dic).
Writes: valid5.txt in the current folder (lowercase five-letter words, with
        plurals and other forms the dictionary's rules produce). Paste the
        words into apps/games/daily-word/words.js. The daily answers there are
        a hand-picked list of common words, kept as they are.
"""
import re, sys
aff = open('/usr/share/hunspell/en_US.aff', encoding='utf-8').read().splitlines()
rules = {}  # flag -> (kind, cross, [ (strip, add, cond_regex) ])
i = 0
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
            rx = re.compile((cond + '$') if kind == 'SFX' else ('^' + cond))
            lst.append((strip, add, rx))
        rules[flag] = (kind, cross, lst)
        i += n + 1
    else:
        i += 1
out = set()
for line in open('/usr/share/hunspell/en_US.dic', encoding='utf-8').read().splitlines()[1:]:
    word, _, flags = line.partition('/')
    forms = {word}
    sfx_forms = set()
    for f in flags:
        r = rules.get(f)
        if not r or r[0] != 'SFX': continue
        for strip, add, rx in r[2]:
            if rx.search(word) and (not strip or word.endswith(strip)):
                sfx_forms.add((word[:len(word) - len(strip)] if strip else word) + add)
    forms |= sfx_forms
    for f in flags:
        r = rules.get(f)
        if not r or r[0] != 'PFX': continue
        for strip, add, rx in r[2]:
            for base in [word] + ([w for w in sfx_forms] if r[1] else []):
                if rx.search(base): forms.add(add + base[len(strip):])
    for w in forms:
        if len(w) == 5 and re.fullmatch('[a-z]{5}', w): out.add(w)
print(len(out))
open('valid5.txt', 'w').write('\n'.join(sorted(out)) + '\n')

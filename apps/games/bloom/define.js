// Word Bloom: what a word means, looked up on Wiktionary when you ask.
//
// German words: the German Wiktionary (de.wiktionary.org), its
// "Bedeutungen" (meanings), read from the page's wiki text; if it has no
// entry, the German entry of the English Wiktionary (English glosses).
// English words: the English Wiktionary's definitions.
// Answers are kept for the visit, so a word is only looked up once.
// Wiktionary's text is under CC BY-SA; the panel links to the page.

const cache = new Map(); // "de:KAMEL" -> Promise of a result

/**
 * Look up a word (upper case, as in the game). Resolves to a list of entries
 * [{ title, url, groups: [{ kind, senses: [text] }] }], empty when nothing was
 * found, and more than one when the word can be written two ways (MASSE:
 * Masse and Maße); rejects when Wiktionary cannot be reached.
 */
export function define(word, lang, fetcher = fetch) {
  const key = `${lang}:${word}`;
  if (!cache.has(key)) {
    const p = (lang === 'de' ? german(word, fetcher) : english(word.toLowerCase(), 'en', fetcher)).catch((error) => {
      cache.delete(key); // try again next time
      throw error;
    });
    cache.set(key, p);
  }
  return cache.get(key);
}

/** How a German word in the game may be written on Wiktionary: Kamel, kamel; Strasse and Straße for STRASSE. */
export function germanTitles(word) {
  const lower = word.toLowerCase();
  const forms = new Set([lower]);
  // SS may be ß (Straße) or ss (Kasse): try ß at each place, and everywhere.
  let at = lower.indexOf('ss');
  while (at >= 0) {
    forms.add(`${lower.slice(0, at)}ß${lower.slice(at + 2)}`);
    at = lower.indexOf('ss', at + 1);
  }
  if (lower.includes('ss')) forms.add(lower.replaceAll('ss', 'ß'));
  const out = [];
  for (const f of forms) out.push(f.charAt(0).toUpperCase() + f.slice(1), f); // nouns first
  return [...new Set(out)];
}

async function german(word, fetcher) {
  const titles = germanTitles(word);
  const url = `https://de.wiktionary.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&origin=*&redirects=1&titles=${encodeURIComponent(titles.join('|'))}`;
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Wiktionary: ${response.status}`);
  const data = await response.json();
  const pages = (data.query?.pages ?? []).filter((p) => !p.missing && p.revisions?.length);
  // In the order of the titles tried (nouns first); a page reached by a redirect takes its place.
  const order = (title) => {
    const from = (data.query?.redirects ?? []).find((r) => r.to === title)?.from;
    const i = titles.indexOf(from ?? title);
    return i < 0 ? titles.length : i;
  };
  pages.sort((a, b) => order(a.title) - order(b.title));
  const entries = pages
    .map((page) => ({ title: page.title, url: `https://de.wiktionary.org/wiki/${encodeURIComponent(page.title)}`, groups: germanMeanings(page.revisions[0].slots?.main?.content ?? page.revisions[0].content ?? '') }))
    .filter((e) => e.groups.length)
    .slice(0, 3);
  if (entries.length) return entries;
  // Not on the German Wiktionary: the English one has many German words too.
  for (const title of titles.slice(0, 2)) {
    const found = await english(title, 'de', fetcher).catch(() => []);
    if (found.length) return found;
  }
  return [];
}

async function english(title, section, fetcher) {
  const response = await fetcher(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(title)}`);
  const url = `https://en.wiktionary.org/wiki/${encodeURIComponent(title)}${section === 'de' ? '#German' : ''}`;
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Wiktionary: ${response.status}`);
  const data = await response.json();
  const groups = (data[section] ?? [])
    .map((g) => ({ kind: g.partOfSpeech ?? '', senses: (g.definitions ?? []).map((d) => plain(d.definition ?? '')).filter(Boolean) }))
    .filter((g) => g.senses.length);
  return groups.length ? [{ title, url, groups }] : [];
}

/** HTML from the English Wiktionary as plain text. */
function plain(html) {
  const text = typeof DOMParser === 'undefined' ? html.replace(/<[^>]*>/g, '') : new DOMParser().parseFromString(html, 'text/html').body.textContent;
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The meanings of the German entry in German Wiktionary wiki text:
 * [{ kind: 'Substantiv', senses: ['großes Huftier ...', ...] }], one group per part of speech.
 */
export function germanMeanings(wikitext) {
  const lines = wikitext.split('\n');
  const groups = [];
  let inGerman = false;
  let kind = '';
  let reading = false;
  for (const line of lines) {
    const level2 = /^==[^=].*==\s*$/.test(line);
    if (level2) {
      inGerman = /\{\{Sprache\|Deutsch\}\}/.test(line);
      reading = false;
      continue;
    }
    if (!inGerman) continue;
    const pos = /\{\{Wortart\|([^|}]+)\|Deutsch\}\}/.exec(line);
    if (/^===[^=]/.test(line) && pos) {
      kind = pos[1];
      reading = false;
      continue;
    }
    if (/^\{\{Bedeutungen\}\}/.test(line)) {
      reading = true;
      continue;
    }
    if (!reading) continue;
    if (/^:+\s*\[[^\]]*\]/.test(line)) {
      if (/^::/.test(line)) continue; // sub-points and examples
      const text = cleanWiki(line.replace(/^:+\s*\[[^\]]*\]\s*/, ''));
      if (!text) continue;
      let group = groups.find((g) => g.kind === kind);
      if (!group) groups.push((group = { kind, senses: [] }));
      if (!group.senses.includes(text)) group.senses.push(text);
    } else if (line.trim() && !line.startsWith(':')) {
      reading = false; // the next block (Herkunft, Synonyme, ...)
    }
  }
  return groups;
}

// Templates that stand for a word or label; the rest are left out.
const LABELS = {
  'ugs.': 'umgangssprachlich',
  'übertr.': 'übertragen',
  'veraltet': 'veraltet',
  'fachspr.': 'fachsprachlich',
  'gehoben': 'gehoben',
  'scherzh.': 'scherzhaft',
  'abw.': 'abwertend',
  'schweiz.': 'schweizerisch',
  'österr.': 'österreichisch',
  'südd.': 'süddeutsch',
  'norddt.': 'norddeutsch',
  'regional': 'regional',
  'reg.': 'regional',
  'Pl.': 'Plural',
  'trans.': 'transitiv',
  'intrans.': 'intransitiv',
  'refl.': 'reflexiv',
};

/** Wiki text as plain text: links as their words, context templates as "label:", the rest left out. */
export function cleanWiki(text) {
  let s = text
    .replace(/<ref[^>]*\/>/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '');
  // Templates, innermost first.
  for (let i = 0; i < 10 && /\{\{/.test(s); i += 1) {
    s = s.replace(/\{\{([^{}]*)\}\}/g, (_, body) => {
      const [name, ...args] = body.split('|').map((x) => x.trim());
      const named = args.filter((a) => !a.includes('='));
      if (name === 'K') {
        const labels = named.filter((a) => !/^(ft|spr|t\d*)$/.test(a)).map((a) => LABELS[a] ?? a);
        return labels.length ? `${labels.join(', ')}: ` : '';
      }
      if (LABELS[name]) return `${LABELS[name]}${named.some((a) => a === ':') ? ':' : ''} `;
      if (name === 'WP' || name === 'Ü' || name === 'Lit' || name === 'Ref-Duden') return '';
      if (name === 'L') return named[1] ?? named[0] ?? ''; // link with text
      if (name === 'Polytonisch' || name === 'Lautschrift' || name === 'Hebr' || name === 'Arab' || name === 'Gr.') return named[0] ?? '';
      if (/^(Akk|Dat|Gen|Nom)\.$/.test(name)) return `${name} `;
      return '';
    });
  }
  s = s
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') // [[target|words]] -> words
    .replace(/\[https?:\/\/\S+\s([^\]]*)\]/g, '$1') // [url words] -> words
    .replace(/'{2,}/g, '') // italics and bold
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/:\s*:/g, ':')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[,;:]\s*/, '');
  return s;
}

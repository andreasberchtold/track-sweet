// How the hero looks underneath the gear: body, skin, hair, eyes, beard,
// glasses and ears. Chosen when a game starts and changed any time under
// Looks. Pure data (no 3D), so savegames can be checked against it.

export const APPEARANCE = {
  body: [
    ['m', 'Male'],
    ['f', 'Female'],
  ],
  skin: ['#f6dcc8', '#f0c49c', '#d9a47a', '#c98d62', '#9a6040', '#6b412b'],
  hair: [
    ['short', 'Short'],
    ['spiky', 'Spiky'],
    ['ponytail', 'Ponytail'],
    ['bun', 'Bun'],
    ['long', 'Long'],
    ['braids', 'Braids'],
    ['bald', 'Bald'],
  ],
  hairColour: ['#1f1a22', '#4a2c1c', '#7a4a2a', '#b4462f', '#e3c27a', '#d8d4cc', '#5a6ad8', '#d86aa8'],
  eyes: ['#5a3a22', '#3a6fa0', '#3f7a46', '#6a7080', '#7a4ab0'],
  beard: [
    ['none', 'None'],
    ['stubble', 'Stubble'],
    ['moustache', 'Moustache'],
    ['goatee', 'Goatee'],
    ['full', 'Full beard'],
  ],
  ears: [
    ['round', 'Human'],
    ['elf', 'Elf'],
  ],
};

export const DEFAULT_APPEARANCE = { body: 'm', skin: '#c98d62', hair: 'short', hairColour: '#1f1a22', eyes: '#5a3a22', beard: 'none', ears: 'round', glasses: false };

const ids = (list) => list.map((x) => (Array.isArray(x) ? x[0] : x));

/** A checked appearance: anything unknown falls back to the default. */
export function normalizeAppearance(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = { ...DEFAULT_APPEARANCE };
  for (const key of Object.keys(APPEARANCE)) if (ids(APPEARANCE[key]).includes(raw[key])) out[key] = raw[key];
  out.glasses = raw.glasses === true;
  return out;
}

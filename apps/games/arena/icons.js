// Small pictures of the equipment slots, as inline SVG coloured with the
// item's own colour; the frame around them shows the rarity.

const NS = 'http://www.w3.org/2000/svg';

const SHAPES = {
  staff: '<path d="M7 25 L19 9" stroke="#8a5a32" stroke-width="2.6" stroke-linecap="round"/><circle cx="21" cy="7" r="4.2" fill="C"/><circle cx="21" cy="7" r="7" fill="C" opacity="0.25"/>',
  sword: '<path d="M21 4 h4 v4 L13 20 l-2 -2 z" fill="C"/><path d="M8 17 l7 7" stroke="#c9a64a" stroke-width="2.6" stroke-linecap="round"/><path d="M10 22 l-4 4" stroke="#6a4a30" stroke-width="3" stroke-linecap="round"/>',
  axe: '<path d="M9 27 L22 8" stroke="#8a5a32" stroke-width="2.6" stroke-linecap="round"/><path d="M17 6 q8 -3 11 6 l-8 4 z" fill="C"/>',
  hammer: '<path d="M10 27 L19 13" stroke="#8a5a32" stroke-width="2.6" stroke-linecap="round"/><rect x="13" y="4" width="14" height="9" rx="1.5" transform="rotate(33 20 8.5)" fill="C"/>',
  spear: '<path d="M6 27 L22 9" stroke="#8a5a32" stroke-width="2.2" stroke-linecap="round"/><path d="M27 4 l-2 9 -4 -4 z" fill="C"/>',
  daggers: '<path d="M8 25 L19 8 l2 1 -9 17 z" fill="C"/><path d="M24 25 L13 8 l-2 1 9 17 z" fill="C" opacity="0.8"/><path d="M6 24 l5 3 M26 24 l-5 3" stroke="#6a4a30" stroke-width="2.6" stroke-linecap="round"/>',
  flail: '<path d="M7 27 L14 17" stroke="#8a5a32" stroke-width="2.6" stroke-linecap="round"/><path d="M14 17 q3 -5 7 -6" stroke="#7a7480" stroke-width="1.6" fill="none" stroke-dasharray="2 1.4"/><circle cx="22" cy="10" r="5" fill="C"/><path d="M22 3 v2 M22 15 v2 M15 10 h2 M27 10 h2" stroke="C" stroke-width="2"/>',
  scythe: '<path d="M10 28 L18 5" stroke="#4a3e52" stroke-width="2.4" stroke-linecap="round"/><path d="M18 5 q-9 -2 -14 6 q8 -4 13 -1 z" fill="C"/>',
  rune: '<path d="M16 3 l9 6 v14 l-9 6 -9 -6 v-14 z" fill="C"/><path d="M16 9 v14 M12 13 l4 -4 4 4" stroke="#00000066" stroke-width="2" fill="none" stroke-linecap="round"/>',
  shard: '<path d="M16 3 l5 10 -5 16 -5 -16 z" fill="#bfe6ff"/><path d="M16 3 l5 10 h-10 z" fill="#ffffff" opacity="0.6"/>',
  hat: '<path d="M4 23 h24 l-3 -3 h-18 z" fill="C"/><path d="M9 20 L16 4 L23 20 z" fill="C"/><path d="M9 20 h14" stroke="#00000033" stroke-width="2"/>',
  robe: '<path d="M11 5 h10 l6 6 -3 3 -2 -2 v14 h-12 v-14 l-2 2 -3 -3 z" fill="C"/><path d="M10 17 h12" stroke="T" stroke-width="2.4"/>',
  boots: '<path d="M8 6 h7 v12 l8 3 v5 h-15 z" fill="C"/><path d="M8 22 h15" stroke="#00000033" stroke-width="2"/>',
  amulet: '<path d="M8 4 Q16 16 24 4" stroke="#c9b37a" stroke-width="1.8" fill="none"/><path d="M16 13 l6 6 -6 8 -6 -8 z" fill="C"/>',
  empty: '<circle cx="16" cy="16" r="9" fill="none" stroke="#ffffff33" stroke-width="2" stroke-dasharray="3 3"/>',
};

/** An <svg> for a slot, filled with `colour` (and `trim` for robes). */
export function slotIcon(slot, colour = '#9a94b0', trim = '#00000033', size = 32) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  // Fixed markup from this file only; colours are checked to be hex values.
  const safe = (c, fallback) => (/^#[0-9a-f]{3,8}$/i.test(c ?? '') ? c : fallback);
  svg.innerHTML = (SHAPES[slot] ?? SHAPES.empty).replaceAll('fill="C"', `fill="${safe(colour, '#9a94b0')}"`).replaceAll('stroke="C"', `stroke="${safe(colour, '#9a94b0')}"`).replaceAll('stroke="T"', `stroke="${safe(trim, '#00000033')}"`);
  return svg;
}

/** The main colour of an item's look, for its icon. */
export function lookColour(item) {
  if (!item) return null;
  const l = item.look;
  return l.color ?? l.gem ?? '#9a94b0';
}

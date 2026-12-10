// The Hero screen (gameplay, pauses the game). Three tabs:
//   Equipment  a turnable 3D figure of the hero and the five slots; per slot
//              what you own and what it would change. Weapons are upgraded
//              here: the card shows exactly what the next step does, and the
//              upgrade gets a celebration.
//   Looks      which item's look each slot shows, or none (the same as at the
//              merchant). The hero itself is changed in the settings.
//   Stats      the hero's numbers, bonuses from equipment, progress.

import { h, mount } from '../../../core/dom.js';
import { formatTime, xpToNext } from './logic.js';
import { damagePerSecond, heroStats, upgradePreview, weaponNumbers } from './stats.js';
import { RARITIES, RARITY_ORDER, SLOTS, SLOT_NAMES, STATS, compareItem, describeStats, item as getItem } from './gear.js';
import { MAX_UPGRADE, WEAPONS, WEAPON_ORDER, describeWeapon, isMelee, upgradeCost } from './weapons.js';
import { WORLDS, worldInfo } from './worlds/index.js';
import { lookColour, slotIcon } from './icons.js';
import { panelHead, tabs } from './ui.js';
import { heroFigure, keepScroll, looksChooser, splitLooks } from './looks.js';
import { MAX_RANK, PERKS, PERK_EVERY, perkText, perksPending } from './perks.js';

const NAMES = { ...SLOT_NAMES, staff: 'Weapon' };
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let lastTab = 'gear'; // remembered while the page is open

/**
 * ctx: { save, slot (to open), highlight (item id to point at), actions:
 * { close, equip(slot, id|null), equipStaff(id), upgrade(weapon) -> bool,
 * setLook(slot, id|null|'none'), look() -> the look shown, choosePerk() } }. Returns a
 * clean-up function (frees the 3D figure).
 */
export function renderHeroSheet(container, ctx) {
  const { save, actions } = ctx;
  let tab = ctx.slot || ctx.highlight ? 'gear' : lastTab;
  let slot = ctx.slot ?? 'staff';
  let weaponShown = save.equipped;
  const highlight = ctx.highlight;
  const figure = heroFigure(save, actions.look);

  function draw(animate = null) {
    const sameView = draw.view === `${tab}:${slot}`;
    const restore = keepScroll(container);
    draw.view = `${tab}:${slot}`;
    const xp = `${Math.floor(save.xp)} / ${xpToNext(save.level)}`;
    mount(
      container,
      h(
        'div',
        { class: 'ar-panel ar-panel--wide ar-hero', role: 'dialog', 'aria-label': 'Hero' },
        panelHead({
          title: 'Hero',
          meta: h('span', { class: 'ar-xpline' }, `Level ${save.level}`, h('span', { class: 'ar-xpline__bar' }, h('span', { style: { width: `${Math.min(100, (save.xp / xpToNext(save.level)) * 100)}%` } })), h('span', { class: 'ar-xpline__text' }, xp)),
          gold: save.gold,
          onClose: actions.close,
        }),
        tabs(
          [
            ['gear', 'Equipment'],
            ['looks', 'Looks'],
            ['stats', 'Stats'],
          ],
          tab,
          (t) => {
            tab = lastTab = t;
            if (t === 'stats') figure.dispose(); // no 3D figure there
            draw();
          },
          'Hero',
        ),
        h('div', { class: `ar-panel__body${tab === 'looks' ? ' ar-panel__body--split' : ''}` }, tab === 'gear' ? gearTab(animate) : tab === 'looks' ? looksTab() : statsTab()),
      ),
    );
    if (sameView) restore();
    if (animate) celebrate(animate);
  }

  // ---- Equipment tab --------------------------------------------------------

  function gearTab(animate) {
    return h(
      'div',
      { class: 'ar-hero__gear' },
      figure.element('small'),
      h('div', { class: 'ar-hero__slots', role: 'tablist', 'aria-label': 'Slots' }, ['staff', ...SLOTS].map(slotTile)),
      slot === 'staff' ? weaponDetail(animate) : itemDetail(slot),
    );
  }

  // ---- Looks tab ------------------------------------------------------------

  function looksTab() {
    return splitLooks(
      figure.element(),
      h('p', { class: 'ar-panel__note' }, 'Wear one item for its stats, show another, or none. Looks cost nothing.'),
      looksChooser(save, { setLook: actions.setLook, redraw: () => draw() }),
    );
  }

  function slotTile(s) {
    let colour = null;
    let trim;
    let rarity = null;
    let label = 'Empty';
    let icon = s;
    if (s === 'staff') {
      const w = WEAPONS[save.equipped];
      const u = save.weapons[save.equipped];
      colour = w.color;
      icon = isMelee(save.equipped) ? save.equipped : 'staff';
      label = `${w.name}${u ? ` +${u}` : ''}`;
      rarity = u >= MAX_UPGRADE ? 'legendary' : null;
    } else {
      const item = getItem(save.gear[s]);
      if (item) {
        colour = lookColour(item);
        trim = item.look.trim;
        rarity = item.rarity;
        label = item.name;
      }
    }
    const count = s === 'staff' ? Object.keys(save.weapons).length : save.items.filter((id) => getItem(id).slot === s).length;
    return h(
      'button',
      {
        class: `ar-slot${slot === s ? ' is-selected' : ''}`,
        type: 'button',
        role: 'tab',
        'aria-selected': String(slot === s),
        style: { '--rarity': rarity ? RARITIES[rarity].color : 'rgb(255 255 255 / 0.14)' },
        onclick: () => {
          slot = s;
          draw();
        },
      },
      h('span', { class: 'ar-slot__icon' }, slotIcon(colour ? icon : 'empty', colour ?? undefined, trim, 30)),
      h('span', { class: 'ar-slot__name' }, NAMES[s]),
      h('span', { class: 'ar-slot__item' }, label),
      count > (s === 'staff' ? 1 : 0) && h('span', { class: 'ar-slot__count', 'aria-label': `${count} owned` }, String(count)),
    );
  }

  function weaponDetail(animate) {
    const owned = WEAPON_ORDER.filter((id) => save.weapons[id] !== undefined);
    const missing = WEAPON_ORDER.filter((id) => save.weapons[id] === undefined);
    return h(
      'div',
      { class: 'ar-hero__detail' },
      upgradeCard(weaponShown, animate),
      h(
        'ul',
        { class: 'ar-list ar-list--compact', 'aria-label': 'Your weapons' },
        owned.map((id) => {
          const w = WEAPONS[id];
          const u = save.weapons[id];
          return h(
            'li',
            { class: `ar-item${weaponShown === id ? ' is-selected' : ''}` },
            h(
              'button',
              {
                class: 'ar-item__pick',
                type: 'button',
                'aria-label': `Show ${w.name}`,
                onclick: () => {
                  weaponShown = id;
                  draw();
                },
              },
              h('span', { class: 'ar-item__icon' }, slotIcon(isMelee(id) ? id : 'staff', w.color, undefined, 26)),
              h('span', { class: 'ar-item__name' }, `${w.name}${u ? ` +${u}` : ''}`),
              h('span', { class: 'ar-tag ar-tag--quiet' }, isMelee(id) ? 'Melee' : 'Staff'),
            ),
            save.equipped === id
              ? h('span', { class: 'ar-tag' }, 'Equipped')
              : h(
                  'button',
                  {
                    class: 'ar-btn ar-btn--small',
                    type: 'button',
                    onclick: () => {
                      actions.equipStaff(id);
                      weaponShown = id;
                      draw();
                    },
                  },
                  'Equip',
                ),
          );
        }),
      ),
      missing.length ? h('p', { class: 'ar-panel__note' }, `Still to find: ${missing.map((id) => `${WEAPONS[id].name} (${WEAPONS[id].source.replace(/^Dropped by /, '').replace(/^Sold by /, 'sold by ').replace(/ in the forest$/, '')})`).join(', ')}.`) : null,
    );
  }

  function upgradeCard(id, animate) {
    const w = WEAPONS[id];
    const u = save.weapons[id];
    const rows = upgradePreview(save, id);
    const cost = upgradeCost(u);
    const card = h(
      'section',
      { class: 'ar-forge', style: { '--staff': w.color }, 'aria-label': `Upgrade ${w.name}` },
      h(
        'div',
        { class: 'ar-forge__head' },
        h('span', { class: 'ar-forge__icon' }, slotIcon(isMelee(id) ? id : 'staff', w.color, undefined, 44)),
        h('div', null, h('span', { class: 'ar-forge__name' }, w.name), h('span', { class: 'ar-forge__desc' }, describeWeapon(id))),
        h('span', { class: 'ar-forge__level', 'aria-label': `Upgrade level ${u}` }, `+${u}`),
      ),
      h('div', { class: 'ar-forge__pips', 'aria-hidden': 'true' }, Array.from({ length: MAX_UPGRADE }, (_, i) => h('span', { class: `ar-pip${i < u ? ' is-on' : ''}${animate && i === u - 1 ? ' is-new' : ''}` }))),
    );
    if (!rows) {
      card.append(
        h(
          'table',
          { class: 'ar-forge__table' },
          h('caption', { class: 'ar-forge__step' }, `Fully upgraded: +${MAX_UPGRADE}`),
          h(
            'tbody',
            null,
            weaponNumbers(save, id).map((r) => h('tr', null, h('th', { scope: 'row' }, r.label), h('td', { class: 'ar-forge__next' }, h('span', { class: 'ar-forge__val' }, String(r.value))))),
          ),
        ),
      );
      return card;
    }
    card.append(
      h(
        'table',
        { class: 'ar-forge__table' },
        h('caption', { class: 'ar-forge__step' }, `What +${u + 1} gives you`),
        h(
          'tbody',
          null,
          rows.map((r) => {
            const better = String(r.now) !== String(r.next);
            return h(
              'tr',
              { class: `${r.special ? 'is-special' : ''}${better ? '' : ' is-same'}`, 'data-label': r.label },
              h('th', { scope: 'row' }, r.label, r.special ? h('span', { class: 'ar-new' }, 'New') : null),
              h('td', { class: 'ar-forge__now' }, h('span', { class: 'ar-forge__val' }, String(r.now))),
              h('td', { class: 'ar-forge__arrow', 'aria-hidden': 'true' }, '→'),
              h('td', { class: 'ar-forge__next' }, h('span', { class: 'ar-forge__val' }, String(r.next)), better && typeof r.now === 'number' ? h('span', { class: 'ar-forge__diff' }, ` +${r.next - r.now}`) : null),
            );
          }),
        ),
      ),
    );
    const short = cost - save.gold;
    card.append(
      h(
        'button',
        {
          class: 'ar-btn ar-btn--gold ar-forge__button',
          type: 'button',
          disabled: short > 0,
          onclick: () => {
            const before = upgradePreview(save, id);
            if (actions.upgrade(id)) draw({ rows: before, goldFrom: save.gold + cost });
          },
        },
        h('span', { class: 'ar-gold__coin' }),
        short > 0 ? `+${u + 1} costs ${cost} gold (${short} more)` : `Upgrade to +${u + 1} for ${cost} gold`,
      ),
    );
    return card;
  }

  /**
   * After an upgrade, in place: the level badge pops, the new pip lights up,
   * sparks fly, and the numbers in the table roll from their old values to the
   * new ones (the cells that changed glow for a moment).
   */
  function celebrate({ rows, goldFrom }) {
    const card = container.querySelector('.ar-forge');
    if (!card) return;
    const level = card.querySelector('.ar-forge__level').textContent;
    card.append(h('span', { class: 'ar-sr', role: 'status' }, `Upgraded to ${level}.`));
    const before = new Map(rows.map((r) => [r.label, r]));
    const rolling = [];
    for (const tr of card.querySelectorAll('.ar-forge__table tr[data-label]')) {
      const old = before.get(tr.dataset.label);
      if (!old) continue;
      const [now, next] = tr.querySelectorAll('.ar-forge__val');
      // The old "next" is what "now" has become; the new "next" grew from the old one.
      for (const [el, from] of [
        [now, old.now],
        [next, old.next],
      ]) {
        if (String(from) === el.textContent) continue;
        el.dataset.from = String(from);
        el.dataset.to = el.textContent;
        el.parentElement.classList.add('is-bumped');
        rolling.push(el);
      }
    }
    const gold = container.querySelector('.ar-goldvalue');
    if (gold) {
      gold.dataset.from = String(goldFrom);
      gold.dataset.to = gold.textContent;
      rolling.push(gold);
    }
    if (reduceMotion()) return;
    card.classList.add('is-upgraded');
    const burst = h('div', { class: 'ar-sparks', 'aria-hidden': 'true' });
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const d = 70 + Math.random() * 70;
      burst.append(h('span', { class: 'ar-spark', style: { '--dx': `${Math.cos(a) * d}px`, '--dy': `${Math.sin(a) * d}px`, '--delay': `${Math.random() * 0.12}s` } }));
    }
    card.querySelector('.ar-forge__head').append(burst);
    countUp(rolling);
    setTimeout(() => burst.remove(), 1400);
  }

  function itemDetail(s) {
    const owned = save.items
      .map((id) => getItem(id))
      .filter((i) => i.slot === s)
      .sort((a, b) => b.tier - a.tier || RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity));
    const current = getItem(save.gear[s]);
    const others = owned.filter((i) => i.id !== current?.id);
    return h(
      'div',
      { class: 'ar-hero__detail' },
      current ? itemCard(current) : h('div', { class: 'ar-empty' }, `No ${NAMES[s].toLowerCase()} equipped.`),
      others.length ? h('ul', { class: 'ar-list', 'aria-label': `Your ${NAMES[s].toLowerCase()}s` }, others.map(itemRow)) : null,
      owned.length ? null : h('p', { class: 'ar-panel__note' }, 'Enemies drop equipment, bosses better pieces. The merchant in the forest sells common and rare ones.'),
    );
  }

  function itemCard(item) {
    const r = RARITIES[item.rarity];
    return h(
      'div',
      { class: 'ar-itemcard', style: { '--rarity': r.color } },
      h('span', { class: 'ar-item__icon ar-item__icon--big' }, slotIcon(item.slot, lookColour(item), item.look.trim, 40)),
      h(
        'div',
        { class: 'ar-item__text' },
        h('span', { class: 'ar-item__name', style: { color: r.color } }, item.name),
        h('span', { class: 'ar-item__desc' }, `${r.name}, ${worldInfo(item.world).name}`),
        h('span', { class: 'ar-item__stats' }, describeStats(item.stats)),
      ),
      h(
        'button',
        {
          class: 'ar-btn ar-btn--small',
          type: 'button',
          onclick: () => {
            actions.equip(item.slot, null);
            draw();
          },
        },
        'Take off',
      ),
    );
  }

  function itemRow(item) {
    const r = RARITIES[item.rarity];
    const diffs = compareItem(item.id, save.gear);
    return h(
      'li',
      { class: `ar-item${highlight === item.id ? ' is-highlight' : ''}`, style: { '--rarity': r.color } },
      h('span', { class: 'ar-item__icon' }, slotIcon(item.slot, lookColour(item), item.look.trim, 26)),
      h(
        'div',
        { class: 'ar-item__text' },
        h('span', { class: 'ar-item__name', style: { color: r.color } }, item.name),
        h(
          'span',
          { class: 'ar-diffs' },
          diffs.map((d) => h('span', { class: `ar-diff ${d.diff > 0 ? 'is-up' : d.diff < 0 ? 'is-down' : ''}` }, `${STATS[d.stat]} ${d.diff > 0 ? '+' : d.diff < 0 ? '−' : '±'}${Math.abs(d.diff)} %`)),
        ),
      ),
      h(
        'button',
        {
          class: 'ar-btn ar-btn--small ar-btn--primary',
          type: 'button',
          onclick: () => {
            actions.equip(item.slot, item.id);
            draw();
          },
        },
        'Equip',
      ),
    );
  }

  // ---- Stats tab ------------------------------------------------------------

  function statsTab() {
    const s = heroStats(save);
    const w = WEAPONS[save.equipped];
    const row = (label, value, bonus) =>
      h('div', { class: 'ar-statrow' }, h('span', null, label), h('strong', null, String(value)), bonus ? h('span', { class: 'ar-statrow__bonus' }, `+${bonus} %`) : h('span'));
    const group = (title, ...rows) => h('section', { class: 'ar-statgroup' }, h('h3', { class: 'ar-panel__sub' }, title), ...rows);
    const bossesBeaten = WORLDS.filter((x) => save.bosses[x.id]).map((x) => x.boss);
    return h(
      'div',
      { class: 'ar-hero__stats' },
      group(
        `Fighting with the ${w.name}`,
        row('Damage per hit', s.hit, s.bonus.power),
        row('Attacks per second', s.attacksPerSecond.toFixed(2), s.bonus.haste),
        row('Damage per second', Math.round(damagePerSecond(s))),
        row(s.melee ? 'Reach' : 'Range', `${s.range} m`),
        s.targets > 1 && row(s.melee ? 'Enemies per swing' : 'Enemies at once', s.targets),
        s.block > 0 && row('Damage blocked', `${Math.round(s.block * 100)} %`),
      ),
      group('Staying alive', row('Health', s.maxHp, s.bonus.health), row('Health back per second', s.regen.toFixed(1), s.bonus.regen), row('Move speed', `${s.speed.toFixed(1)} m/s`, s.bonus.speed), row('Luck (gold and drops)', `+${s.luck} %`)),
      perksGroup(),
      group(
        'Progress',
        row('Enemies defeated', save.kills),
        row('Bosses defeated', bossesBeaten.length ? bossesBeaten.join(', ') : 'none yet'),
        row('Items found', `${save.items.length}`),
        row('Time played', formatTime(save.playTime)),
      ),
    );
  }

  /** The perks taken so far, and a button when a choice is waiting. */
  function perksGroup() {
    const waiting = perksPending(save.level, save.perks);
    const taken = PERKS.filter((p) => save.perks[p.id]);
    return h(
      'section',
      { class: 'ar-statgroup' },
      h('h3', { class: 'ar-panel__sub' }, 'Perks'),
      waiting > 0 && h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: actions.choosePerk }, waiting > 1 ? `Choose a perk (${waiting} waiting)` : 'Choose a perk'),
      taken.length
        ? taken.map((p) =>
            h(
              'div',
              { class: 'ar-statrow ar-statrow--perk' },
              h('span', null, p.name, h('span', { class: 'ar-perk__rank ar-perk__rank--small', 'aria-label': `Rank ${save.perks[p.id]} of ${MAX_RANK}` }, Array.from({ length: MAX_RANK }, (_, i) => h('span', { class: `ar-perk__pip${i < save.perks[p.id] ? ' is-on' : ''}` })))),
              h('strong', null, perkText(p.id, save.perks[p.id])),
              h('span'),
            ),
          )
        : !waiting && h('p', { class: 'ar-panel__note' }, `Every ${PERK_EVERY} levels you choose a perk. The next one at level ${(Math.floor(save.level / PERK_EVERY) + 1) * PERK_EVERY}.`),
    );
  }

  draw();
  if (highlight) container.querySelector('.is-highlight')?.scrollIntoView({ block: 'center' });
  return () => figure.dispose();
}

/** Numbers roll from data-from to data-to (decimals and a unit like " %" kept). */
function countUp(elements) {
  const list = [...elements].map((el) => {
    const to = el.dataset.to;
    const decimals = (to.split('.')[1] ?? '').replace(/\D.*$/, '').length;
    const suffix = to.replace(/^[\d.]+/, '');
    return { el, from: parseFloat(el.dataset.from), to: parseFloat(to), decimals, suffix };
  });
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 650);
    const e = 1 - (1 - t) ** 3;
    for (const x of list) {
      if (!Number.isFinite(x.from) || !Number.isFinite(x.to)) continue;
      x.el.textContent = `${(x.from + (x.to - x.from) * e).toFixed(x.decimals)}${x.suffix}`;
    }
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

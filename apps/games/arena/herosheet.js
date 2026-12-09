// The Hero screen (gameplay, pauses the game): equipment slots, the hero's
// numbers, and per slot the items you own with what they would change.
// Staffs are upgraded here: the card shows exactly what the next step does,
// and the upgrade itself gets a little celebration.

import { h, mount } from '../../../core/dom.js';
import { xpToNext } from './logic.js';
import { heroStats, upgradePreview } from './stats.js';
import { ITEMS, RARITIES, RARITY_ORDER, SLOTS, SLOT_NAMES, STATS, compareItem, describeStats } from './gear.js';
import { MAX_UPGRADE, WEAPONS, WEAPON_ORDER, describeWeapon, upgradeCost } from './weapons.js';
import { worldInfo } from './worlds/index.js';
import { lookColour, slotIcon } from './icons.js';

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * ctx: { save, slot (to open), highlight (item id to point at), actions:
 * { close, equip(slot, id|null), equipStaff(id), upgrade(staff) -> bool } }
 */
export function renderHeroSheet(container, ctx) {
  const { save, actions } = ctx;
  let slot = ctx.slot ?? 'staff';
  let staffShown = save.equipped;
  const highlight = ctx.highlight;

  function draw(animate = null) {
    const stats = heroStats(save);
    mount(
      container,
      h(
        'div',
        { class: 'ar-panel ar-panel--wide ar-hero', role: 'dialog', 'aria-label': 'Hero' },
        h(
          'div',
          { class: 'ar-panel__head' },
          h('div', null, h('h2', { class: 'ar-panel__title' }, 'Hero'), h('p', { class: 'ar-panel__meta' }, `Level ${save.level}, ${Math.floor(save.xp)} of ${xpToNext(save.level)} experience to the next`)),
          h('span', { class: 'ar-chip ar-gold ar-hero__gold' }, h('span', { class: 'ar-gold__coin' }), h('span', { class: 'ar-hero__goldvalue' }, String(save.gold))),
          h('button', { class: 'ar-btn ar-btn--primary', type: 'button', onclick: actions.close }, 'Back to the game'),
        ),
        h('div', { class: 'ar-hero__slots', role: 'tablist', 'aria-label': 'Equipment' }, ['staff', ...SLOTS].map((s) => slotTile(s))),
        h(
          'div',
          { class: 'ar-hero__body' },
          h('div', { class: 'ar-hero__detail' }, slot === 'staff' ? staffDetail(animate) : gearDetail(slot)),
          statsBlock(stats),
        ),
      ),
    );
    container.querySelector('.ar-btn--primary').focus({ preventScroll: true });
    if (animate) celebrate(animate);
  }

  function slotTile(s) {
    let colour = null;
    let trim;
    let rarity = null;
    let label = 'Empty';
    if (s === 'staff') {
      colour = WEAPONS[save.equipped].color;
      const u = save.weapons[save.equipped];
      label = `${WEAPONS[save.equipped].name}${u ? ` +${u}` : ''}`;
      rarity = u >= MAX_UPGRADE ? 'legendary' : null;
    } else {
      const item = ITEMS[save.gear[s]];
      if (item) {
        colour = lookColour(item);
        trim = item.look.trim;
        rarity = item.rarity;
        label = item.name;
      }
    }
    const count = s === 'staff' ? Object.keys(save.weapons).length : save.items.filter((id) => ITEMS[id].slot === s).length;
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
      h('span', { class: 'ar-slot__icon' }, slotIcon(colour ? s : 'empty', colour ?? undefined, trim, 34)),
      h('span', { class: 'ar-slot__name' }, SLOT_NAMES[s]),
      h('span', { class: 'ar-slot__item' }, label),
      count > (s === 'staff' ? 1 : 0) && h('span', { class: 'ar-slot__count' }, String(count)),
    );
  }

  function statsBlock(s) {
    const row = (label, value, bonus) => h('div', { class: 'ar-statrow' }, h('span', null, label), h('strong', null, value), bonus ? h('span', { class: 'ar-statrow__bonus' }, `+${bonus} %`) : h('span'));
    return h(
      'div',
      { class: 'ar-hero__stats' },
      h('h3', { class: 'ar-panel__sub' }, 'Your numbers'),
      row('Health', s.maxHp, s.bonus.health),
      row('Damage per hit', s.hit, s.bonus.power),
      row('Attacks per second', s.attacksPerSecond.toFixed(2), s.bonus.haste),
      row('Move speed', `${s.speed.toFixed(1)} m/s`, s.bonus.speed),
      row('Health back', `${s.regen.toFixed(1)} per s`, s.bonus.regen),
      row('Luck', `${s.luck} %`, 0),
      h('p', { class: 'ar-panel__note' }, 'Luck brings more gold and more drops.'),
    );
  }

  // ---- staffs ---------------------------------------------------------------

  function staffDetail(animate) {
    const list = h(
      'ul',
      { class: 'ar-list' },
      WEAPON_ORDER.map((id) => {
        const w = WEAPONS[id];
        const u = save.weapons[id];
        if (u === undefined) {
          return h(
            'li',
            { class: 'ar-item is-locked' },
            h('span', { class: 'ar-item__icon' }, slotIcon('staff', '#6a6480', undefined, 28)),
            h('div', { class: 'ar-item__text' }, h('span', { class: 'ar-item__name' }, w.name), h('span', { class: 'ar-item__desc' }, `Not found yet. ${w.source}.`)),
          );
        }
        return h(
          'li',
          { class: `ar-item${staffShown === id ? ' is-selected' : ''}` },
          h(
            'button',
            {
              class: 'ar-item__pick',
              type: 'button',
              'aria-label': `Show ${w.name}`,
              onclick: () => {
                staffShown = id;
                draw();
              },
            },
            h('span', { class: 'ar-item__icon' }, slotIcon('staff', w.color, undefined, 28)),
            h('div', { class: 'ar-item__text' }, h('span', { class: 'ar-item__name' }, `${w.name}${u ? ` +${u}` : ''}`), h('span', { class: 'ar-item__desc' }, describeWeapon(id))),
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
                    staffShown = id;
                    draw();
                  },
                },
                'Equip',
              ),
        );
      }),
    );
    return h('div', { class: 'ar-hero__staff' }, upgradeCard(staffShown, animate), h('h3', { class: 'ar-panel__sub' }, 'Your staffs'), list);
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
        h('span', { class: 'ar-forge__icon' }, slotIcon('staff', w.color, undefined, 56)),
        h('div', null, h('span', { class: 'ar-forge__name' }, w.name), h('span', { class: 'ar-forge__desc' }, describeWeapon(id))),
        h('span', { class: 'ar-forge__level', 'aria-label': `Upgrade level ${u}` }, `+${u}`),
      ),
      h('div', { class: 'ar-forge__pips', 'aria-hidden': 'true' }, Array.from({ length: MAX_UPGRADE }, (_, i) => h('span', { class: `ar-pip${i < u ? ' is-on' : ''}${animate && i === u - 1 ? ' is-new' : ''}` }))),
    );
    if (!rows) {
      card.append(h('p', { class: 'ar-forge__max' }, `Fully upgraded. This staff is as strong as it gets: +${MAX_UPGRADE}.`));
      return card;
    }
    card.append(
      h('h4', { class: 'ar-forge__step' }, `What +${u + 1} gives you`),
      h(
        'table',
        { class: 'ar-forge__table' },
        h(
          'tbody',
          null,
          rows.map((r) => {
            const better = String(r.now) !== String(r.next);
            return h(
              'tr',
              { class: `${r.special ? 'is-special' : ''}${better ? '' : ' is-same'}` },
              h('th', { scope: 'row' }, r.label, r.special ? h('span', { class: 'ar-new' }, 'New') : null),
              h('td', { class: 'ar-forge__now' }, String(r.now)),
              h('td', { class: 'ar-forge__arrow', 'aria-hidden': 'true' }, '→'),
              h('td', { class: 'ar-forge__next' }, String(r.next), better && typeof r.now === 'number' ? h('span', { class: 'ar-forge__diff' }, ` +${r.next - r.now}`) : null),
            );
          }),
        ),
      ),
    );
    const missing = cost - save.gold;
    card.append(
      h(
        'button',
        {
          class: 'ar-btn ar-btn--gold ar-forge__button',
          type: 'button',
          disabled: missing > 0,
          onclick: () => {
            const before = upgradePreview(save, id);
            if (actions.upgrade(id)) draw({ id, rows: before, goldFrom: save.gold + cost });
          },
        },
        h('span', { class: 'ar-gold__coin' }),
        `Upgrade to +${u + 1} for ${cost} gold`,
      ),
    );
    if (missing > 0) card.append(h('p', { class: 'ar-forge__need' }, `You need ${missing} more gold. Defeated enemies drop gold, more in later worlds.`));
    return card;
  }

  /** After an upgrade: flash, sparks, the new level counting in, numbers rolling to their new values. */
  function celebrate({ rows, goldFrom }) {
    const card = container.querySelector('.ar-forge');
    if (!card || reduceMotion()) return;
    card.classList.add('is-upgraded');
    const burst = h('div', { class: 'ar-sparks', 'aria-hidden': 'true' });
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const d = 70 + Math.random() * 70;
      burst.append(h('span', { class: 'ar-spark', style: { '--dx': `${Math.cos(a) * d}px`, '--dy': `${Math.sin(a) * d}px`, '--delay': `${Math.random() * 0.12}s` } }));
    }
    card.querySelector('.ar-forge__head').append(burst);
    // What the step just bought: the old "next" values are the new values now.
    const gained = h(
      'div',
      { class: 'ar-forge__gained', role: 'status' },
      h('strong', null, 'Upgraded!'),
      ...rows.filter((r) => String(r.now) !== String(r.next)).map((r) => h('span', null, `${r.label}: ${r.now} → `, h('b', { class: 'ar-count', 'data-from': String(r.now), 'data-to': String(r.next) }, String(r.now)))),
    );
    card.insertBefore(gained, card.querySelector('.ar-forge__step') ?? card.querySelector('.ar-forge__max'));
    countUp(gained.querySelectorAll('.ar-count'));
    const gold = container.querySelector('.ar-hero__goldvalue');
    if (gold) {
      gold.dataset.from = String(goldFrom);
      gold.dataset.to = gold.textContent;
      countUp([gold]);
    }
    setTimeout(() => burst.remove(), 1400);
  }

  // ---- equipment -----------------------------------------------------------------

  function gearDetail(s) {
    const owned = save.items
      .map((id) => ITEMS[id])
      .filter((i) => i.slot === s)
      .sort((a, b) => b.tier - a.tier || RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity));
    const current = ITEMS[save.gear[s]];
    const head = current
      ? itemCard(current, true)
      : h('div', { class: 'ar-empty' }, h('p', null, `No ${SLOT_NAMES[s].toLowerCase()} equipped.`));
    const list = owned.length
      ? h(
          'ul',
          { class: 'ar-list' },
          owned.filter((i) => i.id !== current?.id).map((i) => itemRow(i)),
        )
      : null;
    return h(
      'div',
      { class: 'ar-hero__gear' },
      head,
      owned.length > (current ? 1 : 0) && h('h3', { class: 'ar-panel__sub' }, `Your ${SLOT_NAMES[s].toLowerCase()}s`),
      list,
      h('p', { class: 'ar-panel__note' }, 'Enemies drop equipment, bosses drop better pieces. The merchant in the forest clearing sells common and rare ones and can change how your gear looks.'),
    );
  }

  function itemCard(item, equipped) {
    const r = RARITIES[item.rarity];
    return h(
      'div',
      { class: 'ar-itemcard', style: { '--rarity': r.color } },
      h('span', { class: 'ar-item__icon ar-item__icon--big' }, slotIcon(item.slot, lookColour(item), item.look.trim, 44)),
      h(
        'div',
        { class: 'ar-item__text' },
        h('span', { class: 'ar-item__name', style: { color: r.color } }, item.name),
        h('span', { class: 'ar-item__desc' }, `${r.name}, from the ${worldInfo(item.world).name}`),
        h('span', { class: 'ar-item__stats' }, describeStats(item.stats)),
      ),
      equipped && h('button', { class: 'ar-btn ar-btn--small', type: 'button', onclick: () => (actions.equip(item.slot, null), draw()) }, 'Take off'),
    );
  }

  function itemRow(item) {
    const r = RARITIES[item.rarity];
    const diffs = compareItem(item.id, save.gear);
    return h(
      'li',
      { class: `ar-item${highlight === item.id ? ' is-highlight' : ''}`, style: { '--rarity': r.color } },
      h('span', { class: 'ar-item__icon' }, slotIcon(item.slot, lookColour(item), item.look.trim, 28)),
      h(
        'div',
        { class: 'ar-item__text' },
        h('span', { class: 'ar-item__name', style: { color: r.color } }, item.name),
        h('span', { class: 'ar-item__desc' }, `${r.name}, ${worldInfo(item.world).name}`),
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

  draw();
  if (highlight) container.querySelector('.is-highlight')?.scrollIntoView({ block: 'center' });
}

/** Numbers roll from data-from to data-to (decimals kept). */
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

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
import { groupDps, heroStats, short, singleDps, upgradePreview, weaponNumbers, weaponState, weaponSummary } from './stats.js';
import { RARITIES, RARITY_ORDER, SLOTS, SLOT_NAMES, STATS, compareItem, describeStats, item as getItem } from './gear.js';
import { CATCH_UP, MAX_GRADE, bestOther, MAX_MASTERY, RUNES, SKILLS, SKILL_AT, WEAPONS, WEAPON_ORDER, masteryLevel, parseRune, runeName, runeText, shardCost, skillRank, upgradeCap, upgradeCost } from './weapons.js';
import { WORLDS, worldInfo } from './worlds/index.js';
import { lookColour, slotIcon } from './icons.js';
import { panelHead, tabs } from './ui.js';
import { heroFigure, keepScroll, looksChooser, splitLooks } from './looks.js';
import { MAX_RANK, PERKS, PERK_EVERY, perkText, perksPending } from './perks.js';

const NAMES = { ...SLOT_NAMES, staff: 'Weapon' };
const fmt = (v) => (typeof v === 'number' ? short(v) : String(v)); // big numbers short: 12.4K, 3.1M
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let lastTab = 'gear'; // remembered while the page is open

/**
 * ctx: { save, slot (to open), highlight (item or weapon id to point at), actions:
 * { close, equip(slot, id|null), equipStaff(id), upgrade(weapon) -> bool,
 * setSecond(id), setSkill(id, skill), socket(id, rune|null), combine(rune) -> bool,
 * setLook(slot, id|null|'none'), look() -> the look shown, choosePerk() } }. Returns a
 * clean-up function (frees the 3D figure).
 */
export function renderHeroSheet(container, ctx) {
  const { save, actions } = ctx;
  let tab = ctx.slot || ctx.highlight ? 'gear' : lastTab;
  let slot = ctx.slot ?? 'staff';
  let weaponShown = WEAPONS[ctx.highlight] ? ctx.highlight : save.equipped;
  const highlight = ctx.highlight;
  const figure = heroFigure(save, actions.look);

  function draw(animate = null) {
    const sameView = draw.view === `${tab}:${slot}`;
    const restore = keepScroll(container);
    draw.view = `${tab}:${slot}`;
    const xp = `${short(Math.floor(save.xp))} / ${short(xpToNext(save.level))}`;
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
      icon = w.model;
      label = `${w.name}${u ? ` +${u}` : ''}`;
      rarity = w.signature ? 'legendary' : u >= upgradeCap(save.tiers[save.equipped]) ? 'epic' : null;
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
    const sums = new Map(owned.map((id) => [id, weaponSummary(save, id)]));
    const best = (key) => Math.max(...[...sums.values()].map((x) => x[key]));
    const bestSingle = best('single');
    const bestGroup = best('group');
    return h(
      'div',
      { class: 'ar-hero__detail' },
      upgradeCard(weaponShown, animate),
      masteryCard(weaponShown),
      runeCard(weaponShown),
      h('h3', { class: 'ar-panel__sub' }, 'Your weapons'),
      h('p', { class: 'ar-panel__note' }, 'Damage per second against one enemy (bosses, elites) and against a group of five. A star marks the best you have.'),
      h(
        'ul',
        { class: 'ar-list ar-list--compact', 'aria-label': 'Your weapons' },
        owned.map((id) => {
          const w = WEAPONS[id];
          const st = weaponState(save, id);
          const sum = sums.get(id);
          const num = (label, value, top) => h('span', { class: `ar-wnum${top ? ' is-best' : ''}` }, h('span', { class: 'ar-wnum__label' }, label), h('strong', null, `${short(value)}/s`), top ? h('span', { class: 'ar-wnum__star', 'aria-label': 'best' }, '★') : null);
          return h(
            'li',
            { class: `ar-item ar-wrow${weaponShown === id ? ' is-selected' : ''}`, style: w.signature ? { '--rarity': '#ffb35a' } : null },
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
              h('span', { class: 'ar-item__icon' }, slotIcon(w.model, w.color, undefined, 26)),
              h(
                'span',
                { class: 'ar-item__text' },
                h('span', { class: 'ar-item__name' }, `${w.name}${st.upgrade ? ` +${st.upgrade}` : ''}`),
                h('span', { class: 'ar-item__desc' }, w.role),
                h('span', { class: 'ar-wnums' }, h('span', { class: 'ar-wnum ar-wnum--tier' }, `Tier ${st.tier}`), num('One', sum.single, sum.single >= bestSingle), num('Group', sum.group, sum.group >= bestGroup)),
              ),
            ),
            save.equipped === id
              ? h('span', { class: 'ar-tag' }, 'In hand')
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
                  save.second === id ? '⇄ Equip' : 'Equip',
                ),
          );
        }),
      ),
      missing.length ? h('p', { class: 'ar-panel__note' }, `Still to find: ${missing.map((id) => `${WEAPONS[id].name} (${WEAPONS[id].source.replace(/^Dropped by /, '').replace(/^Sold by /, 'sold by ').replace(/ in the forest$/, '')})`).join(', ')}.`) : null,
      h('p', { class: 'ar-panel__note' }, 'Every world, and every New Game+ round, drops stronger copies of your weapons (a higher tier). A copy lifts your weapon to its tier and keeps the upgrades, mastery and rune.'),
    );
  }

  /** Mastery, the skill choice and the second-weapon switch for a weapon. */
  function masteryCard(id) {
    const w = WEAPONS[id];
    const st = weaponState(save, id);
    const m = masteryLevel(st.points);
    const rank = skillRank(m.level);
    const nextAt = m.level < SKILL_AT ? SKILL_AT : m.level < 6 ? 6 : m.level < 10 ? 10 : null;
    return h(
      'section',
      { class: 'ar-mastery', style: { '--staff': w.color }, 'aria-label': `Mastery of the ${w.name}` },
      h(
        'div',
        { class: 'ar-mastery__head' },
        h('span', { class: 'ar-mastery__level' }, `Mastery ${m.level}`),
        h('span', { class: 'ar-mastery__bar', role: 'img', 'aria-label': m.next ? `${m.into} of ${m.next} points to the next level` : 'Highest mastery' }, h('span', { style: { width: `${m.next ? Math.min(100, (m.into / m.next) * 100) : 100}%` } })),
        h('span', { class: 'ar-mastery__bonus' }, `+${2 * m.level} % damage`),
      ),
      h('p', { class: 'ar-panel__note' }, m.level >= MAX_MASTERY ? 'Mastered. ' : `Grows with every enemy you defeat with it (bosses and elites count more). `, nextAt ? (rank ? `The skill grows at mastery ${nextAt}.` : `At mastery ${SKILL_AT} you choose one of these skills:`) : null),
      h(
        'div',
        { class: 'ar-skills', role: 'radiogroup', 'aria-label': 'Skill' },
        SKILLS[id].map((sk) => {
          const on = st.skill === sk.id && rank > 0;
          return h(
            'button',
            {
              class: `ar-skill${on ? ' is-on' : ''}`,
              type: 'button',
              role: 'radio',
              'aria-checked': String(on),
              disabled: !rank,
              onclick: () => {
                actions.setSkill(id, sk.id);
                draw();
              },
            },
            h('span', { class: 'ar-skill__name' }, sk.name, rank ? h('span', { class: 'ar-skill__rank' }, `Rank ${rank}`) : null),
            h('span', { class: 'ar-skill__text' }, sk.text(Math.max(1, rank))),
          );
        }),
      ),
      rank ? h('p', { class: 'ar-panel__note' }, st.skill ? 'You can switch the skill any time.' : 'Pick one; you can switch any time.') : null,
      save.equipped === id
        ? null
        : save.second === id
          ? h('p', { class: 'ar-panel__note ar-mastery__second' }, '⇄ Your second weapon: switch with the button next to the weapon at the bottom left, or Q.')
          : h(
              'button',
              {
                class: 'ar-btn ar-btn--small',
                type: 'button',
                onclick: () => {
                  actions.setSecond(id);
                  draw();
                },
              },
              '⇄ Make it the second weapon',
            ),
    );
  }

  /** The weapon's rune socket and the runes in the bag (socket, or combine three into a better one). */
  function runeCard(id) {
    const w = WEAPONS[id];
    const inSocket = save.sockets[id] ?? null;
    const bag = Object.entries(save.runes)
      .filter(([, n]) => n > 0)
      .sort(([a], [b]) => parseRune(b).grade - parseRune(a).grade || a.localeCompare(b));
    const runeIcon = (rid, size) => slotIcon('rune', RUNES[parseRune(rid).type].color, undefined, size);
    return h(
      'section',
      { class: 'ar-runes', 'aria-label': 'Runes' },
      h(
        'div',
        { class: 'ar-runes__socket' },
        inSocket ? h('span', { class: 'ar-item__icon' }, runeIcon(inSocket, 26)) : h('span', { class: 'ar-item__icon ar-runes__empty' }, slotIcon('empty', undefined, undefined, 26)),
        h('span', { class: 'ar-item__text' }, h('span', { class: 'ar-item__name' }, inSocket ? runeName(inSocket) : 'Empty rune socket'), h('span', { class: 'ar-item__desc' }, inSocket ? runeText(inSocket) : bag.length ? `Put a rune into the ${w.name}:` : 'Elites, bosses, chests and the daily dungeon drop runes.')),
        inSocket
          ? h(
              'button',
              {
                class: 'ar-btn ar-btn--small',
                type: 'button',
                onclick: () => {
                  actions.socket(id, null);
                  draw();
                },
              },
              'Take out',
            )
          : null,
        h('span', { class: 'ar-runes__shards', 'aria-label': `${save.shards} star shards` }, slotIcon('shard', undefined, undefined, 20), String(save.shards)),
      ),
      bag.length
        ? h(
            'ul',
            { class: 'ar-runes__bag', 'aria-label': 'Runes in the bag' },
            bag.map(([rid, n]) =>
              h(
                'li',
                { class: 'ar-rune' },
                h('span', { class: 'ar-rune__icon' }, runeIcon(rid, 22)),
                h('span', { class: 'ar-item__text' }, h('span', { class: 'ar-rune__name' }, `${runeName(rid)}${n > 1 ? ` ×${n}` : ''}`), h('span', { class: 'ar-item__desc' }, runeText(rid))),
                h(
                  'button',
                  {
                    class: 'ar-btn ar-btn--small',
                    type: 'button',
                    'aria-label': `Put ${runeName(rid)} into the ${w.name}`,
                    onclick: () => {
                      actions.socket(id, rid);
                      draw();
                    },
                  },
                  inSocket ? 'Swap in' : 'Socket',
                ),
                n >= 3 && parseRune(rid).grade < MAX_GRADE
                  ? h(
                      'button',
                      {
                        class: 'ar-btn ar-btn--small ar-btn--primary',
                        type: 'button',
                        'aria-label': `Combine three ${runeName(rid)} into one better rune`,
                        onclick: () => {
                          actions.combine(rid);
                          draw();
                        },
                      },
                      '3 → 1',
                    )
                  : null,
              ),
            ),
          )
        : null,
    );
  }

  function upgradeCard(id, animate) {
    const w = WEAPONS[id];
    const st = weaponState(save, id);
    const u = st.upgrade;
    const cap = upgradeCap(st.tier);
    const rows = upgradePreview(save, id);
    const best = bestOther(save.weapons, id);
    const cost = upgradeCost(u, st.tier, best);
    const shards = shardCost(u, best);
    const card = h(
      'section',
      { class: 'ar-forge', style: { '--staff': w.color }, 'aria-label': `Upgrade ${w.name}` },
      h(
        'div',
        { class: 'ar-forge__head' },
        h('span', { class: 'ar-forge__icon' }, slotIcon(w.model, w.color, undefined, 44)),
        h('div', null, h('span', { class: 'ar-forge__name' }, w.name), h('span', { class: 'ar-forge__desc' }, w.role), h('span', { class: 'ar-forge__tier' }, `Tier ${st.tier}`, w.signature ? h('span', { class: 'ar-forge__sig' }, 'Signature') : null, h('span', { class: 'ar-forge__type' }, w.type === 'melee' ? 'Melee' : 'Staff'))),
        h('span', { class: 'ar-forge__level', 'aria-label': `Upgrade level ${u}` }, `+${u}`),
      ),
      h(
        'div',
        { class: 'ar-forge__pips', style: { gridTemplateColumns: `repeat(${cap <= 15 ? cap : Math.ceil(cap / 2)}, 1fr)` }, 'aria-hidden': 'true' },
        Array.from({ length: cap }, (_, i) => h('span', { class: `ar-pip${i < u ? ' is-on' : ''}${i >= 10 ? ' is-star' : ''}${animate && i === u - 1 ? ' is-new' : ''}` })),
      ),
    );
    if (!rows) {
      card.append(
        h(
          'table',
          { class: 'ar-forge__table' },
          h('caption', { class: 'ar-forge__step' }, `Fully upgraded: +${cap}`),
          h(
            'tbody',
            null,
            weaponNumbers(save, id).map((r) => h('tr', null, h('th', { scope: 'row' }, r.label), h('td', { class: 'ar-forge__next' }, h('span', { class: 'ar-forge__val' }, fmt(r.value))))),
          ),
        ),
        h('p', { class: 'ar-panel__note' }, 'A copy of a higher tier raises the limit.'),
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
              h('td', { class: 'ar-forge__now' }, h('span', { class: 'ar-forge__val' }, fmt(r.now))),
              h('td', { class: 'ar-forge__arrow', 'aria-hidden': 'true' }, '→'),
              h('td', { class: 'ar-forge__next' }, h('span', { class: 'ar-forge__val' }, fmt(r.next)), better && typeof r.now === 'number' ? h('span', { class: 'ar-forge__diff' }, ` +${fmt(r.next - r.now)}`) : null),
            );
          }),
        ),
      ),
    );
    const goldShort = cost - save.gold;
    const shardsShort = shards - save.shards;
    const shardText = shards ? ` and ${shards} star ${shards === 1 ? 'shard' : 'shards'}` : '';
    card.append(
      h(
        'button',
        {
          class: 'ar-btn ar-btn--gold ar-forge__button',
          type: 'button',
          disabled: goldShort > 0 || shardsShort > 0,
          onclick: () => {
            const before = upgradePreview(save, id);
            if (actions.upgrade(id)) draw({ rows: before, goldFrom: save.gold + cost });
          },
        },
        h('span', { class: 'ar-gold__coin' }),
        goldShort > 0 ? `+${u + 1} costs ${short(cost)} gold${shardText} (${short(goldShort)} more gold)` : shardsShort > 0 ? `+${u + 1} needs ${shards} star ${shards === 1 ? 'shard' : 'shards'} (you have ${save.shards})` : `Upgrade to +${u + 1} for ${short(cost)} gold${shardText}`,
      ),
    );
    if (u < best) card.append(h('p', { class: 'ar-panel__note ar-forge__catchup' }, `Catching up: steps up to +${best} (your best other weapon) cost ${Math.round(CATCH_UP * 100)} % of the price.`));
        if (u === 9 || (u >= 10 && shards)) card.append(h('p', { class: 'ar-panel__note' }, `Past +10 each step also needs star shards (from elites, bosses, chests and the daily dungeon). This tier goes up to +${cap}.`));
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
        [now, fmt(old.now)],
        [next, fmt(old.next)],
      ]) {
        if (from === el.textContent || from.replace(/[\d.]+/, '') !== el.textContent.replace(/[\d.]+/, '')) continue; // the same, or another unit (k to M): no roll
        el.dataset.from = from;
        el.dataset.to = el.textContent;
        el.parentElement.classList.add('is-bumped');
        rolling.push(el);
      }
    }
    const gold = container.querySelector('.ar-goldvalue');
    if (gold) {
      gold.dataset.from = short(goldFrom);
      gold.dataset.to = gold.textContent;
      if (gold.dataset.from.replace(/[\d.]+/, '') === gold.textContent.replace(/[\d.]+/, '')) rolling.push(gold); // the same unit: roll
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
        row('Damage per hit', short(s.hit), s.bonus.power),
        row('Attacks per second', s.attacksPerSecond.toFixed(2), s.bonus.haste),
        row('One enemy, damage per second', short(singleDps(s))),
        row('Groups, damage per second', short(groupDps(s))),
        row(s.melee ? 'Reach' : 'Range', `${s.range} m`),
        s.targets > 1 && row(s.melee ? 'Enemies per swing' : 'Enemies at once', s.targets),
        s.block > 0 && row('Damage blocked', `${Math.round(s.block * 100)} %`),
      ),
      group('Staying alive', row('Health', short(s.maxHp), s.bonus.health), row('Health back per second', s.regen < 1e4 ? s.regen.toFixed(1) : short(s.regen), s.bonus.regen), row('Move speed', `${s.speed.toFixed(1)} m/s`, s.bonus.speed), row('Luck (gold and drops)', `+${s.luck} %`)),
      perksGroup(),
      group(
        'Progress',
        row('Enemies defeated', short(save.kills)),
        row('Bosses defeated', bossesBeaten.length ? bossesBeaten.join(', ') : 'none yet'),
        row('Items found', `${save.items.length}`),
        row('Weapons found', `${Object.keys(save.weapons).length} of ${WEAPON_ORDER.length}`),
        row('Star shards', save.shards),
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
              h('strong', null, perkText(p.id, save.perks[p.id]), save.perks[p.id] >= MAX_RANK ? h('span', { class: 'ar-perk__max' }, 'Complete') : null),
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

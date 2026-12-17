// The hero's real numbers: level + equipment + weapon and its upgrade + perks.
// Used by the game (combat) and by the Hero screen (what an item or an
// upgrade changes, in concrete numbers).

import { playerStats } from './logic.js';
import { gearBonus } from './gear.js';
import { perkBonus } from './perks.js';
import { isMelee, masteryLevel, upgradeCap, weaponEffect } from './weapons.js';

/** A weapon's state in a save: { upgrade, tier, points (mastery), mastery (level), skill, rune }. */
export function weaponState(save, id) {
  const points = save.mastery?.[id] ?? 0;
  return { upgrade: save.weapons?.[id] ?? 0, tier: save.tiers?.[id] ?? 1, points, mastery: masteryLevel(points).level, skill: save.skills?.[id] ?? null, rune: save.sockets?.[id] ?? null };
}

/**
 * save: { level, gear, weapons, tiers, mastery, skills, sockets, equipped, perks }.
 * Optional overrides to ask "what if": { gear, equipped, upgrade, tier, mastery
 * (level), skill, rune, perks }.
 */
export function heroStats(save, overrides = {}) {
  const gear = overrides.gear ?? save.gear ?? {};
  const weapon = overrides.equipped ?? save.equipped;
  const state = weaponState(save, weapon);
  const w = {
    upgrade: overrides.upgrade ?? state.upgrade,
    tier: overrides.tier ?? state.tier,
    mastery: overrides.mastery ?? state.mastery,
    skill: overrides.skill !== undefined ? overrides.skill : state.skill,
    rune: overrides.rune !== undefined ? overrides.rune : state.rune,
  };
  const base = playerStats(save.level);
  const bonus = gearBonus(gear);
  const effect = weaponEffect(weapon, w.upgrade, w);
  const perk = perkBonus(overrides.perks ?? save.perks);
  const maxHp = Math.round(base.maxHp * (1 + bonus.health / 100) * (1 + perk.health / 100));
  const cooldown = (effect.cooldown * base.haste) / (1 + bonus.haste / 100) / (1 + perk.haste / 100);
  return {
    weapon,
    ...w,
    cap: upgradeCap(w.tier),
    melee: isMelee(weapon),
    maxHp,
    hit: Math.max(1, Math.round(base.damage * effect.damage * (1 + bonus.power / 100) * (1 + perk.power / 100))),
    cooldown,
    attacksPerSecond: 1 / cooldown,
    range: effect.range * (1 + perk.range / 100),
    arc: effect.arc,
    speed: base.speed * (1 + bonus.speed / 100) * (1 + perk.speed / 100),
    regen: maxHp * 0.015 * (1 + bonus.regen / 100) * (1 + perk.regen / 100),
    luck: bonus.luck + perk.luck,
    block: effect.block,
    dodge: effect.dodge,
    targets: effect.targets,
    splash: effect.splash && { ...effect.splash, radius: effect.splash.radius * (1 + perk.splash / 100) },
    // Effects on the enemies hit (game.js).
    slow: effect.slow,
    dot: effect.dot,
    stun: effect.stun,
    shatter: effect.shatter,
    lifesteal: effect.lifesteal,
    pierce: effect.pierce,
    beam: effect.beam,
    // Perks that change rules in combat (game.js).
    crit: perk.crit / 100 + effect.crit,
    leech: perk.leech / 100,
    slayer: perk.slayer / 100,
    goldFind: perk.gold / 100,
    xpFind: perk.xp / 100,
    armour: perk.armour / 100,
    thorns: perk.thorns / 100,
    secondWind: perk.secondWind ? [60, 45, 30][perk.secondWind - 1] : 0,
    chains: effect.chains,
    chainRange: effect.chainRange,
    falloff: effect.falloff,
    knockback: effect.knockback,
    bonus,
  };
}

/** The average hit on one enemy, with critical hits, shatter and damage over time. */
function averageHit(s) {
  return s.hit * (1 + s.crit) * (s.slow ? 1 + s.shatter : 1) * (1 + (s.dot?.share ?? 0));
}

/** Damage per second against a single enemy (a boss, an elite). */
export function singleDps(s) {
  return averageHit(s) * s.attacksPerSecond;
}

/** Damage per second against a group: five enemies close together. */
export function groupDps(s) {
  let hits;
  if (s.melee) hits = Math.min(s.targets, s.arc >= 200 ? 5 : s.arc >= 90 ? 3 : 2);
  else hits = s.beam ? 3 : Math.min(s.targets, 5) + Math.min(s.pierce, 2) * 0.7;
  if (s.splash) hits += Math.min(3, 5 - hits) * s.splash.share;
  for (let i = 1; i <= Math.min(s.chains, 4); i += 1) hits += s.falloff ** i;
  return averageHit(s) * hits * s.attacksPerSecond;
}

/** Big numbers short: 950, 12.4k, 3.1M. */
export function short(n) {
  const x = Math.round(n);
  if (x < 1e4) return String(x);
  for (const [v, unit] of [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'k'],
  ]) {
    if (x >= v) return `${(x / v).toFixed(x / v < 100 ? 1 : 0).replace(/\.0$/, '')}${unit}`;
  }
  return String(x);
}

const pct = (x) => `${Math.round(x * 100)} %`;

/** What the weapon does besides damage, as short rows: [{ label, value, special? }]. */
function extras(s) {
  const rows = [];
  if (s.targets > 1) rows.push({ label: s.melee ? 'Enemies hit per swing' : 'Enemies hit at once', value: s.targets, key: 'targets' });
  if (s.melee && s.arc >= 360) rows.push({ label: 'Swing', value: 'all around', key: 'arc' });
  if (s.splash) {
    rows.push({ label: s.melee ? 'Shockwave radius' : 'Splash radius', value: `${s.splash.radius.toFixed(2)} m`, key: 'splashR' });
    rows.push({ label: s.melee ? 'Shockwave damage' : 'Splash damage', value: Math.round(s.hit * s.splash.share), key: 'splashD' });
  }
  if (s.chains) rows.push({ label: 'Lightning jumps', value: s.chains, key: 'chains' });
  if (s.pierce) rows.push({ label: 'Enemies pierced', value: s.pierce, key: 'pierce' });
  if (s.beam) rows.push({ label: 'Beam', value: 'every enemy in line', key: 'beam' });
  if (s.slow) rows.push({ label: 'Slows enemies', value: pct(s.slow.factor), key: 'slow' });
  if (s.stun) rows.push({ label: 'Stops enemies', value: `${s.stun.toFixed(1)} s`, key: 'stun' });
  if (s.dot) rows.push({ label: { burn: 'Burning', poison: 'Poison', bleed: 'Bleeding' }[s.dot.kind], value: Math.round(s.hit * s.dot.share), key: 'dot' });
  if (s.shatter) rows.push({ label: 'Damage to slowed', value: `+${pct(s.shatter)}`, key: 'shatter' });
  if (s.crit) rows.push({ label: 'Critical hits', value: pct(s.crit), key: 'crit' });
  if (s.lifesteal) rows.push({ label: 'Heals from damage', value: `${(s.lifesteal * 100).toFixed(1).replace(/\.0$/, '')} %`, key: 'lifesteal' });
  if (s.melee || s.range > 9.5) rows.push({ label: s.melee ? 'Reach' : 'Range', value: `${s.range.toFixed(1)} m`, key: 'range' });
  if (s.block) rows.push({ label: 'Damage blocked', value: pct(s.block), key: 'block' });
  if (s.dodge) rows.push({ label: 'Dodge', value: pct(s.dodge), key: 'dodge' });
  return rows;
}

/** The two numbers that make weapons comparable, and a short safety line. */
export function weaponSummary(save, weapon) {
  const s = heroStats(save, { equipped: weapon });
  const safety = [s.melee ? `${s.range.toFixed(1)} m reach` : `${s.range.toFixed(0)} m range`];
  if (s.block) safety.push(`blocks ${pct(s.block)}`);
  if (s.dodge) safety.push(`dodges ${pct(s.dodge)}`);
  if (s.slow) safety.push('slows');
  if (s.stun) safety.push('stops');
  if (s.knockback) safety.push('pushes back');
  if (s.lifesteal) safety.push('heals');
  return { single: singleDps(s), group: groupDps(s), safety: safety.join(', ') };
}

/**
 * What the next upgrade of a weapon changes, row by row:
 * [{ label, now, next, special }] with formatted values. `special` marks a
 * step that improves the weapon's special (more targets, jumps, ...).
 */
export function upgradePreview(save, weapon) {
  const u = save.weapons[weapon];
  const tier = save.tiers?.[weapon] ?? 1;
  if (u === undefined || u >= upgradeCap(tier)) return null;
  const a = heroStats(save, { equipped: weapon, upgrade: u });
  const b = heroStats(save, { equipped: weapon, upgrade: u + 1 });
  const rows = [{ label: 'Damage per hit', now: a.hit, next: b.hit }];
  if (Math.abs(a.attacksPerSecond - b.attacksPerSecond) > 1e-6) rows.push({ label: 'Attacks per second', now: a.attacksPerSecond.toFixed(2), next: b.attacksPerSecond.toFixed(2) });
  // The weapon's specials, also one that only starts with this step (a second enemy per swing).
  const before = new Map(extras(a).map((r) => [r.key, r]));
  for (const n of extras(b)) {
    if (['range', 'crit', 'lifesteal', 'shatter'].includes(n.key)) continue;
    const r = before.get(n.key) ?? { value: n.key === 'targets' ? 1 : 0 };
    rows.push({ label: n.label, now: r.value, next: n.value, special: ['targets', 'chains', 'pierce'].includes(n.key) && r.value !== n.value });
  }
  rows.push({ label: 'One enemy, damage/s', now: Math.round(singleDps(a)), next: Math.round(singleDps(b)) });
  rows.push({ label: 'Groups, damage/s', now: Math.round(groupDps(a)), next: Math.round(groupDps(b)) });
  return rows;
}

/** A weapon's numbers as they are now: [{ label, value }]. */
export function weaponNumbers(save, weapon) {
  const s = heroStats(save, { equipped: weapon });
  return [
    { label: 'Damage per hit', value: s.hit },
    { label: 'Attacks per second', value: s.attacksPerSecond.toFixed(2) },
    ...extras(s).map(({ label, value }) => ({ label, value })),
    { label: 'One enemy, damage/s', value: Math.round(singleDps(s)) },
    { label: 'Groups, damage/s', value: Math.round(groupDps(s)) },
  ];
}

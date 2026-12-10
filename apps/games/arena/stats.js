// The hero's real numbers: level + equipment + weapon and its upgrade + perks.
// Used by the game (combat) and by the Hero screen (what an item or an
// upgrade changes, in concrete numbers).

import { playerStats } from './logic.js';
import { gearBonus } from './gear.js';
import { perkBonus } from './perks.js';
import { MAX_UPGRADE, isMelee, weaponEffect } from './weapons.js';

/**
 * save: { level, gear, weapons, equipped, perks }. Optional overrides:
 * { gear, equipped, upgrade, perks } to ask "what if".
 */
export function heroStats(save, overrides = {}) {
  const gear = overrides.gear ?? save.gear ?? {};
  const weapon = overrides.equipped ?? save.equipped;
  const upgrade = overrides.upgrade ?? save.weapons?.[weapon] ?? 0;
  const base = playerStats(save.level);
  const bonus = gearBonus(gear);
  const effect = weaponEffect(weapon, upgrade);
  const perk = perkBonus(overrides.perks ?? save.perks);
  const maxHp = Math.round(base.maxHp * (1 + bonus.health / 100) * (1 + perk.health / 100));
  const cooldown = (effect.cooldown * base.haste) / (1 + bonus.haste / 100) / (1 + perk.haste / 100);
  return {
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
    targets: effect.targets,
    splash: effect.splash && { ...effect.splash, radius: effect.splash.radius * (1 + perk.splash / 100) },
    // Perks that change rules in combat (game.js).
    crit: perk.crit / 100,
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

/** Rough damage per second, for comparing weapons (counts about two enemies close together). */
export function damagePerSecond(s) {
  let perAttack = s.hit * Math.min(s.targets, 2);
  if (s.splash) perAttack += s.hit * s.splash.share * 1.5;
  if (s.chains) for (let i = 1; i <= s.chains; i += 1) perAttack += s.hit * s.falloff ** i * 0.6;
  return perAttack * s.attacksPerSecond;
}

const pct = (x) => `${Math.round(x * 100)} %`;

/**
 * What the next upgrade of a weapon changes, row by row:
 * [{ label, now, next, special }] with formatted values. `special` marks a
 * step that improves the weapon's special (more targets, jumps, ...).
 */
export function upgradePreview(save, weapon) {
  const u = save.weapons[weapon];
  if (u === undefined || u >= MAX_UPGRADE) return null;
  const a = heroStats(save, { equipped: weapon, upgrade: u });
  const b = heroStats(save, { equipped: weapon, upgrade: u + 1 });
  const rows = [{ label: 'Damage per hit', now: a.hit, next: b.hit }];
  if (Math.abs(a.attacksPerSecond - b.attacksPerSecond) > 1e-6) rows.push({ label: 'Attacks per second', now: a.attacksPerSecond.toFixed(2), next: b.attacksPerSecond.toFixed(2) });
  if (a.targets > 1 || b.targets > 1) rows.push({ label: a.melee ? 'Enemies hit per swing' : 'Enemies hit at once', now: a.targets, next: b.targets, special: a.targets !== b.targets });
  if (a.splash) {
    rows.push({ label: a.melee ? 'Shockwave radius' : 'Splash radius', now: `${a.splash.radius.toFixed(2)} m`, next: `${b.splash.radius.toFixed(2)} m` });
    rows.push({ label: a.melee ? 'Shockwave damage' : 'Splash damage', now: Math.round(a.hit * a.splash.share), next: Math.round(b.hit * b.splash.share) });
  }
  if (a.chains || b.chains) rows.push({ label: 'Lightning jumps', now: a.chains, next: b.chains, special: a.chains !== b.chains });
  if (a.block || b.block) rows.push({ label: 'Damage blocked', now: pct(a.block), next: pct(b.block) });
  rows.push({ label: 'Damage per second', now: Math.round(damagePerSecond(a)), next: Math.round(damagePerSecond(b)) });
  return rows;
}

/** A weapon's numbers as they are now (for a fully upgraded weapon): [{ label, value }]. */
export function weaponNumbers(save, weapon) {
  const s = heroStats(save, { equipped: weapon });
  const rows = [
    { label: 'Damage per hit', value: s.hit },
    { label: 'Attacks per second', value: s.attacksPerSecond.toFixed(2) },
  ];
  if (s.targets > 1) rows.push({ label: s.melee ? 'Enemies hit per swing' : 'Enemies hit at once', value: s.targets });
  if (s.splash) {
    rows.push({ label: s.melee ? 'Shockwave radius' : 'Splash radius', value: `${s.splash.radius.toFixed(2)} m` });
    rows.push({ label: s.melee ? 'Shockwave damage' : 'Splash damage', value: Math.round(s.hit * s.splash.share) });
  }
  if (s.chains) rows.push({ label: 'Lightning jumps', value: s.chains });
  if (s.block) rows.push({ label: 'Damage blocked', value: pct(s.block) });
  rows.push({ label: 'Damage per second', value: Math.round(damagePerSecond(s)) });
  return rows;
}

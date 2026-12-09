// The hero's real numbers: level + equipment + staff and its upgrade.
// Used by the game (combat) and by the Hero screen (what an item or an
// upgrade changes, in concrete numbers).

import { playerStats } from './logic.js';
import { gearBonus } from './gear.js';
import { MAX_UPGRADE, weaponEffect } from './weapons.js';

/**
 * save: { level, gear, weapons, equipped }. Optional overrides: { gear,
 * equipped, upgrade } to ask "what if".
 */
export function heroStats(save, overrides = {}) {
  const gear = overrides.gear ?? save.gear ?? {};
  const staff = overrides.equipped ?? save.equipped;
  const upgrade = overrides.upgrade ?? save.weapons?.[staff] ?? 0;
  const base = playerStats(save.level);
  const bonus = gearBonus(gear);
  const effect = weaponEffect(staff, upgrade);
  const maxHp = Math.round(base.maxHp * (1 + bonus.health / 100));
  const cooldown = (effect.cooldown * base.haste) / (1 + bonus.haste / 100);
  return {
    maxHp,
    hit: Math.max(1, Math.round(base.damage * effect.damage * (1 + bonus.power / 100))),
    cooldown,
    attacksPerSecond: 1 / cooldown,
    speed: base.speed * (1 + bonus.speed / 100),
    regen: maxHp * 0.015 * (1 + bonus.regen / 100),
    luck: bonus.luck,
    targets: effect.targets,
    splash: effect.splash,
    chains: effect.chains,
    chainRange: effect.chainRange,
    falloff: effect.falloff,
    bonus,
  };
}

/** Rough damage per second, for comparing staffs. */
export function damagePerSecond(s) {
  let perAttack = s.hit * s.targets;
  if (s.splash) perAttack += s.hit * s.splash.share * 1.5; // about one and a half more enemies in the splash
  if (s.chains) for (let i = 1; i <= s.chains; i += 1) perAttack += s.hit * s.falloff ** i * 0.6;
  return perAttack * s.attacksPerSecond;
}

/**
 * What the next upgrade of a staff changes, row by row:
 * [{ label, now, next, special }] with formatted values. `special` marks a
 * step that improves the staff's special (more targets, jumps, ...).
 */
export function upgradePreview(save, staff) {
  const u = save.weapons[staff];
  if (u === undefined || u >= MAX_UPGRADE) return null;
  const a = heroStats(save, { equipped: staff, upgrade: u });
  const b = heroStats(save, { equipped: staff, upgrade: u + 1 });
  const rows = [{ label: 'Damage per hit', now: a.hit, next: b.hit }];
  if (Math.abs(a.attacksPerSecond - b.attacksPerSecond) > 1e-6) rows.push({ label: 'Attacks per second', now: a.attacksPerSecond.toFixed(2), next: b.attacksPerSecond.toFixed(2) });
  if (a.targets !== b.targets || staff === 'twin') rows.push({ label: 'Enemies hit at once', now: a.targets, next: b.targets, special: a.targets !== b.targets });
  if (a.splash) {
    rows.push({ label: 'Splash radius', now: `${a.splash.radius.toFixed(2)} m`, next: `${b.splash.radius.toFixed(2)} m` });
    rows.push({ label: 'Splash damage', now: Math.round(a.hit * a.splash.share), next: Math.round(b.hit * b.splash.share) });
  }
  if (a.chains || b.chains) rows.push({ label: 'Lightning jumps', now: a.chains, next: b.chains, special: a.chains !== b.chains });
  rows.push({ label: 'Damage per second', now: Math.round(damagePerSecond(a)), next: Math.round(damagePerSecond(b)) });
  return rows;
}

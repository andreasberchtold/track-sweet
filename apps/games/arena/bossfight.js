// A boss fight. Stepping into the boss's ring of stones seals it with a
// glowing barrier: no running away, no kiting the boss across the map. The
// boss fights in three phases (at two thirds and one third of its health it
// gets faster and attacks more often) and uses the moves of its kit, each one
// shown on the ground before it lands:
//   slam      a red circle under the hero fills up, then the ground breaks
//   charge    a strip from the boss towards the hero fills, then it dashes;
//             a boss that charges into nothing is dazed and takes more damage
//   nova      a big circle around the boss: step away before it bursts
//   burst     shots in every direction; volley: a fan of shots at the hero
//   summon    a few of the world's enemies join the fight
//   teleport  the boss vanishes and appears elsewhere in the ring
// Slams can leave pools (sand, ice, ghost fire, lava) that slow or burn.
//
// The kit comes from the world's boss: { moves: [{ type, phase, count? }],
// summon: kind id, pool: { colour, slow?, burn? } }.

import { slamWarning } from './models.js';

const INTERVAL = [4.2, 3.4, 2.7]; // seconds between moves, per phase
const POOL_TIME = 7;

export function createBossFight(ctx) {
  const { THREE, scene, boss, center, radius, kit } = ctx;
  const colour = ctx.colour;
  let active = false;
  let phase = 1;
  let moveIn = 2;
  let next = 0; // which move of the kit comes next
  const warnings = []; // telegraphs: { group, fill, age, warn, land() }
  const pools = []; // { mesh, x, z, r, age }
  const adds = [];
  let charge = null; // { dx, dz, left, hit }

  // The barrier: a glowing wall around the ring, and a line on the ground.
  const barrier = new THREE.Group();
  const wallMat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.4, radius + 0.4, 3.2, 56, 1, true), wallMat);
  wall.position.y = 1.6;
  const line = new THREE.Mesh(new THREE.RingGeometry(radius + 0.2, radius + 0.6, 56), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.05;
  barrier.add(wall, line);
  barrier.position.set(center.x, 0, center.z);
  barrier.visible = false;
  scene.add(barrier);

  const hero = () => ctx.hero();
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const speedUp = () => 1 + 0.15 * (phase - 1);

  function start() {
    if (active) return;
    active = true;
    phase = 1;
    moveIn = 2.2;
    next = 0;
    boss.baseSpeed ??= boss.speed;
    boss.speed = boss.baseSpeed;
    boss.state = 'chase';
    barrier.visible = true;
    ctx.banner(boss.name);
    ctx.sfx.slam();
  }

  function clear() {
    for (const w of warnings) remove(w.group);
    for (const p of pools) remove(p.mesh);
    warnings.length = pools.length = 0;
    for (const a of adds) ctx.removeEnemy(a);
    adds.length = 0;
    charge = null;
    boss.busy = 0;
    boss.dazed = 0;
    barrier.visible = false;
    active = false;
  }

  /** The hero fell: the boss goes home and recovers. */
  function reset() {
    clear();
    boss.speed = boss.baseSpeed ?? boss.speed;
    if (boss.hp > 0) {
      boss.hp = boss.maxHp;
      boss.x = boss.homeX;
      boss.z = boss.homeZ;
      boss.state = 'idle';
    }
  }

  function remove(obj) {
    scene.remove(obj);
    obj.traverse((m) => {
      if (m.isMesh) {
        m.geometry.dispose();
        m.material.dispose();
      }
    });
  }

  function update(dt) {
    if (!active) return;
    if (boss.hp <= 0) {
      clear();
      return;
    }
    wallMat.opacity = 0.18 + Math.sin(performance.now() / 300) * 0.06;

    // Phases.
    const share = boss.hp / boss.maxHp;
    const want = share < 1 / 3 ? 3 : share < 2 / 3 ? 2 : 1;
    if (want > phase) {
      phase = want;
      boss.speed = (boss.baseSpeed ?? boss.speed) * speedUp();
      ctx.banner(phase === 2 ? `${boss.name} is furious!` : `${boss.name} is desperate!`);
      ctx.shake();
      if (kit.summon) summon(phase === 2 ? 2 : 3);
      moveIn = Math.min(moveIn, 1.2);
    }

    boss.dazed = Math.max(0, (boss.dazed ?? 0) - dt);
    boss.busy = Math.max(0, (boss.busy ?? 0) - dt);

    // The next move.
    moveIn -= dt;
    if (moveIn <= 0 && !boss.busy && !charge) {
      const moves = kit.moves.filter((m) => m.phase <= phase);
      const move = moves[next % moves.length];
      next += 1 + (Math.random() < 0.3 ? 1 : 0); // not always the same order
      perform(move);
      moveIn = INTERVAL[phase - 1];
    }

    updateCharge(dt);

    // Telegraphs: fill up, then land.
    for (const w of [...warnings]) {
      w.age += dt;
      const t = Math.min(1, w.age / w.warn);
      w.fill.scale.setScalar(Math.max(0.01, w.kind === 'line' ? 1 : t));
      if (w.kind === 'line') w.fill.scale.set(1, Math.max(0.01, t), 1);
      w.fill.material.opacity = 0.18 + t * 0.32;
      if (w.age >= w.warn) {
        w.land();
        remove(w.group);
        warnings.splice(warnings.indexOf(w), 1);
      }
    }

    // Pools: slow or burn while the hero stands in them.
    const me = hero();
    for (const p of [...pools]) {
      p.age += dt;
      p.mesh.material.opacity = 0.55 * Math.min(1, (POOL_TIME - p.age) / 1.2) + Math.sin(p.age * 4) * 0.05;
      if (dist(me, p) < p.r) {
        if (kit.pool.slow) ctx.slowHero(kit.pool.slow, 0.25);
        if (kit.pool.burn) {
          p.tick = (p.tick ?? 0) + dt;
          if (p.tick >= 0.5) {
            p.tick = 0;
            ctx.hurt(Math.max(1, Math.round(boss.damage * kit.pool.burn)));
          }
        }
      }
      if (p.age >= POOL_TIME) {
        remove(p.mesh);
        pools.splice(pools.indexOf(p), 1);
      }
    }
  }

  // ---- moves ------------------------------------------------------------------

  function perform(move) {
    const me = hero();
    const quick = 1 - 0.12 * (phase - 1); // later phases warn a little shorter
    switch (move.type) {
      case 'slam': {
        const at = { x: me.x, z: me.z };
        circle(at, 3.2, 1.25 * quick, () => {
          if (dist(hero(), at) < 3.2 + 0.2) ctx.hurt(boss.slamDamage);
          ctx.ring(at, colour, 3.8, 0.45);
          ctx.shake();
          ctx.sfx.slam();
          if (kit.pool) pool(at, 2.4);
        });
        break;
      }
      case 'nova': {
        boss.busy = 1.7 * quick;
        circle(boss, 6.2, 1.6 * quick, () => {
          if (dist(hero(), boss) < 6.4) ctx.hurt(Math.round(boss.slamDamage * 1.2));
          ctx.ring(boss, colour, 7, 0.55);
          ctx.shake();
          ctx.sfx.slam();
        });
        break;
      }
      case 'charge':
        startCharge(0.95 * quick);
        break;
      case 'burst': {
        const n = (move.count ?? 12) + (phase - 1) * 3;
        const offset = Math.random() * Math.PI * 2;
        boss.busy = 0.6;
        for (let i = 0; i < n; i += 1) {
          const a = offset + (i / n) * Math.PI * 2;
          ctx.shoot({ x: boss.x, z: boss.z, dx: Math.cos(a), dz: Math.sin(a), speed: 6.5, damage: Math.round(boss.damage * 0.8), range: radius * 2.2 });
        }
        ctx.sfx.slam();
        break;
      }
      case 'volley': {
        const base = Math.atan2(me.z - boss.z, me.x - boss.x);
        const n = (move.count ?? 5) + (phase - 1);
        for (let i = 0; i < n; i += 1) {
          const a = base + (i - (n - 1) / 2) * 0.2;
          setTimeout(() => active && ctx.shoot({ x: boss.x, z: boss.z, dx: Math.cos(a), dz: Math.sin(a), speed: 10, damage: Math.round(boss.damage * 0.75), range: radius * 2.2 }), i * 70);
        }
        break;
      }
      case 'summon':
        summon(move.count ?? 2);
        break;
      case 'teleport': {
        ctx.ring(boss, colour, 2.5, 0.4);
        for (let tries = 0; tries < 20; tries += 1) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * (radius - 2);
          const p = { x: center.x + Math.cos(a) * r, z: center.z + Math.sin(a) * r };
          if (dist(p, me) > 5) {
            boss.x = p.x;
            boss.z = p.z;
            break;
          }
        }
        ctx.ring(boss, colour, 2.5, 0.4);
        boss.busy = 0.5;
        break;
      }
      default:
    }
  }

  function circle(at, r, warn, land) {
    const t = slamWarning(r);
    t.group.position.set(at.x, 0, at.z);
    scene.add(t.group);
    warnings.push({ group: t.group, fill: t.fill, age: 0, warn, land, kind: 'circle' });
  }

  function startCharge(warn) {
    const me = hero();
    let dx = me.x - boss.x;
    let dz = me.z - boss.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const length = Math.min(radius * 1.9, d + 4);
    boss.busy = warn + 1;
    boss.facing = Math.atan2(dx, dz);
    // A strip on the ground from the boss towards the hero.
    const group = new THREE.Group();
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(2.8, length), new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    const fillGeo = new THREE.PlaneGeometry(2.8, length);
    fillGeo.translate(0, length / 2, 0);
    const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
    edge.position.y = length / 2;
    const strip = new THREE.Group();
    strip.add(edge, fill);
    strip.rotation.x = -Math.PI / 2;
    strip.position.y = 0.06;
    group.add(strip);
    group.position.set(boss.x, 0, boss.z);
    group.rotation.y = Math.atan2(dx, dz) + Math.PI;
    scene.add(group);
    warnings.push({
      group,
      fill,
      age: 0,
      warn,
      kind: 'line',
      land: () => {
        charge = { dx, dz, left: length, hit: false };
        ctx.sfx.swing();
      },
    });
  }

  function updateCharge(dt) {
    if (!charge) return;
    const step = Math.min(charge.left, 22 * dt);
    boss.x += charge.dx * step;
    boss.z += charge.dz * step;
    charge.left -= step;
    boss.busy = Math.max(boss.busy, 0.1);
    if (!charge.hit && dist(hero(), boss) < boss.radius + 0.9) {
      charge.hit = true;
      ctx.hurt(Math.round(boss.damage * 1.7));
      ctx.shake();
    }
    // Stops at the barrier.
    const fromCenter = dist(boss, center);
    if (fromCenter > radius - boss.radius * 0.6) {
      const k = (radius - boss.radius * 0.6) / fromCenter;
      boss.x = center.x + (boss.x - center.x) * k;
      boss.z = center.z + (boss.z - center.z) * k;
      charge.left = 0;
    }
    if (charge.left <= 0) {
      if (!charge.hit) {
        // Charged into nothing: dazed for a moment, and easier to hurt.
        boss.dazed = 1.6;
        boss.busy = 1.6;
        ctx.ring(boss, '#ffe14d', 1.6, 0.5);
        ctx.banner('Dazed!');
      }
      charge = null;
    }
  }

  function summon(count) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const e = ctx.spawn(kit.summon, boss.x + Math.cos(a) * 3, boss.z + Math.sin(a) * 3, Math.max(1, boss.level - 6));
      if (e) adds.push(e);
    }
    ctx.ring(boss, colour, 3.5, 0.5);
  }

  function pool(at, r) {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(r, 28),
      new THREE.MeshBasicMaterial({ color: kit.pool.colour, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, 0.045, at.z);
    scene.add(mesh);
    pools.push({ mesh, x: at.x, z: at.z, r, age: 0 });
  }

  return {
    get active() {
      return active;
    },
    get phase() {
      return phase;
    },
    adds,
    start,
    update,
    reset,
    clear,
    /** Keep a body inside the ring while the fight lasts. */
    confine(p, r) {
      const d = dist(p, center);
      const limit = radius - r;
      if (d > limit) {
        p.x = center.x + ((p.x - center.x) / d) * limit;
        p.z = center.z + ((p.z - center.z) / d) * limit;
      }
    },
    dispose() {
      clear();
      remove(barrier);
    },
  };
}

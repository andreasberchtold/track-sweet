// A boss fight. Stepping into the boss's ring of stones seals it with a
// glowing barrier: no running away, no kiting the boss across the map. The
// boss fights in three phases (at two thirds and one third of its health it
// gets faster, attacks more often and opens the new phase with one of its
// new moves). Moves come in a shuffled order, never the same one twice in a
// row, and each is shown on the ground before it lands:
//   slam      a red circle under the hero fills up, then the ground breaks
//   charge    a strip from the boss towards the hero fills, then it dashes;
//             a boss that charges into nothing is dazed, one that charges
//             into a prop smashes it and is stunned for longer
//   nova      a big circle around the boss: step away before it bursts
//   burst     shots in every direction; volley: a fan of shots at the hero
//   summon    a few of the world's enemies join the fight (the Bog Lich's
//             climb out of the graves)
//   teleport  the boss vanishes and appears elsewhere in the ring
//   thorns    lines of thorns burst out of the ground from the boss
//   sweep     a beam turns around the boss: hide behind a pillar
//   rain      icicles, rocks or meteors fall on circles all over the ring
//   breath    a cone in front of the boss: frost that hurts and slows
//   orbs      slow ghostly orbs follow the hero until they burst
//   eruption  every vent in the ring erupts around itself
//   lavaring  the edge of the ring turns to lava for a while: stay in the middle
// Slams (and meteors) can leave pools (sand, ice, ghost fire, lava) that slow
// or burn. Props in the ring (worlds/arenas.js) stop shots, beams and breath.
//
// The kit comes from the world's boss: { moves: [{ type, phase, count?, pool? }],
// summon: kind id, summonFrom: 'props'?, pool: { colour, slow?, burn? } }.

import { disposeObject, slamWarning } from './models.js';

const INTERVAL = [4.0, 3.3, 2.6]; // seconds between moves, per phase
const POOL_TIME = 7;

export function createBossFight(ctx) {
  const { THREE, scene, boss, center, radius, kit } = ctx;
  const colour = ctx.colour;
  const props = ctx.props ?? []; // { x, z, r, kind, broken } (worlds/arenas.js)
  let active = false;
  let phase = 1;
  let moveIn = 2;
  let lastMove = null;
  let opener = null; // the move that opens a new phase
  const warnings = []; // telegraphs: { group, fill, age, warn, land(), kind }
  const pools = []; // { mesh, x, z, r, age }
  const hazards = []; // things that last a while: { update(dt) -> still going?, dispose() }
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
  const standing = () => props.filter((p) => !p.broken);
  const angleDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  /** Is there a standing prop between two points? (Cover from shots, beams and breath.) */
  function covered(from, to) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    return standing().some((p) => {
      const t = ((p.x - from.x) * dx + (p.z - from.z) * dz) / len;
      if (t <= 0 || t >= len) return false;
      return Math.abs((p.x - from.x) * dz - (p.z - from.z) * dx) / len < p.r + 0.1;
    });
  }

  function start() {
    if (active) return;
    active = true;
    phase = 1;
    moveIn = 2.2;
    lastMove = null;
    opener = null;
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
    for (const z of hazards) z.dispose();
    warnings.length = pools.length = hazards.length = 0;
    for (const a of adds) ctx.removeEnemy(a);
    adds.length = 0;
    charge = null;
    boss.busy = 0;
    boss.dazed = 0;
    for (const p of props) p.heat = 0;
    barrier.visible = false;
    active = false;
  }

  /** The hero fell: the boss goes home and recovers, and the ring is whole again. */
  function reset() {
    clear();
    ctx.restoreProps?.();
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
    disposeObject(obj);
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
      opener = kit.moves.find((m) => m.phase === phase && m.type !== 'summon') ?? null;
      moveIn = Math.min(moveIn, 1.2);
    }

    boss.dazed = Math.max(0, (boss.dazed ?? 0) - dt);
    boss.busy = Math.max(0, (boss.busy ?? 0) - dt);

    // The next move.
    moveIn -= dt;
    if (moveIn <= 0 && !boss.busy && !charge) {
      const move = opener ?? pick();
      opener = null;
      lastMove = move;
      perform(move);
      moveIn = INTERVAL[phase - 1];
    }

    updateCharge(dt);

    // Telegraphs: fill up, then land. Some wait their turn (age below 0).
    for (const w of [...warnings]) {
      w.age += dt;
      w.group.visible = w.age >= 0;
      if (w.age < 0) continue;
      const t = Math.min(1, w.age / w.warn);
      if (w.kind === 'line') w.fill.scale.set(1, Math.max(0.01, t), 1);
      else if (w.kind !== 'flash') w.fill.scale.setScalar(Math.max(0.01, t));
      w.fill.material.opacity = 0.18 + t * 0.32;
      w.during?.(t);
      if (w.age >= w.warn) {
        w.land();
        remove(w.group);
        warnings.splice(warnings.indexOf(w), 1);
      }
    }

    for (const z of [...hazards]) {
      if (!z.update(dt)) {
        z.dispose();
        hazards.splice(hazards.indexOf(z), 1);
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

  /** A move of this phase or earlier, at random, never the one just done; this phase's moves a little likelier. */
  function pick() {
    const moves = kit.moves.filter((m) => m.phase <= phase);
    const options = moves.length > 1 ? moves.filter((m) => m !== lastMove) : moves;
    const weight = (m) => (m.phase === phase ? 1.5 : 1);
    let r = Math.random() * options.reduce((n, m) => n + weight(m), 0);
    return options.find((m) => (r -= weight(m)) < 0) ?? options[0];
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
          if (dist(p, me) > 5 && standing().every((q) => dist(p, q) > q.r + boss.radius)) {
            boss.x = p.x;
            boss.z = p.z;
            break;
          }
        }
        ctx.ring(boss, colour, 2.5, 0.4);
        boss.busy = 0.5;
        break;
      }
      case 'thorns':
        thorns((move.count ?? 3) + (phase - 1), quick);
        break;
      case 'sweep':
        sweep(quick);
        break;
      case 'rain':
        rain((move.count ?? 6) + (phase - 1) * 2, quick, move.pool, move.shape);
        break;
      case 'breath':
        breath(quick);
        break;
      case 'orbs':
        orbs((move.count ?? 2) + (phase - 1));
        break;
      case 'eruption':
        if (standing().some((p) => p.kind === 'vent')) eruption(quick);
        else rain(6, quick, true, 'meteor');
        break;
      case 'lavaring':
        lavaRing();
        break;
      default:
    }
  }

  function circle(at, r, warn, land, delay = 0) {
    const t = slamWarning(r);
    t.group.position.set(at.x, 0, at.z);
    t.group.visible = delay <= 0;
    scene.add(t.group);
    const w = { group: t.group, fill: t.fill, age: -delay, warn, land, kind: 'circle' };
    warnings.push(w);
    return w;
  }

  /** A strip on the ground from a point along (dx, dz) that fills up, then lands. */
  function strip(from, dx, dz, length, width, warn, land) {
    const group = new THREE.Group();
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    const fillGeo = new THREE.PlaneGeometry(width, length);
    fillGeo.translate(0, length / 2, 0);
    const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
    edge.position.y = length / 2;
    const flat = new THREE.Group();
    flat.add(edge, fill);
    flat.rotation.x = -Math.PI / 2;
    flat.position.y = 0.06;
    group.add(flat);
    group.position.set(from.x, 0, from.z);
    group.rotation.y = Math.atan2(dx, dz) + Math.PI;
    scene.add(group);
    warnings.push({ group, fill, age: 0, warn, kind: 'line', land });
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
    strip(boss, dx, dz, length, 2.8, warn, () => {
      charge = { dx, dz, left: length, hit: false };
      ctx.sfx.swing();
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
    // Into a prop: it breaks, and the boss is stunned.
    const prop = standing().find((p) => dist(p, boss) < boss.radius + p.r + 0.25);
    if (prop) {
      ctx.breakProp(prop);
      boss.dazed = 2.8;
      boss.busy = 2.8;
      ctx.ring(prop, '#ffe14d', 2.4, 0.6);
      ctx.shake();
      ctx.sfx.slam();
      ctx.banner('Stunned!');
      charge = null;
      return;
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

  /** Lines of thorns from the boss, one of them at the hero; spikes burst up along them. */
  function thorns(n, quick) {
    const me = hero();
    const base = Math.atan2(me.z - boss.z, me.x - boss.x);
    const from = { x: boss.x, z: boss.z };
    const length = radius * 1.7;
    boss.busy = 1.2 * quick;
    for (let i = 0; i < n; i += 1) {
      const a = base + (i / n) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      strip(from, dx, dz, length, 1.4, 1.05 * quick, () => {
        const h = hero();
        const t = (h.x - from.x) * dx + (h.z - from.z) * dz;
        if (t > 0 && t < length && Math.abs((h.x - from.x) * dz - (h.z - from.z) * dx) < 0.7 + 0.4) ctx.hurt(Math.round(boss.damage * 1.2));
        spikes(from, dx, dz, length);
      });
    }
    ctx.sfx.swing();
  }

  function spikes(from, dx, dz, length) {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: '#5a7a34', flatShading: true });
    const geo = new THREE.ConeGeometry(0.22, 1.3, 5);
    for (let d = 1; d < length; d += 0.9) {
      const m = new THREE.Mesh(geo, material);
      m.position.set(from.x + dx * d + (Math.random() - 0.5) * 0.4, 0, from.z + dz * d + (Math.random() - 0.5) * 0.4);
      m.rotation.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
      group.add(m);
    }
    scene.add(group);
    let age = 0;
    hazards.push({
      update(dt) {
        age += dt;
        const rise = age < 0.15 ? age / 0.15 : age > 0.7 ? Math.max(0, 1 - (age - 0.7) / 0.3) : 1;
        for (const m of group.children) m.position.y = -0.7 + rise * 1.1;
        return age < 1;
      },
      dispose: () => remove(group),
    });
  }

  /** A beam that turns around the boss, through the hero: props block it. */
  function sweep(quick) {
    const me = hero();
    const dir = Math.random() < 0.5 ? 1 : -1;
    const toHero = Math.atan2(me.z - boss.z, me.x - boss.x);
    const startAt = toHero - dir * 0.7;
    const total = Math.PI * 1.15;
    const time = 3.4;
    const length = radius * 2;
    const width = 1.3;
    boss.busy = 0.9 * quick + time;
    strip(boss, Math.cos(startAt), Math.sin(startAt), length, width, 0.9 * quick, () => {
      const geo = new THREE.BoxGeometry(length, 0.5, width);
      geo.translate(length / 2, 1.1, 0);
      const material = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
      const beam = new THREE.Mesh(geo, material);
      const core = new THREE.Mesh(new THREE.BoxGeometry(length, 0.18, 0.35).translate(length / 2, 1.1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      const group = new THREE.Group();
      group.add(beam, core);
      scene.add(group);
      let age = 0;
      let tick = 0;
      ctx.sfx.slam();
      hazards.push({
        update(dt) {
          age += dt;
          const a = startAt + dir * total * Math.min(1, age / time);
          group.position.set(boss.x, 0, boss.z);
          group.rotation.y = -a;
          material.opacity = 0.6 + Math.sin(age * 30) * 0.15;
          tick -= dt;
          const h = hero();
          const d = dist(h, boss);
          const off = Math.atan2(h.z - boss.z, h.x - boss.x);
          const across = d * Math.sin(angleDiff(off, a));
          if (tick <= 0 && d < length && angleDiff(off, a) < Math.PI / 2 && across < width / 2 + 0.4 && !covered(boss, h)) {
            tick = 0.3;
            ctx.hurt(Math.round(boss.damage * 0.55));
          }
          return age < time;
        },
        dispose: () => remove(group),
      });
    });
  }

  /** Icicles or meteors on circles all over the ring, one on the hero, one after the other. */
  function rain(n, quick, leavesPools, shape = 'icicle') {
    const me = hero();
    const spots = [{ x: me.x, z: me.z }];
    for (let tries = 0; spots.length < n && tries < n * 10; tries += 1) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (radius - 1.5);
      const p = { x: center.x + Math.cos(a) * r, z: center.z + Math.sin(a) * r };
      if (spots.every((q) => dist(p, q) > 2.6)) spots.push(p);
    }
    spots.forEach((at, i) => {
      const w = circle(
        at,
        1.7,
        1.15 * quick,
        () => {
          if (dist(hero(), at) < 1.9) ctx.hurt(Math.round(boss.damage * 1.1));
          ctx.ring(at, colour, 2.2, 0.35);
          ctx.sfx.slam();
          if (leavesPools && kit.pool) pool(at, 1.6);
        },
        i * 0.22,
      );
      // What falls: a shape that drops in the last moment.
      const looks = {
        icicle: () => [new THREE.ConeGeometry(0.3, 1.4, 5).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#dff6ff' })],
        meteor: () => [new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: '#ff8a3a' })],
        rock: () => [new THREE.DodecahedronGeometry(0.55, 0), new THREE.MeshStandardMaterial({ color: '#c9a87a', flatShading: true })],
      };
      const rock = new THREE.Mesh(...(looks[shape] ?? looks.icicle)());
      rock.visible = false;
      w.group.add(rock);
      w.during = (t) => {
        rock.visible = t > 0.55;
        rock.position.y = Math.max(0.3, 12 * (1 - (t - 0.55) / 0.45));
      };
    });
  }

  /** A cone of frost in front of the boss: hurts and slows; props block it. */
  function breath(quick) {
    const me = hero();
    const a = Math.atan2(me.z - boss.z, me.x - boss.x);
    const spread = Math.PI / 2.6;
    const r = 9;
    const at = { x: boss.x, z: boss.z };
    boss.busy = 1.3 * quick;
    boss.facing = Math.atan2(Math.cos(a), Math.sin(a));
    const group = new THREE.Group();
    const shape = (opacity) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24, -a - spread / 2, spread), new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      return m;
    };
    const edge = shape(0.18);
    const fill = shape(0.25);
    edge.position.y = 0.06;
    fill.position.y = 0.07;
    group.add(edge, fill);
    group.position.set(at.x, 0, at.z);
    scene.add(group);
    warnings.push({
      group,
      fill,
      age: 0,
      warn: 1.15 * quick,
      kind: 'circle',
      land: () => {
        const h = hero();
        const off = Math.atan2(h.z - at.z, h.x - at.x);
        if (dist(h, at) < r && angleDiff(off, a) < spread / 2 && !covered(at, h)) {
          ctx.hurt(Math.round(boss.damage * 1.3));
          ctx.slowHero(0.5, 2.2);
        }
        // The frost: a pale cone that fades.
        const mist = new THREE.Mesh(new THREE.CircleGeometry(r, 24, -a - spread / 2, spread), new THREE.MeshBasicMaterial({ color: '#dff6ff', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
        mist.rotation.x = -Math.PI / 2;
        mist.position.set(at.x, 0.3, at.z);
        scene.add(mist);
        let age = 0;
        hazards.push({
          update(dt) {
            age += dt;
            mist.material.opacity = 0.7 * (1 - age / 0.6);
            mist.position.y = 0.3 + age;
            return age < 0.6;
          },
          dispose: () => remove(mist),
        });
        ctx.sfx.slam();
      },
    });
  }

  /** Slow ghostly orbs that follow the hero and burst on touch (or on a prop, or after a while). */
  function orbs(n) {
    boss.busy = 0.8;
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const orb = new THREE.Group();
      orb.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' })));
      const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
      orb.add(halo);
      const p = { x: boss.x + Math.cos(a) * 1.5, z: boss.z + Math.sin(a) * 1.5, heading: a };
      orb.position.set(p.x, 1.2, p.z);
      scene.add(orb);
      let age = 0;
      hazards.push({
        update(dt) {
          age += dt;
          const h = hero();
          // Turn towards the hero, but only so fast: running sideways shakes them off.
          const want = Math.atan2(h.z - p.z, h.x - p.x);
          const diff = Math.atan2(Math.sin(want - p.heading), Math.cos(want - p.heading));
          p.heading += Math.max(-1.6 * dt, Math.min(1.6 * dt, diff));
          const speed = age < 0.6 ? 1.5 : 3.6;
          p.x += Math.cos(p.heading) * speed * dt;
          p.z += Math.sin(p.heading) * speed * dt;
          orb.position.set(p.x, 1.2 + Math.sin(age * 5) * 0.15, p.z);
          halo.scale.setScalar(1 + Math.sin(age * 8) * 0.12);
          if (dist(p, h) < 0.9) {
            ctx.hurt(Math.round(boss.damage * 1.3));
            ctx.ring(p, colour, 1.8, 0.35);
            return false;
          }
          if (standing().some((q) => dist(p, q) < q.r) || dist(p, center) > radius) {
            ctx.ring(p, colour, 1.2, 0.3);
            return false;
          }
          return age < 7;
        },
        dispose: () => remove(orb),
      });
    }
    ctx.sfx.swing();
  }

  /** Every vent erupts: a circle around each one, and lava where it was. */
  function eruption(quick) {
    boss.busy = 0.8;
    for (const vent of standing().filter((p) => p.kind === 'vent')) {
      const w = circle(vent, 2.8, 1.35 * quick, () => {
        vent.heat = 0;
        if (dist(hero(), vent) < 2.8 + 0.2) ctx.hurt(Math.round(boss.slamDamage * 0.9));
        ctx.ring(vent, colour, 3.4, 0.5);
        if (kit.pool) pool(vent, 2.2);
      });
      w.during = (t) => (vent.heat = t);
    }
    ctx.shake();
    ctx.sfx.slam();
  }

  /** The edge of the ring turns to lava for a while: only the middle is safe. */
  function lavaRing() {
    const inner = radius - 3.4;
    const ringGeo = () => new THREE.RingGeometry(inner, radius + 0.2, 64);
    const group = new THREE.Group();
    const fill = new THREE.Mesh(ringGeo(), new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.06;
    group.add(fill);
    group.position.set(center.x, 0, center.z);
    scene.add(group);
    ctx.banner('The ground is melting!');
    warnings.push({
      group,
      fill,
      age: 0,
      warn: 1.8,
      kind: 'flash',
      land: () => {
        const lava = new THREE.Mesh(ringGeo(), new THREE.MeshBasicMaterial({ color: kit.pool?.colour ?? '#ff6a2a', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
        lava.rotation.x = -Math.PI / 2;
        lava.position.set(center.x, 0.05, center.z);
        scene.add(lava);
        let age = 0;
        let tick = 0;
        hazards.push({
          update(dt) {
            age += dt;
            lava.material.opacity = Math.min(0.75, age * 2, (9 - age) * 0.75) + Math.sin(age * 5) * 0.05;
            tick -= dt;
            if (tick <= 0 && dist(hero(), center) > inner) {
              tick = 0.5;
              ctx.hurt(Math.max(1, Math.round(boss.damage * 0.45)));
            }
            return age < 9;
          },
          dispose: () => remove(lava),
        });
        ctx.shake();
      },
    });
  }

  function summon(count) {
    // From the graves, if the ring has them and the boss calls on them.
    const graves = kit.summonFrom === 'props' ? standing().sort(() => Math.random() - 0.5) : [];
    for (let i = 0; i < count; i += 1) {
      const grave = graves[i % (graves.length || 1)];
      const a = Math.random() * Math.PI * 2;
      const at = grave ? { x: grave.x + (center.x - grave.x) * 0.15, z: grave.z + (center.z - grave.z) * 0.15 } : { x: boss.x + Math.cos(a) * 3, z: boss.z + Math.sin(a) * 3 };
      const e = ctx.spawn(kit.summon, at.x, at.z, Math.max(1, boss.level - 6));
      if (e) adds.push(e);
      if (grave) ctx.ring(at, colour, 1.6, 0.5);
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
    /** For tests: the move last started, and how many things are in the ring right now. */
    get lastMove() {
      return lastMove?.type ?? null;
    },
    get busyWith() {
      return { warnings: warnings.length, hazards: hazards.length, pools: pools.length };
    },
    adds,
    start,
    update,
    reset,
    clear,
    perform: (type) => {
      const move = kit.moves.find((m) => m.type === type) ?? { type };
      lastMove = move;
      perform(move);
    },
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

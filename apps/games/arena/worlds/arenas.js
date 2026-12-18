// The floor and the props inside a boss's ring, one style per world:
//   forest   mossy paving, old tree stumps
//   desert   sandstone tiles round a sun disc, broken pillars
//   frozen   cracked ice, ice crystals
//   swamp    mud with a glowing rune circle, gravestones (the Bog Lich's
//            skeletons climb out of them)
//   volcano  obsidian with glowing cracks, basalt vents (they erupt)
// Props are cover: they stop the boss's shots and beams, and a boss that
// charges into one smashes it and is stunned. They stand again when a fight
// starts over. The floor is drawn on a canvas, once per world.

import { THREE, mat, mesh, seeded } from './common.js';

const STYLES = {
  forest: { prop: 'stump', count: 4 },
  desert: { prop: 'pillar', count: 4 },
  frozen: { prop: 'crystal', count: 4 },
  swamp: { prop: 'grave', count: 6 },
  volcano: { prop: 'vent', count: 4 },
};

/** Where the props stand: around the middle, never in the two ways in or where the boss waits. */
export function propSpots(center, entry, count) {
  const spots = [
    [6.2, 0.95],
    [6.2, -0.95],
    [6.2, 2.2],
    [6.2, -2.2],
    [8.4, 1.57],
    [8.4, -1.57],
  ];
  return spots.slice(0, count).map(([r, off]) => ({ x: center.x + Math.cos(entry + off) * r, z: center.z + Math.sin(entry + off) * r }));
}

/**
 * Builds the floor and props of a boss's ring. center: { x, z }, entry: the
 * angle of the way in (from the middle), radius: the ring's.
 * Returns { props: [{ x, z, r, kind, broken }], breakProp(prop), restore(), update(dt) };
 * the game keeps unbroken props among its obstacles.
 */
export function buildArena(scene, worldId, center, entry, radius) {
  const style = STYLES[worldId] ?? STYLES.forest;
  const rng = seeded(worldId.length * 31 + 7);
  const floor = arenaFloor(worldId, radius, rng);
  floor.mesh.position.set(center.x, 0.02, center.z);
  floor.mesh.rotation.z = entry; // the drawing turned so it faces the way in
  scene.add(floor.mesh);

  const props = propSpots(center, entry, style.count).map((p, i) => {
    const model = PROPS[style.prop](rng, i);
    model.group.position.set(p.x, 0, p.z);
    model.group.rotation.y = rng() * Math.PI * 2;
    scene.add(model.group);
    // What is left when it is smashed: a few chunks on the ground.
    const rubble = new THREE.Group();
    const chunk = mat(model.colour);
    for (let k = 0; k < 5; k += 1) {
      const a = (k / 5) * Math.PI * 2 + rng();
      const s = 0.18 + rng() * 0.2;
      const m = mesh(new THREE.DodecahedronGeometry(s, 0), chunk, Math.cos(a) * (0.4 + rng() * 0.5), s * 0.5, Math.sin(a) * (0.4 + rng() * 0.5));
      m.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      rubble.add(m);
    }
    rubble.position.copy(model.group.position);
    rubble.visible = false;
    scene.add(rubble);
    return { x: p.x, z: p.z, r: model.r, kind: style.prop, broken: false, group: model.group, rubble, glow: model.glow ?? null };
  });

  let time = 0;
  return {
    props,
    breakProp(prop) {
      prop.broken = true;
      prop.group.visible = false;
      prop.rubble.visible = true;
    },
    restore() {
      for (const p of props) {
        p.broken = false;
        p.group.visible = true;
        p.rubble.visible = false;
      }
    },
    /** Lava and runes glow up and down; vents about to erupt glow brighter (prop.heat 0..1). */
    update(dt) {
      time += dt;
      if (floor.pulse) floor.pulse.emissiveIntensity = 0.75 + Math.sin(time * 1.6) * 0.25;
      for (const p of props) if (p.glow) p.glow.emissiveIntensity = 0.8 + Math.sin(time * 2 + p.x) * 0.2 + (p.heat ?? 0) * 2.5;
    },
  };
}

// ---- the floor -------------------------------------------------------------------

const SIZE = 512;

/** A disc with a drawing on it, fading into the ground at the edge. */
function arenaFloor(worldId, radius, rng) {
  const colour = document.createElement('canvas');
  const light = document.createElement('canvas');
  colour.width = colour.height = light.width = light.height = SIZE;
  const g = colour.getContext('2d');
  const e = light.getContext('2d');
  e.fillStyle = '#000000';
  e.fillRect(0, 0, SIZE, SIZE);
  const c = SIZE / 2;
  const R = c - 4;
  (FLOORS[worldId] ?? FLOORS.forest)(g, e, c, R, rng);
  // Fade out at the edge.
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createRadialGradient(c, c, R * 0.82, c, c, R);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, SIZE, SIZE);
  const map = new THREE.CanvasTexture(colour);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const glows = worldId === 'volcano' || worldId === 'swamp';
  const material = new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: worldId === 'frozen' ? 0.25 : 0.95,
    metalness: worldId === 'frozen' ? 0.1 : 0,
    emissive: glows ? '#ffffff' : '#000000',
    emissiveMap: glows ? new THREE.CanvasTexture(light) : null,
  });
  if (material.emissiveMap) material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius + 0.4, 64), material);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  m.renderOrder = -1;
  return { mesh: m, pulse: glows ? material : null };
}

const FLOORS = {
  // Rings of flat stones with moss between them, a carved leaf in the middle.
  forest(g, e, c, R, rng) {
    g.fillStyle = '#4f6e38';
    g.fillRect(0, 0, SIZE, SIZE);
    for (let ring = 0, r = 30; r < R; ring += 1, r += 30) {
      const n = Math.round((Math.PI * 2 * r) / 34);
      for (let i = 0; i < n; i += 1) {
        if (rng() < 0.12) continue; // a stone missing here and there
        const a0 = (i / n) * Math.PI * 2 + ring * 0.3 + 0.03;
        const a1 = ((i + 1) / n) * Math.PI * 2 + ring * 0.3 - 0.03;
        const shade = 120 + Math.round(rng() * 40);
        g.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade + 10})`;
        g.beginPath();
        g.arc(c, c, r + 12, a0, a1);
        g.arc(c, c, r - 12, a1, a0, true);
        g.closePath();
        g.fill();
      }
    }
    g.fillStyle = '#8d8a96';
    g.beginPath();
    g.arc(c, c, 26, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#4a6b33';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(c, c + 18);
    g.quadraticCurveTo(c + 16, c, c, c - 18);
    g.quadraticCurveTo(c - 16, c, c, c + 18);
    g.stroke();
    moss(g, c, R, rng, 'rgba(90, 140, 60, 0.35)');
  },
  // Square sandstone tiles, worn, round a sun disc with rays; drifts of sand.
  desert(g, e, c, R, rng) {
    g.fillStyle = '#d8b880';
    g.fillRect(0, 0, SIZE, SIZE);
    const tile = 40;
    for (let x = 0; x < SIZE; x += tile) {
      for (let y = 0; y < SIZE; y += tile) {
        const shade = rng() * 30;
        g.fillStyle = `rgb(${200 + shade}, ${168 + shade}, ${112 + shade * 0.6})`;
        g.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      }
    }
    g.strokeStyle = '#a8763c';
    g.fillStyle = '#c98f3c';
    g.lineWidth = 6;
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * 52, c + Math.sin(a) * 52);
      g.lineTo(c + Math.cos(a) * (i % 2 ? 110 : 150), c + Math.sin(a) * (i % 2 ? 110 : 150));
      g.stroke();
    }
    g.beginPath();
    g.arc(c, c, 46, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(c, c, 46, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 26; i += 1) {
      const a = rng() * Math.PI * 2;
      const d = R * (0.35 + rng() * 0.6);
      const s = 30 + rng() * 60;
      const grad = g.createRadialGradient(c + Math.cos(a) * d, c + Math.sin(a) * d, 0, c + Math.cos(a) * d, c + Math.sin(a) * d, s);
      grad.addColorStop(0, 'rgba(226, 196, 140, 0.85)');
      grad.addColorStop(1, 'rgba(226, 196, 140, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, SIZE, SIZE);
    }
  },
  // A sheet of ice: blue-white, lighter towards the middle, cracked, snow at the rim.
  frozen(g, e, c, R, rng) {
    const grad = g.createRadialGradient(c, c, 0, c, c, R);
    grad.addColorStop(0, '#d9f3ff');
    grad.addColorStop(0.7, '#9fd2ec');
    grad.addColorStop(1, '#e8f4fa');
    g.fillStyle = grad;
    g.fillRect(0, 0, SIZE, SIZE);
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 22; i += 1) {
      let x = c + (rng() - 0.5) * R * 1.4;
      let y = c + (rng() - 0.5) * R * 1.4;
      let a = rng() * Math.PI * 2;
      g.lineWidth = 1 + rng() * 2.5;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 6; k += 1) {
        a += (rng() - 0.5) * 1.2;
        x += Math.cos(a) * (14 + rng() * 22);
        y += Math.sin(a) * (14 + rng() * 22);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.strokeStyle = 'rgba(70, 140, 190, 0.35)';
    g.lineWidth = 3;
    for (const r of [60, 120, 180]) {
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.stroke();
    }
  },
  // Dark mud with a glowing circle of runes.
  swamp(g, e, c, R, rng) {
    g.fillStyle = '#2f3a2c';
    g.fillRect(0, 0, SIZE, SIZE);
    moss(g, c, R, rng, 'rgba(20, 30, 20, 0.5)');
    for (const ctx of [g, e]) {
      ctx.strokeStyle = ctx === g ? '#5fd394' : '#7dffb0';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 5;
      for (const r of [150, 196]) {
        ctx.beginPath();
        ctx.arc(c, c, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Runes between the circles, a five-pointed star inside.
      ctx.lineWidth = 4;
      for (let i = 0; i < 20; i += 1) {
        const a = (i / 20) * Math.PI * 2;
        const x = c + Math.cos(a) * 173;
        const y = c + Math.sin(a) * 173;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        const kind = i % 4;
        ctx.moveTo(-8, -9);
        ctx.lineTo(kind === 0 ? 8 : 0, 9);
        ctx.lineTo(kind === 1 ? -8 : 8, -9);
        if (kind > 1) ctx.moveTo(-8, 0), ctx.lineTo(8, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i <= 5; i += 1) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI * 2) / 5;
        const x = c + Math.cos(a) * 140;
        const y = c + Math.sin(a) * 140;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  },
  // Black glassy rock split by glowing lava cracks.
  volcano(g, e, c, R, rng) {
    g.fillStyle = '#231d1f';
    g.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 90; i += 1) {
      g.fillStyle = `rgba(${60 + rng() * 30}, ${50 + rng() * 20}, ${55 + rng() * 20}, 0.5)`;
      const x = rng() * SIZE;
      const y = rng() * SIZE;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 20 + rng() * 30, y + rng() * 20);
      g.lineTo(x + rng() * 20, y + 20 + rng() * 30);
      g.fill();
    }
    for (const ctx of [g, e]) {
      ctx.strokeStyle = ctx === g ? '#ff7a2a' : '#ff6a1a';
      ctx.lineCap = 'round';
      const crack = (x, y, a, len, width) => {
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < len; k += 1) {
          a += (rng() - 0.5) * 0.9;
          x += Math.cos(a) * 16;
          y += Math.sin(a) * 16;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      // From the middle outwards, like a broken plate.
      for (let i = 0; i < 7; i += 1) crack(c, c, (i / 7) * Math.PI * 2 + rng() * 0.3, 13, 3.5);
      for (let i = 0; i < 10; i += 1) {
        const a = rng() * Math.PI * 2;
        const d = R * (0.3 + rng() * 0.5);
        crack(c + Math.cos(a) * d, c + Math.sin(a) * d, a + Math.PI / 2, 4, 2);
      }
    }
  },
};

function moss(g, c, R, rng, colour) {
  for (let i = 0; i < 40; i += 1) {
    const a = rng() * Math.PI * 2;
    const d = R * rng();
    const s = 10 + rng() * 40;
    g.fillStyle = colour;
    g.beginPath();
    g.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, s, s * (0.5 + rng() * 0.5), rng() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

// ---- the props -------------------------------------------------------------------

const PROPS = {
  stump(rng) {
    const group = new THREE.Group();
    const bark = mat('#5e4430');
    const wood = mat('#b58b5a');
    const h = 0.8 + rng() * 0.3;
    group.add(mesh(new THREE.CylinderGeometry(0.72, 0.85, h, 9), bark, 0, h / 2, 0));
    const top = mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.04, 9), wood, 0, h + 0.01, 0);
    group.add(top);
    group.add(mesh(new THREE.TorusGeometry(0.36, 0.03, 4, 12), mat('#8a6440'), 0, h + 0.04, 0).rotateX(Math.PI / 2));
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + rng();
      const root = mesh(new THREE.BoxGeometry(0.9, 0.26, 0.3), bark, Math.cos(a) * 0.85, 0.12, Math.sin(a) * 0.85);
      root.rotation.y = -a;
      root.rotation.z = 0.25;
      group.add(root);
    }
    // A tuft of moss and a mushroom on top.
    group.add(mesh(new THREE.SphereGeometry(0.22, 6, 4), mat('#5f8f3f'), 0.25, h + 0.05, 0.1));
    group.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.18, 5), mat('#f2e6d0'), -0.3, h + 0.09, -0.15), mesh(new THREE.SphereGeometry(0.12, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat('#d8443a'), -0.3, h + 0.17, -0.15));
    return { group, r: 0.95, colour: '#5e4430' };
  },
  pillar(rng) {
    const group = new THREE.Group();
    const stone = mat('#d3b27c');
    const h = 1.6 + rng() * 1.3;
    group.add(mesh(new THREE.BoxGeometry(1.5, 0.35, 1.5), mat('#bf9c66'), 0, 0.17, 0));
    group.add(mesh(new THREE.CylinderGeometry(0.55, 0.62, h, 12), stone, 0, 0.35 + h / 2, 0));
    // A broken top: a slanted chunk.
    const top = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.5, 12), stone, 0.05, 0.35 + h + 0.1, 0);
    top.rotation.z = 0.35;
    group.add(top);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      group.add(mesh(new THREE.BoxGeometry(0.06, h * 0.9, 0.08), mat('#b8935c'), Math.cos(a) * 0.57, 0.35 + h / 2, Math.sin(a) * 0.57).rotateY(-a));
    }
    return { group, r: 0.85, colour: '#d3b27c' };
  },
  crystal(rng) {
    const group = new THREE.Group();
    const ice = new THREE.MeshStandardMaterial({ color: '#bfeaff', emissive: '#4fb6ff', emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, flatShading: true });
    const shards = [
      [0, 0, 1.0, 2.6, 0],
      [0.45, 0.2, 0.6, 1.5, 0.4],
      [-0.4, -0.25, 0.55, 1.2, -0.45],
      [0.1, -0.5, 0.45, 0.9, 0.3],
    ];
    for (const [x, z, w, hh, lean] of shards) {
      const s = mesh(new THREE.OctahedronGeometry(1, 0), ice, x, hh * 0.45, z);
      s.scale.set(w * 0.45, hh * 0.6, w * 0.45);
      s.rotation.z = lean;
      s.rotation.y = rng() * 3;
      group.add(s);
    }
    group.add(mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.18, 9), mat('#eaf6ff'), 0, 0.09, 0));
    return { group, r: 0.9, colour: '#bfeaff', glow: ice };
  },
  grave(rng, i) {
    const group = new THREE.Group();
    const stone = mat('#a4ada8');
    const tilt = (rng() - 0.5) * 0.3;
    const slab = new THREE.Group();
    slab.add(mesh(new THREE.BoxGeometry(0.85, 1.0, 0.22), stone, 0, 0.5, 0));
    // A round top (the lower half of the disc hides in the slab) or a cross.
    if (i % 2) slab.add(mesh(new THREE.CylinderGeometry(0.425, 0.425, 0.22, 12), stone, 0, 1.0, 0).rotateX(Math.PI / 2));
    else slab.add(mesh(new THREE.BoxGeometry(0.18, 0.7, 0.24), stone, 0, 1.25, 0), mesh(new THREE.BoxGeometry(0.6, 0.16, 0.24), stone, 0, 1.3, 0));
    slab.rotation.z = tilt;
    slab.position.z = -0.35;
    group.add(slab);
    // The mound in front, with a faint glow where something stirs.
    const mound = mesh(new THREE.SphereGeometry(0.6, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat('#3d4a38'), 0, 0, 0.3);
    mound.scale.set(1, 0.35, 1.4);
    group.add(mound);
    const wisp = new THREE.MeshStandardMaterial({ color: '#7dffb0', emissive: '#7dffb0', emissiveIntensity: 0.8, transparent: true, opacity: 0.8 });
    group.add(mesh(new THREE.SphereGeometry(0.08, 6, 4), wisp, 0.15, 0.3, 0.4));
    return { group, r: 0.7, colour: '#a4ada8', glow: wisp };
  },
  vent(rng) {
    const group = new THREE.Group();
    const basalt = mat('#3a3234');
    const lava = new THREE.MeshStandardMaterial({ color: '#ff8a3a', emissive: '#ff5a1a', emissiveIntensity: 1, flatShading: true });
    const cols = [
      [0, 0, 0.42, 1.9],
      [0.55, 0.15, 0.36, 1.3],
      [-0.35, 0.45, 0.34, 1.0],
      [-0.2, -0.5, 0.3, 0.7],
    ];
    for (const [x, z, r, h] of cols) group.add(mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 6), basalt, x, h / 2, z));
    // The crater on top glows, and a crack runs down the side.
    group.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 6), lava, 0, 1.92, 0));
    group.add(mesh(new THREE.BoxGeometry(0.07, 1.4, 0.06), lava, 0.3, 0.8, 0.28).rotateZ(0.1));
    group.add(mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.12, 8), mat('#2a2426'), 0, 0.06, 0));
    return { group, r: 0.95, colour: '#3a3234', glow: lava };
  },
};

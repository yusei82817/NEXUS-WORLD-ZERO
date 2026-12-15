import * as THREE from 'three';

export const WORLD_SIZE = 1800;

export const japanPolygons = {
  hokkaido: [
    [-290,-760],[-220,-790],[-130,-780],[-55,-735],[20,-700],
    [75,-640],[55,-575],[95,-535],[50,-485],[-35,-470],[-115,-500],
    [-175,-545],[-225,-610],[-270,-680]
  ],
  honshu: [
    [-700,590],[-610,650],[-520,620],[-450,555],[-390,480],[-330,410],
    [-270,350],[-220,280],[-210,210],[-170,150],[-130,80],[-105,20],
    [-55,-55],[20,-115],[75,-180],[120,-250],[175,-310],[225,-365],
    [295,-430],[350,-500],[420,-535],[490,-510],[535,-455],[520,-390],
    [465,-335],[410,-290],[350,-245],[310,-190],[285,-125],[255,-70],
    [215,-20],[160,25],[105,75],[55,120],[10,175],[-35,225],[-85,270],
    [-145,330],[-205,390],[-260,450],[-330,510],[-420,560],[-540,600]
  ],
  shikoku: [
    [-430,330],[-360,300],[-280,315],[-220,350],[-180,390],[-220,430],
    [-300,445],[-380,410],[-440,370]
  ],
  kyushu: [
    [-720,610],[-650,700],[-540,730],[-470,690],[-450,620],[-490,550],
    [-560,520],[-630,540]
  ]
};

export function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    if (((zi > z) !== (zj > z)) &&
        (x < (xj - xi) * (z - zi) / (zj - zi + 0.000001) + xi)) inside = !inside;
  }
  return inside;
}

export function isJapaneseLand(x, z) {
  return Object.values(japanPolygons).some(polygon => pointInPolygon(x, z, polygon));
}

export function createWorld(scene) {
  const worldSize = WORLD_SIZE;
  const segments = 220;
  const heights = new Float32Array((segments + 1) * (segments + 1));

  function gaussian(x, z, cx, cz, sx, sz) {
    const dx = (x - cx) / sx;
    const dz = (z - cz) / sz;
    return Math.exp(-(dx * dx + dz * dz));
  }

  const rand = (() => {
    let seed = 918273;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  })();
  const hashTable = new Uint8Array(256);
  for (let i = 0; i < 256; i++) hashTable[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [hashTable[i], hashTable[j]] = [hashTable[j], hashTable[i]];
  }
  function fade(t) { return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hash(ix, iz) {
    const h = hashTable[(ix & 255) + hashTable[iz & 255] & 255];
    return h / 255;
  }
  function noise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = fade(x - ix), fz = fade(z - iz);
    return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), fx),
                lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), fx), fz);
  }
  function fbm(x, z) {
    let value = 0, amplitude = 0.5, frequency = 1;
    for (let i = 0; i < 5; i++) {
      value += noise(x * frequency, z * frequency) * amplitude;
      amplitude *= 0.5;
      frequency *= 2.03;
    }
    return value;
  }

  function terrainHeight(x, z) {
    if (!isJapaneseLand(x, z)) return -18 + fbm(x * 0.012 + 5, z * 0.012 - 5) * 2.5;

    const nx = x / worldSize, nz = z / worldSize;
    const continental = fbm(nx * 2.7 + 20, nz * 2.7 - 12);
    const ridges = 1 - Math.abs(2 * fbm(nx * 5.5 + 40, nz * 5.5 + 8) - 1);
    const detail = fbm(nx * 16 + 9, nz * 16 - 31) - 0.5;
    let h = 12 + (continental - 0.48) * 26 + ridges * 18 + detail * 5;

    h += gaussian(x, z, -40, -620, 110, 320) * 210;
    h += gaussian(x, z, 130, -260, 150, 210) * 150;
    h += gaussian(x, z, -10, 0, 85, 180) * 190;
    h += gaussian(x, z, 160, 260, 240, 170) * 115;
    h += gaussian(x, z, -350, 400, 150, 120) * 110;
    h += gaussian(x, z, -560, 580, 180, 120) * 100;
    h += gaussian(x, z, -310, 360, 130, 95) * 72;

    h += gaussian(x, z, 160, -210, 42, 42) * 145;
    h += gaussian(x, z, -20, -10, 34, 34) * 112;
    h += gaussian(x, z, -80, -590, 52, 52) * 122;

    h -= gaussian(x, z, 320, -210, 150, 115) * 38;
    h -= gaussian(x, z, 170, 90, 130, 80) * 32;
    h -= gaussian(x, z, -220, 220, 100, 60) * 28;
    h -= gaussian(x, z, -520, 500, 130, 75) * 24;

    const lake = gaussian(x, z, -95, 120, 25, 78);
    if (lake > 0.32) h -= lake * 18;

    h += detail * 4;
    const edge = 9;
    if (!isJapaneseLand(x + edge, z) || !isJapaneseLand(x - edge, z) ||
        !isJapaneseLand(x, z + edge) || !isJapaneseLand(x, z - edge)) {
      h = Math.min(h, 5.5);
    }
    return THREE.MathUtils.clamp(h, 2, 520);
  }

  const geometry = new THREE.PlaneGeometry(worldSize, worldSize, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const height = terrainHeight(x, z);
    position.setY(i, height);
    heights[i] = height;

    if (height < 1.5) color.set(0xb3a977);
    else if (height < 11) color.set(0x687b58);
    else if (height < 36) color.set(0x5f7550);
    else if (height < 68) color.set(0x71805d);
    else if (height < 100) color.set(0x7f8173);
    else color.set(0xa7a99e);
    const shade = 0.92 + fbm(x * 0.02, z * 0.02) * 0.16;
    color.multiplyScalar(shade);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const ground = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.88, metalness: 0
  }));
  ground.receiveShadow = true;
  scene.add(ground);

  function getTerrainHeight(x, z) {
    const gx = THREE.MathUtils.clamp((x / worldSize + 0.5) * segments, 0, segments);
    const gz = THREE.MathUtils.clamp((z / worldSize + 0.5) * segments, 0, segments);
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const tx = gx - ix, tz = gz - iz;
    const i = iz * (segments + 1) + ix;
    const i2 = Math.min(i + 1, heights.length - 1);
    const i3 = Math.min(i + segments + 1, heights.length - 1);
    const i4 = Math.min(i + segments + 2, heights.length - 1);
    return lerp(lerp(heights[i] || 0, heights[i2] || 0, tx),
                lerp(heights[i3] || 0, heights[i4] || 0, tx), tz);
  }

  const waterGeometry = new THREE.CircleGeometry(1, 72);
  waterGeometry.rotateX(-Math.PI / 2);
  const lake = new THREE.Mesh(waterGeometry, new THREE.MeshPhysicalMaterial({
    color: 0x3f737b, transparent: true, opacity: 0.76,
    roughness: 0.14, metalness: 0.06, clearcoat: 0.5,
    clearcoatRoughness: 0.18, depthWrite: false
  }));
  lake.scale.set(27, 79, 1);
  lake.position.set(-95, 3.0, 120);
  lake.receiveShadow = true;
  scene.add(lake);

  const trunkGeometry = new THREE.CylinderGeometry(0.25, 0.38, 3.4, 7);
  trunkGeometry.translate(0, 1.7, 0);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3d2c, roughness: 1 });
  const crownGeometry = new THREE.ConeGeometry(2.0, 5.4, 8);
  crownGeometry.translate(0, 5.0, 0);
  const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x3f6242, roughness: 0.95 });

  const trees = [];
  for (let i = 0; i < 1100; i++) {
    const x = (rand() - 0.5) * 1700;
    const z = (rand() - 0.5) * 1700;
    if (!isJapaneseLand(x, z)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 5 || y > 72) continue;
    const n = noise(x * 0.015 + 100, z * 0.015 - 40);
    if (n > 0.57) continue;
    const scale = 0.55 + rand() * 1.15;
    const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
    const crown = new THREE.Mesh(crownGeometry, crownMaterial);
    trunk.position.set(x, y, z);
    crown.position.set(x, y, z);
    trunk.scale.setScalar(scale);
    crown.scale.setScalar(scale);
    trunk.rotation.y = rand() * Math.PI;
    crown.rotation.y = rand() * Math.PI;
    trunk.castShadow = true; crown.castShadow = true;
    scene.add(trunk, crown);
    trees.push(trunk);
    if (trees.length >= 700) break;
  }

  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x77786d, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 180; i++) {
    const x = (rand() - 0.5) * 1650;
    const z = (rand() - 0.5) * 1650;
    if (!isJapaneseLand(x, z)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 18) continue;
    const rock = new THREE.Mesh(rockGeometry, rockMaterial);
    const scale = 0.5 + rand() * 2.8;
    rock.position.set(x, y + scale * 0.25, z);
    rock.scale.set(scale * 1.3, scale * (0.5 + rand() * 0.7), scale);
    rock.rotation.set(rand(), rand() * Math.PI, rand());
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }

  const grassGeometry = new THREE.ConeGeometry(0.16, 0.9, 3);
  grassGeometry.translate(0, 0.45, 0);
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x73835a, roughness: 1, side: THREE.DoubleSide
  });
  const grassCount = 2200;
  const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, grassCount);
  const grassMatrix = new THREE.Object3D();
  let grassPlaced = 0;
  for (let i = 0; i < 4200 && grassPlaced < grassCount; i++) {
    const x = (rand() - 0.5) * 1350;
    const z = (rand() - 0.5) * 1350;
    if (!isJapaneseLand(x, z)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 4 || y > 48) continue;
    const n = noise(x * 0.025 + 70, z * 0.025 - 20);
    if (n < 0.38) continue;
    const scale = 0.45 + rand() * 0.75;
    grassMatrix.position.set(x, y, z);
    grassMatrix.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI, (rand() - 0.5) * 0.12);
    grassMatrix.scale.set(1, scale, 1);
    grassMatrix.updateMatrix();
    grass.setMatrixAt(grassPlaced++, grassMatrix.matrix);
  }
  grass.count = grassPlaced;
  grass.receiveShadow = true;
  scene.add(grass);

  return { ground, trees, lake, getTerrainHeight };
}

export function createMapRenderer(canvas, trees) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to initialize the minimap canvas.');

  function update(x, z, yaw) {
    const w = canvas.width, h = canvas.height;
    context.clearRect(0, 0, w, h);
    context.save();
    context.translate(w / 2, h / 2);
    context.fillStyle = 'rgba(55,78,82,.78)';
    context.beginPath();
    context.arc(0, 0, w / 2 - 2, 0, Math.PI * 2);
    context.fill();

    context.strokeStyle = 'rgba(205,218,198,.18)';
    context.lineWidth = 1;
    for (let r = 35; r < w / 2; r += 35) {
      context.beginPath();
      context.arc(0, 0, r, 0, Math.PI * 2);
      context.stroke();
    }

    context.rotate(-yaw);
    context.scale(0.105, 0.105);
    context.translate(-x, -z);
    context.fillStyle = 'rgba(137,150,116,.92)';
    context.strokeStyle = 'rgba(215,220,190,.38)';
    context.lineWidth = 7;
    for (const polygon of Object.values(japanPolygons)) {
      context.beginPath();
      polygon.forEach(([pointX, pointZ], index) => {
        if (index === 0) context.moveTo(pointX, pointZ);
        else context.lineTo(pointX, pointZ);
      });
      context.closePath();
      context.fill();
      context.stroke();
    }
    context.restore();

    context.save();
    context.translate(w / 2, h / 2);
    for (let i = 0; i < trees.length; i += 7) {
      const tree = trees[i];
      const dx = (tree.position.x - x) * 0.075;
      const dz = (tree.position.z - z) * 0.075;
      if (Math.abs(dx) < 105 && Math.abs(dz) < 105) {
        context.fillStyle = 'rgba(35,65,43,.75)';
        context.beginPath();
        context.arc(dx, dz, 1.3, 0, Math.PI * 2);
        context.fill();
      }
    }

    context.rotate(-yaw);
    context.fillStyle = '#f5f5df';
    context.beginPath();
    context.moveTo(0, 8);
    context.lineTo(-5, -6);
    context.lineTo(0, -3);
    context.lineTo(5, -6);
    context.closePath();
    context.fill();
    context.restore();

    context.strokeStyle = 'rgba(255,255,255,.18)';
    context.beginPath();
    context.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    context.stroke();
  }

  return { update };
}

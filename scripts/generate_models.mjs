import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('assets/models');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Minimal, spec-compliant binary glTF 2.0 (.glb) builder with PBR materials.
class MeshPart {
  constructor(name, material, translation = null) {
    this.name = name;
    this.material = material;
    this.translation = translation;
    this.positions = [];
    this.normals = [];
    this.indices = [];
  }

  pushVertex(x, y, z, nx, ny, nz) {
    const len = Math.hypot(nx, ny, nz) || 1;
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(nx / len, ny / len, nz / len);
    return idx;
  }

  addTri(a, b, c) {
    this.indices.push(a, b, c);
  }

  addQuad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d);
  }

  // Transform a point & normal by translation + Euler XYZ rotation
  static transform(p, n, off = [0, 0, 0], rot = [0, 0, 0]) {
    let [x, y, z] = p;
    let [nx, ny, nz] = n;
    const [rx, ry, rz] = rot;
    if (rx) {
      const c = Math.cos(rx), s = Math.sin(rx);
      [y, z] = [y * c - z * s, y * s + z * c];
      [ny, nz] = [ny * c - nz * s, ny * s + nz * c];
    }
    if (ry) {
      const c = Math.cos(ry), s = Math.sin(ry);
      [x, z] = [x * c + z * s, -x * s + z * c];
      [nx, nz] = [nx * c + nz * s, -nx * s + nz * c];
    }
    if (rz) {
      const c = Math.cos(rz), s = Math.sin(rz);
      [x, y] = [x * c - y * s, x * s + y * c];
      [nx, ny] = [nx * c - ny * s, nx * s + ny * c];
    }
    return [
      [x + off[0], y + off[1], z + off[2]],
      [nx, ny, nz],
    ];
  }

  addBox(w, h, d, off = [0, 0, 0], rot = [0, 0, 0]) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const faces = [
      { n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
      { n: [0, 0, -1], v: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
      { n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
      { n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
      { n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
      { n: [0, -1, 0], v: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]] },
    ];
    for (const f of faces) {
      const idx = f.v.map((pt) => {
        const [tp, tn] = MeshPart.transform(pt, f.n, off, rot);
        return this.pushVertex(tp[0], tp[1], tp[2], tn[0], tn[1], tn[2]);
      });
      this.addQuad(idx[0], idx[1], idx[2], idx[3]);
    }
  }

  addCylinder(rTop, rBot, h, segs = 18, off = [0, 0, 0], rot = [0, 0, 0], capTop = true, capBot = true) {
    const hh = h / 2;
    const slope = (rBot - rTop) / (h || 1);
    const ringTop = [];
    const ringBot = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const [pT, nT] = MeshPart.transform([ca * rTop, hh, sa * rTop], [ca, slope, sa], off, rot);
      const [pB, nB] = MeshPart.transform([ca * rBot, -hh, sa * rBot], [ca, slope, sa], off, rot);
      ringTop.push(this.pushVertex(pT[0], pT[1], pT[2], nT[0], nT[1], nT[2]));
      ringBot.push(this.pushVertex(pB[0], pB[1], pB[2], nB[0], nB[1], nB[2]));
    }
    for (let i = 0; i < segs; i++) {
      this.addQuad(ringBot[i], ringTop[i], ringTop[i + 1], ringBot[i + 1]);
    }
    if (capTop && rTop > 0.0001) {
      const [cP, cN] = MeshPart.transform([0, hh, 0], [0, 1, 0], off, rot);
      const cIdx = this.pushVertex(cP[0], cP[1], cP[2], cN[0], cN[1], cN[2]);
      const capRing = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const [p, n] = MeshPart.transform([Math.cos(a) * rTop, hh, Math.sin(a) * rTop], [0, 1, 0], off, rot);
        capRing.push(this.pushVertex(p[0], p[1], p[2], n[0], n[1], n[2]));
      }
      for (let i = 0; i < segs; i++) this.addTri(cIdx, capRing[i + 1], capRing[i]);
    }
    if (capBot && rBot > 0.0001) {
      const [cP, cN] = MeshPart.transform([0, -hh, 0], [0, -1, 0], off, rot);
      const cIdx = this.pushVertex(cP[0], cP[1], cP[2], cN[0], cN[1], cN[2]);
      const capRing = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const [p, n] = MeshPart.transform([Math.cos(a) * rBot, -hh, Math.sin(a) * rBot], [0, -1, 0], off, rot);
        capRing.push(this.pushVertex(p[0], p[1], p[2], n[0], n[1], n[2]));
      }
      for (let i = 0; i < segs; i++) this.addTri(cIdx, capRing[i], capRing[i + 1]);
    }
  }

  // Profile: array of [radius, y] from bottom to top
  addLathe(profile, segs = 24, off = [0, 0, 0], rot = [0, 0, 0]) {
    const grid = [];
    for (let j = 0; j < profile.length; j++) {
      const [r, y] = profile[j];
      const prev = profile[Math.max(0, j - 1)];
      const next = profile[Math.min(profile.length - 1, j + 1)];
      const dr = next[0] - prev[0];
      const dy = next[1] - prev[1];
      const row = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const nr = dy;
        const ny = -dr;
        const [tp, tn] = MeshPart.transform([ca * r, y, sa * r], [ca * nr, ny, sa * nr], off, rot);
        row.push(this.pushVertex(tp[0], tp[1], tp[2], tn[0], tn[1], tn[2]));
      }
      grid.push(row);
    }
    for (let j = 0; j < profile.length - 1; j++) {
      for (let i = 0; i < segs; i++) {
        this.addQuad(grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]);
      }
    }
  }

  addSphere(rx, ry, rz, lat = 12, lon = 18, off = [0, 0, 0], rot = [0, 0, 0]) {
    const grid = [];
    for (let j = 0; j <= lat; j++) {
      const v = (j / lat) * Math.PI;
      const sv = Math.sin(v), cv = Math.cos(v);
      const row = [];
      for (let i = 0; i <= lon; i++) {
        const u = (i / lon) * Math.PI * 2;
        const cu = Math.cos(u), su = Math.sin(u);
        const px = rx * sv * cu, py = ry * cv, pz = rz * sv * su;
        const nx = (sv * cu) / (rx || 1), ny = cv / (ry || 1), nz = (sv * su) / (rz || 1);
        const [tp, tn] = MeshPart.transform([px, py, pz], [nx, ny, nz], off, rot);
        row.push(this.pushVertex(tp[0], tp[1], tp[2], tn[0], tn[1], tn[2]));
      }
      grid.push(row);
    }
    for (let j = 0; j < lat; j++) {
      for (let i = 0; i < lon; i++) {
        this.addQuad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]);
      }
    }
  }

  addTorus(majorR, minorR, majSegs = 20, minSegs = 10, arc = Math.PI * 2, off = [0, 0, 0], rot = [0, 0, 0], taperEnds = false) {
    const grid = [];
    for (let i = 0; i <= majSegs; i++) {
      const t = i / majSegs;
      const u = t * arc;
      const cu = Math.cos(u), su = Math.sin(u);
      const rScale = taperEnds ? Math.sin(t * Math.PI) * 0.85 + 0.15 : 1;
      const mr = minorR * rScale;
      const row = [];
      for (let j = 0; j <= minSegs; j++) {
        const v = (j / minSegs) * Math.PI * 2;
        const cv = Math.cos(v), sv = Math.sin(v);
        const rr = majorR + mr * cv;
        const px = rr * cu, py = mr * sv, pz = rr * su;
        const nx = cv * cu, ny = sv, nz = cv * su;
        const [tp, tn] = MeshPart.transform([px, py, pz], [nx, ny, nz], off, rot);
        row.push(this.pushVertex(tp[0], tp[1], tp[2], tn[0], tn[1], tn[2]));
      }
      grid.push(row);
    }
    for (let i = 0; i < majSegs; i++) {
      for (let j = 0; j < minSegs; j++) {
        this.addQuad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
      }
    }
  }
}

function writeGLB(filename, parts) {
  const materialMap = new Map();
  const materials = [];
  for (const part of parts) {
    const key = JSON.stringify(part.material);
    if (!materialMap.has(key)) {
      materialMap.set(key, materials.length);
      materials.push(part.material);
    }
  }

  const bufferChunks = [];
  let byteOffset = 0;
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];

  const pad4 = (n) => (n + 3) & ~3;

  for (const part of parts) {
    const posArr = new Float32Array(part.positions);
    const normArr = new Float32Array(part.normals);
    const idxArr = new Uint16Array(part.indices);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < posArr.length; i += 3) {
      minX = Math.min(minX, posArr[i]);
      minY = Math.min(minY, posArr[i + 1]);
      minZ = Math.min(minZ, posArr[i + 2]);
      maxX = Math.max(maxX, posArr[i]);
      maxY = Math.max(maxY, posArr[i + 1]);
      maxZ = Math.max(maxZ, posArr[i + 2]);
    }

    const posBuf = Buffer.from(posArr.buffer);
    const normBuf = Buffer.from(normArr.buffer);
    const idxBufRaw = Buffer.from(idxArr.buffer);
    const idxPadLen = pad4(idxBufRaw.length);
    const idxBuf = Buffer.alloc(idxPadLen);
    idxBufRaw.copy(idxBuf);

    const posViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: posBuf.length, target: 34962 });
    bufferChunks.push(posBuf);
    byteOffset += posBuf.length;

    const normViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: normBuf.length, target: 34962 });
    bufferChunks.push(normBuf);
    byteOffset += normBuf.length;

    const idxViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: idxBufRaw.length, target: 34963 });
    bufferChunks.push(idxBuf);
    byteOffset += idxBuf.length;

    const posAccIdx = accessors.length;
    accessors.push({
      bufferView: posViewIdx,
      componentType: 5126,
      count: posArr.length / 3,
      type: 'VEC3',
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });

    const normAccIdx = accessors.length;
    accessors.push({
      bufferView: normViewIdx,
      componentType: 5126,
      count: normArr.length / 3,
      type: 'VEC3',
    });

    const idxAccIdx = accessors.length;
    accessors.push({
      bufferView: idxViewIdx,
      componentType: 5123,
      count: idxArr.length,
      type: 'SCALAR',
    });

    const matIdx = materialMap.get(JSON.stringify(part.material));
    const meshIdx = meshes.length;
    meshes.push({
      name: part.name,
      primitives: [{
        attributes: { POSITION: posAccIdx, NORMAL: normAccIdx },
        indices: idxAccIdx,
        material: matIdx,
      }],
    });

    const nodeObj = { name: part.name, mesh: meshIdx };
    if (part.translation) nodeObj.translation = part.translation;
    nodes.push(nodeObj);
  }

  const binBuf = Buffer.concat(bufferChunks);
  const gltf = {
    asset: { version: '2.0', generator: 'NightMarketWok-GLB' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }],
  };

  const jsonStr = JSON.stringify(gltf);
  const jsonLen = pad4(Buffer.byteLength(jsonStr, 'utf8'));
  const jsonBuf = Buffer.alloc(jsonLen, 0x20);
  jsonBuf.write(jsonStr, 0, 'utf8');

  const totalLen = 12 + 8 + jsonLen + 8 + binBuf.length;
  const out = Buffer.alloc(totalLen);
  let p = 0;
  out.writeUInt32LE(0x46546c67, p); p += 4;
  out.writeUInt32LE(2, p); p += 4;
  out.writeUInt32LE(totalLen, p); p += 4;

  out.writeUInt32LE(jsonLen, p); p += 4;
  out.writeUInt32LE(0x4e4f534a, p); p += 4;
  jsonBuf.copy(out, p); p += jsonLen;

  out.writeUInt32LE(binBuf.length, p); p += 4;
  out.writeUInt32LE(0x004e4942, p); p += 4;
  binBuf.copy(out, p);

  fs.writeFileSync(path.join(OUT_DIR, filename), out);
  console.log(`Generated ${filename} (${(totalLen / 1024).toFixed(1)} KB, ${parts.length} parts)`);
}

const mat = (hex, roughness = 0.65, metallic = 0.05, emissive = null, doubleSided = false) => {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const m = {
    pbrMetallicRoughness: {
      baseColorFactor: [r, g, b, 1],
      metallicFactor: metallic,
      roughnessFactor: roughness,
    },
  };
  if (emissive !== null) {
    m.emissiveFactor = [
      ((emissive >> 16) & 255) / 255,
      ((emissive >> 8) & 255) / 255,
      (emissive & 255) / 255,
    ];
  }
  if (doubleSided) m.doubleSided = true;
  return m;
};

// 1. WOK.GLB — Hammered carbon steel wok with wooden handle & helper loop
{
  const iron = mat(0x282d33, 0.36, 0.86, null, true);
  const wood = mat(0x7c4624, 0.72, 0.04);
  const brass = mat(0xcfa14a, 0.3, 0.85);

  const bowl = new MeshPart('wok_bowl', iron);
  // Concave lathe profile (outer bottom -> rim -> inner rim -> inner bottom)
  bowl.addLathe([
    [0.01, 0.0],
    [0.14, 0.015],
    [0.27, 0.055],
    [0.37, 0.115],
    [0.42, 0.18],
    [0.435, 0.188],
    [0.415, 0.186],
    [0.36, 0.125],
    [0.26, 0.066],
    [0.13, 0.025],
    [0.005, 0.012],
  ], 28);

  const collar = new MeshPart('wok_collar', brass);
  collar.addCylinder(0.032, 0.028, 0.09, 12, [0, 0.175, 0.44], [Math.PI / 2 - 0.24, 0, 0]);

  const handle = new MeshPart('wok_handle', wood);
  handle.addCylinder(0.03, 0.024, 0.34, 14, [0, 0.225, 0.63], [Math.PI / 2 - 0.24, 0, 0]);

  const loop = new MeshPart('wok_loop', iron);
  loop.addTorus(0.042, 0.009, 14, 8, Math.PI * 1.4, [0, 0.19, -0.43], [0.25, -Math.PI * 0.2, 0]);

  writeGLB('wok.glb', [bowl, collar, handle, loop]);
}

// 2. STALL.GLB — Night market wooden street cart, stainless burner deck, tiled counter, awning
{
  const darkWood = mat(0x3a2417, 0.78, 0.05);
  const warmWood = mat(0x6b4328, 0.7, 0.05);
  const steel = mat(0x88949e, 0.34, 0.82);
  const tile = mat(0xd8d3c8, 0.42, 0.05);
  const awningRed = mat(0xc63327, 0.82, 0.02);
  const awningCream = mat(0xf4e8d1, 0.82, 0.02);
  const neonSign = mat(0xff9c33, 0.3, 0.1, 0xdd6b16);

  const base = new MeshPart('stall_base', darkWood);
  base.addBox(3.4, 0.9, 1.3, [0, 0.45, 0]);
  // Corner posts holding awning
  for (const sx of [-1.58, 1.58]) {
    for (const sz of [-0.56, 0.56]) {
      base.addBox(0.11, 2.35, 0.11, [sx, 1.25, sz]);
    }
  }

  const counter = new MeshPart('stall_counter', tile);
  counter.addBox(3.54, 0.09, 1.42, [0, 0.93, 0]);

  const deck = new MeshPart('stall_burner_deck', steel);
  deck.addBox(1.15, 0.04, 1.05, [0, 0.985, 0.02]);
  // Side condiment shelves
  deck.addBox(0.92, 0.03, 0.32, [-1.05, 1.16, -0.35]);
  deck.addBox(0.86, 0.03, 0.42, [1.08, 0.99, -0.25]);

  const trim = new MeshPart('stall_trim', warmWood);
  trim.addBox(3.58, 0.14, 0.08, [0, 0.85, -0.71]);
  trim.addBox(3.58, 0.14, 0.08, [0, 0.12, -0.71]);
  // Overhead beam
  trim.addBox(3.4, 0.12, 1.34, [0, 2.42, 0]);

  const stripesRed = new MeshPart('awning_red', awningRed);
  const stripesCream = new MeshPart('awning_cream', awningCream);
  for (let i = 0; i < 7; i++) {
    const x = -1.5 + i * 0.5;
    const target = i % 2 === 0 ? stripesRed : stripesCream;
    target.addBox(0.495, 0.07, 1.65, [x, 2.52, -0.08], [0.22, 0, 0]);
    target.addBox(0.495, 0.24, 0.04, [x, 2.28, -0.88]);
  }

  const sign = new MeshPart('stall_sign', neonSign);
  sign.addBox(1.5, 0.32, 0.06, [0, 2.15, -0.62]);

  writeGLB('stall.glb', [base, counter, deck, trim, stripesRed, stripesCream, sign]);
}

// 3. BURNER_RING.GLB — Cast-iron wok ring grate
{
  const castIron = mat(0x1b1f24, 0.65, 0.72);
  const ring = new MeshPart('burner_ring', castIron);
  ring.addTorus(0.28, 0.025, 24, 10, Math.PI * 2, [0, 0.055, 0]);
  ring.addCylinder(0.26, 0.3, 0.055, 20, [0, 0.027, 0], [0, 0, 0], false, false);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ring.addBox(0.035, 0.055, 0.13, [Math.sin(a) * 0.23, 0.065, Math.cos(a) * 0.23], [0, a, 0]);
  }
  writeGLB('burner_ring.glb', [ring]);
}

// 4. LANTERN.GLB — Glowing red/amber paper market lantern
{
  const paper = mat(0xe64325, 0.75, 0.02, 0xb82e12);
  const gold = mat(0xd8a845, 0.32, 0.85);
  const cord = mat(0x231712, 0.85, 0.05);

  const body = new MeshPart('lantern_body', paper);
  body.addLathe([
    [0.08, -0.22],
    [0.18, -0.15],
    [0.23, -0.05],
    [0.23, 0.05],
    [0.18, 0.15],
    [0.08, 0.22],
  ], 20);

  const caps = new MeshPart('lantern_caps', gold);
  caps.addCylinder(0.095, 0.095, 0.04, 16, [0, 0.23, 0]);
  caps.addCylinder(0.095, 0.095, 0.04, 16, [0, -0.23, 0]);

  const tassel = new MeshPart('lantern_tassel', cord);
  tassel.addCylinder(0.008, 0.008, 0.28, 8, [0, 0.38, 0]);
  tassel.addCylinder(0.015, 0.03, 0.14, 10, [0, -0.32, 0]);

  writeGLB('lantern.glb', [body, caps, tassel]);
}

// 5. BOWL.GLB — Ceramic serving bowl
{
  const ceramicOut = mat(0x203549, 0.28, 0.08, null, true);
  const ceramicIn = mat(0xf4eee1, 0.22, 0.05, null, true);
  const rimGold = mat(0xd99b44, 0.3, 0.6);

  const outer = new MeshPart('bowl_outer', ceramicOut);
  outer.addLathe([
    [0.11, 0.0],
    [0.125, 0.025],
    [0.185, 0.07],
    [0.245, 0.14],
    [0.262, 0.175],
  ], 24);

  const inner = new MeshPart('bowl_inner', ceramicIn);
  inner.addLathe([
    [0.248, 0.175],
    [0.232, 0.14],
    [0.17, 0.072],
    [0.105, 0.032],
    [0.001, 0.025],
  ], 24);

  const rim = new MeshPart('bowl_rim', rimGold);
  rim.addTorus(0.255, 0.009, 24, 8, Math.PI * 2, [0, 0.175, 0]);

  writeGLB('bowl.glb', [outer, inner, rim]);
}

// 6. BAMBOO_STEAMER.GLB — Tiered bamboo dumpling steamer
{
  const bamboo = mat(0xc89a5b, 0.78, 0.02);
  const darkBand = mat(0x8e6231, 0.75, 0.04);

  const basket = new MeshPart('steamer_basket', bamboo);
  basket.addCylinder(0.24, 0.24, 0.16, 22, [0, 0.08, 0]);
  basket.addCylinder(0.245, 0.245, 0.05, 22, [0, 0.185, 0]);
  basket.addSphere(0.245, 0.065, 0.245, 8, 22, [0, 0.2, 0]);

  const bands = new MeshPart('steamer_bands', darkBand);
  bands.addTorus(0.244, 0.011, 22, 6, Math.PI * 2, [0, 0.025, 0]);
  bands.addTorus(0.244, 0.011, 22, 6, Math.PI * 2, [0, 0.145, 0]);
  // Lid handle
  bands.addTorus(0.045, 0.011, 12, 6, Math.PI, [0, 0.26, 0], [0, 0, 0]);

  writeGLB('bamboo_steamer.glb', [basket, bands]);
}

// 7. SAUCE_BOTTLE.GLB — Street-stall sauce squeeze bottle
{
  const bottle = mat(0x8f2219, 0.25, 0.05);
  const cap = mat(0xf4b63d, 0.4, 0.05);
  const body = new MeshPart('bottle_body', bottle);
  body.addCylinder(0.058, 0.06, 0.21, 16, [0, 0.105, 0]);
  const nozzle = new MeshPart('bottle_cap', cap);
  nozzle.addCylinder(0.016, 0.056, 0.05, 16, [0, 0.235, 0]);
  nozzle.addCylinder(0.006, 0.015, 0.055, 12, [0, 0.285, 0]);
  writeGLB('sauce_bottle.glb', [body, nozzle]);
}

// 8. NOODLES.GLB — Coiled golden noodle nest
{
  const noodleMat = mat(0xf2c968, 0.52, 0.04);
  const noodles = new MeshPart('noodle_nest', noodleMat);
  noodles.addTorus(0.055, 0.016, 16, 8, Math.PI * 2, [0, 0.02, 0], [0.1, 0, 0.05]);
  noodles.addTorus(0.038, 0.014, 14, 8, Math.PI * 1.9, [0.01, 0.034, -0.005], [-0.15, 0.5, 0.1]);
  noodles.addTorus(0.022, 0.012, 12, 7, Math.PI * 1.8, [-0.01, 0.044, 0.008], [0.2, 1.1, -0.1]);
  writeGLB('noodles.glb', [noodles]);
}

// 9. SHRIMP.GLB — Curved prawn / shrimp
{
  const shrimpMat = mat(0xf28d7d, 0.35, 0.06);
  const tailMat = mat(0xd94832, 0.35, 0.05);
  const body = new MeshPart('shrimp_body', shrimpMat);
  body.addTorus(0.048, 0.022, 14, 10, Math.PI * 1.35, [0, 0.025, 0], [0, 0, 0], true);
  const tail = new MeshPart('shrimp_tail', tailMat);
  tail.addBox(0.03, 0.008, 0.042, [-0.022, 0.025, -0.048], [0, 0.6, 0.15]);
  writeGLB('shrimp.glb', [body, tail]);
}

// 10. BOKCHOY.GLB — Crisp green bok choy
{
  const stem = mat(0xd8ecc4, 0.42, 0.02);
  const leaf = mat(0x2f8f41, 0.48, 0.02);
  const stalk = new MeshPart('bokchoy_stalk', stem);
  stalk.addCylinder(0.035, 0.022, 0.075, 10, [0, 0.037, 0]);
  const leaves = new MeshPart('bokchoy_leaves', leaf);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    leaves.addSphere(0.026, 0.042, 0.014, 7, 10, [Math.sin(a) * 0.028, 0.088, Math.cos(a) * 0.028], [0.25, a, 0]);
  }
  writeGLB('bokchoy.glb', [stalk, leaves]);
}

// 11. PEPPER.GLB — Glossy sliced red chili ring & pepper chunk
{
  const chili = mat(0xe32b24, 0.3, 0.05);
  const seeds = mat(0xf6d365, 0.55, 0.02);
  const ring = new MeshPart('pepper_ring', chili);
  ring.addTorus(0.038, 0.015, 14, 8, Math.PI * 2, [0, 0.018, 0]);
  const core = new MeshPart('pepper_core', seeds);
  core.addSphere(0.016, 0.012, 0.016, 6, 8, [0, 0.018, 0]);
  writeGLB('pepper.glb', [ring, core]);
}

// 12. MUSHROOM.GLB — Shiitake mushroom cap + stem
{
  const capMat = mat(0x6e472d, 0.52, 0.04);
  const stemMat = mat(0xe5dac3, 0.65, 0.02);
  const cap = new MeshPart('mushroom_cap', capMat);
  cap.addSphere(0.052, 0.026, 0.052, 8, 14, [0, 0.046, 0]);
  const st = new MeshPart('mushroom_stem', stemMat);
  st.addCylinder(0.015, 0.019, 0.042, 10, [0, 0.021, 0]);
  writeGLB('mushroom.glb', [cap, st]);
}

// 13. DUMPLING.GLB — Crescent pleated gyoza / dumpling
{
  const dough = mat(0xf3dfb2, 0.48, 0.03);
  const sear = mat(0xc47e36, 0.58, 0.03);
  const body = new MeshPart('dumpling_body', dough);
  body.addTorus(0.036, 0.022, 12, 9, Math.PI, [0, 0.024, 0], [0, 0, 0], true);
  const bottom = new MeshPart('dumpling_sear', sear);
  bottom.addBox(0.068, 0.012, 0.032, [0, 0.008, 0.012]);
  writeGLB('dumpling.glb', [body, bottom]);
}

// 14. EGG.GLB — Golden fried egg
{
  const white = mat(0xfaf8f2, 0.3, 0.04);
  const yolk = mat(0xffa619, 0.22, 0.05);
  const w = new MeshPart('egg_white', white);
  w.addCylinder(0.055, 0.058, 0.012, 14, [0, 0.006, 0]);
  const y = new MeshPart('egg_yolk', yolk);
  y.addSphere(0.025, 0.018, 0.025, 8, 12, [0.006, 0.016, 0]);
  writeGLB('egg.glb', [w, y]);
}

// 15. CUSTOMER.GLB — Articulated anatomical night-market patron
{
  const skin = mat(0xe8b994, 0.58, 0.02);
  const coat = mat(0x35587a, 0.72, 0.05);
  const shirt = mat(0xdcd8cf, 0.76, 0.03);
  const pants = mat(0x1f242e, 0.78, 0.06);
  const shoes = mat(0x13161c, 0.45, 0.15);
  const hair = mat(0x1d1922, 0.72, 0.08);
  const trim = mat(0xe89938, 0.5, 0.1);

  const torso = new MeshPart('patron_coat', coat);
  // Pelvis -> waist -> broader shoulders
  torso.addCylinder(0.165, 0.15, 0.2, 16, [0, 0.9, 0]);
  torso.addCylinder(0.205, 0.16, 0.34, 16, [0, 1.16, 0]);
  torso.addSphere(0.215, 0.08, 0.14, 8, 16, [0, 1.32, 0]);
  // Coat lapels & hem
  torso.addBox(0.36, 0.22, 0.25, [0, 0.86, -0.01]);

  const innerShirt = new MeshPart('patron_shirt', shirt);
  innerShirt.addBox(0.12, 0.24, 0.04, [0, 1.24, 0.13]);

  const collar = new MeshPart('patron_trim', trim);
  collar.addTorus(0.095, 0.024, 14, 8, Math.PI * 1.6, [0, 1.36, 0.01], [0.2, 0.3, 0]);

  const head = new MeshPart('patron_head', skin);
  // Neck + jaw/cranium + nose + ears
  head.addCylinder(0.058, 0.066, 0.11, 12, [0, 1.42, 0]);
  head.addSphere(0.118, 0.138, 0.126, 12, 18, [0, 1.58, 0.01]);
  head.addSphere(0.092, 0.085, 0.1, 8, 14, [0, 1.52, 0.032]); // jaw
  head.addBox(0.024, 0.042, 0.036, [0, 1.56, 0.13]); // nose
  head.addSphere(0.02, 0.036, 0.016, 6, 8, [-0.118, 1.57, 0.0]);
  head.addSphere(0.02, 0.036, 0.016, 6, 8, [0.118, 1.57, 0.0]);

  const hairPart = new MeshPart('patron_hair', hair);
  hairPart.addSphere(0.125, 0.095, 0.132, 10, 16, [0, 1.64, -0.01]);
  hairPart.addBox(0.22, 0.09, 0.12, [0, 1.58, -0.06]);
  // Eyes & brows
  hairPart.addSphere(0.014, 0.016, 0.01, 6, 8, [-0.044, 1.59, 0.122]);
  hairPart.addSphere(0.014, 0.016, 0.01, 6, 8, [0.044, 1.59, 0.122]);
  hairPart.addBox(0.036, 0.008, 0.01, [-0.045, 1.618, 0.124], [0, 0, 0.06]);
  hairPart.addBox(0.036, 0.008, 0.01, [0.045, 1.618, 0.124], [0, 0, -0.06]);

  const legL = new MeshPart('patron_leg_l', pants, [-0.095, 0.82, 0]);
  legL.addCylinder(0.078, 0.062, 0.38, 12, [0, -0.19, 0]); // thigh
  legL.addCylinder(0.06, 0.044, 0.36, 12, [0, -0.54, 0]); // calf
  const shoeL = new MeshPart('patron_shoe_l', shoes, [-0.095, 0.82, 0]);
  shoeL.addBox(0.095, 0.07, 0.21, [0, -0.77, 0.04]);

  const legR = new MeshPart('patron_leg_r', pants, [0.095, 0.82, 0]);
  legR.addCylinder(0.078, 0.062, 0.38, 12, [0, -0.19, 0]);
  legR.addCylinder(0.06, 0.044, 0.36, 12, [0, -0.54, 0]);
  const shoeR = new MeshPart('patron_shoe_r', shoes, [0.095, 0.82, 0]);
  shoeR.addBox(0.095, 0.07, 0.21, [0, -0.77, 0.04]);

  const armL = new MeshPart('patron_arm_l', coat, [-0.23, 1.3, 0]);
  armL.addSphere(0.062, 0.062, 0.062, 8, 10, [0, 0, 0]); // shoulder
  armL.addCylinder(0.056, 0.048, 0.26, 10, [0, -0.13, 0]); // upper arm
  armL.addCylinder(0.046, 0.036, 0.24, 10, [0, -0.37, 0.02], [-0.15, 0, 0]); // forearm
  const handL = new MeshPart('patron_hand_l', skin, [-0.23, 1.3, 0]);
  handL.addSphere(0.036, 0.046, 0.028, 8, 10, [0, -0.52, 0.04]);

  const armR = new MeshPart('patron_arm_r', coat, [0.23, 1.3, 0]);
  armR.addSphere(0.062, 0.062, 0.062, 8, 10, [0, 0, 0]);
  armR.addCylinder(0.056, 0.048, 0.26, 10, [0, -0.13, 0]);
  armR.addCylinder(0.046, 0.036, 0.24, 10, [0, -0.37, 0.02], [-0.15, 0, 0]);
  const handR = new MeshPart('patron_hand_r', skin, [0.23, 1.3, 0]);
  handR.addSphere(0.036, 0.046, 0.028, 8, 10, [0, -0.52, 0.04]);

  writeGLB('customer.glb', [torso, innerShirt, collar, head, hairPart, legL, shoeL, legR, shoeR, armL, handL, armR, handR]);
}

// 16. CHEF.GLB — Articulated anatomical 3rd-person Chef with toque hat, tailored jacket & apron
{
  const jacket = mat(0xf4f1ea, 0.68, 0.04);
  const apron = mat(0x1f252f, 0.76, 0.06);
  const trim = mat(0xe86c2c, 0.5, 0.1);
  const buttons = mat(0x282d36, 0.35, 0.4);
  const skin = mat(0xe8b994, 0.58, 0.02);
  const pants = mat(0x181c24, 0.78, 0.05);
  const shoes = mat(0x111318, 0.4, 0.18);
  const hair = mat(0x1b1720, 0.72, 0.08);

  const torso = new MeshPart('chef_torso', jacket);
  torso.addCylinder(0.165, 0.155, 0.2, 16, [0, 0.9, 0]);
  torso.addCylinder(0.21, 0.162, 0.35, 16, [0, 1.17, 0]);
  torso.addSphere(0.22, 0.085, 0.145, 8, 16, [0, 1.33, 0]);
  // Double-breasted flap
  torso.addBox(0.22, 0.38, 0.03, [0.02, 1.15, 0.15]);

  const btnPart = new MeshPart('chef_buttons', buttons);
  for (let row = 0; row < 3; row++) {
    btnPart.addSphere(0.012, 0.012, 0.01, 6, 8, [-0.045, 1.04 + row * 0.095, 0.17]);
    btnPart.addSphere(0.012, 0.012, 0.01, 6, 8, [0.055, 1.04 + row * 0.095, 0.17]);
  }

  const apronPart = new MeshPart('chef_apron', apron);
  apronPart.addCylinder(0.18, 0.2, 0.34, 16, [0, 0.81, 0]);
  apronPart.addBox(0.24, 0.22, 0.035, [0, 1.03, 0.162]);
  apronPart.addBox(0.35, 0.045, 0.31, [0, 0.96, 0]); // apron belt

  const scarf = new MeshPart('chef_scarf', trim);
  scarf.addTorus(0.092, 0.026, 14, 8, Math.PI * 2, [0, 1.38, 0.01]);
  scarf.addBox(0.05, 0.12, 0.02, [0.03, 1.31, 0.13], [0, 0, -0.25]);

  const head = new MeshPart('chef_head', skin);
  head.addCylinder(0.058, 0.066, 0.11, 12, [0, 1.43, 0]);
  head.addSphere(0.116, 0.135, 0.124, 12, 18, [0, 1.59, 0.01]);
  head.addSphere(0.09, 0.082, 0.098, 8, 14, [0, 1.53, 0.032]);
  head.addBox(0.022, 0.04, 0.035, [0, 1.57, 0.128]);
  head.addSphere(0.019, 0.034, 0.015, 6, 8, [-0.116, 1.58, 0]);
  head.addSphere(0.019, 0.034, 0.015, 6, 8, [0.116, 1.58, 0]);

  const hairPart = new MeshPart('chef_hair', hair);
  hairPart.addSphere(0.12, 0.075, 0.126, 8, 16, [0, 1.64, -0.02]);
  hairPart.addSphere(0.014, 0.015, 0.01, 6, 8, [-0.044, 1.6, 0.12]);
  hairPart.addSphere(0.014, 0.015, 0.01, 6, 8, [0.044, 1.6, 0.12]);

  const hat = new MeshPart('chef_hat', jacket);
  hat.addCylinder(0.128, 0.122, 0.12, 18, [0, 1.74, 0]);
  hat.addSphere(0.155, 0.11, 0.155, 10, 18, [0, 1.83, 0]);

  const legL = new MeshPart('chef_leg_l', pants, [-0.095, 0.82, 0]);
  legL.addCylinder(0.078, 0.062, 0.38, 12, [0, -0.19, 0]);
  legL.addCylinder(0.06, 0.044, 0.36, 12, [0, -0.54, 0]);
  const shoeL = new MeshPart('chef_shoe_l', shoes, [-0.095, 0.82, 0]);
  shoeL.addBox(0.095, 0.07, 0.21, [0, -0.77, 0.04]);

  const legR = new MeshPart('chef_leg_r', pants, [0.095, 0.82, 0]);
  legR.addCylinder(0.078, 0.062, 0.38, 12, [0, -0.19, 0]);
  legR.addCylinder(0.06, 0.044, 0.36, 12, [0, -0.54, 0]);
  const shoeR = new MeshPart('chef_shoe_r', shoes, [0.095, 0.82, 0]);
  shoeR.addBox(0.095, 0.07, 0.21, [0, -0.77, 0.04]);

  const armL = new MeshPart('chef_arm_l', jacket, [-0.235, 1.31, 0]);
  armL.addSphere(0.062, 0.062, 0.062, 8, 10, [0, 0, 0]);
  armL.addCylinder(0.056, 0.048, 0.26, 10, [0, -0.13, 0]);
  const forearmL = new MeshPart('chef_forearm_l', skin, [-0.235, 1.31, 0]);
  forearmL.addCylinder(0.044, 0.035, 0.23, 10, [0, -0.37, 0.02], [-0.15, 0, 0]);
  forearmL.addSphere(0.036, 0.045, 0.028, 8, 10, [0, -0.51, 0.04]);

  const armR = new MeshPart('chef_arm_r', jacket, [0.235, 1.31, 0]);
  armR.addSphere(0.062, 0.062, 0.062, 8, 10, [0, 0, 0]);
  armR.addCylinder(0.056, 0.048, 0.26, 10, [0, -0.13, 0]);
  const forearmR = new MeshPart('chef_forearm_r', skin, [0.235, 1.31, 0]);
  forearmR.addCylinder(0.044, 0.035, 0.23, 10, [0, -0.37, 0.02], [-0.15, 0, 0]);
  forearmR.addSphere(0.036, 0.045, 0.028, 8, 10, [0, -0.51, 0.04]);

  writeGLB('chef.glb', [torso, btnPart, apronPart, scarf, head, hairPart, hat, legL, shoeL, legR, shoeR, armL, forearmL, armR, forearmR]);
}

// 17. TABLE.GLB — Street market dining table & 2 stools
{
  const wood = mat(0x52311e, 0.75, 0.04);
  const darkMetal = mat(0x232830, 0.5, 0.7);
  const top = new MeshPart('table_top', wood);
  top.addBox(1.15, 0.06, 0.78, [0, 0.74, 0]);
  // Stools
  top.addCylinder(0.18, 0.18, 0.05, 14, [-0.36, 0.44, 0.56]);
  top.addCylinder(0.18, 0.18, 0.05, 14, [0.36, 0.44, -0.56]);

  const legs = new MeshPart('table_legs', darkMetal);
  for (const sx of [-0.48, 0.48]) {
    for (const sz of [-0.3, 0.3]) {
      legs.addBox(0.06, 0.72, 0.06, [sx, 0.36, sz]);
    }
  }
  legs.addCylinder(0.04, 0.06, 0.42, 10, [-0.36, 0.21, 0.56]);
  legs.addCylinder(0.04, 0.06, 0.42, 10, [0.36, 0.21, -0.56]);

  writeGLB('table.glb', [top, legs]);
}

// 18. CRATE.GLB — Market vendor display crate
{
  const wood = mat(0x6b4226, 0.78, 0.04);
  const trim = mat(0x3a2417, 0.82, 0.05);
  const crate = new MeshPart('crate_body', wood);
  crate.addBox(0.84, 0.76, 0.68, [0, 0.38, 0]);
  const rim = new MeshPart('crate_rim', trim);
  rim.addBox(0.9, 0.08, 0.74, [0, 0.76, 0]);
  rim.addBox(0.9, 0.08, 0.74, [0, 0.06, 0]);
  writeGLB('crate.glb', [crate, rim]);
}

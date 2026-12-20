import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { INGREDIENTS, ING_MAP, DIFFICULTIES, SHIFTS, PATRON_PALETTES } from './data.js';

const WOK_POS = new THREE.Vector3(-0.54, 1.015, 2.25);
const CHEF_HOME = new THREE.Vector3(-0.88, 0, 3.55);
const ARENA_X = 7.2;
const ARENA_Z_MIN = -6.8;
const ARENA_Z_MAX = 5.6;

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

function attachFresnelInstinct(root) {
  const uniforms = { uInstinct: { value: 0 } };
  root.traverse((m) => {
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uInstinct = uniforms.uInstinct;
        shader.fragmentShader =
          'uniform float uInstinct;\n' +
          shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             float _fres = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.3);
             totalEmissiveRadiance += vec3(1.0, 0.74, 0.18) * _fres * uInstinct * 2.5;`
          );
      };
      mat.customProgramCacheKey = () => 'instinct_fresnel_v1';
      mat.needsUpdate = true;
    });
  });
  return uniforms;
}

class HumanAnimator {
  constructor(root, type = 'quat') {
    this.root = root;
    this.type = type; // 'rpm' | 'quat'
    this.bones = {};
    this.bind = {};
    const names =
      type === 'rpm'
        ? ['Hips', 'Spine', 'Spine1', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg']
        : ['Hips', 'Torso', 'UpperArmL', 'LowerArmL', 'UpperArmR', 'LowerArmR', 'UpperLegL', 'LowerLegL', 'UpperLegR', 'LowerLegR'];

    for (const n of names) {
      const b = root.getObjectByName(n);
      if (b) {
        this.bones[n] = b;
        this.bind[n] = b.quaternion.clone();
      }
    }
    this._q1 = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._qP = new THREE.Quaternion();
    this._qR = new THREE.Quaternion();
    this._qTotal = new THREE.Quaternion();
  }

  poseBone(name, pitchX = 0, rollZ = 0) {
    const b = this.bones[name];
    if (!b || !b.parent) return;
    this.root.updateMatrixWorld(true);
    this.root.getWorldQuaternion(this._qR).invert();
    b.parent.getWorldQuaternion(this._qP);
    this._qP.premultiply(this._qR); // parent orientation in character space

    this._q1.setFromAxisAngle(AXIS_X, pitchX);
    this._q2.setFromAxisAngle(AXIS_Z, rollZ);
    this._qTotal.multiplyQuaternions(this._q1, this._q2);

    b.quaternion
      .copy(this._qP)
      .invert()
      .multiply(this._qTotal)
      .multiply(this._qP)
      .multiply(this.bind[name]);
  }

  applyPose({ walkPhase = 0, speedRatio = 0, holdingKind = null, isCooking = false, tossArc = 0, reachArc = 0 } = {}) {
    const s = Math.sin(walkPhase) * speedRatio;
    if (this.type === 'rpm') {
      this.poseBone('LeftUpLeg', -s * 0.5, 0);
      this.poseBone('RightUpLeg', s * 0.5, 0);
      this.poseBone('LeftLeg', Math.max(0, s) * 0.5, 0);
      this.poseBone('RightLeg', Math.max(0, -s) * 0.5, 0);

      if (tossArc > 0.01) {
        // Visibly lean slightly back & flick both arms/spatula upward
        this.poseBone('Spine', 0.14 * tossArc, 0);
        this.poseBone('LeftArm', -0.45 - 0.8 * tossArc, -0.38);
        this.poseBone('RightArm', -0.65 - 0.72 * tossArc, 0.38);
        this.poseBone('LeftForeArm', -0.45 - 0.35 * tossArc, 0);
        this.poseBone('RightForeArm', -0.45 - 0.45 * tossArc, 0);
      } else if (reachArc > 0.01) {
        // Reach right arm forward to grab ingredient or set bowl on table
        this.poseBone('Spine', -0.18 * reachArc, 0);
        this.poseBone('RightArm', -1.2 * reachArc, 0.28);
        this.poseBone('RightForeArm', -0.25, 0);
        this.poseBone('LeftArm', -0.25 * reachArc, -0.38);
        this.poseBone('LeftForeArm', -0.2, 0);
      } else if (holdingKind === 'bowl') {
        // Both hands brought inward in front of chest/waist cradling the bowl
        this.poseBone('Spine', -0.05, 0);
        this.poseBone('LeftArm', -0.65, -0.58);
        this.poseBone('RightArm', -0.65, 0.58);
        this.poseBone('LeftForeArm', -0.74, 0);
        this.poseBone('RightForeArm', -0.74, 0);
      } else if (holdingKind === 'ing') {
        // Carrying picked ingredient in right hand
        this.poseBone('Spine', 0, 0);
        this.poseBone('RightArm', -0.75, 0.42);
        this.poseBone('RightForeArm', -0.65, 0);
        this.poseBone('LeftArm', s * 0.35, -0.38);
        this.poseBone('LeftForeArm', -0.15, 0);
      } else if (isCooking) {
        // Natural standing wok posture with spatula ready
        this.poseBone('Spine', -0.06, 0);
        this.poseBone('LeftArm', -0.36, -0.44);
        this.poseBone('LeftForeArm', -0.4, 0);
        this.poseBone('RightArm', -0.64, 0.42);
        this.poseBone('RightForeArm', -0.46, 0);
      } else {
        // Natural relaxed arms tucked beside body (NOT sticking out)
        this.poseBone('Spine', 0, 0);
        this.poseBone('LeftArm', s * 0.4, -0.38);
        this.poseBone('RightArm', -s * 0.4, 0.38);
        this.poseBone('LeftForeArm', -0.16, 0);
        this.poseBone('RightForeArm', -0.16, 0);
      }
    } else {
      // Quaternius starts in T-pose: drop arms by -1.24 (L) and +1.24 (R)
      this.poseBone('UpperLegL', -s * 0.52, 0);
      this.poseBone('UpperLegR', s * 0.52, 0);
      this.poseBone('LowerLegL', Math.max(0, s) * 0.48, 0);
      this.poseBone('LowerLegR', Math.max(0, -s) * 0.48, 0);
      this.poseBone('UpperArmL', s * 0.35, -1.24);
      this.poseBone('UpperArmR', -s * 0.35, 1.24);
      this.poseBone('LowerArmL', -0.15, 0);
      this.poseBone('LowerArmR', -0.15, 0);
    }
  }

  applyWalk(phase, speedRatio) {
    this.applyPose({ walkPhase: phase, speedRatio });
  }

  applySeated() {
    if (this.type === 'quat') {
      this.poseBone('UpperLegL', -1.42, 0);
      this.poseBone('UpperLegR', -1.42, 0);
      this.poseBone('LowerLegL', 1.38, 0);
      this.poseBone('LowerLegR', 1.38, 0);
      this.poseBone('UpperArmL', -0.52, -1.36);
      this.poseBone('UpperArmR', -0.52, 1.36);
      this.poseBone('LowerArmL', -0.78, 0);
      this.poseBone('LowerArmR', -0.78, 0);
    }
  }
}

export class NightMarketGame {
  constructor(canvas, models, sound, callbacks) {
    this.canvas = canvas;
    this.models = models;
    this.sound = sound;
    this.cb = callbacks;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060913);
    this.scene.fog = new THREE.FogExp2(0x090e1c, 0.048);

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 70);
    this.camYaw = 0.22; // Slight cinematic diagonal view matching Option 2
    this.camPitch = 0.18;

    // Post-processing Bloom for warm bulbs, lanterns, neon & wok flames
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.45, 0.92);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.obstacles = [];
    this.crates = [];
    this.tables = [];
    this.lanterns = [];
    this.crowd = [];
    this.particles = [];
    this.rainDrops = [];
    this.clickTargets = [];
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(0, 0);
    this.mouseLook = { x: 0, y: 0 };
    this.hoveredTarget = null;
    this.hoveredPoint = null;

    // Chef 3rd-person state (positioned in the L-shaped inner left wing behind wok)
    this.chef = {
      pos: CHEF_HOME.clone(),
      vel: new THREE.Vector3(),
      yaw: Math.PI - 0.34,
      walkPhase: 0,
      speed: 0,
      holding: null,
      holdMesh: null,
      anim: null,
      reachAnim: 0,
      task: null,
    };

    // Game state
    this.mode = 'menu';
    this.difficulty = DIFFICULTIES[1];
    this.shiftIdx = 0;
    this.clock = 0;
    this.score = 0;
    this.tips = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.servedCount = 0;
    this.missedCount = 0;
    this.shiftServed = 0;
    this.shiftTotal = 0;
    this.shiftSpawned = 0;
    this.spawnTimer = 0;
    this.nextShiftTimer = 0;

    // Wok state
    this.wokItems = [];
    this.tossAnim = 0;
    this.flameBurst = 0;
    this.burnWarnCooldown = 0;

    this.patrons = [null, null, null];
    this.activeOrderSlot = 0;

    this.instinct = false;
    this.keys = {};
    this.nearestPrompt = null;

    this.buildWorld();
    this.resize();
  }

  addObstacle(cx, cz, w, d) {
    this.obstacles.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
    });
  }

  buildEnvReflections() {
    // Baked night-market reflection environment so wet puddles & steel glint with neon/amber
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x090e1c);
    const warm = new THREE.Mesh(
      new THREE.SphereGeometry(2, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff8c3a })
    );
    warm.position.set(0, 4, 2);
    envScene.add(warm);
    const cyan = new THREE.Mesh(
      new THREE.SphereGeometry(2, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x26e0ff })
    );
    cyan.position.set(-6, 4, -4);
    envScene.add(cyan);
    const pink = new THREE.Mesh(
      new THREE.SphereGeometry(2, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff3d8b })
    );
    pink.position.set(6, 4, -4);
    envScene.add(pink);
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
  }

  makeCobbleTextures() {
    const size = 512;
    const c1 = document.createElement('canvas');
    c1.width = c1.height = size;
    const ctx = c1.getContext('2d');
    ctx.fillStyle = '#111621';
    ctx.fillRect(0, 0, size, size);

    const c2 = document.createElement('canvas');
    c2.width = c2.height = size;
    const rtx = c2.getContext('2d');
    rtx.fillStyle = '#5a5a5a';
    rtx.fillRect(0, 0, size, size);

    for (let row = 0; row < 16; row++) {
      const y = row * 32;
      const off = (row % 2) * 24;
      for (let col = -1; col < 12; col++) {
        const x = col * 48 + off;
        const shade = 20 + ((row * 7 + col * 13) % 16);
        ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 12})`;
        ctx.fillRect(x + 2, y + 2, 44, 28);
        const wet = (row * 11 + col * 5) % 4 === 0 ? '#0c0c0c' : '#686868';
        rtx.fillStyle = wet;
        rtx.fillRect(x + 2, y + 2, 44, 28);
      }
    }
    const map = new THREE.CanvasTexture(c1);
    const rough = new THREE.CanvasTexture(c2);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
    map.repeat.set(9, 9);
    rough.repeat.set(9, 9);
    return { map, rough };
  }

  makeNeonTexture(lines, color) {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 384;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#090d18';
    ctx.fillRect(0, 0, 128, 384);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 112, 368);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 50px sans-serif';
    lines.forEach((ch, idx) => ctx.fillText(ch, 64, 72 + idx * 72));
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  makeWoodBowlBadgeTexture(label, accentHex) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#121620';
    ctx.beginPath();
    ctx.arc(32, 32, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = accentHex;
    ctx.stroke();
    ctx.fillStyle = '#f5c34b';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 32, 34);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  styleChefOutfit(chefRoot) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#242933';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let i = 0; i < 128; i += 4) {
      ctx.fillRect(i, 0, 1, 128);
      ctx.fillRect(0, i, 128, 1);
    }
    const shirtTex = new THREE.CanvasTexture(cv);
    shirtTex.colorSpace = THREE.SRGBColorSpace;
    shirtTex.wrapS = shirtTex.wrapT = THREE.RepeatWrapping;
    shirtTex.repeat.set(4, 4);

    chefRoot.traverse((m) => {
      if (!m.isMesh || !m.material) return;
      if (m.name === 'Wolf3D_Outfit_Top') {
        m.material = m.material.clone();
        m.material.map = shirtTex;
        m.material.color.setHex(0xffffff);
        m.material.roughness = 0.82;
        m.material.needsUpdate = true;
      } else if (m.name === 'Wolf3D_Outfit_Bottom') {
        m.material = m.material.clone();
        m.material.map = null;
        m.material.color.setHex(0x161a22);
        m.material.roughness = 0.85;
        m.material.needsUpdate = true;
      } else if (m.name === 'Wolf3D_Outfit_Footwear') {
        m.material = m.material.clone();
        m.material.map = null;
        m.material.color.setHex(0x101216);
        m.material.roughness = 0.55;
        m.material.needsUpdate = true;
      }
    });

    // Attach tailored dark street-chef waist apron & towel to Hips bone
    const hips = chefRoot.getObjectByName('Hips');
    if (hips) {
      const apronGroup = new THREE.Group();
      const apronMat = new THREE.MeshStandardMaterial({ color: 0x1a1e26, roughness: 0.86, side: THREE.DoubleSide });
      const frontFlap = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.195, 0.44, 14, 1, true, -Math.PI * 0.42, Math.PI * 0.84), apronMat);
      frontFlap.position.set(0, -0.18, 0.01);
      apronGroup.add(frontFlap);

      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.016, 8, 20), apronMat);
      belt.rotation.x = Math.PI / 2;
      belt.position.set(0, 0.03, 0.01);
      apronGroup.add(belt);

      const towel = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.2, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xdcd6c8, roughness: 0.9 })
      );
      towel.position.set(-0.15, -0.07, 0.08);
      towel.rotation.z = 0.12;
      apronGroup.add(towel);

      hips.add(apronGroup);
    }
  }

  buildWorld() {
    const s = this.scene;
    this.buildEnvReflections();

    // Moody warm-vs-cool Chinatown lighting
    this.hemiLight = new THREE.HemisphereLight(0x4b6aa8, 0x1a1210, 0.72);
    s.add(this.hemiLight);

    const moon = new THREE.DirectionalLight(0x7ca6e8, 0.65);
    moon.position.set(-7, 13, 6);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.left = -11;
    moon.shadow.camera.right = 11;
    moon.shadow.camera.top = 11;
    moon.shadow.camera.bottom = -11;
    s.add(moon);

    // Rain-slicked cobblestone street
    const { map: cobbleMap, rough: cobbleRough } = this.makeCobbleTextures();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshStandardMaterial({
        map: cobbleMap,
        roughnessMap: cobbleRough,
        roughness: 0.62,
        metalness: 0.35,
        envMapIntensity: 1.4,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    s.add(ground);
    this.registerClickTarget(ground, { kind: 'ground' });

    // Subtle golden ground ring indicator for click-to-move
    this.moveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.24, 24),
      new THREE.MeshBasicMaterial({ color: 0xf5c34b, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    this.moveRing.rotation.x = -Math.PI / 2;
    this.moveRing.position.y = 0.02;
    s.add(this.moveRing);

    this.buildChinatownBackdrop();

    // Main L-Shaped Wok Stall (matte dark timber & warm slate counter, zero sign blowout)
    const stall = this.models.clone('stall', true);
    stall.traverse((m) => {
      if (m.isMesh && m.material) {
        if (m.name.includes('sign')) {
          m.material.emissiveIntensity = 0.08;
          m.material.color.setHex(0x2d1a10);
          m.material.emissive.setHex(0x52260c);
        } else if (m.name.includes('counter')) {
          m.material.color.setHex(0x4b4640);
          m.material.roughness = 0.78;
        } else if (m.name.includes('burner_deck')) {
          m.visible = false;
        }
      }
    });
    stall.position.set(0, 0, 2.25);
    s.add(stall);
    this.addObstacle(0, 2.25, 3.54, 1.38);

    // L-Shaped Left Wing Return Counter (frames the chef on the left third)
    const wingDarkWood = new THREE.MeshStandardMaterial({ color: 0x342115, roughness: 0.8 });
    const wingCounterMat = new THREE.MeshStandardMaterial({ color: 0x4b4640, roughness: 0.78 });
    const wingBase = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.9, 1.48), wingDarkWood);
    wingBase.position.set(-1.66, 0.45, 3.45);
    wingBase.castShadow = true;
    wingBase.receiveShadow = true;
    s.add(wingBase);
    const wingTop = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.09, 1.54), wingCounterMat);
    wingTop.position.set(-1.66, 0.93, 3.45);
    wingTop.castShadow = true;
    wingTop.receiveShadow = true;
    s.add(wingTop);
    this.addObstacle(-1.66, 3.45, 0.78, 1.54);

    // Stainless burner prep plate directly beneath the left-of-center wok
    const wokPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.035, 0.98),
      new THREE.MeshStandardMaterial({ color: 0x565e66, roughness: 0.42, metalness: 0.75 })
    );
    wokPlate.position.set(WOK_POS.x, 0.982, WOK_POS.z);
    wokPlate.receiveShadow = true;
    s.add(wokPlate);

    // Warm string-of-bulbs along the stall awning front
    const bulbGeo = new THREE.SphereGeometry(0.034, 10, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffc978 });
    for (let i = -3; i <= 3; i++) {
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(i * 0.48, 2.22 - Math.cos(i * 0.35) * 0.06, 1.48);
      s.add(bulb);
    }
    const stallWarmLight = new THREE.PointLight(0xffad58, 1.6, 6.8, 1.6);
    stallWarmLight.position.set(0.25, 2.15, 2.25);
    s.add(stallWarmLight);

    // Kenney Food Kit counter props arranged on left wing & next to wok
    const oil = this.models.clone('food_oil');
    oil.position.set(-1.62, 0.98, 2.98);
    oil.scale.setScalar(0.62);
    s.add(oil);

    const sauce = this.models.clone('food_sauce');
    sauce.position.set(-1.62, 0.98, 3.16);
    sauce.scale.setScalar(0.66);
    s.add(sauce);

    for (let k = 0; k < 2; k++) {
      const bStack = this.models.clone('food_bowl');
      bStack.position.set(-1.58, 0.98 + k * 0.055, 3.55);
      bStack.scale.setScalar(0.65);
      s.add(bStack);
    }

    // Burner + Wok anchored on left-center of main counter
    const burner = this.models.clone('burner_ring');
    burner.position.set(WOK_POS.x, 0.985, WOK_POS.z);
    s.add(burner);

    this.flameMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.19, 0.13, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff7b29,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.flameMesh.position.set(WOK_POS.x, 1.03, WOK_POS.z);
    this.flameMesh.rotation.x = Math.PI;
    s.add(this.flameMesh);

    this.burnerLight = new THREE.PointLight(0xff6b24, 2.1, 3.6, 1.6);
    this.burnerLight.position.set(WOK_POS.x, 1.18, WOK_POS.z);
    s.add(this.burnerLight);

    this.wokGroup = new THREE.Group();
    this.wokGroup.position.copy(WOK_POS);
    const wokMesh = this.models.clone('wok');
    this.wokGroup.add(wokMesh);
    const wokHit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 0.44, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    wokHit.position.y = 0.16;
    this.wokGroup.add(wokHit);
    this.wokContentsGroup = new THREE.Group();
    this.wokGroup.add(this.wokContentsGroup);
    s.add(this.wokGroup);
    this.registerClickTarget(wokHit, { kind: 'wok', worldPos: new THREE.Vector3(WOK_POS.x, 1.55, WOK_POS.z) });

    // 6 Numbered Wooden Ingredient Bowls [1]-[6] strictly across the open front-right counter (zero chef occlusion!)
    const traySpots = [
      { x: 0.22, z: 1.98, rot: 0.14 },
      { x: 0.8, z: 1.98, rot: 0.04 },
      { x: 1.38, z: 1.98, rot: -0.08 },
      { x: 0.36, z: 2.52, rot: 0.12 },
      { x: 0.94, z: 2.52, rot: 0.0 },
      { x: 1.46, z: 2.52, rot: -0.1 },
    ];

    const bowlOuterGeo = new THREE.CylinderGeometry(0.195, 0.135, 0.085, 22);
    const bowlRimGeo = new THREE.TorusGeometry(0.185, 0.014, 8, 22);
    const bowlInnerGeo = new THREE.CylinderGeometry(0.165, 0.165, 0.02, 20);
    const woodOuterMat = new THREE.MeshStandardMaterial({ color: 0x6b3e21, roughness: 0.68 });
    const woodInnerMat = new THREE.MeshStandardMaterial({ color: 0x3f2312, roughness: 0.82 });

    INGREDIENTS.forEach((ing, i) => {
      const spot = traySpots[i];
      const crateGroup = new THREE.Group();
      crateGroup.position.set(spot.x, 0.985, spot.z);
      crateGroup.rotation.y = spot.rot;

      const crateMesh = new THREE.Mesh(bowlOuterGeo, woodOuterMat.clone());
      crateMesh.position.y = 0.042;
      crateMesh.castShadow = true;
      crateMesh.receiveShadow = true;
      crateGroup.add(crateMesh);

      const rimMesh = new THREE.Mesh(bowlRimGeo, woodOuterMat.clone());
      rimMesh.rotation.x = Math.PI / 2;
      rimMesh.position.y = 0.085;
      crateGroup.add(rimMesh);

      const bedMesh = new THREE.Mesh(bowlInnerGeo, woodInnerMat);
      bedMesh.position.y = 0.068;
      crateGroup.add(bedMesh);

      const instinctUniform = attachFresnelInstinct(crateMesh);

      // Textured Kenney food display piled neatly inside wooden bowl
      const display = new THREE.Group();
      display.position.set(0, 0.078, 0);
      for (let k = -1; k <= 1; k++) {
        const m = this.models.clone(ing.model);
        m.scale.setScalar((ing.scale || 1) * 0.72);
        m.position.set(k * 0.062, 0.015, k === 0 ? -0.04 : 0.04);
        m.rotation.y = k * 0.75;
        display.add(m);
      }
      crateGroup.add(display);

      // Crisp [1]-[6] badge floating gently right above front rim
      const badgeTex = this.makeWoodBowlBadgeTexture(ing.key, ing.color);
      const badge = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false })
      );
      badge.scale.set(0.16, 0.16, 1);
      badge.position.set(0, 0.21, 0.12);
      crateGroup.add(badge);

      const light = new THREE.PointLight(new THREE.Color(ing.color), 0.75, 1.5, 2.0);
      light.position.set(0, 0.3, 0);
      crateGroup.add(light);

      const hitBox = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.36, 12),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hitBox.position.y = 0.16;
      crateGroup.add(hitBox);

      s.add(crateGroup);
      this.registerClickTarget(hitBox, {
        kind: 'crate',
        ingId: ing.id,
        key: ing.key,
        pos: new THREE.Vector3(spot.x, 0, spot.z),
        worldPos: new THREE.Vector3(spot.x, 1.28, spot.z),
      });
      this.crates.push({
        ing,
        group: crateGroup,
        crateMesh,
        instinctUniform,
        pos: new THREE.Vector3(spot.x, 0.985, spot.z),
        display,
        light,
      });
    });

    // 3 Close Dining Tables right across from the stall so patrons sit close
    const tableSpots = [
      { x: -2.1, z: -0.65 },
      { x: 0.0, z: -0.95 },
      { x: 2.1, z: -0.65 },
    ];
    tableSpots.forEach((t, slot) => {
      const tbl = this.models.clone('table');
      tbl.position.set(t.x, 0, t.z);
      s.add(tbl);
      this.addObstacle(t.x, t.z, 1.3, 1.05);

      const l = this.models.clone('lantern');
      l.position.set(t.x, 2.75, t.z);
      l.scale.setScalar(0.75);
      s.add(l);
      this.lanterns.push({ mesh: l, phase: slot * 1.4 });

      const tLight = new THREE.PointLight(0xffaa55, 2.4, 5.5, 1.5);
      tLight.position.set(t.x, 2.35, t.z);
      s.add(tLight);

      const tableBowlAnchor = new THREE.Group();
      tableBowlAnchor.position.set(t.x + 0.22, 0.77, t.z - 0.14);
      s.add(tableBowlAnchor);

      this.tables.push({
        slot,
        pos: new THREE.Vector3(t.x, 0, t.z),
        servePos: new THREE.Vector3(t.x * 0.72, 0, t.z + 1.05),
        patronPos: new THREE.Vector3(t.x + 0.36, 0, t.z - 0.56),
        tableBowlAnchor,
      });
      this.registerClickTarget(tbl, {
        kind: 'table',
        slot,
        worldPos: new THREE.Vector3(t.x, 1.45, t.z),
      });
    });

    // Overhead Lantern Strings
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const l = this.models.clone('lantern');
      l.position.set(i * 2.1, 3.25 + Math.abs(i) * 0.1, -1.8);
      l.scale.setScalar(0.85);
      s.add(l);
      this.lanterns.push({ mesh: l, phase: i * 0.9 });
    }

    // Real Ready Player Me 3D Chef Character with tailored street-chef clothing
    this.chefGroup = new THREE.Group();
    this.chefModel = this.models.clone('human_rpm');
    this.styleChefOutfit(this.chefModel);
    this.chefGroup.add(this.chefModel);
    this.chefGroup.position.copy(this.chef.pos);
    s.add(this.chefGroup);

    this.chef.anim = new HumanAnimator(this.chefModel, 'rpm');
    this.chef.anim.applyPose({ isCooking: true });

    // Put a real Kenney cooking spatula in the chef's right hand!
    const rHand = this.chefModel.getObjectByName('RightHand');
    if (rHand) {
      const spat = this.models.clone('food_spatula');
      spat.scale.setScalar(0.55);
      spat.rotation.set(Math.PI / 2, 0, 0);
      spat.position.set(0, 0.12, 0.04);
      rHand.add(spat);
      this.spatulaMesh = spat;
    }

    this.chefHoldAnchor = new THREE.Group();
    this.chefHoldAnchor.position.set(0, 1.16, 0.36);
    this.chefGroup.add(this.chefHoldAnchor);

    // Ambient Chinatown Strolling Crowd (Quaternius CC0 humans)
    const crowdDefs = [
      { model: 'human_man1', z: -4.2, dir: 1, speed: 1.05 },
      { model: 'human_woman1', z: -5.1, dir: -1, speed: 0.9 },
      { model: 'human_man2', z: -3.5, dir: 1, speed: 0.85 },
      { model: 'human_woman2', z: -5.8, dir: -1, speed: 1.0 },
    ];
    crowdDefs.forEach((cd, idx) => {
      const m = this.models.clone(cd.model);
      m.scale.setScalar(0.92);
      m.position.set((idx - 1.5) * 3.8, 0, cd.z);
      m.rotation.y = cd.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      s.add(m);
      const anim = new HumanAnimator(m, 'quat');
      anim.applyWalk(0, 0.7);
      this.crowd.push({ mesh: m, anim, dir: cd.dir, speed: cd.speed, phase: idx * 1.4 });
    });

    // Rain streaks
    const rainGeo = new THREE.BoxGeometry(0.012, 0.44, 0.012);
    const rainMat = new THREE.MeshBasicMaterial({ color: 0x8bb9ec, transparent: true, opacity: 0.22 });
    for (let i = 0; i < 120; i++) {
      const drop = new THREE.Mesh(rainGeo, rainMat);
      drop.position.set((Math.random() - 0.5) * 18, Math.random() * 6 + 0.5, (Math.random() - 0.5) * 16);
      drop.userData.speed = 7.8 + Math.random() * 3.5;
      s.add(drop);
      this.rainDrops.push(drop);
    }
  }

  buildChinatownBackdrop() {
    const s = this.scene;
    // Multi-story CC0 shophouse buildings framing the Chinatown alley
    const bldgPlacements = [
      { model: 'bldg_2story_balcony', x: -8.8, z: -2.2, rot: Math.PI / 2, scale: 2.35 },
      { model: 'bldg_3story_balcony', x: -8.8, z: -7.2, rot: Math.PI / 2, scale: 2.35 },
      { model: 'bldg_2story_sign', x: 8.8, z: -2.2, rot: -Math.PI / 2, scale: 2.35 },
      { model: 'bldg_3story_balcony', x: 8.8, z: -7.2, rot: -Math.PI / 2, scale: 2.35 },
      { model: 'bldg_2story_sign', x: -3.2, z: -9.8, rot: 0, scale: 2.4 },
      { model: 'bldg_3story_balcony', x: 3.2, z: -9.8, rot: 0, scale: 2.4 },
    ];
    for (const bp of bldgPlacements) {
      const b = this.models.clone(bp.model);
      b.scale.setScalar(bp.scale);
      b.position.set(bp.x, 0, bp.z);
      b.rotation.y = bp.rot;
      s.add(b);
    }

    // Background market stalls
    const st1 = this.models.clone('prop_stand1');
    st1.scale.setScalar(1.45);
    st1.position.set(-5.4, 0, -2.6);
    st1.rotation.y = Math.PI / 2;
    s.add(st1);

    const st2 = this.models.clone('prop_stand2');
    st2.scale.setScalar(1.45);
    st2.position.set(5.4, 0, -2.8);
    st2.rotation.y = -Math.PI / 2;
    s.add(st2);

    // Glowing Chinese Neon Signs
    const signs = [
      { x: -6.2, y: 3.6, z: -2.6, rot: Math.PI / 2, text: ['海', '鮮', '夜', '市'], col: '#26e0ff' },
      { x: 6.2, y: 3.5, z: -2.4, rot: -Math.PI / 2, text: ['龍', '門', '麵', '館'], col: '#ff3d8b' },
      { x: -1.8, y: 4.1, z: -7.2, rot: 0, text: ['港', '式', '炒', '麵'], col: '#ff9d3b' },
      { x: 2.2, y: 3.9, z: -7.2, rot: 0, text: ['金', '鼎', '餃', '子'], col: '#3effb5' },
    ];
    for (const sg of signs) {
      const tex = this.makeNeonTexture(sg.text, sg.col);
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 2.25, 0.14),
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 1.45,
        })
      );
      sign.position.set(sg.x, sg.y, sg.z);
      sign.rotation.y = sg.rot;
      s.add(sign);
    }

    const cyan = new THREE.PointLight(0x26e0ff, 3.8, 13, 1.5);
    cyan.position.set(-5.8, 3.4, -2.4);
    s.add(cyan);

    const pink = new THREE.PointLight(0xff3d8b, 3.8, 13, 1.5);
    pink.position.set(5.8, 3.4, -2.4);
    s.add(pink);
  }

  registerClickTarget(obj, meta) {
    obj.traverse((child) => {
      if (child.isMesh) {
        child.userData.clickMeta = meta;
        this.clickTargets.push(child);
      }
    });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
  }

  startNewGame(difficultyIdx) {
    this.difficulty = DIFFICULTIES[difficultyIdx] || DIFFICULTIES[1];
    this.mode = 'live';
    this.clock = 0;
    this.score = 0;
    this.tips = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.servedCount = 0;
    this.missedCount = 0;

    // Frame chef on left-wing L-cart so all 6 front-right bowls stay 100% open & clickable
    this.chef.pos.copy(CHEF_HOME);
    this.chef.yaw = Math.PI - 0.34;
    this.chef.task = null;
    this.chef.reachAnim = 0;
    this.camYaw = 0.24;
    this.camPitch = 0.24;
    this.setHolding(null);
    this.clearWok();
    this.clearPatrons();
    this.startShift(0);
    this.sound.init();
  }

  startShift(idx) {
    this.shiftIdx = idx;
    const shift = SHIFTS[idx];
    this.shiftServed = 0;
    this.shiftTotal = shift.ordersTotal;
    this.shiftSpawned = 0;
    this.spawnTimer = 0.4;
    this.nextShiftTimer = 0;
    this.sound.cue('shift');
    this.cb.onBanner?.(`SHIFT 0${shift.num} · ${shift.title}`, shift.subtitle);
  }

  clearPatrons() {
    for (let i = 0; i < this.patrons.length; i++) {
      if (this.patrons[i]) {
        this.scene.remove(this.patrons[i].group);
        this.patrons[i] = null;
      }
    }
    for (const t of this.tables) {
      if (t.tableBowlAnchor) {
        while (t.tableBowlAnchor.children.length) t.tableBowlAnchor.remove(t.tableBowlAnchor.children[0]);
      }
    }
  }

  clearWok() {
    for (const item of this.wokItems) this.wokContentsGroup.remove(item.mesh);
    this.wokItems = [];
  }

  setHolding(holding) {
    if (this.chef.holdMesh) {
      this.chef.holdMesh.parent?.remove(this.chef.holdMesh);
      this.chef.holdMesh = null;
    }
    this.chef.holding = holding;
    if (this.spatulaMesh) {
      this.spatulaMesh.visible = !holding;
    }
    if (!holding) return;

    if (holding.kind === 'ing') {
      const def = ING_MAP[holding.ingId];
      const m = this.models.clone(def.model);
      m.scale.setScalar((def.scale || 1) * 0.72);
      const rHand = this.chefModel.getObjectByName('RightHand');
      if (rHand) {
        m.position.set(0, 0.08, 0.05);
        rHand.add(m);
      } else {
        this.chefHoldAnchor.add(m);
      }
      this.chef.holdMesh = m;
    } else if (holding.kind === 'bowl') {
      const bowl = this.models.clone('food_bowl');
      bowl.scale.setScalar(0.68);
      holding.items.forEach((id, idx) => {
        const def = ING_MAP[id];
        const g = this.models.clone(def.model);
        g.scale.setScalar((def.scale || 1) * 0.42);
        const a = (idx / Math.max(1, holding.items.length)) * Math.PI * 2;
        g.position.set(Math.cos(a) * 0.06, 0.08 + idx * 0.012, Math.sin(a) * 0.06);
        bowl.add(g);
      });
      this.chefHoldAnchor.add(bowl);
      this.chef.holdMesh = bowl;
    }
  }

  getActiveOrderPatron() {
    if (this.patrons[this.activeOrderSlot]?.state === 'waiting') {
      return this.patrons[this.activeOrderSlot];
    }
    for (let i = 0; i < this.patrons.length; i++) {
      if (this.patrons[i]?.state === 'waiting') {
        this.activeOrderSlot = i;
        return this.patrons[i];
      }
    }
    return null;
  }

  getNeededIngredients() {
    const active = this.getActiveOrderPatron();
    if (!active) return [];
    const need = [...active.order.items];
    for (const w of this.wokItems) {
      const idx = need.indexOf(w.id);
      if (idx >= 0) need.splice(idx, 1);
    }
    if (this.chef.holding?.kind === 'ing') {
      const idx = need.indexOf(this.chef.holding.ingId);
      if (idx >= 0) need.splice(idx, 1);
    }
    return need;
  }

  triggerIngredientPickup(ingId) {
    if (this.mode !== 'live') return;
    if (this.chef.holding?.kind === 'bowl') {
      this.cb.onToast?.('Serve the bowl in your hands first!');
      return;
    }
    // If already mid-grab with another ingredient, finish dropping it cleanly
    if (this.chef.holding?.kind === 'ing') {
      this.dropIntoWok(this.chef.holding.ingId);
      this.setHolding(null);
    }
    const crate = this.crates.find((c) => c.ing.id === ingId);
    if (!crate) return;
    this.chef.task = {
      type: 'grab_to_wok',
      phase: 'reach',
      t: 0,
      ingId,
      cratePos: crate.pos.clone(),
    };
  }

  triggerWokClick() {
    if (this.mode !== 'live') return;
    if (this.chef.holding?.kind === 'ing') {
      const ingId = this.chef.holding.ingId;
      this.setHolding(null);
      this.dropIntoWok(ingId);
      return;
    }
    if (this.wokItems.length === 0) {
      this.cb.onToast?.('Click an ingredient crate beside the stall first!', 1200);
      return;
    }
    const st = this.getWokStatus();
    if (st.state === 'burnt') {
      this.clearWok();
      this.sound.cue('trash');
      this.cb.onToast?.('Dumped burnt food. Toss earlier!', 1400);
      return;
    }
    if (st.cook >= 0.55) {
      if (this.chef.holding?.kind === 'bowl') {
        this.cb.onToast?.('Click a seated customer to serve the bowl!', 1200);
        return;
      }
      this.plateWokToHands();
    } else {
      this.tossWok(true);
    }
  }

  plateWokToHands() {
    const st = this.getWokStatus();
    if (this.wokItems.length === 0 || st.cook < 0.55 || st.state === 'burnt') return false;
    const items = this.wokItems.map((w) => w.id);
    this.chef.reachAnim = 0.28;
    this.setHolding({
      kind: 'bowl',
      items,
      avgCook: st.cook,
      wokHei: st.wokHei,
    });
    this.clearWok();
    this.sound.cue('plate');
    this.cb.onToast?.('Plated! Click a seated customer to serve.', 1400);
    return true;
  }

  triggerServeTable(slot) {
    if (this.mode !== 'live') return;
    const patron = this.patrons[slot];
    if (!patron || patron.state !== 'waiting') return;

    if (!this.chef.holding && this.wokItems.length > 0) {
      const st = this.getWokStatus();
      if (st.cook >= 0.55 && st.state !== 'burnt') {
        this.plateWokToHands();
      } else {
        this.cb.onToast?.('Keep cooking until the wok bar turns green!', 1200);
        return;
      }
    }
    if (this.chef.holding?.kind !== 'bowl') {
      this.cb.onToast?.('Cook the order in the wok first!', 1200);
      return;
    }
    this.chef.task = {
      type: 'deliver',
      phase: this.chef.pos.z > 2.8 ? 'exit_stall' : 'walk_to_table',
      slot,
      t: 0,
      via: new THREE.Vector3(2.22, 0, 2.25),
      target: this.tables[slot].servePos.clone(),
      home: CHEF_HOME.clone(),
    };
  }

  updateAimRaycast(ndcX = 0, ndcY = 0) {
    if (this.mode !== 'live') {
      this.hoveredTarget = null;
      return;
    }
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickTargets, false);
    const hit = hits.find((h) => h.object.userData.clickMeta?.kind !== 'ground');
    if (hit && hit.distance < 8.5) {
      this.hoveredTarget = hit.object.userData.clickMeta;
    } else {
      this.hoveredTarget = null;
    }
  }

  handlePointerMove(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.updateAimRaycast(x, y);
  }

  handlePointerClick() {
    if (this.mode !== 'live') return;
    this.interact();
  }

  interact() {
    if (this.mode !== 'live') return;
    if (this.hoveredTarget) {
      if (this.hoveredTarget.kind === 'crate') { this.triggerIngredientPickup(this.hoveredTarget.ingId); return; }
      if (this.hoveredTarget.kind === 'wok') { this.triggerWokClick(); return; }
      if (this.hoveredTarget.kind === 'table') { this.triggerServeTable(this.hoveredTarget.slot); return; }
    }
    if (!this.nearestPrompt) return;
    const act = this.nearestPrompt;
    if (act.type === 'crate') this.triggerIngredientPickup(act.ingId);
    else if (act.type === 'wok_add' || act.type === 'wok_plate') this.triggerWokClick();
    else if (act.type === 'serve') this.triggerServeTable(act.slot);
  }

  dropIntoWok(ingId) {
    if (this.wokItems.length >= 6) {
      this.cb.onToast?.('Wok is full!');
      return;
    }
    const ing = ING_MAP[ingId];
    const mesh = this.models.clone(ing.model, true);
    mesh.scale.setScalar((ing.scale || 1) * 0.52);
    mesh.traverse((c) => {
      if (c.isMesh && c.material) {
        c.userData.baseColor = c.material.color.clone();
      }
    });
    const pos = new THREE.Vector3((Math.random() - 0.5) * 0.14, 0.07, (Math.random() - 0.5) * 0.14);
    mesh.position.copy(pos);
    this.wokContentsGroup.add(mesh);

    this.wokItems.push({
      id: ingId,
      mesh,
      pos,
      vel: new THREE.Vector3(0, 0.5, 0),
      rotVel: new THREE.Vector3(2, 3, 2),
      cook: 0,
      scorch: 0,
      wokHei: 0,
    });
    this.spawnParticles(WOK_POS.x, WOK_POS.y + 0.14, WOK_POS.z, 7, 0xffffff, 0.55);
    this.sound.cue('drop');
  }

  tossWok(ignoreDist = false) {
    if (this.mode !== 'live' || this.tossAnim > 0.1) return;
    if (!ignoreDist && this.chef.pos.distanceTo(WOK_POS) > 2.6) return;
    if (this.wokItems.length === 0) return;

    this.chef.yaw = Math.atan2(WOK_POS.x - this.chef.pos.x, WOK_POS.z - this.chef.pos.z);
    this.tossAnim = 0.44;
    this.flameBurst = 0.4;
    let wokHeiHit = false;
    for (const item of this.wokItems) {
      item.vel.set((Math.random() - 0.5) * 0.24, 1.55 + Math.random() * 0.3, (Math.random() - 0.5) * 0.24);
      item.rotVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 12);
      item.scorch = Math.max(0, item.scorch - 0.55);
      if (item.cook >= 0.3 && item.cook <= 1.2) {
        item.wokHei = Math.min(1, item.wokHei + 0.55);
        wokHeiHit = true;
      }
    }
    this.spawnParticles(WOK_POS.x, WOK_POS.y + 0.2, WOK_POS.z, 12, 0xff8a24, 1.15, true);
    this.sound.cue(wokHeiHit ? 'wokhei' : 'toss');
  }

  dumpCurrent() {
    if (this.mode !== 'live') return;
    if (this.chef.holding) {
      this.setHolding(null);
      this.sound.cue('trash');
      this.cb.onToast?.('Discarded item in hands', 1000);
    } else if (this.wokItems.length > 0 && this.chef.pos.distanceTo(WOK_POS) < 2.5) {
      this.clearWok();
      this.sound.cue('trash');
      this.cb.onToast?.('Cleared Wok', 1000);
    }
  }

  servePatron(slot) {
    const patron = this.patrons[slot];
    const bowl = this.chef.holding;
    if (!patron || patron.state !== 'waiting' || !bowl || bowl.kind !== 'bowl') return;

    const want = [...patron.order.items].sort();
    const got = [...bowl.items].sort();
    const exact = want.length === got.length && want.every((v, i) => v === got[i]);

    if (!exact) {
      this.sound.cue('wrong');
      this.cb.onToast?.('Wrong ingredients for this customer! [X] to clear.', 1700);
      return;
    }

    this.setHolding(null);
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.servedCount++;
    this.shiftServed++;

    const mult = Math.min(3, 1 + Math.floor(this.streak / 2) * 0.5);
    const wokHeiBonus = bowl.wokHei >= 0.45 ? 110 : 40;
    const base = 180 + want.length * 50 + wokHeiBonus + (patron.vip ? 120 : 0);
    const earned = Math.round(base * mult);
    const tip = bowl.wokHei >= 0.45 ? 10 : 5;
    this.score += earned;
    this.tips += tip;

    patron.state = 'leaving';
    patron.happy = true;
    patron.leaveTimer = 1.25;
    const anchor = this.tables[slot].tableBowlAnchor;
    if (anchor) {
      while (anchor.children.length) anchor.remove(anchor.children[0]);
      const servedBowl = this.models.clone('food_bowl');
      servedBowl.scale.setScalar(0.65);
      bowl.items.forEach((id, idx) => {
        const def = ING_MAP[id];
        const g = this.models.clone(def.model);
        g.scale.setScalar((def.scale || 1) * 0.4);
        const a = (idx / Math.max(1, bowl.items.length)) * Math.PI * 2;
        g.position.set(Math.cos(a) * 0.05, 0.07 + idx * 0.01, Math.sin(a) * 0.05);
        servedBowl.add(g);
      });
      anchor.add(servedBowl);
    }
    this.spawnParticles(patron.group.position.x, 1.3, patron.group.position.z, 16, 0xffd166, 1.4, true);
    this.sound.cue('serve');
    this.cb.onToast?.(`+$${tip + earned} · ${bowl.wokHei >= 0.45 ? 'MASTER WOK HEI!' : 'SERVED!'}`, 1600);
  }

  spawnPatron() {
    const free = this.patrons.map((p, i) => (p === null ? i : -1)).filter((i) => i >= 0);
    if (free.length === 0) return;

    const slot = free[Math.floor(Math.random() * free.length)];
    const shift = SHIFTS[this.shiftIdx];
    const isVip = Math.random() < shift.vipChance;
    const pool = isVip ? PATRON_PALETTES.filter((p) => p.vip) : PATRON_PALETTES.filter((p) => !p.vip);
    const pal = pool[Math.floor(Math.random() * pool.length)];

    const humanModels = isVip
      ? ['human_vip']
      : ['human_man1', 'human_man2', 'human_woman1', 'human_woman2'];
    const modelName = humanModels[Math.floor(Math.random() * humanModels.length)];

    const group = new THREE.Group();
    const mesh = this.models.clone(modelName, true);
    mesh.scale.setScalar(0.92);
    group.add(mesh);
    group.position.set(this.tables[slot].patronPos.x, 0, -4.6);
    this.scene.add(group);
    this.registerClickTarget(mesh, {
      kind: 'table',
      slot,
      worldPos: new THREE.Vector3(this.tables[slot].pos.x, 1.45, this.tables[slot].pos.z),
    });

    const anim = new HumanAnimator(mesh, 'quat');
    const instinctUniform = attachFresnelInstinct(mesh);

    const count = shift.minIng + Math.floor(Math.random() * (shift.maxIng - shift.minIng + 1));
    const items = ['noodles'];
    while (items.length < count) {
      const pick = INGREDIENTS[Math.floor(Math.random() * INGREDIENTS.length)].id;
      if (!items.includes(pick) || count > 3) items.push(pick);
    }
    const maxPatience = (shift.basePatience + 16) * this.difficulty.patienceMult;

    this.patrons[slot] = {
      slot,
      name: pal.name,
      vip: isVip,
      group,
      anim,
      instinctUniform,
      target: this.tables[slot].patronPos.clone(),
      state: 'entering',
      happy: false,
      leaveTimer: 0,
      patience: maxPatience,
      maxPatience,
      order: { items },
    };
    this.shiftSpawned++;
  }

  spawnParticles(x, y, z, count, colorHex, speed = 0.8, emissive = false) {
    const geo = new THREE.SphereGeometry(0.036, 6, 6);
    const mat = emissive
      ? new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 })
      : new THREE.MeshStandardMaterial({ color: colorHex, transparent: true, opacity: 0.72, roughness: 0.9 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.position.set(x + (Math.random() - 0.5) * 0.14, y, z + (Math.random() - 0.5) * 0.14);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * speed * 0.8, 0.45 + Math.random() * speed, (Math.random() - 0.5) * speed * 0.8),
        life: 0.5 + Math.random() * 0.4,
        maxLife: 0.9,
      });
    }
  }

  canStandAt(x, z) {
    const r = 0.3;
    if (x < -ARENA_X + r || x > ARENA_X - r || z < ARENA_Z_MIN + r || z > ARENA_Z_MAX - r) return false;
    for (const o of this.obstacles) {
      if (x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r) return false;
    }
    return true;
  }

  update(dt) {
    const now = performance.now() * 0.001;

    for (const l of this.lanterns) l.mesh.rotation.z = Math.sin(now * 1.4 + l.phase) * 0.06;
    for (const r of this.rainDrops) {
      r.position.y -= r.userData.speed * dt;
      if (r.position.y < -0.2) r.position.y = 5.5 + Math.random();
    }
    for (const c of this.crates) {
      c.display.rotation.y += dt * 0.7;
      c.display.position.y = 0.078 + Math.sin(now * 2.2 + c.pos.x) * 0.008;
    }
    if (this.moveRing.material.opacity > 0) {
      this.moveRing.material.opacity = Math.max(0, this.moveRing.material.opacity - dt * 1.1);
      this.moveRing.scale.setScalar(1 + (1 - this.moveRing.material.opacity) * 0.4);
    }

    // Strolling Chinatown crowd
    for (const npc of this.crowd) {
      npc.mesh.position.x += npc.dir * npc.speed * dt;
      if (npc.mesh.position.x > 6.5) {
        npc.dir = -1;
        npc.mesh.rotation.y = -Math.PI / 2;
      } else if (npc.mesh.position.x < -6.5) {
        npc.dir = 1;
        npc.mesh.rotation.y = Math.PI / 2;
      }
      npc.phase += dt * npc.speed * 5.2;
      npc.anim.applyWalk(npc.phase, 0.72);
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.multiplyScalar(1 + dt * 1.1);
      p.mesh.material.opacity = Math.max(0, (p.life / p.maxLife) * 0.78);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    // Burner flame
    this.flameMesh.scale.set(0.95 + Math.sin(now * 28) * 0.05, 1.0 + Math.sin(now * 34) * 0.14, 0.95);
    this.burnerLight.intensity = 2.0 + (this.flameBurst > 0 ? 3.8 : 0);
    this.flameBurst = Math.max(0, this.flameBurst - dt);

    // Wok toss arc
    let tossArc = 0;
    if (this.tossAnim > 0) {
      this.tossAnim = Math.max(0, this.tossAnim - dt);
      const u = 1 - this.tossAnim / 0.44;
      tossArc = Math.sin(u * Math.PI);
      this.wokGroup.position.set(WOK_POS.x, WOK_POS.y + tossArc * 0.14, WOK_POS.z - tossArc * 0.12);
      this.wokGroup.rotation.x = -tossArc * 0.34;
    } else {
      this.wokGroup.position.copy(WOK_POS);
      this.wokGroup.rotation.set(0, 0, 0);
    }

    if (this.mode !== 'live') {
      // Show chef standing at L-cart left wing in cinematic angle on menu
      this.chefGroup.position.copy(CHEF_HOME);
      this.chefGroup.rotation.y = Math.PI - 0.34;
      this.chef.anim.applyPose({ isCooking: true });
      const a = Math.sin(now * 0.3) * 0.16;
      this.camera.position.set(-1.35 + a, 1.95, 5.25);
      this.camera.lookAt(0.35, 1.15, 0.7);
      this.sound.updateAmbience(false, 0, 0, false);
      return;
    }

    this.clock += dt;
    this.burnWarnCooldown = Math.max(0, this.burnWarnCooldown - dt);

    this.hemiLight.color.setHex(this.instinct ? 0x2a3b58 : 0x4b6aa8);
    this.scene.fog.color.setHex(this.instinct ? 0x050912 : 0x090e1c);

    // Chef choreography task (mouse-click driven) OR manual WASD
    let reachArc = 0;
    if (this.chef.reachAnim > 0) {
      this.chef.reachAnim = Math.max(0, this.chef.reachAnim - dt);
      reachArc = Math.sin((1 - this.chef.reachAnim / 0.28) * Math.PI);
    }

    const turnToward = (tx, tz, rate = 16) => {
      const targetYaw = Math.atan2(tx - this.chef.pos.x, tz - this.chef.pos.z);
      let diff = targetYaw - this.chef.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.chef.yaw += diff * (1 - Math.exp(-rate * dt));
    };

    const stepToward = (tx, tz, spd = 4.6) => {
      const dx = tx - this.chef.pos.x;
      const dz = tz - this.chef.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.08) {
        this.chef.speed = 0;
        return true;
      }
      const step = Math.min(dist, spd * dt);
      this.chef.pos.x += (dx / dist) * step;
      this.chef.pos.z += (dz / dist) * step;
      this.chef.speed = spd;
      this.chef.walkPhase += step * 5.6;
      turnToward(tx, tz, 16);
      return false;
    };

    const task = this.chef.task;
    if (task?.type === 'walk_to' && (this.keys.KeyW || this.keys.KeyA || this.keys.KeyS || this.keys.KeyD || this.keys.ArrowUp || this.keys.ArrowDown || this.keys.ArrowLeft || this.keys.ArrowRight)) {
      this.chef.task = null;
    }
    if (this.chef.task) {
      const task = this.chef.task;
      if (task.type === 'grab_to_wok') {
        if (task.phase === 'reach') {
          const standX = THREE.MathUtils.clamp(task.cratePos.x - 0.16, -0.88, 1.32);
          const arrived = stepToward(standX, 3.45, 5.2);
          if (arrived) {
            task.t += dt;
            turnToward(task.cratePos.x, task.cratePos.z, 20);
            reachArc = Math.sin(Math.min(1, task.t / 0.24) * Math.PI);
            if (task.t >= 0.12 && !this.chef.holding) {
              this.setHolding({ kind: 'ing', ingId: task.ingId });
              this.sound.cue('click');
            }
            if (task.t >= 0.24) {
              task.phase = 'drop';
              task.t = 0;
            }
          }
        } else if (task.phase === 'drop') {
          const arrivedWok = stepToward(CHEF_HOME.x, CHEF_HOME.z, 5.2);
          if (arrivedWok) {
            task.t += dt;
            turnToward(WOK_POS.x, WOK_POS.z, 20);
            reachArc = Math.sin(Math.min(1, task.t / 0.22) * Math.PI);
            if (task.t >= 0.12 && this.chef.holding?.kind === 'ing') {
              this.dropIntoWok(this.chef.holding.ingId);
              this.setHolding(null);
            }
            if (task.t >= 0.22) {
              this.chef.task = null;
            }
          }
        }
      } else if (task.type === 'walk_to') {
        if (stepToward(task.target.x, task.target.z, 4.5)) {
          this.chef.task = null;
        }
      } else if (task.type === 'deliver') {
        if (task.phase === 'exit_stall') {
          if (stepToward(task.via.x, task.via.z, 5.2)) {
            task.phase = 'walk_to_table';
          }
        } else if (task.phase === 'walk_to_table') {
          if (stepToward(task.target.x, task.target.z, 5.0)) {
            task.phase = 'place';
            task.t = 0;
          }
        } else if (task.phase === 'place') {
          const tblPos = this.tables[task.slot].pos;
          turnToward(tblPos.x, tblPos.z, 20);
          task.t += dt;
          reachArc = Math.sin(Math.min(1, task.t / 0.28) * Math.PI);
          if (task.t >= 0.15 && this.chef.holding?.kind === 'bowl') {
            this.servePatron(task.slot);
          }
          if (task.t >= 0.28) {
            task.phase = 'return_via';
          }
        } else if (task.phase === 'return_via') {
          if (stepToward(task.via.x, task.via.z, 5.2)) {
            task.phase = 'return_home';
          }
        } else if (task.phase === 'return_home') {
          if (stepToward(task.home.x, task.home.z, 5.0)) {
            this.chef.task = null;
            turnToward(WOK_POS.x, WOK_POS.z, 20);
          }
        }
      }
    } else {
      // Optional manual WASD movement
      let ix = ((this.keys.KeyD || this.keys.ArrowRight) ? 1 : 0) - ((this.keys.KeyA || this.keys.ArrowLeft) ? 1 : 0);
      let iz = ((this.keys.KeyS || this.keys.ArrowDown) ? 1 : 0) - ((this.keys.KeyW || this.keys.ArrowUp) ? 1 : 0);
      const len = Math.hypot(ix, iz);
      if (len > 1) {
        ix /= len;
        iz /= len;
      }
      const sprint = (this.keys.ShiftLeft || this.keys.ShiftRight) ? 1.45 : 1.0;
      const moveSpeed = 4.4 * sprint;
      const sinY = Math.sin(this.camYaw);
      const cosY = Math.cos(this.camYaw);
      const wx = (ix * cosY + iz * sinY) * moveSpeed;
      const wz = (-ix * sinY + iz * cosY) * moveSpeed;

      this.chef.vel.x = THREE.MathUtils.lerp(this.chef.vel.x, wx, 1 - Math.exp(-14 * dt));
      this.chef.vel.z = THREE.MathUtils.lerp(this.chef.vel.z, wz, 1 - Math.exp(-14 * dt));

      const prevX = this.chef.pos.x;
      const prevZ = this.chef.pos.z;
      if (this.canStandAt(prevX + this.chef.vel.x * dt, prevZ)) this.chef.pos.x += this.chef.vel.x * dt;
      if (this.canStandAt(this.chef.pos.x, prevZ + this.chef.vel.z * dt)) this.chef.pos.z += this.chef.vel.z * dt;

      const moved = Math.hypot(this.chef.pos.x - prevX, this.chef.pos.z - prevZ);
      this.chef.speed = moved / Math.max(0.001, dt);
      if (moved > 0.003) {
        turnToward(this.chef.pos.x + (this.chef.pos.x - prevX), this.chef.pos.z + (this.chef.pos.z - prevZ), 14);
        this.chef.walkPhase += moved * 5.6;
      }
    }

    const nearWok = Math.hypot(this.chef.pos.x - WOK_POS.x, this.chef.pos.z - WOK_POS.z) < 2.2;
    this.chefGroup.position.copy(this.chef.pos);
    this.chefGroup.rotation.y = this.chef.yaw;
    this.chef.anim.applyPose({
      walkPhase: this.chef.walkPhase,
      speedRatio: Math.min(1, this.chef.speed / 3.8),
      holdingKind: this.chef.holding?.kind || null,
      isCooking: nearWok && !this.chef.holding && this.chef.speed < 0.2,
      tossArc,
      reachArc,
    });

    // Hitman-style 360° Over-the-Shoulder Camera
    const shoulder = new THREE.Vector3(Math.cos(this.camYaw) * 0.46, 0, -Math.sin(this.camYaw) * 0.46);
    const back = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    const desiredCam = this.chef.pos
      .clone()
      .add(new THREE.Vector3(0, 1.72 + this.camPitch * 0.85, 0))
      .addScaledVector(shoulder, 1)
      .addScaledVector(back, 2.35);

    desiredCam.x = THREE.MathUtils.clamp(desiredCam.x, -ARENA_X + 0.5, ARENA_X - 0.5);
    desiredCam.z = THREE.MathUtils.clamp(desiredCam.z, ARENA_Z_MIN + 0.5, ARENA_Z_MAX + 1.2);
    this.camera.position.lerp(desiredCam, 1 - Math.exp(-14 * dt));

    const lookAt = this.chef.pos
      .clone()
      .add(new THREE.Vector3(0, 1.38 - this.camPitch * 0.9, 0))
      .addScaledVector(shoulder, 0.85)
      .addScaledVector(back, -3.2);
    this.camera.lookAt(lookAt);

    // Wok cooking
    const heatSpeed = 0.16 * this.difficulty.heatMult;
    let airborne = false;
    let anyBurning = false;
    for (const item of this.wokItems) {
      item.vel.y -= 7.2 * dt;
      item.pos.addScaledVector(item.vel, dt);
      item.mesh.rotation.x += item.rotVel.x * dt;
      item.mesh.rotation.y += item.rotVel.y * dt;
      item.mesh.rotation.z += item.rotVel.z * dt;

      const rad = Math.hypot(item.pos.x, item.pos.z);
      const floor = 0.035 + rad * rad * 1.1;
      if (item.pos.y <= floor) {
        item.pos.y = floor;
        item.vel.y = item.vel.y < -0.5 ? -item.vel.y * 0.18 : 0;
        item.vel.x *= 0.8;
        item.vel.z *= 0.8;
        item.rotVel.multiplyScalar(0.75);
      } else {
        airborne = true;
      }

      item.cook += heatSpeed * (ING_MAP[item.id]?.cookRate || 1) * dt;
      if (item.cook > 0.72 && item.vel.y === 0) item.scorch += 0.14 * this.difficulty.burnMult * dt;
      if (item.cook > 1.25 || item.scorch > 0.8) anyBurning = true;

      item.mesh.traverse((c) => {
        if (c.isMesh && c.material && c.userData.baseColor) {
          const col = c.userData.baseColor.clone();
          if (item.cook <= 1.0) col.lerp(new THREE.Color(0xd98026), Math.min(1, item.cook) * 0.35);
          else col.lerp(new THREE.Color(0x1f1916), Math.min(1, (item.cook - 1.0) * 1.5 + item.scorch * 0.5));
          c.material.color.copy(col);
        }
      });
    }

    if (this.wokItems.length > 0 && Math.random() < dt * 5) {
      this.spawnParticles(WOK_POS.x, WOK_POS.y + 0.12, WOK_POS.z, 1, anyBurning ? 0x3b3d42 : 0xf4f8ff, 0.45);
    }
    if (anyBurning && this.burnWarnCooldown <= 0) {
      this.burnWarnCooldown = 2.4;
      this.sound.cue('burn');
      this.cb.onToast?.('TOSS WOK [SPACE]! Food is scorching!', 1300);
    }
    this.sound.updateAmbience(true, this.wokItems.length, 0.75, airborne || this.tossAnim > 0);

    // Patrons
    const shift = SHIFTS[this.shiftIdx];
    const activeCount = this.patrons.filter(Boolean).length;
    if (this.shiftSpawned < shift.ordersTotal && activeCount < shift.maxConcurrent) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnPatron();
        this.spawnTimer = (3.8 + Math.random() * 2.0) * this.difficulty.spawnPace;
      }
    }

    for (let i = 0; i < this.patrons.length; i++) {
      const p = this.patrons[i];
      if (!p) continue;
      if (p.state === 'entering') {
        p.group.position.z = THREE.MathUtils.lerp(p.group.position.z, p.target.z, 1 - Math.exp(-4.2 * dt));
        p.group.rotation.y = 0;
        p.anim.applyWalk(now * 8.5, 0.85);
        if (Math.abs(p.group.position.z - p.target.z) < 0.08) {
          p.group.position.copy(p.target);
          p.group.position.y = -0.35;
          p.anim.applySeated();
          p.state = 'waiting';
        }
      } else if (p.state === 'waiting') {
        p.group.position.y = -0.35 + Math.sin(now * 2.5 + i) * 0.008;
        p.patience -= dt;
        if (p.patience <= 0) {
          this.streak = 0;
          this.missedCount++;
          p.state = 'leaving';
          p.group.position.y = 0;
          p.leaveTimer = 0.8;
          this.sound.cue('wrong');
          this.cb.onToast?.(`${p.name} left hungry!`, 1500);
        }
      } else if (p.state === 'leaving') {
        p.leaveTimer -= dt;
        p.group.position.z -= dt * 2.6;
        p.group.rotation.y = Math.PI;
        p.anim.applyWalk(now * 10, 0.9);
        p.group.position.y = p.happy ? Math.abs(Math.sin(now * 14)) * 0.1 : 0;
        if (p.leaveTimer <= 0) {
          const anchor = this.tables[i]?.tableBowlAnchor;
          if (anchor) while (anchor.children.length) anchor.remove(anchor.children[0]);
          this.scene.remove(p.group);
          this.patrons[i] = null;
        }
      }
    }

    this.updateGuidanceAndPrompt();

    if (this.shiftSpawned >= shift.ordersTotal && this.patrons.every((p) => p === null)) {
      if (this.missedCount >= 4) {
        this.finishGame(false);
        return;
      }
      if (this.shiftIdx < SHIFTS.length - 1) {
        if (this.nextShiftTimer === 0) this.nextShiftTimer = 1.8;
        else {
          this.nextShiftTimer -= dt;
          if (this.nextShiftTimer <= 0) this.startShift(this.shiftIdx + 1);
        }
      } else {
        this.finishGame(true);
      }
    }
  }

  updateGuidanceAndPrompt() {
    const needed = this.getNeededIngredients();
    const wokStatus = this.getWokStatus();
    const holding = this.chef.holding;
    const nowPulse = 0.72 + 0.28 * Math.sin(performance.now() * 0.005);

    // Golden Fresnel edge-glow on target crates & active seated customer (boosted on mouse hover!)
    for (const c of this.crates) {
      const isHovered = this.hoveredTarget?.kind === 'crate' && this.hoveredTarget.ingId === c.ing.id;
      const isNeeded = !holding && needed.includes(c.ing.id);
      c.instinctUniform.uInstinct.value = isHovered ? 1.55 : isNeeded ? (this.instinct ? 1.4 : nowPulse) : this.instinct ? 0.3 : 0;
      c.light.intensity = isHovered || isNeeded || this.instinct ? 2.6 : 1.0;
    }

    const activePatron = this.getActiveOrderPatron();
    for (let i = 0; i < this.patrons.length; i++) {
      const p = this.patrons[i];
      if (!p) continue;
      const isHovered = this.hoveredTarget?.kind === 'table' && this.hoveredTarget.slot === i;
      const g =
        isHovered
          ? 1.5
          : p.state === 'waiting' && (holding?.kind === 'bowl' || this.instinct)
          ? 1.35
          : p === activePatron && p.state === 'waiting'
          ? nowPulse * 0.78
          : 0;
      p.instinctUniform.uInstinct.value = g;
    }

    // Hover prompt takes priority so clicking any 3D object feels instant & obvious
    if (this.hoveredTarget) {
      const h = this.hoveredTarget;
      if (h.kind === 'crate') {
        this.nearestPrompt = {
          type: 'crate',
          ingId: h.ingId,
          key: `CLICK / ${h.key || 'E'}`,
          label: `PICK UP ${ING_MAP[h.ingId].name.toUpperCase()}`,
          worldPos: h.worldPos,
        };
        return;
      }
      if (h.kind === 'wok') {
        this.nearestPrompt = {
          type: 'wok_plate',
          key: 'CLICK',
          label:
            this.wokItems.length === 0
              ? 'WOK (ADD INGREDIENTS)'
              : wokStatus.state === 'burnt'
              ? 'DUMP BURNT WOK'
              : wokStatus.cook >= 0.55
              ? 'PLATE BOWL'
              : 'TOSS WOK [SPACE]',
          worldPos: h.worldPos,
        };
        return;
      }
      if (h.kind === 'table') {
        const p = this.patrons[h.slot];
        if (p && p.state === 'waiting') {
          this.nearestPrompt = {
            type: 'serve',
            slot: h.slot,
            key: 'CLICK',
            label: `SERVE ${p.name.toUpperCase()}`,
            worldPos: h.worldPos,
          };
          return;
        }
      }
    }

    let best = null;
    let bestDist = 2.15;

    const dWok = Math.hypot(this.chef.pos.x - WOK_POS.x, this.chef.pos.z - WOK_POS.z);
    if (dWok < bestDist) {
      if (holding?.kind === 'ing') {
        bestDist = dWok;
        best = {
          type: 'wok_add',
          key: 'E',
          label: `DROP ${ING_MAP[holding.ingId].name.toUpperCase()} IN WOK`,
          worldPos: new THREE.Vector3(WOK_POS.x, 1.55, WOK_POS.z),
        };
      } else if (this.wokItems.length > 0) {
        bestDist = dWok;
        best = {
          type: 'wok_plate',
          key: 'E',
          label:
            wokStatus.state === 'burnt'
              ? 'DUMP BURNT WOK'
              : wokStatus.cook >= 0.55
              ? 'PICK UP COOKED BOWL'
              : 'COOKING · [SPACE] TO TOSS',
          worldPos: new THREE.Vector3(WOK_POS.x, 1.55, WOK_POS.z),
        };
      }
    }

    if (!holding || holding.kind === 'ing') {
      for (const c of this.crates) {
        const d = Math.hypot(this.chef.pos.x - c.pos.x, this.chef.pos.z - c.pos.z);
        if (d < bestDist) {
          bestDist = d;
          best = {
            type: 'crate',
            ingId: c.ing.id,
            key: 'E',
            label: `PICK UP ${c.ing.name.toUpperCase()}`,
            worldPos: new THREE.Vector3(c.pos.x, 1.45, c.pos.z),
          };
        }
      }
    }

    if (holding?.kind === 'bowl') {
      for (let i = 0; i < this.tables.length; i++) {
        const p = this.patrons[i];
        if (!p || p.state !== 'waiting') continue;
        const d = Math.hypot(this.chef.pos.x - this.tables[i].pos.x, this.chef.pos.z - this.tables[i].pos.z);
        if (d < 2.45) {
          best = {
            type: 'serve',
            slot: i,
            key: 'E',
            label: `SERVE ${p.name.toUpperCase()}`,
            worldPos: new THREE.Vector3(this.tables[i].pos.x, 1.45, this.tables[i].pos.z),
          };
        }
      }
    }

    this.nearestPrompt = best;
  }

  finishGame(win) {
    this.mode = 'end';
    this.sound.updateAmbience(false, 0, 0, false);
    this.sound.cue(win ? 'win' : 'loss');
    this.cb.onEnd?.({
      win,
      score: this.score,
      tips: this.tips,
      served: this.servedCount,
      missed: this.missedCount,
      bestStreak: this.bestStreak,
      clock: this.clock,
      difficulty: this.difficulty,
    });
  }

  getWokStatus() {
    if (this.wokItems.length === 0) return { state: 'empty', cook: 0, scorch: 0, wokHei: 0 };
    const avgCook = this.wokItems.reduce((a, b) => a + b.cook, 0) / this.wokItems.length;
    const maxScorch = Math.max(...this.wokItems.map((i) => i.scorch));
    const avgWokHei = this.wokItems.reduce((a, b) => a + b.wokHei, 0) / this.wokItems.length;
    let state = 'cooking';
    if (avgCook > 1.3 || maxScorch > 0.85) state = 'burnt';
    else if (avgCook >= 0.65) state = 'ready';
    return { state, cook: avgCook, scorch: maxScorch, wokHei: avgWokHei };
  }

  projectToScreen(worldPos) {
    const v = worldPos.clone().project(this.camera);
    if (v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  render() {
    this.composer.render();
  }
}

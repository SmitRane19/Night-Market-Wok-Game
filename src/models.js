import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const LOCAL_MODELS = [
  'stall',
  'wok',
  'burner_ring',
  'lantern',
  'table',
  'crate',
];

const EXT_MODELS = [
  'human_rpm',
  'human_chef',
  'human_man1',
  'human_man2',
  'human_vip',
  'human_woman1',
  'human_woman2',
  'food_chinese',
  'food_dimsum',
  'food_pan',
  'food_bowl',
  'food_broth',
  'food_mushroom',
  'food_paprika',
  'food_leek',
  'food_fish',
  'food_egg',
  'food_oil',
  'food_sauce',
  'food_spatula',
  'prop_stand1',
  'prop_stand2',
  'bldg_2story_balcony',
  'bldg_2story_sign',
  'bldg_3story_balcony',
];

export class ModelLibrary {
  constructor() {
    this.loader = new GLTFLoader();
    this.cache = new Map();
  }

  async loadAll(onProgress) {
    const entries = [
      ...LOCAL_MODELS.map((name) => ({ name, path: `assets/models/${name}.glb` })),
      ...EXT_MODELS.map((name) => ({ name, path: `assets/models/ext/${name}.glb` })),
    ];
    let loaded = 0;
    await Promise.all(
      entries.map(async ({ name, path }) => {
        const gltf = await this.loader.loadAsync(path);
        gltf.scene.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            // Ensure skinned meshes stay visible when bones animate
            if (child.isSkinnedMesh) child.frustumCulled = false;
          }
        });
        this.cache.set(name, gltf.scene);
        loaded++;
        if (onProgress) onProgress(loaded / entries.length, name);
      })
    );
  }

  clone(name, cloneMaterials = false) {
    const src = this.cache.get(name);
    if (!src) throw new Error(`Unknown model: ${name}`);
    const copy = SkeletonUtils.clone(src);
    if (cloneMaterials) {
      copy.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material = Array.isArray(child.material)
            ? child.material.map((m) => m.clone())
            : child.material.clone();
        }
      });
    }
    return copy;
  }
}

import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('assets/models/ext');
fs.mkdirSync(OUT, { recursive: true });

const THREE_RAW = 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf';
const QUAT_RAW = 'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb';
const KENNEY_RAW = 'https://raw.githubusercontent.com/shorepine/kenney/main/3d';

const DOWNLOADS = {
  // Human characters (MIT / CC0)
  'human_chef.glb': `${QUAT_RAW}/modular_men/Worker.glb`,
  'human_man1.glb': `${QUAT_RAW}/modular_men/Casual.glb`,
  'human_man2.glb': `${QUAT_RAW}/modular_men/Casual2.glb`,
  'human_vip.glb': `${QUAT_RAW}/modular_men/Suit.glb`,
  'human_woman1.glb': `${QUAT_RAW}/modular_women/Casual.glb`,
  'human_woman2.glb': `${QUAT_RAW}/modular_women/Formal.glb`,
  'human_michelle.glb': `${THREE_RAW}/Michelle.glb`,
  'human_rpm.glb': `${THREE_RAW}/readyplayer.me.glb`,

  // Food & Kitchen (Kenney CC0)
  'food_chinese.glb': `${KENNEY_RAW}/food/chinese.glb`,
  'food_dimsum.glb': `${KENNEY_RAW}/food/dim-sum.glb`,
  'food_pan.glb': `${KENNEY_RAW}/food/frying-pan.glb`,
  'food_bowl.glb': `${KENNEY_RAW}/food/bowl.glb`,
  'food_broth.glb': `${KENNEY_RAW}/food/bowl-broth.glb`,
  'food_mushroom.glb': `${KENNEY_RAW}/food/mushroom.glb`,
  'food_paprika.glb': `${KENNEY_RAW}/food/paprika.glb`,
  'food_leek.glb': `${KENNEY_RAW}/food/leek.glb`,
  'food_fish.glb': `${KENNEY_RAW}/food/fish.glb`,
  'food_egg.glb': `${KENNEY_RAW}/food/egg-cooked.glb`,
  'food_oil.glb': `${KENNEY_RAW}/food/bottle-oil.glb`,
  'food_sauce.glb': `${KENNEY_RAW}/food/bottle-ketchup.glb`,
  'food_spatula.glb': `${KENNEY_RAW}/food/cooking-spatula.glb`,

  // Market stalls & multi-story buildings (Quaternius CC0)
  'prop_stand1.glb': `${QUAT_RAW}/medieval_village_pack/MarketStand_1.glb`,
  'prop_stand2.glb': `${QUAT_RAW}/medieval_village_pack/MarketStand_2.glb`,
  'bldg_2story_balcony.glb': `${QUAT_RAW}/buildings_pack_3/2Story_Balcony_Mat.glb`,
  'bldg_2story_sign.glb': `${QUAT_RAW}/buildings_pack_3/2Story_Sign_Mat.glb`,
  'bldg_3story_balcony.glb': `${QUAT_RAW}/buildings_pack_3/3Story_Balcony_Mat.glb`,
};

for (const [name, url] of Object.entries(DOWNLOADS)) {
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`FAILED ${name}: HTTP ${res.status}`);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(`Saved ${name} (${(buf.length / 1024).toFixed(1)} KB)`);
}

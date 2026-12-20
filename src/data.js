export const INGREDIENTS = [
  { id: 'noodles', key: '1', name: 'Noodles', color: '#f3cb68', icon: 'noodles', model: 'food_chinese', cookRate: 1.0, scale: 0.55 },
  { id: 'bokchoy', key: '2', name: 'Greens', color: '#45b359', icon: 'bokchoy', model: 'food_leek', cookRate: 1.15, scale: 0.38 },
  { id: 'shrimp', key: '3', name: 'Seafood', color: '#f48673', icon: 'shrimp', model: 'food_fish', cookRate: 0.92, scale: 0.45 },
  { id: 'pepper', key: '4', name: 'Chili', color: '#e63c2e', icon: 'pepper', model: 'food_paprika', cookRate: 1.2, scale: 0.85 },
  { id: 'mushroom', key: '5', name: 'Shiitake', color: '#9c6e4b', icon: 'mushroom', model: 'food_mushroom', cookRate: 1.05, scale: 1.0 },
  { id: 'egg', key: '6', name: 'Egg', color: '#ffbb2e', icon: 'egg', model: 'food_egg', cookRate: 1.28, scale: 0.52 },
];

export const ING_MAP = Object.fromEntries(INGREDIENTS.map((item) => [item.id, item]));

export const SAUCES = [
  { id: 'soy', name: 'Soy-Garlic', short: 'SOY', color: '#7a4424', ring: '#d89b44' },
  { id: 'chili', name: 'Chili Oil', short: 'CHILI', color: '#cf2b1d', ring: '#ff7043' },
];

export const DIFFICULTIES = [
  {
    id: 0,
    name: 'Casual',
    hint: 'Relaxed customer patience, gentle heat, steady tips.',
    patienceMult: 1.32,
    heatMult: 0.78,
    burnMult: 0.7,
    spawnPace: 1.2,
  },
  {
    id: 1,
    name: 'Chef',
    hint: 'Balanced dinner rush and classic high-flame wok heat.',
    patienceMult: 1.0,
    heatMult: 1.0,
    burnMult: 1.0,
    spawnPace: 1.0,
  },
  {
    id: 2,
    name: 'Master Wok',
    hint: 'Blazing burners, rapid orders, demanding critics.',
    patienceMult: 0.78,
    heatMult: 1.28,
    burnMult: 1.35,
    spawnPace: 0.82,
  },
];

export const SHIFTS = [
  {
    num: 1,
    title: 'EARLY EVENING',
    subtitle: 'Warm up the wok as the market lights flicker on.',
    ordersTotal: 4,
    maxConcurrent: 2,
    minIng: 2,
    maxIng: 2,
    sauceChance: 0.45,
    dumplingChance: 0.0,
    vipChance: 0.0,
    basePatience: 46,
  },
  {
    num: 2,
    title: 'NEON RUSH',
    subtitle: 'Hungry crowds want glazed bowls and steamed dumplings.',
    ordersTotal: 5,
    maxConcurrent: 3,
    minIng: 2,
    maxIng: 3,
    sauceChance: 0.75,
    dumplingChance: 0.45,
    vipChance: 0.2,
    basePatience: 44,
  },
  {
    num: 3,
    title: 'MIDNIGHT MADNESS',
    subtitle: 'Peak alley rush — nail that Wok Hei sear for VIP critics!',
    ordersTotal: 6,
    maxConcurrent: 3,
    minIng: 3,
    maxIng: 4,
    sauceChance: 0.9,
    dumplingChance: 0.55,
    vipChance: 0.4,
    basePatience: 42,
  },
];

export const PATRON_PALETTES = [
  { coat: 0x355e88, trim: 0xee9b38, hair: 0x1c1821, name: 'Kai' },
  { coat: 0x9b3634, trim: 0xf2d184, hair: 0x2b1d19, name: 'Mei' },
  { coat: 0x3c7356, trim: 0xe6843a, hair: 0x171a20, name: 'Ren' },
  { coat: 0x5c427a, trim: 0x5ad2c5, hair: 0x3a261d, name: 'Sora' },
  { coat: 0x2e3540, trim: 0xffc145, hair: 0x625a54, name: 'Critic Lin', vip: true },
];

# Night Market Wok · Chinatown 3D

![Night Market Wok Cover](assets/cover.jpg)

A third-person 3D street-food culinary action game built with **Three.js**, rigged human `.glb` models, custom procedural `.glb` geometry, and procedural Web Audio synthesis — designed to run directly in modern browsers with zero game-engine runtime or heavy build tools.

**Play Live (GitHub Pages):** `https://smitrane19.github.io/Night-Market-Wok-Game/`

---

## Gameplay Overview

Step into the shoes of a night-market street chef running an open-air wok stall in a rain-soaked Chinatown alley. Seat incoming patrons, pick fresh ingredients (`Noodles`, `Greens`, `Seafood`, `Chili`, `Shiitake`, `Egg`), stir-fry and toss them at peak burner heat for **Wok Hei**, plate bowls cleanly, and serve three tables across escalating shifts before customers lose patience.

### Shifts & Difficulty Modes
* **3 Shifts** (`src/data.js`):
  1. **Shift 01 · Early Evening** — 4 orders, up to 2 concurrent tables, 2-ingredient bowls.
  2. **Shift 02 · Neon Rush** — 5 orders, up to 3 concurrent tables, 2–3 ingredients, VIP guests arrive.
  3. **Shift 03 · Midnight Madness** — 6 orders, 3–4 ingredients, higher VIP critic frequency, tighter patience windows.
* **3 Difficulty Settings**: `Casual`, `Chef`, and `Master Wok` (scaling customer patience, burner cook rate, scorching speed, and arrival pace, with `localStorage` best-score tracking).

---

## Inspirations & Design Direction

* ***Hitman: Absolution* (Chinatown Market Aesthetic & Camera)**:
  * Third-person over-the-shoulder camera (`camYaw` / `camPitch`) framing the chef on the left third of the viewport.
  * Rain-lit Chinatown alley atmosphere with cobblestone wetness reflections (`PMREMGenerator` environment lighting + procedural roughness maps), red swaying paper lanterns, multi-story shophouses, and glowing Chinese neon signs (`海鮮夜市`, `龍門麵館`, `港式炒麵`, `金鼎餃子`).
  * **Chef Instinct Mode** (`Q` or Right-Click): Subtle vignette and custom GLSL Fresnel outline shader (`attachFresnelInstinct`) highlighting the needed ingredient bowls and the patron waiting for service.
  * Minimalist smoked-glass HUD (`Barlow Condensed` + `Inter`), slim top-center directional compass, angled top-left order checklist (`#worldChecklist`), translucent right-side **radial quick-pick wheel**, and clean bottom-right cash/shift readout.
* **Classic Wok / Diner Time-Management Rhythm**:
  * Cooking isn't a static timer — keeping ingredients over high heat without tossing causes them to **scorch**, while tossing during the ideal heat window (`cook` between `0.3` and `1.2`) builds **Wok Hei** flavor bonuses and clears scorch buildup.
* **Non-Combat Browser 3D Arcade Design**:
  * Built as a fast-loading, browser-native 3D HTML5/ES-module game using culinary mastery and spatial coordination instead of combat or shooting mechanics.

---

## What We Built & Technical Highlights

### 1. L-Shaped Cart & Occlusion-Free UI (`src/game.js`, `src/main.js`, `styles.css`)
* Redesigned the stall into an **L-shaped counter** with a left return wing (`x = -1.66, z = 3.45`) and offset wok station (`WOK_POS = (-0.54, 1.015, 2.25)`), keeping the chef naturally positioned on the left wing (`CHEF_HOME`).
* Placed all **6 numbered wooden ingredient bowls `[1]`–`[6]`** across the open front-right counter so the chef never blocks clickable 3D ingredients.
* Built a translucent **SVG Hitman-style Radial Quick-Pick Wheel** (`#radialWheel`) on the right side of the HUD with live ingredient-needed highlights, in-wok status, and a central **Wok Action Hub** (`ADD` / `TOSS` / `PLATE` / `DUMP` / `SERVE`).
* Unlocked cursor workflow (no Pointer Lock / `Esc` trap): moving the mouse freely adjusts the third-person camera while automatically pausing camera rotation when hovering over HUD controls (`#radialWheel` and top-right buttons).
* Smart counter-perimeter table routing (`via` waypoint) so the chef walks cleanly around the open side of the stall when delivering bowls to dining tables and returns to the burner.

### 2. Custom Rigged Human Animation (`HumanAnimator` in `src/game.js`)
* Quaternion character-space bone solver (`poseBone`) normalizing parent bone transforms so both **Ready Player Me** (`Hips`, `Spine`, `LeftArm`/`RightArm`, `LeftForeArm`/`RightForeArm`, legs) and **Quaternius CC0** rigs animate cleanly without T-pose artifacts.
* Contextual chef poses: standing wok posture with a 3D cooking spatula in hand, animated ingredient reach/drop choreography, upward wok-toss lean, dual-hand bowl cradling, and walking stride.
* Strolling background Chinatown market crowd and seated patron poses with tucked arms and table-side bowl placement.

### 3. Procedural `.glb` Generation & Open-Source 3D Pipeline (`scripts/generate_models.mjs`, `src/models.js`)
* Custom zero-dependency Node.js binary glTF 2.0 (`.glb`) exporter generating PBR stall, wok, cast-iron burner ring, paper lantern, table, ceramic bowl, bamboo steamer, and garnish geometry (`assets/models/`).
* Paired with 25 open-source `.glb` assets (`assets/models/ext/`) loaded asynchronously via `THREE.GLTFLoader` and cloned with `SkeletonUtils.clone`.

### 4. Rendering & Post-Processing (`src/game.js`)
* `THREE.EffectComposer` pipeline (`RenderPass` → tuned `UnrealBloomPass` → `OutputPass` with `ACESFilmicToneMapping`), soft shadow mapping, exponential night fog, rising wok steam/scorch particles, flame bursts, and 120 falling rain streaks.

### 5. Procedural Web Audio Engine (`src/audio.js`)
* 100% procedural soundscape generated in real time via `AudioContext` (zero external MP3/WAV files):
  * Looping filtered noise ambience for night rain and live wok sizzle modulated by item count and heat.
  * Distinct cues for UI clicks, ingredient drops, wok tosses, `wokhei` harmonic flares, plating, service bells, wrong-order alerts, burn warnings, shift transitions, and end-of-game stingers.

---

## Controls

| Action | Input |
| :--- | :--- |
| **Free Camera Look** | Move Mouse *(no Right-Click hold or Pointer Lock required)* |
| **Move / Sprint Chef** | `W` `A` `S` `D` (or Arrow Keys) · Hold `Shift` to Sprint |
| **Pick Ingredient `[1]`–`[6]`** | Click 3D Wooden Bowls, Click **Radial Wheel** slices, or Press `1`–`6` |
| **Interact (Wok / Plate / Serve)** | `Left-Click` highlighted target or Press `E` |
| **Toss Wok** | `Space` (or Click Center Hub / Wok while searing) |
| **Chef Instinct** | Hold `Q` or `Right-Click` |
| **Discard Hand / Clear Wok** | `X` |
| **Cycle Active Order** | `Tab` |
| **Mute / Pause** | `M` Mute · `P` or `Esc` Pause |

---

## Project Structure

```text
├── .github/workflows/pages.yml   # GitHub Actions workflow to build & deploy to GitHub Pages
├── .nojekyll                      # Disables Jekyll processing for branch-based Pages deploys
├── .gitignore                     # Excludes node_modules/, dist/, logs, and OS files
├── assets/
│   ├── cover.jpg                  # Project cover artwork
│   └── models/                    # Local generated .glb props + ext/ open-source .glb models
├── scripts/
│   ├── build_pages.mjs            # Validates JS/paths & stages static ./dist bundle for Pages
│   ├── fetch_assets.mjs           # Downloads external CC0/MIT .glb assets
│   └── generate_models.mjs        # Generates spec-compliant binary .glb models
├── src/
│   ├── audio.js                   # Procedural Web Audio synthesizer
│   ├── data.js                    # Ingredients, difficulties, shifts, and patron palettes
│   ├── game.js                    # Three.js world, L-cart layout, HumanAnimator, cooking loop
│   ├── main.js                    # HUD, radial quick-pick wheel, compass, mouse/key bindings
│   └── models.js                  # GLTF model loader & SkeletonUtils cloner
├── index.html                     # Game entry page + jsDelivr Three.js ESM importmap
├── package.json                   # Build, model-generation, and local dev server scripts
├── server.mjs                     # Lightweight local static HTTP server (port 3088)
└── styles.css                     # Smoked-glass HUD, radial wheel, and modal styling
```

---

## Running Locally & Deploying to GitHub Pages

### Run Locally
Requires **Node.js 18+**:

```bash
npm start
```
Then open `http://127.0.0.1:3088` in your browser.

*(To regenerate the procedural `.glb` props: `npm run generate-models`. To test the static GitHub Pages build output in `./dist`: `npm run build`.)*

### Deploy to GitHub Pages
1. Push your branch (`main` or `master`) to GitHub.
2. Open **Settings → Pages → Build and deployment**:
   * **GitHub Actions (recommended):** Select **GitHub Actions** as the source. Every push automatically runs `.github/workflows/pages.yml` (`npm run build` → `actions/deploy-pages`).
   * **Deploy from a branch:** Select `main` and `/ (root)`. Relative paths, `.nojekyll`, and the `cdn.jsdelivr.net` Three.js importmap work directly without a build step.

---

## Credits & Open-Source Assets

* **3D Engine**: [Three.js](https://threejs.org/) (`v0.170.0`, MIT License) loaded via jsDelivr ESM CDN.
* **Food & Kitchen Models**: [Kenney Food Kit](https://kenney.nl/assets/food-kit) (`CC0`).
* **Characters & Market Buildings**: [Quaternius](https://quaternius.com/) Modular Men/Women, Buildings Pack, and Market Stands (`CC0`).
* **Chef Character Rig**: Ready Player Me example `.glb` from Three.js examples (`MIT`).
* **Typography**: `Barlow Condensed` and `Inter` via Google Fonts.

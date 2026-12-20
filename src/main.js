import * as THREE from 'three';
import { INGREDIENTS, ING_MAP, DIFFICULTIES, SHIFTS } from './data.js';
import { ModelLibrary } from './models.js';
import { SoundEngine } from './audio.js';
import { NightMarketGame } from './game.js';

const $ = (id) => document.getElementById(id);

const STORE_KEY = 'night-market-wok-3d-v2';
let prefs = { difficulty: 1, muted: false, best: {} };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
} catch {}
const savePrefs = () => {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(prefs));
  } catch {}
};

const sound = new SoundEngine();
sound.setMuted(prefs.muted);

const models = new ModelLibrary();
let game = null;
let toastTimer = null;
let bannerTimer = null;
let modalKind = null;
let lastMouse = null;
let radialHovered = false;
const radialSlices = new Map();

function showToast(msg, ms = 1600) {
  clearTimeout(toastTimer);
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, ms);
}

function showBanner(title, sub) {
  clearTimeout(bannerTimer);
  $('bannerTitle').textContent = title;
  $('bannerSub').textContent = sub;
  $('banner').hidden = false;
  bannerTimer = setTimeout(() => {
    $('banner').hidden = true;
  }, 2600);
}

function refreshMuteUI() {
  const icon = prefs.muted ? '🔇' : '🔊';
  $('muteBtn').textContent = icon;
  $('hudMuteBtn').textContent = icon;
  sound.setMuted(prefs.muted);
}

function refreshBestUI() {
  $('diffLabel').textContent = DIFFICULTIES[prefs.difficulty].name;
  const best = prefs.best[prefs.difficulty];
  if (best) {
    $('bestBanner').hidden = false;
    $('bestBanner').textContent = `Best on ${DIFFICULTIES[prefs.difficulty].name}: ${best.score} PTS · $${best.tips} tips`;
  } else {
    $('bestBanner').hidden = true;
  }
}

function openModal(kind, title, tag, bodyHTML, closable = true) {
  modalKind = kind;
  if (document.pointerLockElement) document.exitPointerLock?.();
  $('modalTitle').textContent = title;
  $('modalTag').textContent = tag;
  $('modalBody').innerHTML = bodyHTML;
  $('modalClose').hidden = !closable;
  $('modalOverlay').hidden = false;
}

function closeModal() {
  $('modalOverlay').hidden = true;
  if (modalKind === 'pause' && game) {
    game.mode = 'live';
  }
  modalKind = null;
}

function openDifficultyModal() {
  const rows = DIFFICULTIES.map(
    (d, i) => `
      <button class="choice-row ${i === prefs.difficulty ? 'sel' : ''}" data-diff="${i}">
        <div>
          <strong>${d.name}</strong>
          <small>${d.hint}</small>
        </div>
        <span>${i === prefs.difficulty ? '✓' : ''}</span>
      </button>`
  ).join('');
  openModal('diff', 'Select Difficulty', 'MARKET SETTINGS', `<div class="modal-list">${rows}</div>`);
  $('modalBody')
    .querySelectorAll('[data-diff]')
    .forEach((btn) => {
      btn.onclick = () => {
        prefs.difficulty = Number(btn.dataset.diff);
        savePrefs();
        refreshBestUI();
        sound.cue('click');
        closeModal();
      };
    });
}

function openControlsModal() {
  const rows = [
    ['Move / Sprint', 'W A S D · Hold Shift'],
    ['Free Mouse Camera', 'Move Mouse (no Right-Click needed)'],
    ['Quick-Pick Ingredients', 'Click 3D Wooden Bowls [1–6], Radial Wheel, or Keys 1–6'],
    ['Wok Cook / Plate / Serve', 'Click Wok / Patron or Press E · Space to Toss Wok'],
    ['Chef Instinct', 'Hold Q or Right Click'],
    ['Discard Hand / Clear Wok', 'X · Tab Switch Order · P / Esc Pause'],
  ]
    .map(
      ([k, v]) =>
        `<div class="choice-row"><strong>${k}</strong><small style="margin:0">${v}</small></div>`
    )
    .join('');
  openModal(
    'controls',
    'Controls',
    'CHEF BRIEFING',
    `<div class="modal-list">${rows}</div><div class="modal-acts"><button id="okCtrl" class="primary-btn">Got It</button></div>`
  );
  $('okCtrl').onclick = closeModal;
}

function openPauseModal() {
  if (!game || game.mode !== 'live') return;
  game.mode = 'paused';
  game.keys = {};
  openModal(
    'pause',
    'Paused',
    `SHIFT 0${game.shiftIdx + 1} / 03`,
    `<div class="modal-acts">
      <button id="resBtn" class="primary-btn">Resume</button>
      <button id="restBtn" class="ghost-btn">Restart</button>
      <button id="menuBtn" class="ghost-btn">Main Menu</button>
    </div>`,
    true
  );
  $('resBtn').onclick = closeModal;
  $('restBtn').onclick = () => {
    closeModal();
    startGame();
  };
  $('menuBtn').onclick = () => {
    closeModal();
    goHome();
  };
}

function showEndModal(res) {
  const prevBest = prefs.best[res.difficulty.id];
  let isNewBest = false;
  if (res.win && (!prevBest || res.score > prevBest.score)) {
    prefs.best[res.difficulty.id] = { score: res.score, tips: res.tips };
    savePrefs();
    isNewBest = true;
  }

  const msg = res.win
    ? isNewBest
      ? `New record on ${res.difficulty.name}! Chinatown remembers your name.`
      : `All 3 shifts completed on ${res.difficulty.name}!`
    : 'Too many patrons walked out hungry.';

  openModal(
    'end',
    res.win ? 'Contract Complete' : 'Shift Failed',
    res.win ? 'CHINATOWN LEGEND' : 'SERVICE CLOSED',
    `<p style="color:#cdd6e6;margin:0">${msg}</p>
     <div class="stat-grid">
       <div class="stat-box">Final Score<strong>${res.score}</strong></div>
       <div class="stat-box">Tips Earned<strong>$${res.tips}</strong></div>
       <div class="stat-box">Bowls Served<strong>${res.served}</strong></div>
       <div class="stat-box">Best Streak<strong>×${res.bestStreak}</strong></div>
     </div>
     <div class="modal-acts">
       <button id="againBtn" class="primary-btn">Play Again</button>
       <button id="endMenuBtn" class="ghost-btn">Main Menu</button>
     </div>`,
    false
  );
  $('againBtn').onclick = () => {
    closeModal();
    startGame();
  };
  $('endMenuBtn').onclick = () => {
    closeModal();
    goHome();
  };
}

function requestLook() {
  const canvas = $('scene');
  if (canvas.requestPointerLock) {
    try {
      const p = canvas.requestPointerLock();
      if (p?.catch) p.catch(() => {});
    } catch {}
  }
}

function startGame() {
  $('home').hidden = true;
  $('hud').hidden = false;
  game.startNewGame(prefs.difficulty);
}

function goHome() {
  if (document.pointerLockElement) document.exitPointerLock?.();
  game.mode = 'menu';
  $('hud').hidden = true;
  $('home').hidden = false;
  refreshBestUI();
}

function angleToCompassPercent(targetX, targetZ) {
  const dx = targetX - game.chef.pos.x;
  const dz = targetZ - game.chef.pos.z;
  // Camera forward vector is (-sin(camYaw), -cos(camYaw))
  const targetAngle = Math.atan2(-dx, -dz);
  let diff = targetAngle - game.camYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const pct = 50 - (diff / Math.PI) * 95;
  return Math.max(4, Math.min(96, pct));
}

function updateCompass() {
  const ticks = $('compassTicks');
  ticks.style.backgroundPositionX = `${((game.camYaw / (Math.PI * 2)) * 420) % 14}px`;

  const markersEl = $('compassMarkers');
  const markers = [];
  const hold = game.chef.holding;
  const needed = game.getNeededIngredients();
  const patron = game.getActiveOrderPatron();

  if (!hold) {
    for (const c of game.crates) {
      if (needed.includes(c.ing.id)) {
        markers.push({ x: c.pos.x, z: c.pos.z, color: '#f5c34b', sym: '◆' });
      }
    }
  }
  if (hold?.kind === 'ing' || game.wokItems.length > 0) {
    markers.push({ x: -0.54, z: 2.25, color: '#ff7f2a', sym: '◆' });
  }
  if (patron) {
    const t = game.tables[patron.slot];
    markers.push({
      x: t.pos.x,
      z: t.pos.z,
      color: hold?.kind === 'bowl' ? '#46e09e' : '#f5c34b',
      sym: '◆',
    });
  }

  markersEl.innerHTML = markers
    .map((m) => {
      const left = angleToCompassPercent(m.x, m.z);
      return `<span class="c-marker" style="left:${left}%;color:${m.color}">${m.sym}</span>`;
    })
    .join('');
}

function slicePath(cx, cy, rIn, rOut, a0, a1) {
  const x1 = cx + rOut * Math.cos(a0);
  const y1 = cy + rOut * Math.sin(a0);
  const x2 = cx + rOut * Math.cos(a1);
  const y2 = cy + rOut * Math.sin(a1);
  const x3 = cx + rIn * Math.cos(a1);
  const y3 = cy + rIn * Math.sin(a1);
  const x4 = cx + rIn * Math.cos(a0);
  const y4 = cy + rIn * Math.sin(a0);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${rOut} ${rOut} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L ${x3.toFixed(2)} ${y3.toFixed(2)} A ${rIn} ${rIn} 0 0 0 ${x4.toFixed(2)} ${y4.toFixed(2)} Z`;
}

function buildRadialWheel() {
  const svg = $('radialSvg');
  const wheel = $('radialWheel');
  const centerBtn = $('radialCenter');
  if (!svg || !wheel || !centerBtn) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  svg.innerHTML = '';
  radialSlices.clear();

  const cx = 140;
  const cy = 140;
  const rIn = 52;
  const rOut = 132;
  const step = (Math.PI * 2) / INGREDIENTS.length;
  const startOffset = -Math.PI / 2 - step / 2;
  const gap = 0.032;

  INGREDIENTS.forEach((ing, i) => {
    const a0 = startOffset + i * step + gap;
    const a1 = startOffset + (i + 1) * step - gap;
    const mid = (a0 + a1) / 2;

    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'radial-slice');
    g.setAttribute('data-ing', ing.id);

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'slice-bg');
    path.setAttribute('d', slicePath(cx, cy, rIn, rOut, a0, a1));
    g.appendChild(path);

    const kx = cx + Math.cos(mid) * 72;
    const ky = cy + Math.sin(mid) * 72;
    const keyTxt = document.createElementNS(SVG_NS, 'text');
    keyTxt.setAttribute('class', 'slice-key');
    keyTxt.setAttribute('x', kx.toFixed(1));
    keyTxt.setAttribute('y', (ky + 4).toFixed(1));
    keyTxt.setAttribute('text-anchor', 'middle');
    keyTxt.textContent = `[${ing.key}]`;
    g.appendChild(keyTxt);

    const nx = cx + Math.cos(mid) * 98;
    const ny = cy + Math.sin(mid) * 98;
    const nameTxt = document.createElementNS(SVG_NS, 'text');
    nameTxt.setAttribute('class', 'slice-name');
    nameTxt.setAttribute('x', nx.toFixed(1));
    nameTxt.setAttribute('y', (ny + 5).toFixed(1));
    nameTxt.setAttribute('text-anchor', 'middle');
    nameTxt.textContent = ing.name.toUpperCase();
    g.appendChild(nameTxt);

    const dx = cx + Math.cos(mid) * 118;
    const dy = cy + Math.sin(mid) * 118;
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('class', 'slice-dot');
    dot.setAttribute('cx', dx.toFixed(1));
    dot.setAttribute('cy', dy.toFixed(1));
    dot.setAttribute('r', '4.2');
    dot.setAttribute('fill', ing.color);
    g.appendChild(dot);

    g.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!game || game.mode !== 'live') return;
      sound.init();
      game.triggerIngredientPickup(ing.id);
    });

    svg.appendChild(g);
    radialSlices.set(ing.id, g);
  });

  centerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!game || game.mode !== 'live') return;
    sound.init();
    game.triggerWokClick();
  });

  wheel.addEventListener('mouseenter', () => {
    radialHovered = true;
  });
  wheel.addEventListener('mouseleave', () => {
    radialHovered = false;
  });
}

function updateRadialWheel() {
  if (!game || radialSlices.size === 0) return;
  const needed = game.getNeededIngredients();
  const inWokIds = game.wokItems.map((w) => w.id);
  const hoveredCrateId = game.hoveredTarget?.kind === 'crate' ? game.hoveredTarget.ingId : null;

  for (const [id, g] of radialSlices.entries()) {
    g.classList.toggle('needed', needed.includes(id));
    g.classList.toggle('in-wok', inWokIds.includes(id) && !needed.includes(id));
    g.classList.toggle('hovered', hoveredCrateId === id);
  }

  const center = $('radialCenter');
  const keyEl = $('radialCenterKey');
  const lblEl = $('radialCenterLabel');
  const subEl = $('radialCenterSub');
  if (!center) return;

  const wokSt = game.getWokStatus();
  center.classList.remove('ready', 'cooking', 'burnt');
  if (game.chef.holding?.kind === 'bowl') {
    center.classList.add('ready');
    keyEl.textContent = 'HOLDING';
    lblEl.textContent = 'SERVE';
    subEl.textContent = 'CLICK PATRON';
  } else if (game.wokItems.length === 0) {
    keyEl.textContent = 'WOK';
    lblEl.textContent = 'ADD';
    subEl.textContent = 'PICK [1–6]';
  } else if (wokSt.state === 'burnt') {
    center.classList.add('burnt');
    keyEl.textContent = 'CLICK / X';
    lblEl.textContent = 'DUMP';
    subEl.textContent = 'BURNT!';
  } else if (wokSt.cook >= 0.55) {
    center.classList.add('ready');
    keyEl.textContent = 'CLICK / E';
    lblEl.textContent = 'PLATE';
    subEl.textContent = `${Math.round(wokSt.cook * 100)}% READY`;
  } else {
    center.classList.add('cooking');
    keyEl.textContent = 'SPACE';
    lblEl.textContent = 'TOSS';
    subEl.textContent = `${Math.round(wokSt.cook * 100)}% SEAR`;
  }
}

function updateHUD() {
  if (!game || game.mode !== 'live') return;

  const shift = SHIFTS[game.shiftIdx];
  $('instinctVignette').hidden = !game.instinct;

  // Bottom-Right Razor-Thin Readout ($180 · SHIFT 01)
  $('cashReadout').textContent = `$${game.tips + game.score}`;
  $('shiftReadout').textContent = `SHIFT 0${shift.num}`;
  const mult = Math.min(3, 1 + Math.floor(game.streak / 2) * 0.5);
  const stEl = $('streakReadout');
  if (game.streak >= 2) {
    stEl.hidden = false;
    stEl.textContent = `×${mult.toFixed(1)}`;
  } else {
    stEl.hidden = true;
  }

  updateCompass();
  updateRadialWheel();

  // Order Checklist Card (fixed cleanly top-left, outside the cart!)
  const patron = game.getActiveOrderPatron();
  const wc = $('worldChecklist');
  if (patron) {
    wc.hidden = false;

    $('wcPatron').textContent = `${patron.vip ? '★ ' : ''}${patron.name.toUpperCase()} · T${patron.slot + 1}`;
    $('wcTimer').textContent = `${Math.ceil(patron.patience)}s`;
    $('wcTimer').style.color = patron.patience < 12 ? '#ff5c48' : '#f3f5f8';

    const inWok = [...game.wokItems.map((w) => w.id)];
    const hold = game.chef.holding;
    const wokSt = game.getWokStatus();
    let foundFirstActive = false;
    const rows = [];

    for (const reqId of patron.order.items) {
      const idx = inWok.indexOf(reqId);
      const done = idx >= 0 || hold?.kind === 'bowl';
      if (idx >= 0) inWok.splice(idx, 1);
      const def = ING_MAP[reqId];
      const active = !done && !foundFirstActive;
      if (active) foundFirstActive = true;
      rows.push(
        `<div class="wc-line ${done ? 'done' : active ? 'active' : ''}"><span>${active ? '▸ ' : '• '}${def.name.toUpperCase()}</span><span>${done ? '✓' : ''}</span></div>`
      );
    }

    const bowlReady = hold?.kind === 'bowl';
    const tossActive = !foundFirstActive && !bowlReady;
    rows.push(
      `<div class="wc-line ${bowlReady ? 'done' : tossActive ? 'active' : ''}"><span>${tossActive ? '▸ ' : '• '}${
        wokSt.state === 'ready' ? 'PLATE BOWL [E]' : 'TOSS [SPACE]'
      }</span><span>${bowlReady ? '✓' : ''}</span></div>`
    );
    if (bowlReady) {
      rows.push(`<div class="wc-line active"><span>▸ SERVE ${patron.name.toUpperCase()} [E]</span><span></span></div>`);
    }
    $('wcSteps').innerHTML = rows.join('');

    const cookWrap = $('wcCookWrap');
    if (game.wokItems.length > 0) {
      cookWrap.hidden = false;
      const pct = Math.min(100, (wokSt.cook / 1.0) * 100);
      $('wcCookFill').style.width = `${pct}%`;
      $('wcCookFill').style.background =
        wokSt.state === 'burnt' ? '#ff4b3a' : wokSt.state === 'ready' ? '#46e09e' : '#ff7f2a';
      $('wcCookState').textContent =
        wokSt.state === 'burnt' ? 'BURNT!' : wokSt.state === 'ready' ? 'READY!' : 'SEARING';
    } else {
      cookWrap.hidden = true;
    }
  } else {
    wc.hidden = true;
  }

  // Center Reticle highlight + World Prompt (hidden when interacting with HUD wheel)
  const ret = $('reticle');
  if (ret) {
    ret.hidden = true;
  }

  const wp = $('worldPrompt');
  if (game.nearestPrompt && !radialHovered) {
    const sc = game.projectToScreen(game.nearestPrompt.worldPos);
    if (sc) {
      wp.hidden = false;
      wp.style.left = `${sc.x}px`;
      wp.style.top = `${sc.y}px`;
      $('promptKey').textContent = game.nearestPrompt.key;
      $('promptText').textContent = game.nearestPrompt.label;
    } else {
      wp.hidden = true;
    }
  } else {
    wp.hidden = true;
  }
}

async function boot() {
  await models.loadAll((progress, name) => {
    $('loadBar').style.width = `${Math.round(progress * 100)}%`;
    $('loadStatus').textContent = `Loaded 3D model: ${name}.glb`;
  });

  game = new NightMarketGame($('scene'), models, sound, {
    onToast: showToast,
    onBanner: showBanner,
    onEnd: showEndModal,
  });

  refreshMuteUI();
  refreshBestUI();
  buildRadialWheel();
  $('loader').hidden = true;
  $('home').hidden = false;

  $('playBtn').onclick = () => {
    sound.cue('click');
    startGame();
  };
  $('diffBtn').onclick = () => {
    sound.cue('click');
    openDifficultyModal();
  };
  $('helpBtn').onclick = () => {
    sound.cue('click');
    openControlsModal();
  };
  $('muteBtn').onclick = $('hudMuteBtn').onclick = () => {
    prefs.muted = !prefs.muted;
    savePrefs();
    refreshMuteUI();
    if (!prefs.muted) sound.cue('click');
  };
  $('pauseBtn').onclick = openPauseModal;
  $('modalClose').onclick = closeModal;

  const canvas = $('scene');
  let prevMouse = null;
  canvas.addEventListener('mousedown', (e) => {
    if (game.mode !== 'live') return;
    sound.init();
    if (e.button === 0) {
      game.handlePointerMove(e.clientX, e.clientY);
      game.handlePointerClick();
    } else if (e.button === 2) {
      game.instinct = true;
    }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 2 && game) game.instinct = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('mousemove', (e) => {
    if (!game || game.mode !== 'live') return;
    if (e.target.closest?.('.radial-wheel, .hud-topright')) {
      prevMouse = null;
      canvas.style.cursor = 'default';
      return;
    }
    if (prevMouse) {
      const dx = e.clientX - prevMouse.x;
      const dy = e.clientY - prevMouse.y;
      game.camYaw -= dx * 0.0024;
      game.camPitch = THREE.MathUtils.clamp(game.camPitch + dy * 0.0018, 0.02, 0.72);
    }
    prevMouse = { x: e.clientX, y: e.clientY };
    game.handlePointerMove(e.clientX, e.clientY);
    canvas.style.cursor = game.hoveredTarget ? 'pointer' : 'default';
  });
  document.addEventListener('mouseleave', () => {
    prevMouse = null;
  });

  window.addEventListener('resize', () => game.resize());

  window.addEventListener('keydown', (e) => {
    if (!game) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.repeat) return;
      if (!$('modalOverlay').hidden) closeModal();
      else if (game.mode === 'live') openPauseModal();
      return;
    }
    if (game.mode !== 'live') return;

    game.keys[e.code] = true;
    if (e.code === 'KeyQ') game.instinct = true;
    if (e.repeat) return;

    if (e.code === 'KeyE') game.interact();
    else if (e.code >= 'Digit1' && e.code <= 'Digit6') {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      if (INGREDIENTS[idx]) game.triggerIngredientPickup(INGREDIENTS[idx].id);
    } else if (e.code === 'Space') {
      e.preventDefault();
      game.tossWok(true);
    } else if (e.code === 'KeyX') {
      game.dumpCurrent();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      const waiting = game.patrons.map((p, i) => (p?.state === 'waiting' ? i : -1)).filter((i) => i >= 0);
      if (waiting.length > 1) {
        const cur = waiting.indexOf(game.activeOrderSlot);
        game.activeOrderSlot = waiting[(cur + 1) % waiting.length];
      }
    } else if (e.code === 'KeyM') {
      prefs.muted = !prefs.muted;
      savePrefs();
      refreshMuteUI();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (!game) return;
    delete game.keys[e.code];
    if (e.code === 'KeyQ') game.instinct = false;
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) * 0.001));
    last = now;
    if (game.mode === 'live' && document.pointerLockElement === canvas) {
      game.updateAimRaycast(0, 0);
    }
    game.update(dt);
    game.render();
    updateHUD();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  $('loadStatus').textContent = `Error loading game: ${err.message}`;
  console.error(err);
});

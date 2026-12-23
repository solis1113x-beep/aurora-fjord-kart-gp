// Aurora Fjord Kart GP — a complete night kart racer in plain canvas 2D.
// Eight karts on a lantern-lit fjord circuit: countdown grid start, five laps,
// item boxes (turbo / shield / banana / frost), coins, drifting with mini-boosts,
// slipstreams, rubber-banded rivals, a live minimap and a podium finish.
// Keyboard + mouse, synthesized sound, no network, no libraries.
import { Track, WORLD, ROAD_HALF, mulberry } from './track.js';
import { KartAudio } from './audio.js';

const W = 1280, H = 800;
const LAPS = 5;
const canvas = document.getElementById('game');
canvas.width = W; canvas.height = H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const track = new Track();
const audio = new KartAudio();
const rnd = mulberry(987654321);

const RIVALS = [
  { name: 'RUBY', color: '#e84a5f', dark: '#9e2438' },
  { name: 'MANGO', color: '#ffb84d', dark: '#c47a1e' },
  { name: 'VIOLET', color: '#9b7ede', dark: '#6647a8' },
  { name: 'LIME', color: '#8ee04d', dark: '#558f24' },
  { name: 'CORAL', color: '#ff7a59', dark: '#b84a30' },
  { name: 'SKY', color: '#5fb8ff', dark: '#2e74b8' },
  { name: 'GOLDIE', color: '#ffd93d', dark: '#c29b12' },
];
const PLAYER_COLORS = [
  { color: '#2ee6c8', dark: '#12967f' }, { color: '#ff5fa2', dark: '#b82e6b' },
  { color: '#7c5cff', dark: '#4a34b8' }, { color: '#ff8a3d', dark: '#b85a1c' },
  { color: '#4dd0ff', dark: '#1e7fb8' }, { color: '#f4f7fb', dark: '#93a5b8' },
];
const DIFFICULTIES = [
  { name: 'ROOKIE', skill: 0.90, blurb: 'gentle rivals' },
  { name: 'PRO', skill: 0.985, blurb: 'a real fight' },
  { name: 'LEGEND', skill: 1.05, blurb: 'no mercy' },
];
const ITEMS = ['turbo', 'shield', 'banana', 'frost'];
const ITEM_LABEL = { turbo: 'TURBO STAR', shield: 'AURORA SHIELD', banana: 'BANANA PEEL', frost: 'FROST NOVA' };

const game = {
  state: 'menu', // menu | countdown | race | results
  paused: false,
  time: 0,
  countdown: 0,
  countStage: -1,
  raceTime: 0,
  difficulty: 1,
  playerColor: 0,
  karts: [],
  boxes: [],
  coins: [],
  pads: [],
  floaters: [],
  bananas: [],
  particles: [],
  skids: [],
  confetti: [],
  banner: null,
  camera: { x: 700, y: 1100, zoom: 0.92 },
  shake: 0,
  finishOrder: [],
  playerPlace: 0,
  shot: null,
  menuT: 0,
  hintUntil: 0,
  lastPlace: 5, placeFlash: 0, revHeld: 0,
};
const keys = new Set();
const mouse = { x: W / 2, y: H / 2, down: false };
let buttons = [];

function makeKart(def, isPlayer, slot) {
  return {
    name: def.name, color: def.color, dark: def.dark, isPlayer, slot,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0, speed: 0,
    sampleIdx: 0, lastDist: 0, progress: 0, lateral: 0, offroad: false,
    lap: 1, finished: false, finishTime: 0, place: slot + 1,
    item: null, roulette: 0, useDelay: 0,
    boost: 0, shield: 0, spin: 0, slow: 0, slip: 0,
    drifting: false, driftCharge: 0, driftDir: 0, padCooldown: 0, wrongWay: 0,
    coins: 0, aiOffset: 0, aiSkill: 1, aiWobble: rnd() * Math.PI * 2,
    lapStart: 0, lastLap: 0, bestLap: 0, wheelSpin: 0, bumpCooldown: 0, stuck: 0,
    steerVis: 0, driftTier: 0,
  };
}

function placeKart(kart, progress, lateral) {
  const p = track.pointAt(progress, lateral);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
  kart.sampleIdx = p.index;
  kart.lastDist = track.samples[p.index].dist;
  kart.progress = progress;
  kart.lateral = lateral;
  kart.vx = Math.cos(p.angle) * kart.speed;
  kart.vy = Math.sin(p.angle) * kart.speed;
}

function resetRace() {
  game.karts = [];
  game.finishOrder = [];
  game.bananas = [];
  game.particles = [];
  game.floaters = [];
  game.skids = [];
  game.confetti = [];
  game.raceTime = 0;
  game.banner = null;
  game.lastPlace = 5; game.placeFlash = 0; game.revHeld = 0;
  // Grid order: rivals shuffled, player starts 5th and has to fight forward.
  const order = [...RIVALS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const grid = [...order.slice(0, 4), null, ...order.slice(4)];
  grid.forEach((def, slot) => {
    const isPlayer = def === null;
    const kart = makeKart(
      isPlayer ? { name: 'YOU', ...PLAYER_COLORS[game.playerColor] } : def,
      isPlayer, slot,
    );
    kart.aiSkill = DIFFICULTIES[game.difficulty].skill * (0.97 + rnd() * 0.055);
    kart.aiOffset = (rnd() - 0.5) * 70;
    placeKart(kart, -70 - Math.floor(slot / 2) * 82, slot % 2 ? 44 : -44);
    game.karts.push(kart);
  });
  // Item-box rows and coin arcs around the lap.
  game.boxes = [];
  for (const frac of [0.14, 0.36, 0.57, 0.79]) {
    for (const lateral of [-50, 0, 50]) {
      const p = track.pointAt(frac * track.length, lateral);
      game.boxes.push({ x: p.x, y: p.y, active: true, respawn: 0, phase: rnd() * 6 });
    }
  }
  game.coins = [];
  for (const frac of [0.06, 0.25, 0.46, 0.67, 0.9]) {
    for (let i = 0; i < 6; i++) {
      const p = track.pointAt(frac * track.length + i * 46, Math.sin(i / 5 * Math.PI) * 52 - 26);
      game.coins.push({ x: p.x, y: p.y, active: true, respawn: 0, phase: i * 0.6 });
    }
  }
  // Aurora boost pads on the racing line: hit one for a short surge.
  game.pads = [];
  for (const [frac, lateral] of [[0.10, -34], [0.31, 30], [0.52, -28], [0.72, 34], [0.94, 0]]) {
    const p = track.pointAt(frac * track.length, lateral);
    game.pads.push({ x: p.x, y: p.y, angle: p.angle, phase: frac * 9 });
  }
  snapCamera();
}

function floater(x, y, text, color = '#7ce7ff') {
  game.floaters.push({ x, y, text, color, life: 1.15 });
}

function player() { return game.karts.find((k) => k.isPlayer); }

function snapCamera() {
  const p = player();
  if (!p) return;
  game.camera.x = p.x; game.camera.y = p.y;
}

function banner(text, sub = '', seconds = 2.2) {
  game.banner = { text, sub, until: game.time + seconds, born: game.time };
}

function startCountdown() {
  resetRace();
  game.state = 'countdown';
  game.countdown = 3.9;
  game.countStage = -1;
  game.paused = false;
  statusEl.textContent = 'Race starting. Five laps, eight karts.';
}

function fmtTime(t) {
  if (!t || t < 0) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

// ---- items ---------------------------------------------------------------
function giveItem(kart) {
  // Trailing karts draw stronger items; the leader mostly gets bananas.
  const place = kart.place;
  const pool = place <= 2
    ? ['banana', 'banana', 'shield', 'turbo']
    : place >= 6
      ? ['turbo', 'turbo', 'frost', 'shield']
      : ITEMS;
  kart.item = pool[Math.floor(rnd() * pool.length)];
  kart.roulette = 0.75;
  kart.useDelay = 1 + rnd() * 2.4;
  if (kart.isPlayer) audio.pickup();
}

function useItem(kart) {
  if (!kart.item || kart.roulette > 0 || kart.spin > 0) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'turbo') {
    kart.boost = Math.max(kart.boost, 2.1);
    burst(kart.x, kart.y, '#ffb84d', 22, 190);
    if (kart.isPlayer) { audio.boost(); banner('TURBO STAR!', '', 1.1); }
  } else if (item === 'shield') {
    kart.shield = 7;
    if (kart.isPlayer) { audio.shield(); banner('AURORA SHIELD', 'banana-proof for 7s', 1.2); }
  } else if (item === 'banana') {
    game.bananas.push({
      x: kart.x - Math.cos(kart.angle) * 44,
      y: kart.y - Math.sin(kart.angle) * 44,
      owner: kart, age: 0,
    });
    if (kart.isPlayer) banner('BANANA DROPPED', 'watch them slip', 1.1);
  } else if (item === 'frost') {
    let hit = 0;
    for (const other of game.karts) {
      if (other === kart || other.finished) continue;
      const ahead = other.progress - kart.progress;
      if (ahead > -40 && ahead < 750 && other.shield <= 0) {
        other.slow = Math.max(other.slow, 2.6);
        burst(other.x, other.y, '#bfe9ff', 16, 130);
        hit++;
      }
    }
    if (kart.isPlayer) { audio.frost(); banner('FROST NOVA!', hit ? `${hit} rival${hit > 1 ? 's' : ''} chilled` : 'nobody in range', 1.3); }
  }
}

function burst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, v = speed * (0.3 + rnd() * 0.9);
    game.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.5 + rnd() * 0.6, maxLife: 1.1, color, size: 2 + rnd() * 4, drag: 2.2, glow: true,
    });
  }
}

function spray(kart, color, count, spread = 0.7) {
  for (let i = 0; i < count; i++) {
    const a = kart.angle + Math.PI + (rnd() - 0.5) * spread;
    const v = 60 + rnd() * 150;
    game.particles.push({
      x: kart.x - Math.cos(kart.angle) * 24, y: kart.y - Math.sin(kart.angle) * 24,
      vx: Math.cos(a) * v + kart.vx * 0.25, vy: Math.sin(a) * v + kart.vy * 0.25,
      life: 0.4 + rnd() * 0.5, maxLife: 0.9, color, size: 2 + rnd() * 4.5, drag: 1.6, glow: false,
    });
  }
}

// ---- driving -------------------------------------------------------------
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function playerInput() {
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const drift = keys.has('ShiftLeft') || keys.has('ShiftRight');
  let steer = (right ? 1 : 0) - (left ? 1 : 0);
  let throttle = up ? 1 : 0;
  let brake = down ? 1 : 0;
  // Mouse driving: hold to accelerate and steer toward the pointer.
  if (mouse.down && game.state === 'race') {
    const p = player();
    const wx = game.camera.x + (mouse.x - W / 2) / game.camera.zoom;
    const wy = game.camera.y + (mouse.y - H / 2) / game.camera.zoom;
    const want = Math.atan2(wy - p.y, wx - p.x);
    steer = Math.max(-1, Math.min(1, angleDiff(want, p.angle) * 2.2));
    throttle = 1; brake = 0;
  }
  return { steer, throttle, brake, drift };
}

function aiInput(kart, dt) {
  // Recovery: a rival wedged on a snowbank gets marshalled back onto the road.
  if (Math.abs(kart.speed) < 42 && kart.spin <= 0 && game.raceTime > 3 && !kart.finished) {
    kart.stuck += dt;
    if (kart.stuck > 1.7) {
      kart.stuck = 0;
      kart.speed = 130;
      placeKart(kart, kart.progress + 16, kart.aiOffset * 0.4);
      burst(kart.x, kart.y, '#ffffff', 14, 140);
    }
  } else {
    kart.stuck = 0;
  }
  // Aim at a look-ahead point on a personal racing line; slow for curvature,
  // swing wide to pass, and keep a little rubber-band tension with the player.
  const look = 130 + Math.abs(kart.speed) * 0.55;
  let offset = kart.aiOffset + Math.sin(game.time * 0.35 + kart.aiWobble) * 22;
  for (const other of game.karts) {
    if (other === kart) continue;
    const ahead = other.progress - kart.progress;
    if (ahead > 0 && ahead < 150 && Math.abs(other.lateral - kart.lateral) < 46) {
      offset += kart.lateral >= other.lateral ? 52 : -52;
    }
  }
  offset = Math.max(-58, Math.min(58, offset));
  const target = track.pointAt(kart.progress + look, offset);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(want, kart.angle) * 2.4));
  const curveAhead = Math.abs(track.pointAt(kart.progress + 260, 0).curve);
  const p = player();
  const rubber = 1 + Math.max(-0.05, Math.min(0.07, ((p ? p.progress : 0) - kart.progress) / 6000));
  let top = 448 * kart.aiSkill * rubber;
  top *= 1 - Math.min(0.30, curveAhead * 0.23);
  if (kart.boost > 0) top += 150;
  const throttle = kart.speed < top ? 1 : 0;
  const brake = kart.speed > top + 55 ? 1 : 0;
  if (kart.item && kart.roulette <= 0) {
    kart.useDelay -= dt;
    if (kart.useDelay <= 0) useItem(kart);
  }
  return { steer, throttle, brake, drift: Math.abs(steer) > 0.85 && kart.speed > 330 };
}

function driveKart(kart, input, dt) {
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  let fwd = kart.vx * fx + kart.vy * fy;
  kart.speed = fwd;

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += dt * 9 * (kart.spin > 0.5 ? 1 : 0.4);
    kart.vx *= Math.max(0, 1 - 2.4 * dt);
    kart.vy *= Math.max(0, 1 - 2.4 * dt);
    kart.x += kart.vx * dt; kart.y += kart.vy * dt;
    return;
  }

  // Steering: sharper at kart speeds, lazy when crawling, flipped in reverse.
  const speedFactor = Math.min(1, Math.abs(fwd) / 150) * (1 - Math.min(0.35, Math.abs(fwd) / 1600));
  kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, dt * 11);
  const wasDrifting = kart.drifting;
  kart.drifting = input.drift && Math.abs(input.steer) > 0.15 && fwd > 215 && !kart.offroad;
  if (kart.drifting) {
    kart.driftDir = Math.sign(input.steer);
    kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
    const tier = kart.driftCharge > 0.95 ? 2 : kart.driftCharge > 0.45 ? 1 : 0;
    if (tier > kart.driftTier) {
      kart.driftTier = tier;
      burst(kart.x, kart.y, tier === 2 ? '#ffb84d' : '#7ce7ff', 12, 150);
      if (kart.isPlayer) {
        audio.coin();
        floater(kart.x, kart.y - 52, tier === 2 ? 'SUPER READY — RELEASE!' : 'MINI-TURBO READY!', tier === 2 ? '#ffb84d' : '#7ce7ff');
      }
    }
    if (rnd() < 0.75) spray(kart, kart.driftCharge > 0.85 ? '#ffb84d' : '#7ce7ff', 2, 0.5);
    game.skids.push({ x: kart.x, y: kart.y, angle: kart.angle, life: 3.2 });
    if (game.skids.length > 420) game.skids.splice(0, game.skids.length - 420);
  } else {
    if (wasDrifting && kart.driftCharge > 0.45) {
      kart.boost = Math.max(kart.boost, kart.driftCharge > 0.95 ? 0.95 : 0.5);
      if (kart.isPlayer) { audio.driftBoost(); floater(kart.x, kart.y - 46, kart.driftCharge > 0.95 ? 'SUPER MINI-TURBO!' : 'MINI-TURBO!', kart.driftCharge > 0.95 ? '#ffb84d' : '#7ce7ff'); }
      burst(kart.x, kart.y, '#7ce7ff', 10, 120);
    }
    kart.driftCharge = 0; kart.driftTier = 0;
  }
  const steerRate = kart.drifting ? 3.5 : 2.55;
  kart.angle += input.steer * steerRate * speedFactor * dt * (fwd < -4 ? -1 : 1);
  if (kart.drifting) kart.angle += kart.driftDir * 0.55 * dt;

  // Engine, brake/reverse, boost, frost and snow drag.
  const coinBonus = Math.min(26, kart.coins * 1.6);
  let top = (kart.isPlayer ? 452 : 448) + coinBonus;
  if (kart.boost > 0) top += 165;
  if (kart.slow > 0) top *= 0.52;
  if (kart.offroad) top = Math.min(top, 205);
  if (input.throttle && fwd < top) {
    const accel = kart.boost > 0 ? 430 : 300;
    kart.vx += fx * accel * dt; kart.vy += fy * accel * dt;
  }
  if (input.brake) {
    if (fwd > 24) { kart.vx -= fx * 520 * dt; kart.vy -= fy * 520 * dt; }
    else if (fwd > -150) { kart.vx -= fx * 210 * dt; kart.vy -= fy * 210 * dt; }
  }
  // Grip: kill lateral slide (less while drifting, so the kart steps out).
  const lx = -fy, ly = fx;
  const lat = kart.vx * lx + kart.vy * ly;
  const grip = kart.drifting ? 2.1 : 8.5;
  kart.vx -= lx * lat * Math.min(1, grip * dt);
  kart.vy -= ly * lat * Math.min(1, grip * dt);
  // Rolling drag and a soft top-speed wall. Hard steering at speed scrubs
  // pace too, so flat-out cornering is never quite free.
  const scrub = Math.abs(input.steer) > 0.55 && fwd > 350 && !kart.drifting ? 0.34 : 0;
  const drag = (kart.offroad ? 0.85 : 0.16) + scrub;
  kart.vx *= Math.max(0, 1 - drag * dt);
  kart.vy *= Math.max(0, 1 - drag * dt);
  fwd = kart.vx * fx + kart.vy * fy;
  if (fwd > top) {
    const excess = (fwd - top) * Math.min(1, 2.6 * dt);
    kart.vx -= fx * excess; kart.vy -= fy * excess;
  }
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = kart.vx * fx + kart.vy * fy;
  kart.wheelSpin += kart.speed * dt * 0.09;
  if (kart.boost > 0 && rnd() < 0.9) spray(kart, rnd() < 0.5 ? '#ffb84d' : '#ff7a59', 2, 0.35);
  if (kart.offroad && Math.abs(kart.speed) > 90 && rnd() < 0.8) spray(kart, '#e8f4fb', 2, 0.9);
  if (kart.isPlayer && kart.offroad && Math.abs(kart.speed) > 170) game.shake = Math.max(game.shake, 1.6);
  if (kart.slow > 0 && rnd() < 0.4) spray(kart, '#bfe9ff', 1, 0.8);
}

function updateProgress(kart) {
  const near = track.nearest(kart.x, kart.y, kart.sampleIdx);
  kart.sampleIdx = near.index;
  kart.lateral = near.lateral;
  kart.offroad = Math.abs(near.lateral) > ROAD_HALF + 6;
  const headingErr = Math.abs(angleDiff(kart.angle, track.samples[near.index].angle));
  kart.wrongWay = headingErr > 2.2 && kart.speed > 60 ? kart.wrongWay + 1 : 0;
  let delta = near.dist - kart.lastDist;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  // Ignore impossible snaps (parallel sections) rather than teleport progress.
  if (Math.abs(delta) < 260) kart.progress += delta;
  kart.lastDist = near.dist;

  // Snowbank barrier: shove the kart back toward the road, scrubbing speed.
  const limit = ROAD_HALF + 52;
  if (Math.abs(near.lateral) > limit) {
    const s = track.samples[near.index];
    const nx = Math.cos(s.angle + Math.PI / 2) * Math.sign(near.lateral);
    const ny = Math.sin(s.angle + Math.PI / 2) * Math.sign(near.lateral);
    const push = Math.abs(near.lateral) - limit;
    kart.x -= nx * push; kart.y -= ny * push;
    const outward = kart.vx * nx + kart.vy * ny;
    if (outward > 0) { kart.vx -= nx * outward * 1.45; kart.vy -= ny * outward * 1.45; }
    kart.vx *= 0.82; kart.vy *= 0.82;
    spray(kart, '#ffffff', 5, 1.1);
    if (kart.isPlayer && Math.abs(kart.speed) > 140) { audio.bump(); game.shake = Math.max(game.shake, 5); }
  }

  const newLap = Math.max(1, Math.min(LAPS, Math.floor(kart.progress / track.length) + 1));
  if (newLap > kart.lap && !kart.finished) {
    kart.lap = newLap;
    kart.lastLap = game.raceTime - kart.lapStart;
    if (kart.lastLap > 5 && (!kart.bestLap || kart.lastLap < kart.bestLap)) kart.bestLap = kart.lastLap;
    kart.lapStart = game.raceTime;
    if (kart.isPlayer) {
      audio.lap();
      banner(newLap === LAPS ? 'FINAL LAP!' : `LAP ${newLap}`,
        `last lap ${fmtTime(kart.lastLap)} · ${ordinal(kart.place)} place`, 2.1);
    }
  }
  if (!kart.finished && kart.progress >= LAPS * track.length) {
    kart.finished = true;
    kart.finishTime = game.raceTime;
    game.finishOrder.push(kart);
    if (kart.isPlayer) finishRace();
  }
}

function collideKarts(dt) {
  for (let i = 0; i < game.karts.length; i++) {
    for (let j = i + 1; j < game.karts.length; j++) {
      const a = game.karts[i], b = game.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 52 * 52 || d2 < 0.01) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const overlap = (52 - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.62;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
        if ((a.isPlayer || b.isPlayer) && Math.abs(rel) > 90) {
          audio.bump(); game.shake = Math.max(game.shake, 4);
          burst((a.x + b.x) / 2, (a.y + b.y) / 2, '#ffd93d', 8, 140);
        }
      }
    }
  }
  // Slipstream: sitting in a rival's wake builds a tow, then a free surge.
  const p = player();
  if (p && !p.finished) {
    let towing = false;
    for (const other of game.karts) {
      if (other === p) continue;
      const ahead = other.progress - p.progress;
      if (ahead > 55 && ahead < 210 && Math.abs(other.lateral - p.lateral) < 34 && p.speed > 260) towing = true;
    }
    if (towing) {
      p.slip = Math.min(1, p.slip + dt * 0.55);
      if (p.slip >= 1) {
        p.boost = Math.max(p.boost, 0.85);
        p.slip = 0;
        banner('SLIPSTREAM!', '', 0.9);
        audio.driftBoost();
      }
    } else {
      p.slip = Math.max(0, p.slip - dt * 0.7);
    }
  }
}

function updatePickups(dt) {
  for (const kart of game.karts) {
    kart.padCooldown = Math.max(0, kart.padCooldown - dt);
    if (kart.finished || kart.spin > 0 || kart.padCooldown > 0) continue;
    for (const pad of game.pads) {
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 46) {
        kart.padCooldown = 4;
        kart.boost = Math.max(kart.boost, 1.15);
        burst(pad.x, pad.y, '#2ee6c8', 18, 200);
        if (kart.isPlayer) { audio.boost(); floater(kart.x, kart.y - 46, 'AURORA BOOST!', '#2ee6c8'); game.shake = Math.max(game.shake, 2.5); }
        break;
      }
    }
  }
  for (const box of game.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of game.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
        box.active = false; box.respawn = 6;
        giveItem(kart);
        burst(box.x, box.y, '#7ce7ff', 12, 150);
        break;
      }
    }
  }
  for (const coin of game.coins) {
    if (!coin.active) {
      coin.respawn -= dt;
      if (coin.respawn <= 0) coin.active = true;
      continue;
    }
    for (const kart of game.karts) {
      if (Math.hypot(kart.x - coin.x, kart.y - coin.y) < 36) {
        coin.active = false; coin.respawn = 14;
        kart.coins++;
        burst(coin.x, coin.y, '#ffd93d', 7, 110);
        if (kart.isPlayer) audio.coin();
        break;
      }
    }
  }
  for (let i = game.bananas.length - 1; i >= 0; i--) {
    const banana = game.bananas[i];
    banana.age += dt;
    if (banana.age > 26) { game.bananas.splice(i, 1); continue; }
    for (const kart of game.karts) {
      if (kart === banana.owner && banana.age < 1.6) continue;
      if (kart.spin > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - banana.x, kart.y - banana.y) < 34) {
        game.bananas.splice(i, 1);
        if (kart.shield > 0) {
          kart.shield = 0;
          burst(kart.x, kart.y, '#7ce7ff', 16, 170);
          if (kart.isPlayer) banner('SHIELD SAVED YOU!', '', 1.2);
        } else {
          kart.spin = 1.25;
          kart.boost = 0;
          burst(kart.x, kart.y, '#ffd93d', 16, 160);
          if (kart.isPlayer) { audio.splat(); banner('BANANA!', 'you spun out', 1.3); game.shake = 6; }
          else if (banana.owner.isPlayer) banner(`${kart.name} SLIPPED!`, '', 1.2);
        }
        break;
      }
    }
  }
}

function updatePlaces() {
  const sorted = [...game.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  return sorted;
}

function finishRace() {
  const p = player();
  if (!p.finished) { p.finished = true; p.finishTime = game.raceTime; }
  if (!game.finishOrder.includes(p)) game.finishOrder.push(p);
  game.playerPlace = game.finishOrder.indexOf(p) + 1;
  game.state = 'results';
  audio.fanfare();
  banner('FINISH!', `${ordinal(game.playerPlace)} place · ${fmtTime(p.finishTime)}`, 3.4);
  for (let i = 0; i < 150; i++) {
    game.confetti.push({
      x: p.x + (rnd() - 0.5) * 520, y: p.y - 260 - rnd() * 220,
      vx: (rnd() - 0.5) * 90, vy: 60 + rnd() * 130,
      rot: rnd() * Math.PI, vr: (rnd() - 0.5) * 9,
      color: ['#2ee6c8', '#ffd93d', '#ff5fa2', '#5fb8ff', '#f4f7fb'][i % 5],
      w: 6 + rnd() * 7, h: 4 + rnd() * 5, life: 5 + rnd() * 3,
    });
  }
  statusEl.textContent = `Finished ${ordinal(game.playerPlace)} of 8 in ${fmtTime(p.finishTime)}.`;
}

function update(dt) {
  game.time += dt;
  game.menuT += dt;
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 26);
  game.placeFlash = Math.max(0, game.placeFlash - dt);

  if (game.state === 'countdown') {
    game.countdown -= dt;
    const revving = keys.has('KeyW') || keys.has('ArrowUp') || mouse.down;
    game.revHeld = revving ? game.revHeld + dt : 0;
    if (revving && rnd() < 0.6) spray(player(), '#ffb84d', 1, 0.3);
    const stage = game.countdown > 2.9 ? 0 : game.countdown > 1.95 ? 1 : game.countdown > 1.0 ? 2 : game.countdown > 0 ? 3 : 4;
    if (stage !== game.countStage) {
      game.countStage = stage;
      if (stage >= 1 && stage <= 3) audio.countBeep(false);
      if (stage === 4) {
        audio.countBeep(true);
        game.state = 'race';
        game.hintUntil = game.time + 7;
        const p0 = player();
        if (game.revHeld > 0.04 && game.revHeld < 0.5) {
          p0.boost = 1.15; audio.boost(); game.shake = Math.max(game.shake, 3);
          banner('ROCKET START!', 'perfect rev — boost!', 1.6);
          burst(p0.x, p0.y, '#ffb84d', 26, 220);
        } else if (game.revHeld >= 1.1) {
          p0.slow = 0.8; audio.splat();
          banner('GO!', 'wheelspin! tap W just before GO next time', 1.8);
          spray(p0, '#e8f4fb', 22, 1);
        } else banner('GO!', '5 laps · first across the line wins', 1.5);
        for (const kart of game.karts) kart.lapStart = 0;
      }
    }
    // Revving on the grid: tiny shake, exhaust puffs.
    for (const kart of game.karts) {
      if (rnd() < 0.25) spray(kart, 'rgba(220,235,245,0.9)', 1, 0.4);
    }
  } else if (game.state === 'race' || game.state === 'results') {
    if (game.state === 'race') game.raceTime += dt;
    const steps = 2;
    for (let s = 0; s < steps; s++) {
      const h = dt / steps;
      for (const kart of game.karts) {
        kart.boost = Math.max(0, kart.boost - h);
        kart.shield = Math.max(0, kart.shield - h);
        kart.slow = Math.max(0, kart.slow - h);
        kart.roulette = Math.max(0, kart.roulette - h);
        const input = kart.isPlayer && game.state === 'race'
          ? playerInput()
          : aiInput(kart, h);
        driveKart(kart, input, h);
        updateProgress(kart);
      }
      collideKarts(h);
    }
    updatePickups(dt);
    updatePlaces();
    const pp = player();
    if (game.state === 'race' && pp && game.raceTime > 2.5 && pp.place !== game.lastPlace) {
      const gained = pp.place < game.lastPlace;
      if (game.placeFlash <= 0) {
        floater(pp.x, pp.y - 58, `${gained ? '▲' : '▼'} ${ordinal(pp.place).toUpperCase()}!`, gained ? '#2ee6c8' : '#ff8a94');
        if (gained) audio.coin();
      }
      game.placeFlash = 0.9;
      game.lastPlace = pp.place;
    }
  }

  for (let i = game.particles.length - 1; i >= 0; i--) {
    const pt = game.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { game.particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    const d = Math.max(0, 1 - pt.drag * dt);
    pt.vx *= d; pt.vy *= d;
  }
  for (let i = game.floaters.length - 1; i >= 0; i--) {
    const f = game.floaters[i];
    f.life -= dt; f.y -= dt * 52;
    if (f.life <= 0) game.floaters.splice(i, 1);
  }
  for (let i = game.skids.length - 1; i >= 0; i--) {
    game.skids[i].life -= dt;
    if (game.skids[i].life <= 0) game.skids.splice(i, 1);
  }
  for (let i = game.confetti.length - 1; i >= 0; i--) {
    const c = game.confetti[i];
    c.life -= dt;
    if (c.life <= 0) { game.confetti.splice(i, 1); continue; }
    c.x += (c.vx + Math.sin(game.time * 3 + c.rot) * 34) * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
  }

  // Camera follows the player with speed look-ahead; menu drifts over the fjord.
  const cam = game.camera;
  if (game.state === 'menu') {
    const t = game.menuT * 0.045;
    const p = track.pointAt((t % 1) * track.length, 0);
    cam.x += (p.x - cam.x) * Math.min(1, dt * 1.4);
    cam.y += (p.y - cam.y) * Math.min(1, dt * 1.4);
    cam.zoom += (0.78 - cam.zoom) * dt;
  } else {
    const p = player();
    if (p) {
      const tx = p.x + p.vx * 0.34, ty = p.y + p.vy * 0.34;
      const k = Math.min(1, dt * 4.2);
      cam.x += (tx - cam.x) * k;
      cam.y += (ty - cam.y) * k;
      const targetZoom = game.state === 'countdown' ? 0.86 : 0.95 - Math.min(0.1, Math.abs(p.speed) / 6500);
      cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2);
    }
  }
  const p = player();
  audio.setEngine(p ? p.speed / 620 : 0, game.state === 'race' || game.state === 'countdown');
}

// ---- rendering -----------------------------------------------------------
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawKart(kart) {
  const { x, y } = kart;
  // Headlight cone pooling on the night road.
  if (!kart.portrait) { ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const cone = ctx.createRadialGradient(x, y, 10, x + Math.cos(kart.angle) * 120, y + Math.sin(kart.angle) * 120, 165);
  cone.addColorStop(0, 'rgba(255,230,160,0.20)');
  cone.addColorStop(1, 'rgba(255,230,160,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, 175, kart.angle - 0.42, kart.angle + 0.42);
  ctx.closePath(); ctx.fill();
  ctx.restore(); }

  ctx.save();
  ctx.translate(x, y);
  // Aurora underglow in the kart's own colour.
  if (!kart.portrait) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 52);
    glow.addColorStop(0, kart.color + '55');
    glow.addColorStop(1, kart.color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.ellipse(0, 4, 52, 36, kart.angle, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Shadow
  ctx.fillStyle = 'rgba(3,12,20,0.42)';
  ctx.beginPath(); ctx.ellipse(5, 9, 34, 21, kart.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle);
  const lean = (kart.drifting ? kart.driftDir * 0.16 : 0) + (kart.steerVis || 0) * Math.min(0.07, Math.abs(kart.speed) / 7000);
  ctx.rotate(lean);
  if (kart.boost > 0) ctx.scale(1.045, 0.965); // boost stretch

  // Wheels with spinning hubs; the fronts visibly turn with steering.
  for (const [wx, wy] of [[19, -21], [19, 21], [-19, -22], [-19, 22]]) {
    ctx.save(); ctx.translate(wx, wy);
    if (wx > 0) ctx.rotate((kart.steerVis || 0) * 0.48);
    ctx.fillStyle = '#141a26';
    roundRect(ctx, -10, -7, 20, 14, 5); ctx.fill();
    ctx.fillStyle = '#c8d4e2';
    ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a6a7e'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(kart.wheelSpin) * 4, Math.sin(kart.wheelSpin) * 4);
    ctx.lineTo(-Math.cos(kart.wheelSpin) * 4, -Math.sin(kart.wheelSpin) * 4);
    ctx.stroke();
    ctx.restore();
  }
  // Boost flames.
  if (kart.boost > 0) {
    const flick = 26 + Math.sin(game.time * 46 + kart.slot * 3) * 9;
    for (const fy of [-10, 10]) {
      const flame = ctx.createLinearGradient(-26, fy, -26 - flick - 22, fy);
      flame.addColorStop(0, 'rgba(255,240,190,0.95)');
      flame.addColorStop(0.45, 'rgba(255,150,60,0.85)');
      flame.addColorStop(1, 'rgba(255,80,60,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-25, fy - 6); ctx.lineTo(-25 - flick - 24, fy); ctx.lineTo(-25, fy + 6);
      ctx.closePath(); ctx.fill();
    }
  }
  // Body: nose cone, side pods, seat and rear wing.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -30, -19, 58, 38, 13); ctx.fill();
  ctx.fillStyle = kart.color;
  roundRect(ctx, -29, -18, 57, 36, 12); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(28, -11); ctx.lineTo(42, 0); ctx.lineTo(28, 11); ctx.closePath();
  ctx.fillStyle = kart.color; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(30, -4); ctx.lineTo(41, 0); ctx.lineTo(30, 4); ctx.closePath(); ctx.fill();
  // Racing stripe and number roundel.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(-6, -3.5, 34, 7);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(13, 0, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#18202e';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.slot + 1), 13, 0.5);
  // Side pods + exhausts.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -14, -24, 26, 9, 4); ctx.fill();
  roundRect(ctx, -14, 15, 26, 9, 4); ctx.fill();
  ctx.fillStyle = '#9fb2c6';
  ctx.beginPath(); ctx.arc(-29, -10, 4, 0, Math.PI * 2); ctx.arc(-29, 10, 4, 0, Math.PI * 2); ctx.fill();
  // Seat, driver suit, helmet with visor and stripe.
  ctx.fillStyle = '#1c2434';
  roundRect(ctx, -24, -13, 24, 26, 8); ctx.fill();
  ctx.fillStyle = kart.dark;
  ctx.beginPath(); ctx.ellipse(-9, 0, 11, 12.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.arc(-8, 0, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-18.5, -2.6, 21, 5.2);
  ctx.fillStyle = '#16202f';
  ctx.beginPath(); ctx.ellipse(-1.5, 0, 5.5, 7.5, 0, -Math.PI / 2, Math.PI / 2); ctx.fill();
  ctx.fillStyle = 'rgba(140,220,255,0.8)';
  ctx.beginPath(); ctx.ellipse(0.5, -2.5, 2.6, 3.4, 0.4, 0, Math.PI * 2); ctx.fill();
  // Steering wheel.
  ctx.strokeStyle = '#141a26'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(4, 0, 6.5, 0, Math.PI * 2); ctx.stroke();
  // Rear wing.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -38, -22, 9, 44, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-36.5, -20, 3, 40);
  ctx.restore();

  // Shield bubble and frost shell.
  if (kart.shield > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(110,235,255,${0.55 + Math.sin(game.time * 6) * 0.2})`;
    ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(110,235,255,0.13)';
    ctx.beginPath(); ctx.arc(x, y, 46, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(180,255,220,0.7)';
    ctx.beginPath(); ctx.arc(x, y, 46, game.time * 2.4, game.time * 2.4 + 1.7); ctx.stroke();
    ctx.restore();
  }
  if (kart.slow > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(190,233,255,0.4)';
    ctx.beginPath(); ctx.arc(x, y, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaf7ff';
    ctx.font = 'bold 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('❄', x, y - 40);
    ctx.restore();
  }
  if (kart.spin > 0) {
    ctx.save();
    ctx.fillStyle = '#ffd93d';
    ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const a = game.time * 7 + i * 2.1;
      ctx.fillText('★', x + Math.cos(a) * 26, y - 26 + Math.sin(a) * 7);
    }
    ctx.restore();
  }
  // Name tag / player marker.
  ctx.save();
  ctx.textAlign = 'center';
  if (kart.isPlayer) {
    const bob = Math.sin(game.time * 5) * 4;
    ctx.fillStyle = '#2ee6c8';
    ctx.beginPath();
    ctx.moveTo(x, y - 44 + bob); ctx.lineTo(x - 10, y - 60 + bob); ctx.lineTo(x + 10, y - 60 + bob);
    ctx.closePath(); ctx.fill();
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(6,18,31,0.8)'; ctx.lineWidth = 4;
    ctx.strokeText('YOU', x, y - 66 + bob);
    ctx.fillText('YOU', x, y - 66 + bob);
  } else if (game.state !== 'menu') {
    ctx.font = 'bold 11.5px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = 'rgba(6,18,31,0.75)'; ctx.lineWidth = 3.5;
    ctx.strokeText(kart.name, x, y - 40);
    ctx.fillText(kart.name, x, y - 40);
  }
  ctx.restore();
}

function drawItemIcon(g, item, x, y, size) {
  g.save();
  g.translate(x, y);
  const s = size / 34;
  g.scale(s, s);
  if (item === 'turbo') {
    g.fillStyle = '#ffb84d';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 7 : 16, a = -Math.PI / 2 + i * Math.PI / 5;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      i === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
    }
    g.closePath(); g.fill();
    g.strokeStyle = '#c47a1e'; g.lineWidth = 2; g.stroke();
  } else if (item === 'shield') {
    g.fillStyle = '#6ee7ff';
    g.beginPath();
    g.moveTo(0, -16); g.quadraticCurveTo(14, -11, 14, 0);
    g.quadraticCurveTo(14, 12, 0, 17); g.quadraticCurveTo(-14, 12, -14, 0);
    g.quadraticCurveTo(-14, -11, 0, -16);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.ellipse(-5, -5, 4, 7, 0.4, 0, Math.PI * 2); g.fill();
  } else if (item === 'banana') {
    g.strokeStyle = '#ffd93d'; g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath(); g.arc(0, -4, 12, Math.PI * 0.15, Math.PI * 0.95); g.stroke();
    g.strokeStyle = '#c29b12'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, -4, 12, Math.PI * 0.2, Math.PI * 0.9); g.stroke();
    g.fillStyle = '#7a5a1e'; g.fillRect(9, -12, 5, 7);
  } else if (item === 'frost') {
    g.strokeStyle = '#bfe9ff'; g.lineWidth = 3.4; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
      g.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
      g.lineTo(Math.cos(a + 0.7) * 14, Math.sin(a + 0.7) * 14);
      g.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
      g.lineTo(Math.cos(a - 0.7) * 14, Math.sin(a - 0.7) * 14);
      g.stroke();
    }
  }
  g.restore();
}

function renderWorld() {
  const cam = game.camera;
  ctx.fillStyle = '#06121f';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  const shakeX = game.shake ? (rnd() - 0.5) * game.shake * 2 : 0;
  const shakeY = game.shake ? (rnd() - 0.5) * game.shake * 2 : 0;
  ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(track.scene, 0, 0);

  // Skid marks.
  ctx.strokeStyle = 'rgba(10,13,22,0.5)';
  ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const skid of game.skids) {
    ctx.globalAlpha = Math.min(0.55, skid.life * 0.3);
    ctx.beginPath();
    ctx.moveTo(skid.x - Math.cos(skid.angle) * 8, skid.y - Math.sin(skid.angle) * 8);
    ctx.lineTo(skid.x + Math.cos(skid.angle) * 8, skid.y + Math.sin(skid.angle) * 8);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Aurora boost pads: pulsing teal chevrons on the road.
  for (const pad of game.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.72 + Math.sin(game.time * 5 + pad.phase) * 0.28;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(46,230,200,${0.24 * pulse})`;
    roundRect(ctx, -42, -36, 84, 72, 14); ctx.fill();
    ctx.strokeStyle = `rgba(46,230,200,${0.85 * pulse})`;
    ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const off of [-20, 6]) {
      ctx.beginPath();
      ctx.moveTo(off - 10, -25); ctx.lineTo(off + 15, 0); ctx.lineTo(off - 10, 25);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Coins: spinning gold discs.
  for (const coin of game.coins) {
    if (!coin.active) continue;
    const squish = Math.abs(Math.cos(game.time * 3.4 + coin.phase));
    ctx.save();
    ctx.translate(coin.x, coin.y + Math.sin(game.time * 2.6 + coin.phase) * 3);
    ctx.fillStyle = 'rgba(255,205,60,0.25)';
    ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill();
    ctx.scale(Math.max(0.22, squish), 1);
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c29b12'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#c29b12';
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 0.5);
    ctx.restore();
  }

  // Item boxes: floating rainbow cubes with a question mark.
  for (const box of game.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(game.time * 3 + box.phase) * 5;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = 'rgba(6,18,31,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 20 - bob, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
    const hue = (game.time * 130 + box.phase * 60) % 360;
    ctx.rotate(Math.sin(game.time * 2.2 + box.phase) * 0.16);
    const grad = ctx.createLinearGradient(-19, -19, 19, 19);
    grad.addColorStop(0, `hsl(${hue}, 92%, 68%)`);
    grad.addColorStop(1, `hsl(${(hue + 110) % 360}, 92%, 55%)`);
    ctx.fillStyle = grad;
    roundRect(ctx, -19, -19, 38, 38, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 27px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1.5);
    ctx.restore();
  }

  // Dropped bananas.
  for (const banana of game.bananas) {
    ctx.save();
    ctx.translate(banana.x, banana.y);
    ctx.fillStyle = 'rgba(6,18,31,0.3)';
    ctx.beginPath(); ctx.ellipse(2, 5, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
    drawItemIcon(ctx, 'banana', 0, 0, 34);
    ctx.restore();
  }

  const sorted = [...game.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(kart);

  // Particles.
  for (const pt of game.particles) {
    ctx.save();
    if (pt.glow) ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Floating event text (mini-turbo, boost pads).
  for (const f of game.floaters) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.font = '900 25px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(4,16,28,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }
  // Confetti at the finish.
  for (const c of game.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.globalAlpha = Math.min(1, c.life);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
  ctx.restore();

  // Aurora: layered ribbons, hanging curtain rays, twinkling stars, snow.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 110; i++) {
    const sx = (i * 137.5) % W, sy = (i * 61.3) % 300;
    ctx.globalAlpha = 0.15 + 0.4 * Math.abs(Math.sin(game.time * 1.4 + i * 1.7));
    ctx.fillStyle = '#eaf7ff';
    ctx.beginPath(); ctx.arc(sx, sy, i % 7 === 0 ? 2 : 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let band = 0; band < 4; band++) {
    const grad = ctx.createLinearGradient(0, 0, 0, 250);
    const colors = ['rgba(64,255,180,', 'rgba(80,220,255,', 'rgba(170,120,255,', 'rgba(46,230,200,'];
    grad.addColorStop(0, colors[band] + (band === 0 ? '0.20)' : '0.12)'));
    grad.addColorStop(0.7, colors[band] + '0.05)');
    grad.addColorStop(1, colors[band] + '0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= W; x += 48) {
      ctx.lineTo(x, 84 + band * 40 + Math.sin(x * 0.005 + game.time * (0.5 + band * 0.2) + band * 2.1) * 38);
    }
    ctx.lineTo(W, 0); ctx.closePath(); ctx.fill();
  }
  ctx.lineCap = 'round';
  for (let x = 8; x < W; x += 17) { // curtain rays under the main band
    const wave = Math.sin(x * 0.005 + game.time * 0.5);
    const top = 66 + wave * 34, len = 60 + 46 * (0.5 + 0.5 * Math.sin(x * 0.021 + game.time * 0.9));
    const ray = ctx.createLinearGradient(0, top, 0, top + len);
    ray.addColorStop(0, 'rgba(90,255,195,0.07)');
    ray.addColorStop(1, 'rgba(90,255,195,0)');
    ctx.strokeStyle = ray; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + wave * 16, top + len); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(240,250,255,0.75)';
  for (let i = 0; i < 90; i++) {
    const sx = (i * 173.3 + game.time * (14 + (i % 5) * 5)) % (W + 20) - 10;
    const sy = (i * 97.7 + game.time * (34 + (i % 7) * 8)) % (H + 20) - 10;
    ctx.beginPath(); ctx.arc(sx, sy, 1 + (i % 3) * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  // Vignette.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,8,16,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  // Speed lines streaming past while the player is boosting.
  const pl = player();
  if (pl && pl.boost > 0 && game.state === 'race') {
    ctx.save();
    ctx.strokeStyle = 'rgba(190,245,255,0.5)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.sin(i * 7.3) * 0.2;
      const r0 = 330 + ((game.time * 900 + i * 137) % 260);
      const len = 46 + (i % 4) * 22;
      ctx.lineWidth = 2 + (i % 3);
      ctx.globalAlpha = 0.16 + (i % 5) * 0.07;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0 * 0.72);
      ctx.lineTo(W / 2 + Math.cos(a) * (r0 + len), H / 2 + Math.sin(a) * (r0 + len) * 0.72);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function panel(x, y, w, h, alpha = 0.72) {
  ctx.save();
  ctx.fillStyle = `rgba(7,20,34,${alpha})`;
  roundRect(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(110,231,255,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
}

function drawHUD() {
  const p = player();
  if (!p) return;
  const sorted = updatePlaces();

  // Position + lap, top left (flashes when your place changes).
  panel(22, 20, 196, 108);
  if (game.placeFlash > 0) {
    ctx.fillStyle = `rgba(46,230,200,${game.placeFlash * 0.32})`;
    roundRect(ctx, 22, 20, 196, 108, 16); ctx.fill();
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('POSITION', 42, 48);
  ctx.fillStyle = p.place === 1 ? '#ffd93d' : '#ffffff';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(ordinal(p.place), 40, 98);
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('/ 8', 138, 98);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(LAPS, p.lap)} / ${LAPS}`, 42, 120);
  for (let i = 0; i < LAPS; i++) {
    ctx.fillStyle = i < p.lap - 1 ? '#2ee6c8' : i === p.lap - 1 ? '#ffd93d' : 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.arc(140 + i * 16, 114, 5.5, 0, Math.PI * 2); ctx.fill();
  }

  // Standings strip under it.
  panel(22, 140, 196, 8 * 25 + 16, 0.6);
  sorted.forEach((kart, i) => {
    const y = 140 + 22 + i * 25;
    ctx.fillStyle = kart.isPlayer ? 'rgba(46,230,200,0.22)' : 'transparent';
    roundRect(ctx, 30, y - 15, 180, 22, 6); ctx.fill();
    ctx.fillStyle = '#8fd8ef';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(String(i + 1), 40, y);
    ctx.fillStyle = kart.color;
    roundRect(ctx, 58, y - 11, 15, 13, 3); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#2ee6c8' : '#eaf4fb';
    ctx.font = `${kart.isPlayer ? '900' : 'bold'} 13.5px system-ui, sans-serif`;
    ctx.fillText(kart.name, 80, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fc6d8';
    ctx.font = '12px system-ui, sans-serif';
    if (kart.finished) ctx.fillText('FIN', 202, y);
    else if (i > 0 && game.state !== 'countdown') ctx.fillText(`-${Math.max(0, (sorted[0].progress - kart.progress) / 46).toFixed(1)}s`, 202, y);
    ctx.textAlign = 'left';
  });

  // Race clock + laps times, top centre.
  panel(W / 2 - 148, 20, 296, 88, 0.62);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(fmtTime(game.raceTime), W / 2, 54);
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 12.5px system-ui, sans-serif';
  ctx.fillText(`LAST ${fmtTime(p.lastLap)}   BEST ${fmtTime(p.bestLap)}`, W / 2, 76);
  // Whole-race progress: every kart as a dot on the road to the checker.
  const barX = W / 2 - 128, barW = 256;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, barX, 88, barW, 9, 4.5); ctx.fill();
  ctx.fillStyle = 'rgba(46,230,200,0.55)';
  roundRect(ctx, barX, 88, barW * Math.max(0, Math.min(1, p.progress / (LAPS * track.length))), 9, 4.5); ctx.fill();
  for (let i = 1; i < LAPS; i++) {
    ctx.fillStyle = 'rgba(6,18,31,0.65)';
    ctx.fillRect(barX + barW * i / LAPS - 1, 88, 2, 9);
  }
  for (const kart of [...game.karts].sort((a, b) => a.isPlayer - b.isPlayer)) {
    const kx = barX + barW * Math.max(0, Math.min(1, kart.progress / (LAPS * track.length)));
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(6,18,31,0.8)';
    ctx.lineWidth = kart.isPlayer ? 2.2 : 1.1;
    ctx.beginPath(); ctx.arc(kx, 92.5, kart.isPlayer ? 6.5 : 4.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('🏁', barX + barW + 2, 97);
  ctx.textAlign = 'left';
  // Wrong-way warning, flashing under the clock.
  if (p.wrongWay > 18 && game.state === 'race' && Math.floor(game.time * 3) % 2 === 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(60,4,10,0.9)';
    ctx.strokeText('⚠ WRONG WAY!', W / 2, 146);
    ctx.fillStyle = '#ff5f6e';
    ctx.fillText('⚠ WRONG WAY!', W / 2, 146);
    ctx.restore();
  }

  // Minimap, top right.
  const mapW = 252, mapH = 172, mapX = W - mapW - 22, mapY = 20;
  panel(mapX, mapY, mapW, mapH, 0.66);
  ctx.save();
  ctx.translate(mapX + 14, mapY + 12);
  const sx = (mapW - 28) / WORLD.w, sy = (mapH - 24) / WORLD.h;
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    const px = s.x * sx, py = s.y * sy;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#3d5a78'; ctx.lineWidth = 6; ctx.stroke();
  for (const pad of game.pads) {
    ctx.fillStyle = 'rgba(46,230,200,0.9)';
    ctx.beginPath(); ctx.arc(pad.x * sx, pad.y * sy, 3, 0, Math.PI * 2); ctx.fill();
  }
  const st = track.pointAt(0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(st.x * sx - 5, st.y * sy - 2, 10, 4);
  for (const kart of game.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(6,18,31,0.7)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(kart.x * sx, kart.y * sy, kart.isPlayer ? 6 : 4.6, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('AURORA FJORD CIRCUIT', mapX + 16, mapY + mapH - 8);

  // Item slot + coins, bottom left.
  panel(22, H - 132, 210, 110);
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('ITEM  [SPACE]', 42, H - 104);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  roundRect(ctx, 42, H - 94, 64, 64, 13); ctx.fill();
  const readyPulse = p.item && p.roulette <= 0 ? 0.65 + Math.sin(game.time * 7) * 0.35 : 1;
  ctx.strokeStyle = p.item ? `rgba(255,217,61,${readyPulse})` : 'rgba(143,216,239,0.4)';
  ctx.lineWidth = p.item && p.roulette <= 0 ? 3.6 : 2.4;
  if (p.item && p.roulette <= 0) { ctx.shadowColor = '#ffd93d'; ctx.shadowBlur = 14 * readyPulse; }
  ctx.stroke(); ctx.shadowBlur = 0;
  ctx.restore();
  if (p.item) {
    const shown = p.roulette > 0 ? ITEMS[Math.floor(game.time * 14) % ITEMS.length] : p.item;
    drawItemIcon(ctx, shown, 74, H - 62, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText(p.roulette > 0 ? '···' : ITEM_LABEL[p.item].split(' ')[0], 118, H - 66);
    ctx.fillStyle = '#8fd8ef';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(p.roulette > 0 ? 'rolling' : ITEM_LABEL[p.item].split(' ').slice(1).join(' ') || 'ready!', 118, H - 46);
  } else {
    ctx.fillStyle = '#5f87a0';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('?', 66, H - 50);
    ctx.font = 'bold 12.5px system-ui, sans-serif';
    ctx.fillText('grab a', 118, H - 66);
    ctx.fillText('rainbow box', 118, H - 46);
  }
  ctx.fillStyle = '#ffd93d';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText(`★ ${p.coins}`, 170, H - 104);

  // Drift / slipstream meters.
  if (p.driftCharge > 0.05 || p.slip > 0.03) {
    const label = p.driftCharge > 0.05 ? 'DRIFT BOOST' : 'SLIPSTREAM';
    const value = p.driftCharge > 0.05 ? Math.min(1, p.driftCharge / 0.95) : p.slip;
    panel(W / 2 - 120, H - 92, 240, 44, 0.66);
    ctx.fillStyle = '#8fd8ef';
    ctx.font = 'bold 11.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, W / 2, H - 72);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(ctx, W / 2 - 102, H - 64, 204, 10, 5); ctx.fill();
    ctx.fillStyle = value >= 1 ? '#ffb84d' : '#2ee6c8';
    roundRect(ctx, W / 2 - 102, H - 64, 204 * value, 10, 5); ctx.fill();
    ctx.textAlign = 'left';
  }

  // Speedometer, bottom right.
  const cx = W - 118, cy = H - 104;
  panel(cx - 92, cy - 78, 184, 156, 0.62);
  ctx.save();
  ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.arc(cx, cy + 8, 62, Math.PI * 0.78, Math.PI * 2.22); ctx.stroke();
  ctx.strokeStyle = 'rgba(220,240,250,0.55)'; ctx.lineWidth = 2.4;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (0.78 + 1.44 * i / 8);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 76, cy + 8 + Math.sin(a) * 76);
    ctx.lineTo(cx + Math.cos(a) * 84, cy + 8 + Math.sin(a) * 84);
    ctx.stroke();
  }
  const ratio = Math.max(0, Math.min(1, Math.abs(p.speed) / 640));
  ctx.strokeStyle = p.boost > 0 ? '#ffb84d' : '#2ee6c8';
  ctx.beginPath(); ctx.arc(cx, cy + 8, 62, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * ratio)); ctx.stroke();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(String(Math.round(Math.abs(p.speed) * 0.36)), cx, cy + 24);
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(p.boost > 0 ? 'BOOST! km/h' : 'km/h', cx, cy + 46);
  ctx.textAlign = 'left';

  if (game.time < game.hintUntil && game.state === 'race') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(234,244,251,0.92)';
    ctx.strokeStyle = 'rgba(6,18,31,0.8)'; ctx.lineWidth = 5;
    const hint = 'WASD / arrows drive · SHIFT drift · SPACE item · hold mouse to steer';
    ctx.strokeText(hint, W / 2, H - 26);
    ctx.fillText(hint, W / 2, H - 26);
    ctx.textAlign = 'left';
  }
}

function drawBanner() {
  if (!game.banner || game.time > game.banner.until) return;
  const age = game.time - game.banner.born;
  const scale = age < 0.22 ? 0.7 + (age / 0.22) * 0.38 : 1.08 - Math.min(0.08, (age - 0.22) * 0.2);
  const fade = Math.min(1, (game.banner.until - game.time) / 0.4);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(W / 2, 238);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  ctx.font = '900 74px system-ui, sans-serif';
  ctx.lineWidth = 13;
  ctx.strokeStyle = 'rgba(6,18,31,0.88)';
  ctx.strokeText(game.banner.text, 0, 0);
  const grad = ctx.createLinearGradient(0, -58, 0, 8);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#aef3e2');
  grad.addColorStop(1, '#2ee6c8');
  ctx.fillStyle = grad;
  ctx.fillText(game.banner.text, 0, 0);
  if (game.banner.sub) {
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.lineWidth = 7;
    ctx.strokeText(game.banner.sub, 0, 38);
    ctx.fillStyle = '#eaf4fb';
    ctx.fillText(game.banner.sub, 0, 38);
  }
  ctx.restore();
}

function drawCountdown() {
  const lights = game.countStage >= 1 && game.countStage <= 3 ? game.countStage : 0;
  ctx.save();
  panel(W / 2 - 170, 108, 340, 148, 0.82);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('AURORA FJORD GRAND PRIX', W / 2, 138);
  for (let i = 0; i < 3; i++) {
    const x = W / 2 - 62 + i * 62, y = 176;
    ctx.fillStyle = '#16202f';
    ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.fill();
    const lit = i < lights;
    ctx.fillStyle = lit ? '#ff4757' : '#3a2a33';
    if (lit) { ctx.shadowColor = '#ff4757'; ctx.shadowBlur = 26; }
    ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(x - 6, y - 7, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText(lights ? 'READY…' : 'ON THE GRID', W / 2, 206);
  // Rev meter: tap W in the green just before GO for a rocket start.
  const rev = Math.min(1, game.revHeld / 1.2);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, W / 2 - 128, 218, 256, 11, 5.5); ctx.fill();
  ctx.fillStyle = 'rgba(46,230,200,0.85)';
  roundRect(ctx, W / 2 - 128 + 256 * 0.03, 218, 256 * 0.39, 11, 5.5); ctx.fill();
  ctx.fillStyle = 'rgba(255,95,110,0.8)';
  roundRect(ctx, W / 2 - 128 + 256 * 0.92, 218, 256 * 0.08, 11, 5.5); ctx.fill();
  if (rev > 0) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(W / 2 - 130 + 256 * rev, 214, 4, 19);
  }
  ctx.fillStyle = '#cfe8f4';
  ctx.font = 'bold 13.5px system-ui, sans-serif';
  ctx.fillText('tap W in the green = ROCKET START', W / 2, 246);
  ctx.restore();
}

function addButton(x, y, w, h, action, draw) {
  buttons.push({ x, y, w, h, action });
  draw(mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h);
}

function drawMenu() {
  ctx.save();
  const shade = ctx.createLinearGradient(0, 0, W, 0);
  shade.addColorStop(0, 'rgba(4,14,26,0.88)');
  shade.addColorStop(0.58, 'rgba(4,14,26,0.62)');
  shade.addColorStop(1, 'rgba(4,14,26,0.18)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#2ee6c8';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText('★  NIGHT RACING UNDER THE NORTHERN LIGHTS', 72, 104);
  ctx.font = '900 92px system-ui, sans-serif';
  const grad = ctx.createLinearGradient(0, 120, 0, 300);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.6, '#aef3e2');
  grad.addColorStop(1, '#2ee6c8');
  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(4,14,26,0.85)';
  ctx.lineWidth = 10;
  ctx.strokeText('AURORA FJORD', 66, 196);
  ctx.fillText('AURORA FJORD', 66, 196);
  ctx.strokeText('KART GP', 66, 288);
  ctx.fillText('KART GP', 66, 288);
  ctx.fillStyle = '#eaf4fb';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText('8 karts · 5 laps · item boxes, bananas and one very slippery fjord.', 72, 334);
  ctx.fillStyle = '#9fc6d8';
  ctx.font = '16.5px system-ui, sans-serif';
  ctx.fillText('You start 5th on the grid. Drift the lantern bends, tow a rival for a', 72, 366);
  ctx.fillText('slipstream, and cross the checker first.', 72, 390);
  for (let i = 0; i < 28; i++) { // checker strip under the pitch
    ctx.fillStyle = i % 2 ? '#10141f' : '#f4f7fb';
    ctx.fillRect(72 + i * 18, 402, 18, 9);
    ctx.fillStyle = i % 2 ? '#f4f7fb' : '#10141f';
    ctx.fillRect(72 + i * 18, 411, 18, 9);
  }
  // Tonight's grid + item guide, right side.
  panel(848, 78, 364, 318, 0.8);
  ctx.fillStyle = '#2ee6c8';
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillText("★ TONIGHT'S GRID — 8 KARTS, 5 LAPS", 872, 110);
  RIVALS.forEach((r, i) => {
    const x = 872 + (i % 2) * 176, y = 142 + Math.floor(i / 2) * 34;
    ctx.fillStyle = r.color;
    roundRect(ctx, x, y - 14, 20, 17, 4); ctx.fill();
    ctx.fillStyle = '#eaf4fb';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(r.name, x + 30, y);
  });
  ctx.fillStyle = PLAYER_COLORS[game.playerColor].color;
  roundRect(ctx, 1048, 244, 20, 17, 4); ctx.fill();
  ctx.fillStyle = '#2ee6c8';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText('YOU · 5TH', 1078, 258);
  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('RAINBOW BOXES DROP:', 872, 292);
  ITEMS.forEach((item, i) => {
    const x = 900 + i * 84;
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    roundRect(ctx, x - 34, 304, 68, 68, 13); ctx.fill();
    ctx.strokeStyle = 'rgba(143,216,239,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
    drawItemIcon(ctx, item, x, 332, 42);
    ctx.fillStyle = '#cfe8f4';
    ctx.font = 'bold 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ITEM_LABEL[item].split(' ')[0], x, 364);
    ctx.textAlign = 'left';
  });
  // Your kart, big, in the colour you picked.
  ctx.save();
  ctx.translate(1030, 540);
  const halo = ctx.createRadialGradient(0, 0, 10, 0, 0, 150);
  halo.addColorStop(0, PLAYER_COLORS[game.playerColor].color + '44');
  halo.addColorStop(1, PLAYER_COLORS[game.playerColor].color + '00');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(0, 0, 150, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(-0.42 + Math.sin(game.time * 1.6) * 0.05);
  ctx.scale(2.35, 2.35);
  drawKartAt({ name: 'YOU', ...PLAYER_COLORS[game.playerColor], isPlayer: false, slot: 4,
    x: 0, y: 0, angle: 0, speed: 0, boost: 1, shield: 0, slow: 0, spin: 0,
    drifting: false, driftDir: 0, steerVis: 0.5, wheelSpin: game.time * 9, portrait: true });
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(4,14,26,0.85)'; ctx.lineWidth = 5;
  ctx.strokeText('YOUR KART — TAP A COLOUR TO RESPRAY', 1030, 668);
  ctx.fillText('YOUR KART — TAP A COLOUR TO RESPRAY', 1030, 668);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('RIVAL DIFFICULTY', 72, 442);
  DIFFICULTIES.forEach((diff, i) => {
    addButton(72 + i * 168, 456, 154, 62, () => { game.difficulty = i; audio.unlock(); }, (hover) => {
      const selected = game.difficulty === i;
      ctx.fillStyle = selected ? '#2ee6c8' : hover ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)';
      roundRect(ctx, 72 + i * 168, 456, 154, 62, 14); ctx.fill();
      ctx.strokeStyle = selected ? '#ffffff' : 'rgba(143,216,239,0.5)';
      ctx.lineWidth = selected ? 3 : 1.6; ctx.stroke();
      ctx.fillStyle = selected ? '#06302a' : '#ffffff';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.fillText(diff.name, 90 + i * 168, 486);
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillStyle = selected ? '#0a4a40' : '#9fc6d8';
      ctx.fillText(diff.blurb, 90 + i * 168, 506);
    });
  });

  ctx.fillStyle = '#8fd8ef';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('YOUR KART COLOUR', 72, 562);
  PLAYER_COLORS.forEach((c, i) => {
    const x = 72 + i * 62;
    addButton(x, 578, 50, 50, () => { game.playerColor = i; resetRace(); }, (hover) => {
      ctx.fillStyle = c.color;
      roundRect(ctx, x, 578, 50, 50, 13); ctx.fill();
      ctx.strokeStyle = game.playerColor === i ? '#ffffff' : hover ? '#aef3e2' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = game.playerColor === i ? 4 : 2; ctx.stroke();
      if (game.playerColor === i) {
        ctx.fillStyle = '#06302a';
        ctx.font = '900 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('✓', x + 25, 612);
        ctx.textAlign = 'left';
      }
    });
  });

  addButton(72, 656, 300, 74, () => { audio.unlock(); startCountdown(); }, (hover) => {
    const g = ctx.createLinearGradient(72, 656, 372, 730);
    g.addColorStop(0, hover ? '#5ff5d8' : '#2ee6c8');
    g.addColorStop(1, hover ? '#ffb84d' : '#ff9a3d');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(46,230,200,0.85)';
    ctx.shadowBlur = 18 + Math.sin(game.time * 4) * 8;
    roundRect(ctx, 72, 656, 300, 74, 18); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#06302a';
    ctx.font = '900 31px system-ui, sans-serif';
    ctx.fillText('🏁 START RACE', 104, 704);
  });
  ctx.fillStyle = '#cfe8f4';
  ctx.font = 'bold 15.5px system-ui, sans-serif';
  ctx.fillText('WASD / arrows drive · SHIFT drift · SPACE item', 404, 686);
  ctx.fillText('Hold the mouse to steer · P pause · M mute', 404, 712);
  ctx.restore();
}

function drawResults() {
  const p = player();
  const sorted = updatePlaces();
  ctx.save();
  ctx.fillStyle = 'rgba(4,14,26,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 330, 92, 660, 600, 0.9);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#2ee6c8';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.fillText('★ AURORA FJORD GRAND PRIX — RESULTS ★', W / 2, 138);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText(game.playerPlace === 1 ? 'YOU WIN! 🏆' : `YOU FINISHED ${ordinal(game.playerPlace).toUpperCase()}`, W / 2, 202);
  ctx.fillStyle = '#9fc6d8';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText(`time ${fmtTime(p.finishTime)} · best lap ${fmtTime(p.bestLap)} · ★ ${p.coins} coins`, W / 2, 234);

  // Podium: top three karts on blocks.
  const podium = [sorted[1], sorted[0], sorted[2]];
  const heights = [62, 92, 44];
  podium.forEach((kart, i) => {
    if (!kart) return;
    const x = W / 2 - 190 + i * 190, base = 430;
    ctx.fillStyle = ['#9fb2c6', '#ffd93d', '#d98a4d'][i];
    roundRect(ctx, x - 72, base - heights[i], 144, heights[i], 8); ctx.fill();
    ctx.fillStyle = '#18202e';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText(String([2, 1, 3][i]), x, base - heights[i] / 2 + 12);
    ctx.save();
    ctx.translate(x, base - heights[i] - 34);
    ctx.scale(1.15, 1.15);
    const ghost = { ...kart, x: 0, y: 0, angle: -Math.PI / 2, boost: 0, shield: 0, slow: 0, spin: 0, drifting: false, portrait: true, isPlayer: false };
    drawKartAt(ghost);
    ctx.restore();
    ctx.fillStyle = kart.isPlayer ? '#2ee6c8' : '#ffffff';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText(kart.name, x, base + 28);
  });

  sorted.forEach((kart, i) => {
    const y = 492 + i * 0; // full table below podium would overflow; two columns instead
    void y;
  });
  sorted.forEach((kart, i) => {
    const col = i < 4 ? 0 : 1;
    const row = i % 4;
    const x = W / 2 - 290 + col * 310, y = 500 + row * 34;
    ctx.textAlign = 'left';
    ctx.fillStyle = kart.isPlayer ? 'rgba(46,230,200,0.2)' : 'rgba(255,255,255,0.05)';
    roundRect(ctx, x, y - 22, 280, 29, 8); ctx.fill();
    ctx.fillStyle = '#8fd8ef';
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.`, x + 12, y);
    ctx.fillStyle = kart.color;
    roundRect(ctx, x + 42, y - 13, 16, 14, 3); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#2ee6c8' : '#eaf4fb';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(kart.name, x + 66, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fc6d8';
    ctx.fillText(kart.finished ? fmtTime(kart.finishTime) : `lap ${kart.lap}`, x + 266, y);
    ctx.textAlign = 'left';
  });

  addButton(W / 2 - 250, 648 - 34, 230, 58, () => { audio.unlock(); startCountdown(); }, (hover) => {
    ctx.fillStyle = hover ? '#5ff5d8' : '#2ee6c8';
    roundRect(ctx, W / 2 - 250, 614, 230, 58, 15); ctx.fill();
    ctx.fillStyle = '#06302a';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↻ RACE AGAIN', W / 2 - 135, 651);
  });
  addButton(W / 2 + 20, 614, 230, 58, () => { game.state = 'menu'; resetRace(); }, (hover) => {
    ctx.fillStyle = hover ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.12)';
    roundRect(ctx, W / 2 + 20, 614, 230, 58, 15); ctx.fill();
    ctx.strokeStyle = 'rgba(143,216,239,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MAIN MENU', W / 2 + 135, 651);
  });
  ctx.restore();
}

// drawKart in a local frame (podium portraits).
function drawKartAt(kart) {
  const keep = game.state;
  game.state = 'menu'; // suppress name tags
  drawKart(kart);
  game.state = keep;
}

function render() {
  buttons = [];
  renderWorld();
  if (game.state === 'menu') {
    drawMenu();
  } else {
    drawHUD();
    if (game.state === 'countdown') drawCountdown();
    drawBanner();
    if (game.state === 'results' && game.time > (game.banner ? game.banner.born + 1.1 : 0)) drawResults();
    if (game.paused) {
      ctx.save();
      ctx.fillStyle = 'rgba(4,14,26,0.62)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 64px system-ui, sans-serif';
      ctx.fillText('PAUSED', W / 2, H / 2 - 10);
      ctx.fillStyle = '#9fc6d8';
      ctx.font = 'bold 19px system-ui, sans-serif';
      ctx.fillText('P or Esc to resume · R to restart the race', W / 2, H / 2 + 34);
      ctx.restore();
    }
  }
}

// ---- input ----------------------------------------------------------------
function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
  canvas.style.left = `${Math.floor((window.innerWidth - W * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((window.innerHeight - H * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function pointerPos(event) {
  const rect = canvas.getBoundingClientRect();
  mouse.x = (event.clientX - rect.left) / rect.width * W;
  mouse.y = (event.clientY - rect.top) / rect.height * H;
}
canvas.addEventListener('pointermove', pointerPos);
canvas.addEventListener('pointerdown', (event) => {
  pointerPos(event);
  audio.unlock();
  mouse.down = true;
  for (const btn of buttons) {
    if (mouse.x >= btn.x && mouse.x <= btn.x + btn.w && mouse.y >= btn.y && mouse.y <= btn.y + btn.h) {
      btn.action();
      mouse.down = false;
      return;
    }
  }
  // Clicking during a race fires the item; holding steers.
  if (game.state === 'race' && event.button === 2) useItem(player());
});
window.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  audio.unlock();
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === 'Space' || event.code === 'KeyE') {
    if (game.state === 'race') useItem(player());
    else if (game.state === 'menu') startCountdown();
  }
  if (event.code === 'Enter') {
    if (game.state === 'menu' || game.state === 'results') startCountdown();
  }
  if (event.code === 'KeyP' || event.code === 'Escape') {
    if (game.state === 'race' || game.state === 'countdown') game.paused = !game.paused;
  }
  if (event.code === 'KeyR' && game.state !== 'menu') startCountdown();
  if (event.code === 'KeyM') {
    audio.muted = !audio.muted;
    banner(audio.muted ? 'SOUND OFF' : 'SOUND ON', '', 0.9);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => { keys.clear(); mouse.down = false; });

// ---- screenshot staging (?shot=grid|race|drift|finish) --------------------
// Each scene poses the real simulation state, so screenshots are true renders.
function stageShot(name) {
  game.shot = name;
  resetRace();
  const p = player();
  const rivals = game.karts.filter((k) => !k.isPlayer);
  if (name === 'grid') {
    game.state = 'countdown';
    game.countStage = 2;
    game.countdown = 1.6;
    game.camera.zoom = 0.88;
    const focus = track.pointAt(-120, 0);
    game.camera.x = focus.x + 175; game.camera.y = focus.y - 52;
    for (const kart of game.karts) spray(kart, 'rgba(220,235,245,0.9)', 3, 0.4);
  } else if (name === 'race') {
    game.state = 'race';
    game.raceTime = 31.6;
    const base = track.length * 1.295; // lap 2, aurora boost pad just ahead
    const spots = [
      [190, -38, 430], [128, 34, 418], [64, -6, 405], [-58, 42, 392],
      [-128, -40, 380], [-205, 8, 366], [-292, -30, 350],
    ];
    rivals.forEach((kart, i) => {
      kart.speed = spots[i][2];
      placeKart(kart, base + spots[i][0], spots[i][1]);
      kart.lap = 2;
    });
    p.speed = 468;
    placeKart(p, base, 18);
    p.lap = 2; p.coins = 9; p.item = 'turbo'; p.roulette = 0;
    p.boost = 1.6; p.lastLap = 15.4; p.bestLap = 15.4; p.lapStart = 16.2;
    rivals[2].shield = 5;
    updatePlaces();
    floater(p.x, p.y - 52, 'AURORA BOOST!', '#2ee6c8');
    banner('LAP 2', 'last lap 0:15.4 · 4th place', 9);
    game.banner.born = game.time - 0.6;
    snapCamera();
    game.camera.zoom = 0.93;
  } else if (name === 'drift') {
    game.state = 'race';
    game.raceTime = 63.8;
    const base = track.length * 4.58; // final lap hairpin
    const spots = [
      [150, 30, 360], [70, -44, 348], [-95, 40, 370],
      [-180, -24, 355], [-270, 34, 340], [-360, -8, 330], [-455, 22, 318],
    ];
    rivals.forEach((kart, i) => {
      kart.speed = spots[i][2];
      placeKart(kart, base + spots[i][0], spots[i][1]);
      kart.lap = 5;
    });
    p.speed = 402;
    placeKart(p, base, -16);
    p.angle += 0.42; // stepped out mid-drift
    p.lap = 5; p.coins = 14; p.item = 'frost'; p.roulette = 0;
    p.drifting = true; p.driftDir = 1; p.driftCharge = 1.05;
    p.lastLap = 15.1; p.bestLap = 14.9; p.lapStart = 48.7;
    rivals[0].slow = 2;
    // A dropped banana and a trail of skid marks through the bend.
    const bananaSpot = track.pointAt(base + 118, -30);
    game.bananas.push({ x: bananaSpot.x, y: bananaSpot.y, owner: rivals[1], age: 3 });
    for (let i = 0; i < 26; i++) {
      const s = track.pointAt(base - i * 17, -16 - Math.sin(i / 4) * 14);
      game.skids.push({ x: s.x, y: s.y, angle: s.angle + 0.3, life: 3 });
    }
    spray(p, '#ffb84d', 26, 0.6);
    floater(p.x, p.y - 52, 'SUPER MINI-TURBO!', '#ffb84d');
    updatePlaces();
    banner('FINAL LAP!', 'drift boost charged — release Shift!', 9);
    game.banner.born = game.time - 0.6;
    snapCamera();
    game.camera.zoom = 0.93;
  } else if (name === 'finish') {
    game.state = 'race';
    game.raceTime = 74.6;
    const base = LAPS * track.length;
    rivals.forEach((kart, i) => {
      kart.speed = 390 - i * 14;
      placeKart(kart, base - 130 - i * 105, [-40, 36, -12, 48, -52, 14, -28][i]);
      kart.lap = 5;
    });
    p.speed = 505;
    placeKart(p, base + 26, 6);
    p.lap = 5; p.coins = 17; p.bestLap = 14.8; p.lastLap = 15.0;
    p.boost = 1.2;
    updatePlaces();
    finishRace();
    game.banner.born = game.time - 2.4; // let the results panel show
    game.banner.until = game.time - 0.1;
    snapCamera();
    game.camera.zoom = 0.9;
  } else {
    game.state = 'menu';
  }
  render();
}

// Small handle for automated play-testing in a headless browser.
window.auroraKart = { game, track, startCountdown };

// ---- boot -------------------------------------------------------------------
resetRace();
const shotName = new URLSearchParams(window.location.search).get('shot');
if (shotName) {
  stageShot(shotName);
} else {
  game.state = 'menu';
  const start = track.pointAt(track.length * 0.97, 0);
  game.camera.x = start.x; game.camera.y = start.y;
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!game.paused) update(dt);
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

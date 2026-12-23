// Aurora Fjord circuit: a closed Catmull-Rom loop through a lantern-lit pine
// fjord at night. Geometry helpers (samples, racing line, curvature) plus a
// one-time pre-render of the whole island so each frame only blits a window.
export const WORLD = { w: 2400, h: 1600 };
export const ROAD_HALF = 88;

// Control points, counter-clockwise from the start straight (bottom edge).
const CONTROL = [
  [430, 1270], [1010, 1365], [1580, 1255], [1985, 1005], [2045, 605],
  [1670, 355], [1255, 525], [905, 295], [520, 185], [265, 475],
  [525, 815], [305, 1085],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Deterministic RNG so the island (and screenshot scenes) are identical each load.
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Track {
  constructor() {
    const per = 48;
    this.samples = [];
    const n = CONTROL.length;
    for (let i = 0; i < n; i++) {
      const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
      const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
      for (let j = 0; j < per; j++) {
        const [x, y] = catmull(p0, p1, p2, p3, j / per);
        this.samples.push({ x, y, angle: 0, curve: 0, dist: 0 });
      }
    }
    const m = this.samples.length;
    let total = 0;
    for (let i = 0; i < m; i++) {
      const a = this.samples[i], b = this.samples[(i + 1) % m];
      a.dist = total;
      total += Math.hypot(b.x - a.x, b.y - a.y);
      a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    }
    this.length = total;
    for (let i = 0; i < m; i++) {
      const prev = this.samples[(i - 6 + m) % m], next = this.samples[(i + 6) % m];
      let d = next.angle - prev.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.samples[i].curve = d;
    }
    this.scene = this.prerender();
  }

  // Point at arc-distance `d` (wraps), shifted sideways by `lateral`.
  pointAt(d, lateral = 0) {
    const m = this.samples.length;
    const wrapped = ((d % this.length) + this.length) % this.length;
    // Samples are near-uniform; estimate then walk to the exact segment.
    let i = Math.floor((wrapped / this.length) * m) % m;
    for (let guard = 0; guard < m; guard++) {
      const a = this.samples[i], b = this.samples[(i + 1) % m];
      const segEnd = i === m - 1 ? this.length : b.dist;
      if (wrapped >= a.dist && wrapped <= segEnd) {
        const segLen = Math.max(0.001, segEnd - a.dist);
        const t = (wrapped - a.dist) / segLen;
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        const angle = a.angle;
        return {
          x: x + Math.cos(angle + Math.PI / 2) * lateral,
          y: y + Math.sin(angle + Math.PI / 2) * lateral,
          angle, index: i, curve: a.curve,
        };
      }
      i = (wrapped < a.dist ? i - 1 + m : i + 1) % m;
    }
    const s = this.samples[0];
    return { x: s.x, y: s.y, angle: s.angle, index: 0, curve: 0 };
  }

  // Nearest sample near a hint index (karts move continuously, so search a window).
  nearest(x, y, hint = 0) {
    const m = this.samples.length;
    let best = hint, bestD = Infinity;
    for (let k = -30; k <= 30; k++) {
      const i = ((hint + k) % m + m) % m;
      const s = this.samples[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    const s = this.samples[best];
    const side = Math.sign((x - s.x) * Math.cos(s.angle + Math.PI / 2) + (y - s.y) * Math.sin(s.angle + Math.PI / 2)) || 1;
    return { index: best, dist: s.dist, lateral: Math.sqrt(bestD) * side, curve: s.curve, angle: s.angle };
  }

  distanceToRoad(x, y) {
    let best = Infinity;
    for (let i = 0; i < this.samples.length; i += 4) {
      const s = this.samples[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  prerender() {
    const c = document.createElement('canvas');
    c.width = WORLD.w; c.height = WORLD.h;
    const g = c.getContext('2d');
    const rnd = mulberry(20261223);

    // Fjord water: deep gradient, aurora reflections, wave shimmer, ice.
    const water = g.createLinearGradient(0, 0, WORLD.w, WORLD.h);
    water.addColorStop(0, '#0b3550'); water.addColorStop(0.45, '#0e4a66');
    water.addColorStop(0.75, '#0a3a56'); water.addColorStop(1, '#07263c');
    g.fillStyle = water; g.fillRect(0, 0, WORLD.w, WORLD.h);
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    const refl = ['46,230,180', '80,200,255', '170,120,255', '46,230,200'];
    for (let i = 0; i < 150; i++) {
      const x = rnd() * WORLD.w, y = rnd() * WORLD.h, len = 34 + rnd() * 120;
      g.strokeStyle = `rgba(${refl[i % 4]},${0.03 + rnd() * 0.07})`;
      g.lineWidth = 3 + rnd() * 9;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + len * 0.5, y + (rnd() - 0.5) * 26, x + len, y + (rnd() - 0.5) * 14);
      g.stroke();
    }
    for (let i = 0; i < 420; i++) { // moonlit wave flecks
      const x = rnd() * WORLD.w, y = rnd() * WORLD.h;
      g.strokeStyle = `rgba(210,240,255,${0.05 + rnd() * 0.16})`;
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8 + rnd() * 26, y); g.stroke();
    }
    g.restore();
    for (let i = 0; i < 260; i++) {
      const x = rnd() * WORLD.w, y = rnd() * WORLD.h, r = 4 + rnd() * 26;
      g.fillStyle = `rgba(190,230,245,${0.05 + rnd() * 0.13})`;
      g.beginPath(); g.ellipse(x, y, r, r * 0.45, rnd() * 3, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(235,250,255,0.20)'; g.lineWidth = 1.4; g.stroke();
    }

    // Island landmass: a fat stroke following the circuit, then a soft fill.
    const path = () => {
      g.beginPath();
      this.samples.forEach((s, i) => (i === 0 ? g.moveTo(s.x, s.y) : g.lineTo(s.x, s.y)));
      g.closePath();
    };
    g.lineJoin = 'round'; g.lineCap = 'round';
    path(); g.strokeStyle = 'rgba(214,240,248,0.55)'; g.lineWidth = 592; g.stroke(); // foam shore
    path(); g.strokeStyle = 'rgba(150,205,220,0.35)'; g.lineWidth = 574; g.stroke();
    path(); g.strokeStyle = '#123f33'; g.lineWidth = 560; g.stroke();
    path(); g.strokeStyle = '#17503f'; g.lineWidth = 470; g.stroke();
    path(); g.fillStyle = '#1a5a44'; g.fill();
    // Snow drifts and meadow mottling on the land.
    for (let i = 0; i < 900; i++) {
      const x = rnd() * WORLD.w, y = rnd() * WORLD.h;
      if (this.distanceToRoad(x, y) > 300) continue;
      const r = 8 + rnd() * 42;
      g.fillStyle = rnd() < 0.55 ? `rgba(225,242,250,${0.10 + rnd() * 0.22})` : `rgba(16,70,50,${0.12 + rnd() * 0.2})`;
      g.beginPath(); g.ellipse(x, y, r, r * 0.55, rnd() * 3, 0, Math.PI * 2); g.fill();
    }
    // Frozen pond inside the infield: aurora sheen over blue ice.
    const pond = g.createRadialGradient(1080, 810, 40, 1180, 880, 330);
    pond.addColorStop(0, '#c4e9f4'); pond.addColorStop(0.55, '#8fcbe4'); pond.addColorStop(1, '#5f9fc4');
    g.fillStyle = pond;
    g.beginPath(); g.ellipse(1180, 880, 300, 165, -0.25, 0, Math.PI * 2); g.fill();
    g.save();
    g.beginPath(); g.ellipse(1180, 880, 300, 165, -0.25, 0, Math.PI * 2); g.clip();
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const y = 740 + rnd() * 280, x = 900 + rnd() * 220, len = 90 + rnd() * 240;
      g.strokeStyle = `rgba(${['46,230,180', '120,220,255', '190,150,255'][i % 3]},${0.05 + rnd() * 0.09})`;
      g.lineWidth = 3 + rnd() * 7;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y - 18 - rnd() * 30); g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(240,252,255,0.75)'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(1180, 880, 298, 163, -0.25, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.ellipse(1090, 830, 150, 62, -0.25, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(70,130,165,0.55)'; g.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      const x = 960 + rnd() * 440, y = 780 + rnd() * 200;
      g.moveTo(x, y); g.lineTo(x + 40 + rnd() * 90, y + (rnd() - 0.5) * 40); g.stroke();
    }

    // Road: gravel shoulder, red/white curbs, asphalt, glowing centre dashes.
    path(); g.strokeStyle = '#8d99a8'; g.lineWidth = ROAD_HALF * 2 + 34; g.stroke();
    path(); g.strokeStyle = '#e8eef4'; g.lineWidth = ROAD_HALF * 2 + 18; g.stroke();
    g.save();
    g.setLineDash([46, 46]);
    path(); g.strokeStyle = '#d8404f'; g.lineWidth = ROAD_HALF * 2 + 18; g.stroke();
    g.restore();
    const asphalt = g.createLinearGradient(0, 0, WORLD.w, WORLD.h);
    asphalt.addColorStop(0, '#39435c'); asphalt.addColorStop(0.5, '#2e3750'); asphalt.addColorStop(1, '#38425e');
    path(); g.strokeStyle = asphalt; g.lineWidth = ROAD_HALF * 2; g.stroke();
    // Tyre-polished racing line.
    path(); g.strokeStyle = 'rgba(18,22,36,0.35)'; g.lineWidth = 92; g.stroke();
    path(); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5;
    g.save(); g.setLineDash([2, 0]); path(); g.strokeStyle = 'rgba(0,0,0,0)'; g.stroke(); g.restore();
    g.save();
    g.setLineDash([34, 30]);
    path(); g.strokeStyle = 'rgba(255,214,120,0.75)'; g.lineWidth = 6; g.stroke();
    g.restore();
    // Direction chevrons on the corners.
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let d = 500; d < this.length; d += 620) {
      const p = this.pointAt(d, 0);
      g.save(); g.translate(p.x, p.y); g.rotate(p.angle);
      g.beginPath(); g.moveTo(26, 0); g.lineTo(-14, -30); g.lineTo(-4, 0); g.lineTo(-14, 30); g.closePath(); g.fill();
      g.restore();
    }
    // Start/finish checker band.
    const start = this.pointAt(0, 0);
    g.save(); g.translate(start.x, start.y); g.rotate(start.angle);
    const sq = (ROAD_HALF * 2) / 8;
    for (let row = 0; row < 3; row++) for (let col = 0; col < 8; col++) {
      g.fillStyle = (row + col) % 2 ? '#10141f' : '#f4f7fb';
      g.fillRect(-sq * 1.5 + row * sq, -ROAD_HALF + col * sq, sq, sq);
    }
    g.restore();
    // Grid slots painted behind the line.
    g.strokeStyle = 'rgba(255,255,255,0.65)'; g.lineWidth = 4;
    for (let slot = 0; slot < 8; slot++) {
      const p = this.pointAt(-70 - Math.floor(slot / 2) * 78, slot % 2 ? 44 : -44);
      g.save(); g.translate(p.x, p.y); g.rotate(p.angle);
      g.strokeRect(-30, -24, 60, 48);
      g.restore();
    }

    this.decorate(g, rnd);
    return c;
  }

  decorate(g, rnd) {
    const clear = (x, y, extra = 0) => this.distanceToRoad(x, y) > ROAD_HALF + 42 + extra;
    // Pine forest with snowy tips and long night shadows.
    for (let i = 0; i < 1500; i++) {
      const x = 40 + rnd() * (WORLD.w - 80), y = 40 + rnd() * (WORLD.h - 80);
      if (!clear(x, y, 6) || this.distanceToRoad(x, y) > 330) continue;
      if (Math.hypot(x - 1180, y - 880) < 330) continue;
      const s = 0.75 + rnd() * 0.9;
      g.fillStyle = 'rgba(4,20,18,0.35)';
      g.beginPath(); g.ellipse(x + 12 * s, y + 14 * s, 20 * s, 9 * s, 0.6, 0, Math.PI * 2); g.fill();
      for (let tier = 0; tier < 3; tier++) {
        const w = (30 - tier * 7) * s, top = y - (16 + tier * 17) * s;
        g.fillStyle = ['#0e4a36', '#126048', '#17755a'][tier];
        g.beginPath();
        g.moveTo(x, top - 22 * s); g.lineTo(x - w, top + 14 * s); g.lineTo(x + w, top + 14 * s);
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(235,248,255,0.85)';
        g.beginPath();
        g.moveTo(x, top - 22 * s); g.lineTo(x - w * 0.34, top - 8 * s); g.lineTo(x + w * 0.34, top - 8 * s);
        g.closePath(); g.fill();
      }
      g.fillStyle = '#5a3d26'; g.fillRect(x - 3 * s, y + 8 * s, 6 * s, 10 * s);
    }
    // Rocks and snowmen spectators.
    for (let i = 0; i < 130; i++) {
      const x = rnd() * WORLD.w, y = rnd() * WORLD.h;
      if (!clear(x, y) || this.distanceToRoad(x, y) > 300) continue;
      const r = 6 + rnd() * 16;
      g.fillStyle = '#7e8b99';
      g.beginPath(); g.ellipse(x, y, r, r * 0.7, rnd() * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(240,250,255,0.8)';
      g.beginPath(); g.ellipse(x - r * 0.2, y - r * 0.35, r * 0.55, r * 0.3, 0, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 26; i++) {
      const p = this.pointAt(rnd() * this.length, (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 52 + rnd() * 60));
      g.fillStyle = '#f2f8fc';
      g.beginPath(); g.arc(p.x, p.y, 13, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(p.x, p.y - 16, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e2703a';
      g.beginPath(); g.moveTo(p.x, p.y - 16); g.lineTo(p.x + 13, p.y - 13); g.lineTo(p.x, p.y - 11); g.closePath(); g.fill();
      g.fillStyle = '#18202e';
      g.beginPath(); g.arc(p.x - 3, p.y - 19, 1.8, 0, Math.PI * 2); g.arc(p.x + 3, p.y - 19, 1.8, 0, Math.PI * 2); g.fill();
    }
    // Lanterns lining the circuit: warm pools of light on the snow.
    for (let d = 60; d < this.length; d += 175) {
      for (const side of [-1, 1]) {
        const p = this.pointAt(d + (side > 0 ? 86 : 0), side * (ROAD_HALF + 26));
        const glow = g.createRadialGradient(p.x, p.y, 2, p.x, p.y, 62);
        glow.addColorStop(0, 'rgba(255,190,90,0.5)');
        glow.addColorStop(1, 'rgba(255,190,90,0)');
        g.fillStyle = glow;
        g.beginPath(); g.arc(p.x, p.y, 62, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#3a2c1c'; g.fillRect(p.x - 2, p.y - 4, 4, 16);
        g.fillStyle = '#ffd98a';
        g.beginPath(); g.arc(p.x, p.y - 8, 7, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#8a5a24'; g.lineWidth = 2;
        g.beginPath(); g.arc(p.x, p.y - 8, 7, 0, Math.PI * 2); g.stroke();
      }
    }
    // Cabins with lit windows near the start straight.
    const cabin = (x, y, rot) => {
      // Top-down: snow-loaded pitched roof, warm gable windows, chimney smoke.
      g.save(); g.translate(x, y); g.rotate(rot);
      g.fillStyle = 'rgba(4,18,16,0.45)';
      g.beginPath(); g.ellipse(10, 16, 78, 52, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6e4630'; g.fillRect(-62, -44, 124, 88);
      g.fillStyle = '#7d4a2e';
      g.beginPath(); g.moveTo(-62, -44); g.lineTo(62, -44); g.lineTo(62, 0); g.lineTo(-62, 0); g.closePath(); g.fill();
      g.fillStyle = '#5d3822';
      g.beginPath(); g.moveTo(-62, 0); g.lineTo(62, 0); g.lineTo(62, 44); g.lineTo(-62, 44); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(40,22,12,0.55)'; g.lineWidth = 2;
      for (let i = -3; i <= 3; i++) {
        g.beginPath(); g.moveTo(i * 17, -44); g.lineTo(i * 17, 0); g.stroke();
        g.beginPath(); g.moveTo(i * 17, 0); g.lineTo(i * 17, 44); g.stroke();
      }
      g.fillStyle = '#eef7fc';
      g.beginPath(); g.ellipse(-26, -26, 34, 15, -0.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(30, 24, 38, 16, 0.15, 0, Math.PI * 2); g.fill();
      g.fillRect(-62, -5, 124, 10);
      g.fillStyle = '#8a8f96'; g.fillRect(34, -34, 16, 16);
      g.fillStyle = 'rgba(240,248,252,0.75)';
      g.beginPath(); g.arc(52, -44, 9, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(66, -56, 13, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffd98a';
      g.fillRect(-70, -14, 8, 28); g.fillRect(62, -14, 8, 28);
      const glow = g.createRadialGradient(0, 0, 10, 0, 0, 120);
      glow.addColorStop(0, 'rgba(255,190,90,0.20)');
      glow.addColorStop(1, 'rgba(255,190,90,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(0, 0, 120, 0, Math.PI * 2); g.fill();
      g.restore();
    };
    cabin(760, 1135, 0.06); cabin(1120, 1148, -0.04); cabin(1890, 800, 1.35); cabin(430, 640, 1.2);
    // Grandstand opposite the start line, full of bundled-up fans.
    const gs = this.pointAt(140, -(ROAD_HALF + 120));
    g.save(); g.translate(gs.x, gs.y); g.rotate(gs.angle);
    g.fillStyle = 'rgba(4,18,16,0.45)'; g.fillRect(-215, -58, 450, 130);
    g.fillStyle = '#274b73'; g.fillRect(-225, -68, 450, 122);
    const fanColors = ['#e84a5f', '#ffb84d', '#4dd0c4', '#f4f7fb', '#9b7ede', '#ffd93d', '#5fb8ff'];
    for (let row = 0; row < 5; row++) {
      g.fillStyle = row % 2 ? '#2f5a8a' : '#38679c';
      g.fillRect(-218, -60 + row * 23, 436, 21);
      for (let seat = 0; seat < 34; seat++) {
        if (rnd() < 0.14) continue;
        g.fillStyle = fanColors[Math.floor(rnd() * fanColors.length)];
        g.beginPath(); g.arc(-206 + seat * 12.4, -50 + row * 23, 5.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#f2c79b';
        g.beginPath(); g.arc(-206 + seat * 12.4, -55 + row * 23, 3.1, 0, Math.PI * 2); g.fill();
      }
    }
    g.fillStyle = '#173a5e'; g.fillRect(-235, -88, 470, 20);
    g.fillStyle = '#ffffff'; g.font = 'bold 15px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText('★ AURORA FJORD GRAND PRIX ★', 0, -73);
    g.restore();
    // Start gantry banner.
    const gt = this.pointAt(0, 0);
    g.save(); g.translate(gt.x, gt.y); g.rotate(gt.angle);
    g.fillStyle = '#22314d';
    g.fillRect(-10, -ROAD_HALF - 34, 20, 26); g.fillRect(-10, ROAD_HALF + 8, 20, 26);
    g.restore();
  }
}

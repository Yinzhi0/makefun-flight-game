// Renderer: a software-projected coast on Canvas 2D. Terrain is a real
// heightfield mesh (sea, shore, fields, river, town, snow ridge) projected
// from a chase or cockpit camera, painter-sorted, with fog; the aircraft,
// rings, runway and lit instrument panel are drawn over it.
import { COLOURS, FIELD, VIEW } from './config.js';
import { SURFACE_COLOURS, hash2, riverCentreX, surfaceAt, terrainHeight } from './world.js';
import { headingDegrees } from './flight.js';

const W = VIEW.width, H = VIEW.height;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rgbCache = new Map();
function rgb(hex) {
  if (!rgbCache.has(hex)) rgbCache.set(hex, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return rgbCache.get(hex);
}
function shade(hex, light, fog) {
  const [r, g, b] = rgb(hex), [fr, fg, fb] = rgb('#cfe0ea');
  const m = (c, f) => Math.round(clamp(c * light, 0, 255) * (1 - fog) + f * fog);
  return `rgb(${m(r, fr)},${m(g, fg)},${m(b, fb)})`;
}
// Camera basis from heading and a softened pitch; roll tilts the whole world.
export function makeCamera(plane, mode) {
  const back = mode === 'cockpit' ? 6 : 300;
  const up = mode === 'cockpit' ? 14 : 108;
  const pc = plane.pitch * 0.55 - (mode === 'cockpit' ? 0.02 : 0.10);
  const sh = Math.sin(plane.heading), ch = Math.cos(plane.heading);
  const f = [sh * Math.cos(pc), ch * Math.cos(pc), Math.sin(pc)];
  const r = [ch, -sh, 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return {
    pos: [plane.x - sh * back, plane.y - ch * back, plane.alt + up],
    f, r, u, roll: plane.roll * (mode === 'cockpit' ? 0.92 : 0.72),
  };
}
export function project(cam, x, y, z) {
  const dx = x - cam.pos[0], dy = y - cam.pos[1], dz = z - cam.pos[2];
  const depth = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
  if (depth < 24) return null;
  let sx = (dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2]) / depth * VIEW.focal;
  let sy = -(dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2]) / depth * VIEW.focal;
  const cos = Math.cos(-cam.roll), sin = Math.sin(-cam.roll);
  return { x: W / 2 + sx * cos - sy * sin, y: H / 2 + sx * sin + sy * cos, depth };
}
function poly(ctx, pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function drawSky(ctx, cam, state) {
  const dusk = state.dusk ?? 0;
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  grad.addColorStop(0, dusk > 0.5 ? '#35406e' : COLOURS.skyTop);
  grad.addColorStop(0.55, dusk > 0.5 ? '#b96a5e' : '#7db6d9');
  grad.addColorStop(1, dusk > 0.5 ? '#f2b879' : COLOURS.skyLow);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // Sun fixed over the western sea; it slides across the canopy as you turn.
  const sun = project(cam, cam.pos[0] - 26000, cam.pos[1] + 9000, cam.pos[2] + 5200 - dusk * 3600);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    glow.addColorStop(0, 'rgba(255,244,196,0.95)');
    glow.addColorStop(0.18, 'rgba(255,214,140,0.55)');
    glow.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sun.x, sun.y, 190, 0, 7); ctx.fill();
    ctx.fillStyle = COLOURS.sun; ctx.beginPath(); ctx.arc(sun.x, sun.y, 30, 0, 7); ctx.fill();
  }
}
function drawTerrain(ctx, cam, plane, now) {
  const step = 400, radius = 27;
  const gx = Math.round(plane.x / step), gy = Math.round(plane.y / step);
  const pts = new Map();
  const point = (i, j) => {
    const key = `${i},${j}`;
    if (!pts.has(key)) {
      const x = (gx + i) * step, y = (gy + j) * step;
      pts.set(key, { x, y, h: terrainHeight(x, y), p: null });
    }
    const v = pts.get(key);
    if (!v.p) v.p = project(cam, v.x, v.y, v.h);
    return v;
  };
  const quads = [];
  for (let i = -radius; i < radius; i++) {
    for (let j = -radius; j < radius; j++) {
      const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
      if (!a.p || !b.p || !c.p || !d.p) continue;
      const depth = (a.p.depth + c.p.depth) / 2;
      if (depth > 12500) continue;
      const cx = (a.x + c.x) / 2, cy = (a.y + c.y) / 2;
      if (Math.max(a.p.x, b.p.x, c.p.x, d.p.x) < -80 || Math.min(a.p.x, b.p.x, c.p.x, d.p.x) > W + 80) continue;
      quads.push({ a, b, c, d, depth, cx, cy });
    }
  }
  quads.sort((p, q) => q.depth - p.depth);
  for (const q of quads) {
    const surface = surfaceAt(q.cx, q.cy);
    let light = 0.82 + clamp((q.c.h - q.a.h) / 260, -0.22, 0.3) + hash2(q.cx / step, q.cy / step) * 0.09;
    if (surface === 'sea') light += Math.sin(now * 0.0016 + q.cx * 0.004 + q.cy * 0.002) * 0.07;
    const fog = clamp((q.depth - 5200) / 7200, 0, 0.82);
    poly(ctx, [q.a.p, q.b.p, q.c.p, q.d.p], shade(SURFACE_COLOURS[surface], light, fog));
    if (surface === 'woods' && q.depth < 4200) drawTrees(ctx, cam, q);
  }
}
function drawTrees(ctx, cam, q) {
  ctx.fillStyle = 'rgba(24,74,38,0.85)';
  for (let i = 0; i < 3; i++) {
    const x = q.a.x + hash2(q.cx + i, q.cy) * 400, y = q.a.y + hash2(q.cx, q.cy + i) * 400;
    const base = project(cam, x, y, terrainHeight(x, y));
    const top = project(cam, x, y, terrainHeight(x, y) + 46);
    if (!base || !top) continue;
    const wdt = clamp(9000 / base.depth, 2, 13);
    ctx.beginPath();
    ctx.moveTo(base.x - wdt, base.y); ctx.lineTo(top.x, top.y); ctx.lineTo(base.x + wdt, base.y);
    ctx.closePath(); ctx.fill();
  }
}
function drawRiverRoads(ctx, cam, plane) {
  // A pale coast road and the river's bright thread tie the terrain together.
  for (const [colour, width, path] of [
    ['rgba(90,200,230,0.5)', 5, (y) => riverCentreX(y)],
    ['rgba(240,230,205,0.75)', 3, () => FIELD.coastX + 760],
  ]) {
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.beginPath();
    let started = false;
    for (let y = plane.y - 7000; y < plane.y + 9000; y += 350) {
      const x = path(y), p = project(cam, x, y, terrainHeight(x, y) + 6);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
}
function drawRunway(ctx, cam, now) {
  const r = FIELD.runway, hw = r.width / 2, y0 = r.y - r.length / 2, y1 = r.y + r.length / 2;
  const corners = [[r.x - hw, y0], [r.x + hw, y0], [r.x + hw, y1], [r.x - hw, y1]]
    .map(([x, y]) => project(cam, x, y, 24));
  if (corners.some((p) => !p)) return;
  poly(ctx, corners, '#3c4650');
  const inner = [[r.x - hw + 14, y0 + 30], [r.x + hw - 14, y0 + 30], [r.x + hw - 14, y1 - 30], [r.x - hw + 14, y1 - 30]]
    .map(([x, y]) => project(cam, x, y, 26));
  if (inner.every(Boolean)) {
    ctx.strokeStyle = 'rgba(244,234,210,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); inner.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {                                 // centreline dashes
    const y = y0 + 130 + i * 145;
    const a = project(cam, r.x - 7, y, 27), b = project(cam, r.x + 7, y, 27);
    const c = project(cam, r.x + 7, y + 72, 27), d = project(cam, r.x - 7, y + 72, 27);
    if (a && b && c && d) poly(ctx, [a, b, c, d], '#f4ead2');
  }
  for (let i = 0; i <= 10; i++) {                                // edge lights, lit amber
    const y = y0 + i * (r.length / 10);
    for (const sx of [-hw - 16, hw + 16]) {
      const p = project(cam, r.x + sx, y, 34);
      if (!p) continue;
      ctx.fillStyle = Math.sin(now * 0.004 + i) > 0 ? '#ffd27a' : '#c98f3a';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2600 / p.depth, 1.4, 5), 0, 7); ctx.fill();
    }
  }
  const num = project(cam, r.x, y0 + 300, 28);
  if (num && num.depth < 5200) {
    ctx.fillStyle = 'rgba(244,234,210,0.95)';
    ctx.font = `700 ${clamp(9000 / num.depth, 12, 54)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText('36', num.x, num.y);
  }
}
function drawTown(ctx, cam, town, dusk) {
  const visible = town
    .map((b) => ({ b, p: project(cam, b.x, b.y, terrainHeight(b.x, b.y)) }))
    .filter((v) => v.p && v.p.depth < 9500)
    .sort((a, b2) => b2.p.depth - a.p.depth);
  for (const { b } of visible) {
    const base = terrainHeight(b.x, b.y);
    const hw = b.w / 2, hd = b.d / 2;
    const c = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    const foot = c.map(([dx, dy]) => project(cam, b.x + dx, b.y + dy, base));
    const roof = c.map(([dx, dy]) => project(cam, b.x + dx, b.y + dy, base + b.h));
    if (foot.some((p) => !p) || roof.some((p) => !p)) continue;
    const wall = b.lighthouse ? '#f2ede0' : ['#d8c6a8', '#c9b18c', '#e4d7bd', '#b7c3c9'][Math.floor(b.tone * 4) % 4];
    const fog = clamp((foot[0].depth - 4800) / 7000, 0, 0.75);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      poly(ctx, [foot[i], foot[j], roof[j], roof[i]], shade(wall, i % 2 ? 0.72 : 0.95, fog));
    }
    poly(ctx, roof, shade(b.lighthouse ? '#c94f3d' : '#8a5a44', 1.02, fog));
    if (b.lighthouse) {
      const lamp = project(cam, b.x, b.y, base + b.h + 26);
      if (lamp) { ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(lamp.x, lamp.y, 6, 0, 7); ctx.fill(); }
    } else if (dusk > 0.4 && foot[0].depth < 5200) {             // windows come on at dusk
      ctx.fillStyle = 'rgba(255,205,110,0.95)';
      for (let i = 0; i < 4; i++) {
        const p = project(cam, b.x + (hash2(b.x, i) - 0.5) * b.w * 0.7,
          b.y - hd - 2, base + b.h * (0.3 + hash2(b.y, i) * 0.55));
        if (p) ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
    }
  }
}
function drawRings(ctx, cam, rings, nextId, now) {
  const ordered = [...rings].sort((a, b) => b.id - a.id);
  for (const ring of ordered) {
    const isNext = ring.id === nextId;
    const radius = 95 + (isNext ? Math.sin(now * 0.005 + ring.pulse) * 6 : 0);
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      // Rings face the course: their plane is across the direction of travel.
      const p = project(cam, ring.x + Math.cos(a) * radius, ring.y, ring.alt + Math.sin(a) * radius);
      if (!p) { pts.length = 0; break; }
      pts.push(p);
    }
    if (!pts.length) continue;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = ring.taken ? 'rgba(160,220,200,0.16)' : isNext ? COLOURS.amber : 'rgba(127,231,196,0.85)';
    ctx.lineWidth = clamp(5200 / pts[0].depth, 2, isNext ? 11 : 7);
    ctx.shadowColor = isNext ? 'rgba(255,182,72,0.9)' : 'transparent';
    ctx.shadowBlur = isNext ? 18 : 0;
    ctx.stroke(); ctx.shadowBlur = 0;
    const centre = project(cam, ring.x, ring.y, ring.alt);
    if (centre && !ring.taken) {
      ctx.fillStyle = isNext ? '#fff0cf' : 'rgba(230,255,246,0.9)';
      ctx.font = `700 ${clamp(4200 / centre.depth, 11, 30)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.fillText(String(ring.id), centre.x, centre.y - radius * 520 / centre.depth);
    }
  }
}
function drawClouds(ctx, cam, clouds) {
  const visible = clouds
    .map((c) => ({ c, p: project(cam, c.x, c.y, c.alt) }))
    .filter((v) => v.p && v.p.depth < 16000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of visible) {
    const s = clamp(c.size * VIEW.focal / p.depth, 18, 340);
    ctx.fillStyle = 'rgba(255,252,246,0.82)';
    for (const [dx, dy, r] of [[-0.55, 0.08, 0.42], [0, -0.12, 0.58], [0.55, 0.06, 0.46], [0.15, 0.16, 0.5]]) {
      ctx.beginPath(); ctx.ellipse(p.x + dx * s, p.y + dy * s * 0.4, r * s, r * s * 0.42, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,205,220,0.35)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + s * 0.16, s * 0.72, s * 0.2, 0, 0, 7); ctx.fill();
  }
}
// The courier herself: cream fuselage, teal wings, orange cheatline, twin
// engines with lit exhausts and blinking nav lights, seen from chase view.
function drawAircraft(ctx, plane, now) {
  const cx = W / 2 - Math.sin(plane.roll) * 46;
  const cy = H * 0.60 + plane.pitch * 120;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(plane.roll * 0.78); ctx.scale(0.84, 0.84);
  const wing = (side) => {
    ctx.beginPath();
    ctx.moveTo(side * 26, -6); ctx.lineTo(side * 252, 58); ctx.lineTo(side * 268, 84);
    ctx.lineTo(side * 40, 58); ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, side * 260, 80);
    g.addColorStop(0, '#1f7a78'); g.addColorStop(1, '#35a79b');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(10,40,44,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#f08a3c'; ctx.fillRect(side > 0 ? 196 : -252, 52, 56, 9);
  };
  wing(-1); wing(1);
  for (const side of [-1, 1]) {                                  // engines + exhaust glow
    ctx.fillStyle = '#24404e';
    ctx.beginPath(); ctx.ellipse(side * 118, 58, 27, 34, side * 0.16, 0, 7); ctx.fill();
    const glow = ctx.createRadialGradient(side * 118, 88, 2, side * 118, 88, 30);
    glow.addColorStop(0, `rgba(255,190,90,${0.35 + plane.throttle * 0.55})`);
    glow.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(side * 118, 90, 30, 0, 7); ctx.fill();
  }
  const body = ctx.createLinearGradient(-44, 0, 44, 0);
  body.addColorStop(0, '#cfc4a8'); body.addColorStop(0.5, '#f7efdb'); body.addColorStop(1, '#c9b995');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -134); ctx.quadraticCurveTo(47, -78, 48, 12);
  ctx.quadraticCurveTo(46, 104, 20, 142); ctx.lineTo(-20, 142);
  ctx.quadraticCurveTo(-46, 104, -48, 12); ctx.quadraticCurveTo(-47, -78, 0, -134);
  ctx.fill(); ctx.strokeStyle = 'rgba(60,50,30,0.45)'; ctx.stroke();
  ctx.fillStyle = '#f08a3c'; ctx.fillRect(-48, 34, 96, 13);       // cheatline
  ctx.fillStyle = '#17394d';                                     // canopy glass
  ctx.beginPath(); ctx.ellipse(0, -80, 21, 36, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(170,225,245,0.75)';
  ctx.beginPath(); ctx.ellipse(-7, -92, 8, 20, -0.25, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(23,57,77,0.85)';                          // cabin windows
  for (const wy of [-30, -8, 14]) for (const wx of [-34, 34]) {
    ctx.beginPath(); ctx.ellipse(wx, wy, 6, 9, 0, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#1f7a78';                                     // tailplane + fin
  ctx.beginPath(); ctx.moveTo(-96, 138); ctx.lineTo(96, 138); ctx.lineTo(72, 112); ctx.lineTo(-72, 112); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-7, 142); ctx.lineTo(0, 62); ctx.lineTo(22, 142); ctx.closePath();
  ctx.fillStyle = '#f08a3c'; ctx.fill();
  ctx.fillStyle = '#fff7e6'; ctx.font = '700 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('EC', 7, 128);
  const blink = Math.sin(now * 0.009) > 0.2;
  ctx.fillStyle = blink ? '#ff5545' : '#7a2a22';
  ctx.beginPath(); ctx.arc(-264, 76, 6, 0, 7); ctx.fill();
  ctx.fillStyle = blink ? '#4dff88' : '#1d6b3a';
  ctx.beginPath(); ctx.arc(264, 76, 6, 0, 7); ctx.fill();
  if (plane.gear) {
    ctx.strokeStyle = '#222'; ctx.lineWidth = 7;
    for (const sx of [-58, 58]) { ctx.beginPath(); ctx.moveTo(sx, 96); ctx.lineTo(sx, 140); ctx.stroke(); }
    ctx.fillStyle = '#15181c';
    for (const sx of [-58, 58]) { ctx.beginPath(); ctx.ellipse(sx, 148, 13, 17, 0, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}
function drawCockpitFrame(ctx, plane) {
  ctx.fillStyle = '#f7efdb';                                     // nose over the panel
  ctx.beginPath(); ctx.moveTo(W / 2 - 120, H - 118); ctx.quadraticCurveTo(W / 2, H - 238, W / 2 + 120, H - 118);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f08a3c'; ctx.fillRect(W / 2 - 120, H - 142, 240, 10);
  ctx.strokeStyle = 'rgba(16,32,44,0.88)'; ctx.lineWidth = 26;   // canopy rails
  ctx.beginPath(); ctx.moveTo(38, H); ctx.quadraticCurveTo(120, 120, 430, 26); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 38, H); ctx.quadraticCurveTo(W - 120, 120, W - 430, 26); ctx.stroke();
  ctx.strokeStyle = 'rgba(127,231,196,0.55)'; ctx.lineWidth = 3;  // gunsight-style pitch ladder
  const cy = H / 2 + plane.pitch * 160;
  for (const [dy, half] of [[-56, 44], [-28, 62], [0, 88], [28, 62], [56, 44]]) {
    ctx.beginPath(); ctx.moveTo(W / 2 - half, cy + dy); ctx.lineTo(W / 2 - 18, cy + dy);
    ctx.moveTo(W / 2 + 18, cy + dy); ctx.lineTo(W / 2 + half, cy + dy); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(W / 2, cy, 9, 0, 7); ctx.stroke();
}
function gauge(ctx, x, y, r, label, value, min, max, unit) {
  ctx.fillStyle = '#0d1a24'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#5d7d8c'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i % 5 === 0 ? '#f4ead2' : '#7d99a8'; ctx.lineWidth = i % 5 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 12), y + Math.sin(a) * (r - 12));
    ctx.lineTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4)); ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp((value - min) / (max - min), 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = COLOURS.amber; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * (r - 16), y + Math.sin(a) * (r - 16)); ctx.stroke();
  ctx.fillStyle = '#f4ead2'; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
  ctx.textAlign = 'center'; ctx.fillStyle = '#9fc3d4'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(label, x, y + r - 24);
  ctx.fillStyle = COLOURS.mint; ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(`${Math.round(value)}${unit}`, x, y + r - 6);
}
function drawPanel(ctx, plane, state) {
  const top = H - 148;
  const grad = ctx.createLinearGradient(0, top, 0, H);
  grad.addColorStop(0, '#22384a'); grad.addColorStop(1, '#101e2a');
  ctx.fillStyle = grad; ctx.fillRect(0, top, W, 148);
  ctx.fillStyle = '#f08a3c'; ctx.fillRect(0, top, W, 4);
  gauge(ctx, 128, top + 74, 62, 'AIRSPEED KT', plane.speed * 1.94, 0, 420, '');
  // Artificial horizon, lit and rolling with the aircraft.
  ctx.save(); ctx.beginPath(); ctx.arc(318, top + 74, 62, 0, 7); ctx.clip();
  ctx.translate(318, top + 74); ctx.rotate(-plane.roll); ctx.translate(0, plane.pitch * 90);
  ctx.fillStyle = '#3d84b8'; ctx.fillRect(-90, -110, 180, 110);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(-90, 0, 180, 110);
  ctx.fillStyle = '#f4ead2'; ctx.fillRect(-90, -2, 180, 4);
  ctx.restore();
  ctx.strokeStyle = '#5d7d8c'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(318, top + 74, 62, 0, 7); ctx.stroke();
  ctx.strokeStyle = COLOURS.amber; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(272, top + 74); ctx.lineTo(306, top + 74); ctx.lineTo(318, top + 86);
  ctx.lineTo(330, top + 74); ctx.lineTo(364, top + 74); ctx.stroke();
  ctx.fillStyle = '#9fc3d4'; ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', 318, top + 128);
  gauge(ctx, 508, top + 74, 62, 'ALTITUDE M', plane.alt, 0, 1600, '');
  gauge(ctx, 698, top + 74, 62, 'HEADING °', headingDegrees(plane), 0, 360, '°');
  gauge(ctx, 888, top + 74, 62, 'VERT M/S', plane.vertical, -40, 40, '');
  // Fuel, throttle and the two lamps a landing depends on.
  const bar = (x, y, label, frac, colour) => {
    ctx.fillStyle = '#9fc3d4'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, x, y - 6);
    ctx.fillStyle = '#0d1a24'; ctx.fillRect(x, y, 210, 16);
    ctx.fillStyle = colour; ctx.fillRect(x, y, 210 * clamp(frac, 0, 1), 16);
    ctx.strokeStyle = '#5d7d8c'; ctx.strokeRect(x, y, 210, 16);
  };
  bar(1010, top + 34, `FUEL ${Math.round(plane.fuel)}%`, plane.fuel / 100, plane.fuel < 18 ? COLOURS.danger : COLOURS.mint);
  bar(1010, top + 78, `THROTTLE ${Math.round(plane.throttle * 100)}%`, plane.throttle, COLOURS.amber);
  const lamp = (x, label, on) => {
    ctx.fillStyle = on ? '#51e08a' : '#33424e';
    ctx.beginPath(); ctx.arc(x, top + 122, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#d7e6ee'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, x + 15, top + 127);
  };
  lamp(1016, 'GEAR', plane.gear); lamp(1110, 'FLAPS', plane.flaps);
  ctx.fillStyle = state.soundOn ? '#9fc3d4' : '#5d7d8c';
  ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText(state.soundOn ? 'SOUND ON · M' : 'SOUND OFF · M', W - 18, top + 127);
}
function hudBox(ctx, x, y, label, value) {
  ctx.fillStyle = 'rgba(10,24,36,0.66)';
  ctx.beginPath(); ctx.roundRect(x, y, 168, 62, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(127,231,196,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#9fc3d4'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x + 14, y + 22);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillText(value, x + 14, y + 52);
}
function drawHud(ctx, state, cam) {
  const plane = state.plane;
  hudBox(ctx, 18, 16, 'ALTITUDE', `${Math.round(plane.alt)} m`);
  hudBox(ctx, 198, 16, 'SPEED', `${Math.round(plane.speed * 1.94)} kt`);
  hudBox(ctx, 378, 16, 'HEADING', `${String(headingDegrees(plane)).padStart(3, '0')}°`);
  hudBox(ctx, W - 186, 16, 'SCORE', String(state.score));
  hudBox(ctx, W - 366, 16, `RINGS ${state.ringsTaken}/${state.rings.length}`, `${Math.floor(state.timeLeft / 60)}:${String(Math.floor(state.timeLeft % 60)).padStart(2, '0')}`);
  // Compass strip across the top centre.
  ctx.fillStyle = 'rgba(10,24,36,0.55)'; ctx.beginPath(); ctx.roundRect(W / 2 - 150, 86, 300, 36, 9); ctx.fill();
  ctx.textAlign = 'center'; ctx.font = '700 15px system-ui, sans-serif';
  const hdg = headingDegrees(plane);
  for (let d = -60; d <= 60; d += 10) {
    const deg = ((hdg + d) % 360 + 360) % 360;
    const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(Math.round(deg / 10));
    ctx.fillStyle = d === 0 ? COLOURS.amber : '#cfe3ef';
    ctx.fillText(label, W / 2 + d * 2.35, 110);
  }
  ctx.fillStyle = COLOURS.amber;
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, 122); ctx.lineTo(W / 2 + 7, 122); ctx.lineTo(W / 2, 132); ctx.fill();
  // Objective marker: the next ring, or the runway once the rings are done.
  const target = state.target;
  if (target) {
    const p = project(cam, target.x, target.y, target.alt);
    const dist = Math.round(Math.hypot(plane.x - target.x, plane.y - target.y, plane.alt - target.alt));
    const mx = p ? clamp(p.x, 70, W - 70) : W / 2, my = p ? clamp(p.y, 96, H - 210) : 120;
    ctx.strokeStyle = COLOURS.amber; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(mx, my - 16); ctx.lineTo(mx + 13, my); ctx.lineTo(mx, my + 16); ctx.lineTo(mx - 13, my);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#fff0cf'; ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${target.label} · ${dist} m`, mx, my - 24);
  }
  ctx.fillStyle = 'rgba(10,24,36,0.6)'; ctx.beginPath(); ctx.roundRect(18, 90, 452, 34, 9); ctx.fill();
  ctx.fillStyle = '#eaf4f8'; ctx.font = '700 16px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(state.objective, 32, 112);
  if (plane.stalled) banner(ctx, 'STALL — nose down, add throttle', COLOURS.danger);
  else if (plane.fuel < 15 && plane.fuel > 0) banner(ctx, 'LOW FUEL — land soon', COLOURS.amber);
  else if (plane.fuel <= 0) banner(ctx, 'ENGINE OUT — glide to the field', COLOURS.danger);
  else if (state.message) banner(ctx, state.message, COLOURS.mint);
}
function banner(ctx, text, colour) {
  ctx.fillStyle = 'rgba(10,24,36,0.72)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 300, 140, 600, 44, 11); ctx.fill();
  ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = colour; ctx.font = '800 22px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(text, W / 2, 170);
}
export function drawScene(ctx, state, now) {
  const cam = makeCamera(state.plane, state.camera);
  drawSky(ctx, cam, state);
  drawTerrain(ctx, cam, state.plane, now);
  drawRiverRoads(ctx, cam, state.plane);
  drawRunway(ctx, cam, now);
  drawTown(ctx, cam, state.town, state.dusk ?? 0);
  drawRings(ctx, cam, state.rings, state.nextRingId, now);
  drawClouds(ctx, cam, state.clouds);
  if (state.camera === 'cockpit') drawCockpitFrame(ctx, state.plane);
  else drawAircraft(ctx, state.plane, now);
  drawHud(ctx, state, cam);
  drawPanel(ctx, state.plane, state);
}
function overlayPanel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(9,22,34,0.86)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,182,72,0.8)'; ctx.lineWidth = 2; ctx.stroke();
}
export function drawMenu(ctx, state) {
  overlayPanel(ctx, 300, 96, 680, 452);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.amber; ctx.font = '800 54px Georgia, serif';
  ctx.fillText('Ember Coast Courier', W / 2, 172);
  ctx.fillStyle = '#eaf4f8'; ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Thread the harbour rings over sea, fields and town —', W / 2, 212);
  ctx.fillText('then bring her home to runway 36 before fuel or light runs out.', W / 2, 240);
  ctx.font = '700 19px system-ui, sans-serif'; ctx.fillStyle = '#9fc3d4';
  ctx.fillText('CHOOSE A SORTIE', W / 2, 292);
  state.missions.forEach((m, i) => {
    const y = 322 + i * 58, chosen = state.mission.id === m.id;
    ctx.fillStyle = chosen ? 'rgba(255,182,72,0.22)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath(); ctx.roundRect(380, y - 30, 520, 48, 10); ctx.fill();
    ctx.fillStyle = chosen ? '#ffd27a' : '#eaf4f8'; ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.  ${m.title}`, W / 2, y);
    ctx.fillStyle = '#b9d2de'; ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(m.brief, W / 2, y + 20);
  });
  ctx.fillStyle = COLOURS.mint; ctx.font = '800 23px system-ui, sans-serif';
  ctx.fillText('Press ENTER to take off  ·  H for controls', W / 2, 522);
}
export function drawHelp(ctx) {
  overlayPanel(ctx, 742, 108, 486, 438);
  ctx.textAlign = 'left'; ctx.fillStyle = COLOURS.amber; ctx.font = '800 30px Georgia, serif';
  ctx.fillText('Flying the courier', 778, 158);
  const lines = [
    ['Mouse', 'bank and pitch (centre is neutral)'],
    ['A / D or ← →', 'bank left and right'],
    ['W / S or ↑ ↓', 'climb and descend'],
    ['Shift / Ctrl, wheel', 'throttle up and down'],
    ['Space', 'air brake'],
    ['G / F', 'landing gear / flaps'],
    ['C', 'chase or cockpit camera'],
    ['P · R · M · H', 'pause · restart · sound · help'],
    ['', ''],
    ['Landing', 'gear down, under 230 kt, gentle,'],
    ['', 'wings level, aligned with runway 36.'],
    ['Watch', 'stalls, fuel, the clock, the ridge.'],
  ];
  ctx.font = '17px system-ui, sans-serif';
  lines.forEach(([key, what], i) => {
    ctx.fillStyle = '#ffd27a'; ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(key, 778, 198 + i * 29);
    ctx.fillStyle = '#eaf4f8'; ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(what, 940, 198 + i * 29);
  });
}
export function drawEnd(ctx, state) {
  overlayPanel(ctx, 340, 150, 600, 360);
  ctx.textAlign = 'center';
  ctx.fillStyle = state.plane.crashed ? COLOURS.danger : COLOURS.mint;
  ctx.font = '800 44px Georgia, serif';
  ctx.fillText(state.endTitle, W / 2, 226);
  ctx.fillStyle = '#eaf4f8'; ctx.font = '20px system-ui, sans-serif';
  state.endLines.forEach((line, i) => ctx.fillText(line, W / 2, 276 + i * 34));
  ctx.fillStyle = COLOURS.amber; ctx.font = '800 42px system-ui, sans-serif';
  ctx.fillText(`Score ${state.score}`, W / 2, 276 + state.endLines.length * 34 + 26);
  ctx.fillStyle = '#9fc3d4'; ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('Press R or ENTER to fly again', W / 2, 478);
}
export function drawPause(ctx) {
  overlayPanel(ctx, 470, 250, 340, 150);
  ctx.textAlign = 'center'; ctx.fillStyle = COLOURS.amber; ctx.font = '800 40px Georgia, serif';
  ctx.fillText('Paused', W / 2, 318);
  ctx.fillStyle = '#eaf4f8'; ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('P to resume · R to restart', W / 2, 360);
}

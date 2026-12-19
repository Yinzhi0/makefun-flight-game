// The Ember Coast itself: one deterministic heightfield the renderer, the
// collision check and the landing judge all agree on. West is open sea, then a
// sandy shore, chequered fields, a winding river, the harbour town, and a
// ridge of snow-tipped mountains closing the eastern horizon.
import { FIELD, SORTIE } from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Small stable hash so fields, trees and rooftops never shimmer between frames.
export function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function riverCentreX(y) {
  return -600 + Math.sin(y * FIELD.riverPhase) * 1500 + Math.sin(y * 0.0011) * 420;
}
export function terrainHeight(x, y) {
  if (x < FIELD.coastX - 500) return -14;                       // open sea
  const shore = smooth(FIELD.coastX - 500, FIELD.coastX + 700, x);
  let h = shore * 26;                                           // beach into low fields
  h += smooth(900, 5200, x) * 150;                              // foothills
  const ridge = smooth(4300, 7600, x);
  h += ridge * (620 + 360 * Math.sin(y * 0.00055 + 1.7) + 190 * Math.sin(y * 0.0016 + x * 0.0004));
  h += smooth(1800, 5200, Math.abs(y - 800)) * 90;              // valley walls north and south
  const river = Math.abs(x - riverCentreX(y));
  h -= (1 - smooth(0, 330, river)) * 30 * shore;                // carve the river bed
  const townFlat = smooth(1500, 500, Math.hypot(x - FIELD.town.x, y - FIELD.town.y));
  const fieldFlat = smooth(1900, 700, Math.hypot(x - FIELD.runway.x, y - FIELD.runway.y));
  h = h * (1 - Math.max(townFlat, fieldFlat) * 0.92) + 18 * Math.max(townFlat, fieldFlat);
  return h;
}
export function surfaceAt(x, y) {
  const h = terrainHeight(x, y);
  if (x < FIELD.coastX + Math.sin(y * 0.0009) * 260) return 'sea';
  if (Math.abs(x - riverCentreX(y)) < 150 && h < 60) return 'river';
  if (h > 560) return 'snow';
  if (h > 300) return 'rock';
  if (h > 150) return 'hill';
  if (x < FIELD.coastX + 520) return 'sand';
  const cell = hash2(Math.floor(x / 620), Math.floor(y / 620));
  if (cell < 0.34) return 'fieldA';
  if (cell < 0.58) return 'fieldB';
  if (cell < 0.78) return 'meadow';
  return 'woods';
}
export const SURFACE_COLOURS = {
  sea: '#1d6f9f', river: '#2b93b8', sand: '#e6cf9a', fieldA: '#8fbf5a',
  fieldB: '#d9b95c', meadow: '#69a854', woods: '#3f7d46', hill: '#7d9a58',
  rock: '#8a7f74', snow: '#f2f5f7',
};
// The courier course: a climbing S from the sea, over the river and town,
// finishing low and aligned so the last ring hands you to the runway.
export function buildRings() {
  const spots = [
    [-2400, -3600, 620], [-1250, -2300, 560], [-150, -1250, 700],
    [850, -250, 520], [1550, 750, 430], [1150, 1450, 380],
    [900, 2050, 330], [900, 2750, 300],
  ];
  return spots.slice(0, SORTIE.ringCount).map(([x, y, alt], i) => ({
    id: i + 1, x, y, alt, taken: false, pulse: i * 0.7,
  }));
}
// Rooftops for the harbour town plus a lighthouse on the point: boxes the
// renderer projects, so the town reads as built, not painted on.
export function buildTown() {
  const blocks = [];
  for (let i = 0; i < 90; i++) {
    const a = hash2(i, 7) * Math.PI * 2, r = 180 + hash2(i, 13) * 950;
    const x = FIELD.town.x + Math.cos(a) * r, y = FIELD.town.y + Math.sin(a) * r * 0.82;
    if (Math.abs(x - FIELD.runway.x) < 330) continue;           // keep the strip clear
    blocks.push({
      x, y, w: 70 + hash2(i, 21) * 90, d: 70 + hash2(i, 29) * 90,
      h: 42 + hash2(i, 37) * 150, tone: hash2(i, 43),
    });
  }
  blocks.push({ x: FIELD.coastX + 240, y: -900, w: 46, d: 46, h: 230, tone: 0.95, lighthouse: true });
  return blocks;
}
export function buildClouds() {
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: -9000 + hash2(i, 51) * 19000, y: -9000 + hash2(i, 57) * 19000,
      alt: 1150 + hash2(i, 61) * 750, size: 260 + hash2(i, 67) * 520, drift: 4 + hash2(i, 71) * 7,
    });
  }
  return clouds;
}
// Runway 36 runs due north (+y). Returns how the touchdown geometry looks.
export function runwayState(plane) {
  const r = FIELD.runway;
  const along = plane.y - (r.y - r.length / 2);
  const across = Math.abs(plane.x - r.x);
  const headingError = Math.abs(((plane.heading * 180 / Math.PI) % 360 + 360) % 360);
  return {
    onStrip: along > -80 && along < r.length + 80 && across < r.width / 2 + 26,
    along, across,
    aligned: headingError < 16 || headingError > 344,
    distance: Math.hypot(plane.x - r.x, plane.y - r.y),
  };
}
export function groundClearance(plane) {
  return plane.alt - terrainHeight(plane.x, plane.y);
}

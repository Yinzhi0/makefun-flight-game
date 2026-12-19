// Ember Coast Courier: fly the ring course over the coast, then land.
// This file owns the sortie state machine — menu, flying, paused, help and
// the debrief — while flight.js moves the aircraft and render.js draws it.
import { MISSIONS, SORTIE } from './config.js';
import { headingDegrees, landingGrade, newPlane, stepFlight } from './flight.js';
import { Input } from './input.js';
import { SoundDeck } from './audio.js';
import { buildClouds, buildRings, buildTown } from './world.js';
import { drawEnd, drawHelp, drawMenu, drawPause, drawScene } from './render.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
document.getElementById('fallback')?.remove();
const input = new Input(canvas);
const sound = new SoundDeck();
const town = buildTown();
const clouds = buildClouds();

const state = {
  mode: 'menu',                 // menu | flying | paused | ended
  mission: MISSIONS[0], missions: MISSIONS,
  plane: newPlane(MISSIONS[0]), rings: buildRings(), town, clouds,
  camera: 'chase', help: false, soundOn: true, dusk: 0,
  score: 0, ringsTaken: 0, nextRingId: 1, timeLeft: SORTIE.timeLimit,
  message: '', messageUntil: 0, objective: '', target: null,
  endTitle: '', endLines: [], stallHornAt: 0,
};
function say(text, seconds = 3) {
  state.message = text;
  state.messageUntil = performance.now() + seconds * 1000;
}
function refreshObjective() {
  const next = state.rings.find((r) => !r.taken);
  state.nextRingId = next ? next.id : 0;
  state.ringsTaken = state.rings.filter((r) => r.taken).length;
  if (next) {
    state.objective = `Objective: fly through ring ${next.id} of ${state.rings.length}`;
    state.target = { x: next.x, y: next.y, alt: next.alt, label: `RING ${next.id}` };
  } else {
    state.objective = 'Objective: land on runway 36 — gear down (G)';
    state.target = { x: 900, y: 2100, alt: 130, label: 'RUNWAY 36' };
  }
}
function startSortie() {
  state.plane = newPlane(state.mission);
  state.rings = buildRings();
  state.score = 0;
  state.timeLeft = state.mission.id === 'dusk' ? 210 : SORTIE.timeLimit;
  state.dusk = state.mission.id === 'dusk' ? 1 : 0;
  state.mode = 'flying';
  state.help = false;
  refreshObjective();
  say(`${state.mission.title} — ring 1 is over the shore`, 4);
  sound.ensure();
}
function endSortie(outcome) {
  const grade = landingGrade(state.plane, outcome);
  const ringBonus = state.ringsTaken === state.rings.length ? 500 : 0;
  const timeBonus = state.plane.landed ? Math.round(state.timeLeft) : 0;
  const fuelBonus = state.plane.landed ? Math.round(state.plane.fuel * 2) : 0;
  state.score += grade.points + ringBonus + timeBonus + fuelBonus;
  state.mode = 'ended';
  state.endTitle = grade.label;
  state.endLines = [
    `Rings ${state.ringsTaken}/${state.rings.length}${ringBonus ? '  ·  full course +500' : ''}`,
    `Landing +${grade.points}   ·   time +${timeBonus}   ·   fuel +${fuelBonus}`,
    `Final heading ${String(headingDegrees(state.plane)).padStart(3, '0')}°  ·  damage ${Math.round(state.plane.damage)}%`,
  ];
  if (state.plane.crashed) sound.thud(); else { sound.ring(); }
  sound.setEngine(0, 0, false);
}
function checkRings() {
  const next = state.rings.find((r) => !r.taken);
  if (!next) return;
  const d = Math.hypot(state.plane.x - next.x, state.plane.y - next.y, state.plane.alt - next.alt);
  if (d < 125) {
    next.taken = true;
    const centreBonus = Math.round(Math.max(0, 125 - d) * 1.6);
    const lowBonus = state.mission.id === 'low' && state.plane.alt < 450 ? 250 : 0;
    state.score += 250 + centreBonus + lowBonus;
    sound.ring();
    const left = state.rings.filter((r) => !r.taken).length;
    say(left ? `Ring ${next.id} threaded  +${250 + centreBonus + lowBonus}` : 'Course complete — bring her home to runway 36', 3.5);
    refreshObjective();
  }
}
function handleKeys(now) {
  for (const key of input.takePressed()) {
    sound.ensure();
    if (key === 'm') { state.soundOn = sound.toggle(); say(state.soundOn ? 'Sound on' : 'Sound off', 1.6); }
    if (key === 'h') state.help = !state.help;
    if (state.mode === 'menu') {
      if (['1', '2', '3'].includes(key)) state.mission = MISSIONS[Number(key) - 1];
      if (key === 'enter') startSortie();
      continue;
    }
    if (key === 'r' || (state.mode === 'ended' && key === 'enter')) { startSortie(); continue; }
    if (state.mode === 'flying' || state.mode === 'paused') {
      if (key === 'p' || key === 'escape') state.mode = state.mode === 'paused' ? 'flying' : 'paused';
      if (key === 'c') { state.camera = state.camera === 'chase' ? 'cockpit' : 'chase'; say(`${state.camera} camera`, 1.6); }
      if (key === 'g') { state.plane.gear = !state.plane.gear; say(state.plane.gear ? 'Gear down' : 'Gear up', 1.8); sound.blip(320, 0.12, 'triangle', 0.08); }
      if (key === 'f') { state.plane.flaps = !state.plane.flaps; say(state.plane.flaps ? 'Flaps down' : 'Flaps up', 1.8); }
    }
  }
  if (state.message && now > state.messageUntil) state.message = '';
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleKeys(now);
  if (state.mode === 'flying') {
    state.timeLeft -= dt;
    for (const cloud of clouds) { cloud.x += cloud.drift * dt; if (cloud.x > 11000) cloud.x = -11000; }
    const outcome = stepFlight(state.plane, input.controls(), dt);
    checkRings();
    sound.setEngine(state.plane.throttle, state.plane.speed, true);
    if (state.plane.stalled && now - state.stallHornAt > 900) { sound.stall(); state.stallHornAt = now; }
    if (state.plane.damage >= 100 && !state.plane.crashed) { state.plane.crashed = true; endSortie('crash'); }
    else if (outcome !== 'flying' && outcome !== 'stall' && outcome !== 'still') endSortie(outcome);
    else if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.endTitle = 'The harbour lights closed';
      state.endLines = [`Rings ${state.ringsTaken}/${state.rings.length} — the field shut before you landed.`];
      state.mode = 'ended';
      sound.setEngine(0, 0, false);
    }
  }
  drawScene(ctx, state, now);
  if (state.mode === 'menu') drawMenu(ctx, state);
  if (state.mode === 'paused') drawPause(ctx);
  if (state.mode === 'ended') drawEnd(ctx, state);
  if (state.help) drawHelp(ctx);
  requestAnimationFrame(frame);
}
// Deterministic scenes for screenshots: ?shot=1..4 poses the same game code
// mid-sortie (cover chase view, cockpit, landing approach, dusk + help).
function poseShot(n) {
  const pose = (x, y, alt, headingDeg, roll, pitch, speed, throttle, taken, extra = {}) => {
    Object.assign(state.plane, {
      x, y, alt, heading: headingDeg * Math.PI / 180, roll, pitch,
      speed, throttle, vertical: pitch * 22, fuel: 74, gear: false, flaps: false, stalled: false,
    }, extra);
    state.rings.forEach((r, i) => { r.taken = i < taken; });
    state.mode = 'flying';
    refreshObjective();
  };
  if (n === 1) { pose(-1980, -3180, 640, 32, 0.13, 0.04, 132, 0.72, 1); state.score = 430; say('Ring 1 threaded  +430', 99); }
  if (n === 2) { pose(120, -980, 720, 36, -0.15, 0.05, 148, 0.80, 3, { fuel: 66 }); state.camera = 'cockpit'; state.score = 1290; say('Over the river — ring 4 ahead', 99); }
  if (n === 3) { pose(1480, 260, 410, 347, -0.05, -0.06, 76, 0.36, 8, { gear: true, flaps: true, fuel: 48 }); state.score = 2860; say('Gear down, flaps down — runway 36 ahead', 99); }
  if (n === 4) { pose(760, -240, 560, 24, 0.17, 0.05, 126, 0.68, 4, { fuel: 39 }); state.dusk = 1; state.mission = MISSIONS[2]; state.help = true; state.score = 1740; state.timeLeft = 168; say('Dusk delivery — town lights below', 99); }
  state.messageUntil = performance.now() + 99000;
}
const shot = new URLSearchParams(location.search).get('shot');
refreshObjective();
if (shot) {
  canvas.width = 1024; canvas.height = 576; ctx.scale(0.8, 0.8);
  poseShot(Number(shot));
  drawScene(ctx, state, 4200);
  if (state.help) drawHelp(ctx);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}

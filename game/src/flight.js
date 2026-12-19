// Flight model: deliberately readable rather than simulated. Throttle sets
// energy, pitch trades speed for height, bank turns the nose, and flying
// slowly with the nose up stalls — so throttle and turn discipline pay.
import { PLANE, SORTIE } from './config.js';
import { groundClearance, runwayState, surfaceAt } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function newPlane(mission) {
  return {
    x: SORTIE.start.x, y: SORTIE.start.y, alt: SORTIE.start.alt,
    heading: SORTIE.start.heading * Math.PI / 180, pitch: 0, roll: 0,
    speed: SORTIE.start.speed, throttle: 0.62, vertical: 0,
    fuel: mission?.id === 'dusk' ? 62 : SORTIE.fuel, damage: 0,
    gear: false, flaps: false, stalled: false, landed: false, crashed: false,
  };
}
// controls: {bank, pitch, throttleDelta, brake} each roughly -1..1.
export function stepFlight(plane, controls, dt) {
  if (plane.landed || plane.crashed) return 'still';
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  const authority = clamp(plane.speed / 95, 0.25, 1.25);        // controls bite with airspeed
  const targetRoll = controls.bank * 1.05;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.4);
  plane.heading += Math.sin(plane.roll) * PLANE.turnRate * authority * dt;
  const targetPitch = controls.pitch * 0.52;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 2.6);

  const engine = plane.throttle * 128;
  const drag = plane.speed * 0.52 + (plane.gear ? PLANE.gearDrag : 0) + (controls.brake ? 34 : 0);
  const gravityTrade = -Math.sin(plane.pitch) * 92;             // climb bleeds speed, dive gains it
  plane.speed = clamp(plane.speed + (engine - drag + gravityTrade) * dt, 18, PLANE.maxSpeed);
  plane.stalled = plane.speed < PLANE.stallSpeed + (plane.flaps ? -7 : 0);
  const lift = plane.stalled ? -PLANE.sinkWhenSlow : Math.sin(plane.pitch) * PLANE.climbRate * authority;
  plane.vertical = lift + (plane.flaps && !plane.stalled ? PLANE.flapLift * 0.35 : 0);
  plane.alt += plane.vertical * dt;
  const groundSpeed = plane.speed * Math.cos(plane.pitch);
  plane.x += Math.sin(plane.heading) * groundSpeed * dt;
  plane.y += Math.cos(plane.heading) * groundSpeed * dt;
  plane.fuel = Math.max(0, plane.fuel - dt * (0.10 + plane.throttle * plane.throttle * 0.34));
  if (plane.fuel <= 0) plane.throttle = 0;

  const clearance = groundClearance(plane);
  if (clearance <= 4) return touchDown(plane);
  if (clearance < 60 && Math.abs(plane.roll) > 0.9) plane.damage = Math.min(100, plane.damage + dt * 22);
  return plane.stalled ? 'stall' : 'flying';
}
// One judge for every arrival: a greased runway landing, a rough field
// landing, a ditching, or a crash — each reads as what it was.
export function touchDown(plane) {
  const strip = runwayState(plane);
  const surface = surfaceAt(plane.x, plane.y);
  const gentle = plane.vertical > -9, slowEnough = plane.speed < 118, wingsLevel = Math.abs(plane.roll) < 0.28;
  if ((surface === 'sea' || surface === 'river') && !(gentle && wingsLevel)) {
    plane.crashed = true; return 'ditched-hard';
  }
  if (strip.onStrip && strip.aligned && gentle && slowEnough && wingsLevel && plane.gear) {
    plane.landed = true; return 'runway-landing';
  }
  if (strip.onStrip && !plane.gear && gentle) { plane.landed = true; plane.damage = 55; return 'belly-landing'; }
  if (gentle && slowEnough && wingsLevel && surface !== 'rock' && surface !== 'snow') {
    plane.landed = true; plane.damage = Math.max(plane.damage, 30); return 'field-landing';
  }
  plane.crashed = true; return 'crash';
}
export function landingGrade(plane, outcome) {
  if (outcome === 'runway-landing') {
    const strip = runwayState(plane);
    const centre = Math.max(0, 300 - strip.across * 3);
    const soft = Math.max(0, 300 + plane.vertical * 34);
    return { label: plane.vertical > -3.5 ? 'Greased it on' : 'Firm, tidy landing', points: 600 + Math.round(centre + soft) };
  }
  if (outcome === 'belly-landing') return { label: 'Belly landing — gear was up', points: 220 };
  if (outcome === 'field-landing') return { label: 'Down in a field, walking away', points: 260 };
  if (outcome === 'ditched-hard') return { label: 'Ditched too hard', points: 0 };
  return { label: 'Crashed', points: 0 };
}
export function headingDegrees(plane) {
  return Math.round(((plane.heading * 180 / Math.PI) % 360 + 360) % 360);
}

// Ember Coast Courier: shared tuning for the sortie, the aircraft and the coast.
export const VIEW = { width: 1280, height: 720, focal: 760 };
export const SORTIE = {
  timeLimit: 300,          // seconds before the harbour lights close the field
  fuel: 100,               // percent; full throttle drinks it about three times faster
  ringCount: 8,
  ringRadius: 95,          // metres; generous, but the last rings sit low over the town
  start: { x: -2600, y: -5200, alt: 620, heading: 18, speed: 118 },
};
export const PLANE = {
  stallSpeed: 42,          // m/s shown as knots on the dial
  maxSpeed: 215,
  turnRate: 0.62,          // rad/s at full bank, scaled by airspeed
  climbRate: 34,
  sinkWhenSlow: 26,
  gearDrag: 14,
  flapLift: 9,
};
export const FIELD = {
  runway: { x: 900, y: 2600, heading: 0, length: 1900, width: 150 },
  town: { x: 1750, y: 1500 },
  coastX: -3400,           // sea to the west, fields and hills to the east
  riverPhase: 0.00042,
};
export const COLOURS = {
  ink: '#10202c', paper: '#f4ead2', amber: '#ffb648', mint: '#7fe7c4',
  danger: '#ff6b57', skyTop: '#2e6ea8', skyLow: '#cfe8ef', sun: '#fff3c4',
};
export const MISSIONS = [
  { id: 'rings', title: 'Ring courier run', brief: 'Thread all 8 harbour rings, then land on runway 36.' },
  { id: 'low', title: 'Low over the fields', brief: 'The same rings, flown under 450 m for double ring points.' },
  { id: 'dusk', title: 'Dusk delivery', brief: 'Less fuel, a closing clock, and the town lights to steer by.' },
];

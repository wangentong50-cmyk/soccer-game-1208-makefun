// Emberfield Derby — match constants, teams, formations and difficulty.
// The whole game is drawn on one 1280x720 canvas; the pitch never scrolls,
// so both goals, both teams, the scoreboard and the clock are always visible.

export const VIEW = { w: 1280, h: 720 };
export const PITCH = { x: 92, y: 116, w: 1096, h: 528 };
PITCH.right = PITCH.x + PITCH.w;
PITCH.bottom = PITCH.y + PITCH.h;
PITCH.cx = PITCH.x + PITCH.w / 2;
PITCH.cy = PITCH.y + PITCH.h / 2;
export const GOAL = { half: 64, depth: 36, barHeight: 40 };
export const BALL_R = 9;
export const PLAYER_R = 15;

export const TEAMS = [
  {
    id: 0, name: 'Azure Comets', short: 'COM', dir: 1,
    shirt: '#0e7fd8', shirtDark: '#0a5da3', stripe: '#eaf6ff', shorts: '#0b2c4a',
    socks: '#0e7fd8', keeper: '#ffd23f', accent: '#7fd0ff',
  },
  {
    id: 1, name: 'Crimson Rovers', short: 'ROV', dir: -1,
    shirt: '#d92b3a', shirtDark: '#a31624', stripe: '#2b0d12', shorts: '#f2ede4',
    socks: '#d92b3a', keeper: '#39d98a', accent: '#ff9aa5',
  },
];

// Six-a-side: keeper, two defenders, two midfielders, one forward.
// u = distance from your own goal line (0..1), v = across the pitch (0..1).
export const FORMATION = [
  { role: 'GK', u: 0.045, v: 0.50, number: 1, pace: 0.82 },
  { role: 'DF', u: 0.24, v: 0.28, number: 4, pace: 0.94 },
  { role: 'DF', u: 0.24, v: 0.72, number: 5, pace: 0.92 },
  { role: 'MF', u: 0.44, v: 0.34, number: 8, pace: 1.0 },
  { role: 'MF', u: 0.44, v: 0.66, number: 10, pace: 1.02 },
  { role: 'FW', u: 0.60, v: 0.50, number: 9, pace: 1.06 },
];

export const NAMES = [
  ['Milo Hart', 'Tomas Rey', 'Ilya Novak', 'Sam Okafor', 'Leo Brandt', 'Finn Marlow'],
  ['Rui Costa', 'Adam Vane', 'Kofi Mensah', 'Jonas Lind', 'Marco Serra', 'Dario Flint'],
];
export const SKIN = ['#f2c79b', '#c68642', '#8d5524', '#ffdbac', '#a9713f', '#e8b88a'];
export const HAIR = ['#2b1d12', '#101010', '#6b4423', '#d9b36a', '#3a2a1a', '#14100c'];

export const DIFFICULTIES = [
  { id: 'amateur', label: 'Amateur', aiSpeed: 0.86, aiReact: 0.55, aiShot: 0.62, press: 1, keeper: 0.78 },
  { id: 'pro', label: 'Pro', aiSpeed: 0.97, aiReact: 0.8, aiShot: 0.8, press: 2, keeper: 0.92 },
  { id: 'legend', label: 'Legend', aiSpeed: 1.07, aiReact: 1.0, aiShot: 0.95, press: 2, keeper: 1.05 },
];
export const MATCH_LENGTHS = [2, 3, 5]; // real minutes for a full 90' match

// Menu click zones, shared by render.js (drawing) and main.js (clicks).
// The menu is a side panel; the full-time panel is centred but narrow, so
// the pitch and both goals stay visible behind both.
export const MENU_UI = {
  difficulty: [0, 1, 2].map((i) => ({ x: 58 + i * 122, y: 408, w: 112, h: 40 })),
  length: [0, 1, 2].map((i) => ({ x: 58 + i * 122, y: 472, w: 112, h: 40 })),
  kickoff: { x: 58, y: 528, w: 368, h: 54 },
  rematch: { x: 500, y: 532, w: 280, h: 50 },
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const len = (x, y) => Math.hypot(x, y) || 1;
export function norm(x, y) { const l = len(x, y); return { x: x / l, y: y / l }; }
export function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
export function pitchPoint(u, v, dir) {
  // u measured from the goal a team defends; dir says which way they attack.
  const x = dir > 0 ? PITCH.x + u * PITCH.w : PITCH.right - u * PITCH.w;
  return { x, y: PITCH.y + v * PITCH.h };
}
export function formatClock(matchSeconds) {
  const total = Math.floor(matchSeconds);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

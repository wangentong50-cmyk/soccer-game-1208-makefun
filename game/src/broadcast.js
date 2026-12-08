// Broadcast camera: a fixed TV-style perspective projection for the pitch.
//
// Gameplay stays in flat pitch coordinates (engine.js / ai.js never change);
// this module only maps those coordinates to the screen. The far touchline
// is narrower and higher, the near touchline wider and lower, so the pitch
// reads as a trapezoid seen from the main stand — while the whole pitch,
// both goals, both teams, the scorebug and the clock stay in frame.

import { PITCH, VIEW, clamp, dist } from './config.js';

// Screen y of the far / near touchlines.
export const FAR_TOUCHLINE_Y = 154;
export const NEAR_TOUCHLINE_Y = 650;

// How far across the pitch a world y is: 0 = far touchline, 1 = near.
export function pitchDepth(y) {
  return (y - PITCH.y) / PITCH.h;
}

// Perspective squeeze: far rows are compressed, near rows stretched.
function depthCurve(v) {
  if (v < 0) return v * 0.8;
  if (v > 1) return 1 + (v - 1) * 1.2;
  return Math.pow(v, 1.14);
}

// Horizontal foreshortening at a given depth (trapezoid pitch).
function widthScaleAt(v) {
  return 0.85 + 0.27 * clamp(v, 0, 1);
}

// Sprite scale at a given depth: near players tower over far ones.
export function depthScaleAt(y) {
  const v = clamp(pitchDepth(y), 0, 1);
  return 0.9 + 0.72 * Math.pow(v, 1.05);
}

// Project a pitch point (with optional height z above the grass) to screen.
export function projectToBroadcast(x, y, z = 0) {
  const v = pitchDepth(y);
  const lift = z * (0.82 + 0.45 * clamp(v, 0, 1));
  return {
    x: VIEW.w / 2 + (x - VIEW.w / 2) * widthScaleAt(v),
    y: FAR_TOUCHLINE_Y + (NEAR_TOUCHLINE_Y - FAR_TOUCHLINE_Y) * depthCurve(v) - lift,
    scale: depthScaleAt(y),
    depth: v,
  };
}

// The four projected pitch corners, far-left first, clockwise.
export function pitchCorners() {
  return [
    projectToBroadcast(PITCH.x, PITCH.y),
    projectToBroadcast(PITCH.right, PITCH.y),
    projectToBroadcast(PITCH.right, PITCH.bottom),
    projectToBroadcast(PITCH.x, PITCH.bottom),
  ];
}

// --- Broadcast overlays derived from real match state ---------------------
// The TV picture annotates the play: passing lanes for the team in
// possession and rings under the defenders who are pressing the carrier.

// Most useful pass for the current carrier: furthest forward team-mate,
// discounted by distance. Null when nobody (or the keeper) has the ball.
export function bestPassTarget(g) {
  const owner = g.ball.owner;
  if (!owner || owner.role === 'GK') return null;
  const dir = g.dirs[owner.team];
  let best = null;
  let bestScore = -Infinity;
  for (const p of g.players) {
    if (p.team !== owner.team || p === owner || p.role === 'GK') continue;
    const score = dir * p.x - dist(owner.x, owner.y, p.x, p.y) * 0.25;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

// Up to two opponents close enough to be pressing the ball carrier.
export function pressingDefenders(g) {
  const owner = g.ball.owner;
  if (!owner || g.state !== 'play') return [];
  return g.players
    .filter((p) => p.team !== owner.team && p.role !== 'GK'
      && dist(p.x, p.y, owner.x, owner.y) < 205)
    .sort((a, b) => dist(a.x, a.y, owner.x, owner.y) - dist(b.x, b.y, owner.x, owner.y))
    .slice(0, 2);
}

// Team shape and opponent brains: formation shifting with the ball, pressing,
// marking goal-side, support runs, keeper positioning and loose-ball chases.
// aiIntent returns where a player wants to run; engine.js owns the ball and
// executes kicks, so this file never mutates match state.

import { PITCH, GOAL, clamp, lerp, dist, pitchPoint } from './config.js';

export function ballU(g, team) {
  return g.dirs[team] > 0
    ? (g.ball.x - PITCH.x) / PITCH.w
    : (PITCH.right - g.ball.x) / PITCH.w;
}

export function homeSpot(g, p) {
  const dir = g.dirs[p.team];
  const bu = clamp(ballU(g, p.team), 0, 1);
  const bv = clamp((g.ball.y - PITCH.y) / PITCH.h, 0, 1);
  let u = p.homeU + (bu - 0.5) * 0.2;
  if (g.possession === p.team) u += 0.055; else if (g.possession !== null) u -= 0.045;
  const v = lerp(p.homeV, bv, p.role === 'GK' ? 0 : 0.13);
  return pitchPoint(clamp(u, 0.02, 0.96), clamp(v, 0.04, 0.96), dir);
}

export function goalMouth(g, team) {
  // The goal `team` attacks.
  return { x: g.dirs[team] > 0 ? PITCH.right : PITCH.x, y: PITCH.cy };
}
export function ownGoal(g, team) {
  return { x: g.dirs[team] > 0 ? PITCH.x : PITCH.right, y: PITCH.cy };
}

export function nearestToBall(g, team, includeKeeper = false) {
  let best = null; let bestD = Infinity;
  for (const p of g.players) {
    if (p.team !== team || (p.role === 'GK' && !includeKeeper)) continue;
    const d = dist(p.x, p.y, g.ball.x, g.ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

export function rankedByBall(g, team) {
  return g.players
    .filter((p) => p.team === team && p.role !== 'GK')
    .sort((a, b) => dist(a.x, a.y, g.ball.x, g.ball.y) - dist(b.x, b.y, g.ball.x, g.ball.y));
}

function keeperIntent(g, p) {
  const goal = ownGoal(g, p.team);
  const dir = g.dirs[p.team];
  const ballDist = Math.abs(g.ball.x - goal.x);
  // Step out as the ball approaches; stay big and central when it is far.
  const out = clamp(118 - ballDist * 0.16, 26, 92);
  let tx = goal.x + dir * out;
  let ty = PITCH.cy + clamp(g.ball.y - PITCH.cy, -GOAL.half - 26, GOAL.half + 26) * 0.82;
  // A loose ball rolling into the box is the keeper's to smother.
  if (!g.ball.owner && ballDist < 210 && Math.abs(g.ball.y - PITCH.cy) < 150) {
    tx = g.ball.x + g.ball.vx * 0.18;
    ty = g.ball.y + g.ball.vy * 0.18;
  }
  if (g.ball.owner === p) { tx = goal.x + dir * 70; ty = PITCH.cy; }
  return { tx, ty, urgency: 1.12, sprint: ballDist < 260 };
}

function ownerIntent(g, p) {
  const goal = goalMouth(g, p.team);
  // Pick a lane: head for goal, bending away from the nearest defender.
  let ty = lerp(p.y, goal.y, 0.35);
  let nearest = null; let nd = Infinity;
  for (const o of g.players) {
    if (o.team === p.team) continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < nd) { nd = d; nearest = o; }
  }
  if (nearest && nd < 130) ty += (p.y < nearest.y ? -1 : 1) * (130 - nd) * 0.55;
  ty = clamp(ty, PITCH.y + 46, PITCH.bottom - 46);
  return { tx: goal.x, ty, urgency: 0.94, sprint: nd > 120 && p.stamina > 0.35 };
}

export function aiIntent(g, p) {
  if (p.role === 'GK') return keeperIntent(g, p);
  const ball = g.ball;
  if (ball.owner === p) return ownerIntent(g, p);
  if (ball.intendedFor === p && !ball.owner) {
    return { tx: ball.x + ball.vx * 0.22, ty: ball.y + ball.vy * 0.22, urgency: 1.05, sprint: true };
  }
  const ranked = rankedByBall(g, p.team);
  const rank = ranked.indexOf(p);
  const home = homeSpot(g, p);

  if (!ball.owner) {
    // Loose ball: closest man from each side goes, everyone else holds shape.
    if (rank === 0) {
      return { tx: ball.x + ball.vx * 0.2, ty: ball.y + ball.vy * 0.2, urgency: 1.06, sprint: true };
    }
    return { tx: home.x, ty: home.y, urgency: 0.82, sprint: false };
  }

  if (ball.owner.team !== p.team) {
    // Defending: the nearest press, the next screens the pass, rest goal-side.
    const pressers = p.team === 1 ? g.diff.press : 1;
    if (rank < pressers && p.id !== g.controlledId) {
      const lead = 0.16 * g.diff.aiReact;
      return {
        tx: ball.owner.x + ball.owner.vx * lead,
        ty: ball.owner.y + ball.owner.vy * lead,
        urgency: 1.02, sprint: rank === 0 && p.stamina > 0.25,
      };
    }
    const goal = ownGoal(g, p.team);
    return {
      tx: lerp(home.x, goal.x, 0.14), ty: lerp(home.y, ball.y, 0.18),
      urgency: 0.88, sprint: false,
    };
  }

  // Attacking off the ball: forwards stretch the pitch, midfielders offer
  // the angle, defenders stay home as insurance.
  if (p.role === 'FW' || (p.role === 'MF' && ballU(g, p.team) > 0.55)) {
    const ahead = pitchPoint(clamp(p.homeU + 0.24, 0, 0.94), p.homeV, g.dirs[p.team]);
    return { tx: ahead.x, ty: lerp(ahead.y, ball.y, 0.25), urgency: 0.95, sprint: p.stamina > 0.4 };
  }
  return { tx: home.x, ty: home.y, urgency: 0.85, sprint: false };
}

// Score a pass option: open lane, forward progress and a receiver in space.
export function passScore(g, from, to) {
  let score = 0;
  const dir = g.dirs[from.team];
  score += ((to.x - from.x) * dir) * 0.55; // reward playing forward
  score -= dist(from.x, from.y, to.x, to.y) * 0.16;
  let nearestOpp = Infinity;
  for (const o of g.players) {
    if (o.team === from.team) continue;
    nearestOpp = Math.min(nearestOpp, dist(to.x, to.y, o.x, o.y));
    // An opponent standing in the passing lane kills the option.
    const lane = pointSegmentDistance(o.x, o.y, from.x, from.y, to.x, to.y);
    if (lane < 34) score -= (34 - lane) * 3.2;
  }
  score += Math.min(nearestOpp, 190) * 0.42;
  if (to.role === 'GK') score -= 130;
  return score;
}

export function bestPass(g, from) {
  let best = null; let bestScore = -Infinity;
  for (const p of g.players) {
    if (p.team !== from.team || p === from) continue;
    const s = passScore(g, from, p);
    if (s > bestScore) { bestScore = s; best = p; }
  }
  return best;
}

export function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return dist(px, py, ax + dx * t, ay + dy * t);
}

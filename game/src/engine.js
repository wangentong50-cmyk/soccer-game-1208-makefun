// Match engine: players, ball physics, passing, shooting, tackling, pressing
// AI decisions, restarts (throw-ins, corners, goal kicks, free kicks),
// half-time, full-time, stats and commentary. Rendering lives in render.js.

import {
  PITCH, GOAL, FORMATION, NAMES, SKIN, HAIR, DIFFICULTIES, MATCH_LENGTHS,
  clamp, lerp, dist, norm, angleLerp, pitchPoint,
} from './config.js';
import { aiIntent, bestPass, passScore, goalMouth, nearestToBall, rankedByBall } from './ai.js';

const BASE_SPEED = 214;

function makePlayers() {
  const players = [];
  for (let team = 0; team < 2; team++) {
    FORMATION.forEach((f, i) => {
      players.push({
        id: team * 6 + i, team, role: f.role, number: f.number, pace: f.pace,
        name: NAMES[team][i], skin: SKIN[(i + team * 3) % SKIN.length],
        hair: HAIR[(i * 2 + team) % HAIR.length],
        homeU: f.u, homeV: f.v, x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0,
        angle: team === 0 ? 0 : Math.PI, stamina: 1, runPhase: Math.random() * 6,
        think: Math.random() * 0.4, tackleCd: 0, stumble: 0, diveT: 0, diveDir: 0,
        kickAnim: 0, holdT: 0, speedNow: 0,
      });
    });
  }
  return players;
}

function freshStats() {
  return [0, 1].map(() => ({ shots: 0, onTarget: 0, passes: 0, tackles: 0, saves: 0, fouls: 0 }));
}

export function createGame() {
  const g = {
    state: 'menu', stateT: 0, time: 0, paused: false, frozen: false,
    diffIndex: 1, diff: DIFFICULTIES[1], lengthIndex: 1,
    dirs: [1, -1], half: 1, clock: 0, score: [0, 0],
    players: makePlayers(),
    ball: {
      x: PITCH.cx, y: PITCH.cy, z: 0, vx: 0, vy: 0, vz: 0, owner: null,
      intendedFor: null, lastKicker: null, cooldown: 0, spin: 0, shotBy: null,
    },
    possession: null, possTime: [0, 0], stats: freshStats(), lastTouch: 0,
    controlledId: 5, charge: { active: false, power: 0 },
    banner: null, commentary: { text: 'Welcome to Emberfield — Comets in azure, Rovers in crimson.', t: 6 },
    particles: [], trail: [], shake: 0, excitement: 0.3, restart: null,
    kickoffTeam: 0, lastScorer: null, goalFlash: 0,
  };
  placeKickoff(g, 0);
  return g;
}

export function say(g, text, seconds = 4.2) {
  g.commentary = { text, t: seconds };
}

function banner(g, title, sub, seconds = 2.2) {
  g.banner = { title, sub, t: seconds, total: seconds };
}

export function placeKickoff(g, team) {
  g.kickoffTeam = team;
  for (const p of g.players) {
    const home = pitchPoint(p.homeU, p.homeV, g.dirs[p.team]);
    p.x = home.x; p.y = home.y; p.vx = 0; p.vy = 0;
    p.angle = g.dirs[p.team] > 0 ? 0 : Math.PI;
    p.stumble = 0; p.diveT = 0;
  }
  const striker = g.players[team * 6 + 5];
  striker.x = PITCH.cx - g.dirs[team] * 16;
  striker.y = PITCH.cy;
  const partner = g.players[team * 6 + 4];
  partner.x = PITCH.cx - g.dirs[team] * 54;
  partner.y = PITCH.cy + 42;
  g.ball.x = PITCH.cx; g.ball.y = PITCH.cy; g.ball.z = 0;
  g.ball.vx = 0; g.ball.vy = 0; g.ball.vz = 0;
  g.ball.owner = striker; g.ball.intendedFor = null; g.ball.shotBy = null;
  g.possession = team; g.lastTouch = team;
  if (team === 0) g.controlledId = striker.id;
}

export function startMatch(g, sound) {
  g.score = [0, 0]; g.stats = freshStats(); g.possTime = [0, 0];
  g.clock = 0; g.half = 1; g.dirs = [1, -1];
  g.diff = DIFFICULTIES[g.diffIndex];
  for (const p of g.players) p.stamina = 1;
  placeKickoff(g, 0);
  g.state = 'kickoff'; g.stateT = 1.7;
  banner(g, 'KICK OFF', 'Azure Comets vs Crimson Rovers — first half', 1.7);
  say(g, 'We are under way at Emberfield. Comets attack left to right.');
  if (sound) sound.whistle(1);
}

function toKickoff(g, team, sound, title, sub) {
  placeKickoff(g, team);
  g.state = 'kickoff'; g.stateT = 1.6;
  banner(g, title, sub, 1.6);
  if (sound) sound.whistle(1);
}

// ---------- kicking ----------

function kickBall(g, p, vx, vy, vz, opts = {}) {
  const b = g.ball;
  b.owner = null;
  b.vx = vx; b.vy = vy; b.vz = vz;
  b.intendedFor = opts.intendedFor || null;
  b.lastKicker = p; b.cooldown = 0.32;
  b.spin = opts.spin || 0;
  b.shotBy = opts.shot ? p.team : null;
  g.lastTouch = p.team;
  g.possession = null;
  p.kickAnim = 0.28;
  spawnParticles(g, b.x, b.y, 7, 'rgba(210,240,200,0.8)', 46);
}

export function passTo(g, p, receiver, through, sound) {
  const dir = g.dirs[p.team];
  let tx = receiver.x + receiver.vx * 0.32;
  let ty = receiver.y + receiver.vy * 0.32;
  if (through) {
    tx += dir * 118;
    ty += (receiver.y < PITCH.cy ? -1 : 1) * 26;
    tx = clamp(tx, PITCH.x + 30, PITCH.right - 30);
    ty = clamp(ty, PITCH.y + 34, PITCH.bottom - 34);
  }
  const d = dist(p.x, p.y, tx, ty);
  const speed = clamp(300 + d * 0.92, 350, through ? 720 : 650);
  const n = norm(tx - p.x, ty - p.y);
  const chip = d > 430 ? 150 : 0;
  kickBall(g, p, n.x * speed, n.y * speed, chip, { intendedFor: receiver });
  g.stats[p.team].passes++;
  if (sound) sound.thump(0.32);
  if (through) say(g, `Threaded through for ${receiver.name}! The crowd rises…`);
  else if (Math.random() < 0.16) say(g, `${p.name} keeps it moving, finding ${receiver.name}.`);
  if (p.team === 0) g.controlledId = receiver.id;
}

export function shoot(g, p, power, aim, sound) {
  const goal = goalMouth(g, p.team);
  let ty = goal.y + (p.y < goal.y ? 1 : -1) * GOAL.half * 0.68;
  if (aim && Math.abs(aim.x - goal.x) < 260) ty = clamp(aim.y, goal.y - GOAL.half - 26, goal.y + GOAL.half + 26);
  const pressure = nearestOpponent(g, p);
  const wobble = (Math.random() - 0.5) * (power > 0.86 ? 74 : 30) * (pressure < 70 ? 1.5 : 1);
  ty += wobble;
  const n = norm(goal.x - p.x, ty - p.y);
  const speed = 600 + power * 560;
  const vz = 60 + power * power * 330;
  const spin = clamp((ty - goal.y) / GOAL.half, -1, 1) * 130;
  kickBall(g, p, n.x * speed, n.y * speed, vz, { shot: true, spin });
  g.stats[p.team].shots++;
  if (Math.abs(ty - goal.y) < GOAL.half && power < 0.97) g.stats[p.team].onTarget++;
  g.excitement = Math.max(g.excitement, 0.85);
  if (sound) sound.thump(0.55 + power * 0.45);
  say(g, power > 0.8 ? `${p.name} lets fly from distance!` : `${p.name} shoots — keeper set…`);
}

function nearestOpponent(g, p) {
  let best = Infinity;
  for (const o of g.players) if (o.team !== p.team) best = Math.min(best, dist(p.x, p.y, o.x, o.y));
  return best;
}

function chooseReceiver(g, p, aimDir, through) {
  let best = null; let bestScore = -Infinity;
  for (const mate of g.players) {
    if (mate.team !== p.team || mate === p || mate.role === 'GK') continue;
    const n = norm(mate.x - p.x, mate.y - p.y);
    const align = aimDir ? n.x * aimDir.x + n.y * aimDir.y : 0;
    let score = align * 420 + passScore(g, p, mate) * 0.55;
    if (through) score += (mate.x - p.x) * g.dirs[p.team] * 0.5 + (mate.role === 'FW' ? 90 : 0);
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

// ---------- tackling ----------

export function tackle(g, p, slide, sound) {
  if (p.tackleCd > 0 || p.stumble > 0 || g.state !== 'play') return;
  const carrier = g.ball.owner;
  p.tackleCd = slide ? 1.15 : 0.8;
  p.kickAnim = 0.3;
  const reach = slide ? 74 : 54;
  if (!carrier || carrier.team === p.team) {
    // Lunge toward the loose ball.
    const n = norm(g.ball.x - p.x, g.ball.y - p.y);
    p.vx += n.x * (slide ? 330 : 220); p.vy += n.y * (slide ? 330 : 220);
    return;
  }
  const d = dist(p.x, p.y, carrier.x, carrier.y);
  const n = norm(carrier.x - p.x, carrier.y - p.y);
  p.vx += n.x * (slide ? 360 : 240); p.vy += n.y * (slide ? 360 : 240);
  p.angle = Math.atan2(n.y, n.x);
  if (sound) sound.tackle();
  if (d > reach || carrier.role === 'GK') {
    p.stumble = slide ? 0.75 : 0.42;
    spawnParticles(g, p.x, p.y, 8, 'rgba(190,230,170,0.75)', 60);
    return;
  }
  const fromBehind = Math.cos(carrier.angle) * n.x + Math.sin(carrier.angle) * n.y > 0.45;
  const foulChance = slide ? (fromBehind ? 0.42 : 0.16) : (fromBehind ? 0.18 : 0.05);
  if (Math.random() < foulChance) {
    g.stats[p.team].fouls++;
    say(g, `Foul by ${p.name}! The referee points for a free kick.`);
    if (sound) sound.whistle(1);
    setupRestart(g, carrier.team, carrier.x, carrier.y, 'FREE KICK',
      `${carrier.team === 0 ? 'Comets' : 'Rovers'} ball`, sound);
    return;
  }
  g.stats[p.team].tackles++;
  g.ball.owner = null; g.ball.intendedFor = null; g.ball.shotBy = null;
  g.ball.vx = n.x * 130 + (Math.random() - 0.5) * 90;
  g.ball.vy = n.y * 130 + (Math.random() - 0.5) * 90;
  g.ball.cooldown = 0.12; g.lastTouch = p.team; g.possession = null;
  carrier.stumble = 0.35;
  say(g, slide ? `Crunching slide from ${p.name} — won cleanly!` : `${p.name} nicks it away. Pressing pays off!`);
  spawnParticles(g, carrier.x, carrier.y, 10, 'rgba(220,245,205,0.85)', 72);
}

// ---------- restarts, goals, clock ----------

function setupRestart(g, team, x, y, title, sub, sound) {
  g.state = 'restart'; g.stateT = 1.45;
  g.restart = { team, x: clamp(x, PITCH.x + 18, PITCH.right - 18), y: clamp(y, PITCH.y + 18, PITCH.bottom - 18) };
  g.ball.owner = null; g.ball.intendedFor = null; g.ball.shotBy = null;
  g.ball.x = g.restart.x; g.ball.y = g.restart.y; g.ball.z = 0;
  g.ball.vx = 0; g.ball.vy = 0; g.ball.vz = 0;
  g.possession = null; g.charge.active = false;
  banner(g, title, sub, 1.45);
  if (sound && title !== 'FREE KICK') sound.whistle(1);
}

function takeRestart(g, sound) {
  const { team, x, y } = g.restart;
  let taker = nearestToBall(g, team, true);
  if (dist(x, PITCH.cx, x, y) > 0 && Math.abs(y - PITCH.cy) < 4 && (x < PITCH.x + 90 || x > PITCH.right - 90)) {
    taker = g.players[team * 6]; // goal kick belongs to the keeper
  }
  taker.x = x - g.dirs[team] * 14; taker.y = y;
  taker.angle = g.dirs[team] > 0 ? 0 : Math.PI;
  g.ball.owner = taker; g.possession = team; g.lastTouch = team;
  if (team === 0 && taker.role !== 'GK') g.controlledId = taker.id;
  g.state = 'play';
  if (sound) sound.whistle(1);
}

function goalScored(g, scorer, sound) {
  g.score[scorer]++;
  g.lastScorer = scorer;
  g.state = 'goal'; g.stateT = 3.1;
  g.goalFlash = 1; g.shake = scorer === 0 ? 7 : 4; g.excitement = 1;
  const name = g.ball.lastKicker ? g.ball.lastKicker.name : 'The striker';
  banner(g, 'GOAL!', `${name} scores — Comets ${g.score[0]}–${g.score[1]} Rovers`, 3.0);
  say(g, scorer === 0
    ? `GOAL for the Comets! ${name} sends Emberfield wild!`
    : `Goal for the Rovers. ${name} silences the home end.`, 5);
  if (sound) sound.goal();
  const colors = scorer === 0 ? ['#35b6ff', '#eaf6ff', '#ffd23f'] : ['#ff4757', '#f2ede4', '#ffd23f'];
  for (let i = 0; i < 130; i++) {
    g.particles.push({
      x: PITCH.cx + (Math.random() - 0.5) * 760, y: 60 + Math.random() * 80,
      vx: (Math.random() - 0.5) * 90, vy: 55 + Math.random() * 130,
      life: 2.2 + Math.random() * 1.4, maxLife: 3.4, size: 3 + Math.random() * 4,
      color: colors[i % colors.length], confetti: true, rot: Math.random() * 6,
    });
  }
}

function fullTime(g, sound) {
  g.state = 'fulltime'; g.stateT = 0; g.charge.active = false;
  if (sound) sound.whistle(3);
  const [a, b] = g.score;
  say(g, a === b ? 'Full time — honours even at Emberfield.'
    : `Full time — ${a > b ? 'Azure Comets' : 'Crimson Rovers'} take the derby ${Math.max(a, b)}–${Math.min(a, b)}!`, 8);
}

function advanceClock(g, dt, sound) {
  const rate = 5400 / (MATCH_LENGTHS[g.lengthIndex] * 60);
  g.clock += dt * rate;
  if (g.half === 1 && g.clock >= 2700) {
    g.clock = 2700; g.half = 2; g.dirs = [-1, 1];
    for (const p of g.players) p.stamina = Math.min(1, p.stamina + 0.3);
    toKickoff(g, 1, sound, 'SECOND HALF', 'Teams change ends — Rovers kick off');
    say(g, 'Second half. Comets now attack right to left.');
    return true;
  }
  if (g.clock >= 5400) {
    g.clock = 5400;
    fullTime(g, sound);
    return true;
  }
  return false;
}

// ---------- particles ----------

export function spawnParticles(g, x, y, count, color, speed) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    g.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 18,
      life: 0.4 + Math.random() * 0.4, maxLife: 0.8, size: 2 + Math.random() * 2.5,
      color, confetti: false, rot: 0,
    });
  }
}

function updateParticles(g, dt) {
  for (const pt of g.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    if (pt.confetti) { pt.vy += 26 * dt; pt.vx += Math.sin(g.time * 3 + pt.rot) * 22 * dt; pt.rot += dt * 5; }
    else pt.vy += 60 * dt;
  }
  g.particles = g.particles.filter((pt) => pt.life > 0);
}

// ---------- player movement ----------

function movePlayer(g, p, tx, ty, urgency, sprint, dt) {
  let speed = BASE_SPEED * p.pace * urgency;
  if (p.team === 1) speed *= g.diff.aiSpeed;
  else if (p.id !== g.controlledId) speed *= 0.97;
  speed *= 0.8 + 0.2 * p.stamina;
  const wantSprint = sprint && p.stamina > 0.04 && p.stumble <= 0;
  if (wantSprint) { speed *= 1.36; p.stamina = Math.max(0, p.stamina - dt * 0.15); }
  else p.stamina = Math.min(1, p.stamina + dt * (p.speedNow < 40 ? 0.085 : 0.042));
  if (p.stumble > 0) speed *= 0.32;
  if (g.charge.active && p.id === g.controlledId) speed *= 0.45;

  const dx = tx - p.x; const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const arrive = clamp(d / 46, 0, 1);
  const dvx = d > 2 ? (dx / d) * speed * arrive : 0;
  const dvy = d > 2 ? (dy / d) * speed * arrive : 0;
  const blend = 1 - Math.exp(-dt * 7.5);
  p.vx = lerp(p.vx, dvx, blend);
  p.vy = lerp(p.vy, dvy, blend);
  p.x += p.vx * dt; p.y += p.vy * dt;
  p.speedNow = Math.hypot(p.vx, p.vy);
  if (p.speedNow > 26) {
    p.angle = angleLerp(p.angle, Math.atan2(p.vy, p.vx), 1 - Math.exp(-dt * 10));
    p.runPhase += dt * p.speedNow * 0.055;
  }
  p.x = clamp(p.x, PITCH.x - 30, PITCH.right + 30);
  p.y = clamp(p.y, PITCH.y - 22, PITCH.bottom + 22);
}

function separatePlayers(g) {
  for (let i = 0; i < g.players.length; i++) {
    for (let j = i + 1; j < g.players.length; j++) {
      const a = g.players[i]; const b = g.players[j];
      const dx = b.x - a.x; const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 27) {
        const push = (27 - d) / 2;
        const nx = dx / d; const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
      }
    }
  }
}

// ---------- AI decisions ----------

function aiDecide(g, p, dt, sound) {
  p.think -= dt;
  const ball = g.ball;
  // Opponent pressers lunge when close enough to win it.
  if (p.team === 1 && ball.owner && ball.owner.team === 0 && p.role !== 'GK') {
    const d = dist(p.x, p.y, ball.owner.x, ball.owner.y);
    if (d < 50 && p.tackleCd <= 0 && Math.random() < dt * 2.6 * g.diff.aiReact) {
      tackle(g, p, Math.random() < 0.3, sound);
      return;
    }
  }
  if (ball.owner !== p || p.think > 0) return;
  p.think = 0.34 + Math.random() * 0.3;
  p.holdT += 0.4;
  const goal = goalMouth(g, p.team);
  const goalDist = dist(p.x, p.y, goal.x, goal.y);
  if (p.role === 'GK') {
    if (p.holdT > 1.1) {
      const target = bestPass(g, p);
      if (target) passTo(g, p, target, goalDist > 500, sound);
      p.holdT = 0;
    }
    return;
  }
  const pressure = nearestOpponent(g, p);
  const shootingLane = Math.abs(p.y - PITCH.cy) < 230;
  if (goalDist < 350 && shootingLane && Math.random() < g.diff.aiShot) {
    shoot(g, p, clamp(1.05 - goalDist / 520, 0.35, 0.92), null, sound);
  } else if (pressure < 92 || Math.random() < 0.3) {
    const target = bestPass(g, p);
    if (target && target.role !== 'GK') {
      const through = Math.random() < 0.28 && target.role === 'FW';
      passTo(g, p, target, through, sound);
    }
  }
}

// ---------- ball ----------

function gainPossession(g, p, sound) {
  const b = g.ball;
  const wasShot = b.shotBy !== null && b.shotBy !== p.team;
  b.owner = p; b.intendedFor = null; b.shotBy = null;
  b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0; b.spin = 0;
  g.possession = p.team; g.lastTouch = p.team;
  p.holdT = 0; p.think = 0.45;
  if (wasShot && p.role === 'GK') {
    g.stats[p.team].saves++;
    say(g, `Held by ${p.name}! Safe hands under pressure.`);
    if (sound) sound.save();
  }
  if (p.team === 0 && p.role !== 'GK') g.controlledId = p.id;
}

function keeperSaveCheck(g, sound) {
  const b = g.ball;
  if (b.owner || b.shotBy === null) return false;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed < 360) return false;
  for (const p of g.players) {
    if (p.role !== 'GK' || p.team === b.shotBy) continue;
    const reach = (p.team === 1 ? 62 * g.diff.keeper : 66);
    const d = dist(p.x, p.y, b.x, b.y);
    const headingToGoal = (g.dirs[p.team] > 0 && b.vx < 0) || (g.dirs[p.team] < 0 && b.vx > 0);
    if (headingToGoal && d < reach && b.z < 46) {
      p.diveT = 0.55;
      p.diveDir = b.y >= p.y ? 1 : -1;
      const away = norm(g.dirs[p.team] * 0.85, (b.y - PITCH.cy) / 130 + (Math.random() - 0.5) * 0.7);
      b.vx = away.x * speed * 0.42;
      b.vy = away.y * speed * 0.42;
      b.vz = 130; b.spin = 0; b.shotBy = null; b.cooldown = 0.25;
      g.lastTouch = p.team;
      g.stats[p.team].saves++;
      g.excitement = 1;
      say(g, `What a save by ${p.name}! Fingertips turn it away!`);
      if (sound) sound.save();
      spawnParticles(g, b.x, b.y, 12, 'rgba(255,255,255,0.9)', 90);
      return true;
    }
  }
  return false;
}

function postCollision(g, sound) {
  const b = g.ball;
  const posts = [
    [PITCH.x, PITCH.cy - GOAL.half], [PITCH.x, PITCH.cy + GOAL.half],
    [PITCH.right, PITCH.cy - GOAL.half], [PITCH.right, PITCH.cy + GOAL.half],
  ];
  for (const [px, py] of posts) {
    const d = dist(b.x, b.y, px, py);
    if (d < 13 && b.z < GOAL.barHeight) {
      const n = norm(b.x - px, b.y - py);
      const dot = b.vx * n.x + b.vy * n.y;
      if (dot < 0) {
        b.vx -= 1.72 * dot * n.x;
        b.vy -= 1.72 * dot * n.y;
        b.shotBy = null;
        say(g, 'Off the woodwork! So close — the frame is still shaking.');
        if (sound) sound.post();
        g.excitement = 1;
      }
    }
  }
}

function boundsCheck(g, sound) {
  const b = g.ball;
  if (b.owner) return;
  const inMouth = Math.abs(b.y - PITCH.cy) < GOAL.half - 4;
  if (b.x < PITCH.x - 8 || b.x > PITCH.right + 8) {
    const left = b.x < PITCH.cx;
    const defendingTeam = g.dirs[0] > 0 ? (left ? 0 : 1) : (left ? 1 : 0);
    const attackingTeam = 1 - defendingTeam;
    if (inMouth && b.z < GOAL.barHeight) { goalScored(g, attackingTeam, sound); return; }
    if (Math.abs(b.x - (left ? PITCH.x : PITCH.right)) > 16) {
      if (g.lastTouch === defendingTeam) {
        const cy = b.y < PITCH.cy ? PITCH.y + 20 : PITCH.bottom - 20;
        say(g, `Corner to the ${attackingTeam === 0 ? 'Comets' : 'Rovers'} — bodies into the box.`);
        setupRestart(g, attackingTeam, left ? PITCH.x + 20 : PITCH.right - 20, cy, 'CORNER',
          `${attackingTeam === 0 ? 'Comets' : 'Rovers'} to swing it in`, sound);
      } else {
        say(g, 'Over the bar! Goal kick, and a moment to breathe.');
        setupRestart(g, defendingTeam, left ? PITCH.x + 74 : PITCH.right - 74, PITCH.cy,
          'GOAL KICK', `${defendingTeam === 0 ? 'Comets' : 'Rovers'} ball`, sound);
      }
    }
    return;
  }
  if (b.y < PITCH.y - 10 || b.y > PITCH.bottom + 10) {
    const team = 1 - g.lastTouch;
    say(g, `Throw-in to the ${team === 0 ? 'Comets' : 'Rovers'}.`);
    setupRestart(g, team, clamp(b.x, PITCH.x + 60, PITCH.right - 60),
      b.y < PITCH.cy ? PITCH.y + 20 : PITCH.bottom - 20, 'THROW-IN',
      `${team === 0 ? 'Comets' : 'Rovers'} ball`, sound);
  }
}

function updateBall(g, dt, sound) {
  const b = g.ball;
  b.cooldown = Math.max(0, b.cooldown - dt);
  if (b.owner) {
    const p = b.owner;
    const push = p.speedNow > 250 ? 34 : 25;
    const bob = Math.sin(g.time * 9 + p.id) * 3;
    const fx = Math.cos(p.angle); const fy = Math.sin(p.angle);
    b.x = p.x + fx * push - fy * bob;
    b.y = p.y + fy * push + fx * bob;
    b.z = 0; b.vx = p.vx; b.vy = p.vy;
    g.possTime[p.team] += dt;
    return;
  }
  // Curve, drag, gravity and bounce.
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 1 && b.spin) {
    b.vx += (-b.vy / speed) * b.spin * dt;
    b.vy += (b.vx / speed) * b.spin * dt;
    b.spin *= Math.exp(-dt * 1.4);
  }
  const drag = b.z > 1 ? 0.12 : 0.85;
  const keep = Math.exp(-dt * drag);
  b.vx *= keep; b.vy *= keep;
  b.x += b.vx * dt; b.y += b.vy * dt;
  if (b.z > 0 || b.vz > 0) {
    b.z += b.vz * dt;
    b.vz -= 880 * dt;
    if (b.z <= 0) {
      b.z = 0;
      if (Math.abs(b.vz) > 120 && sound) sound.bounce();
      b.vz = Math.abs(b.vz) > 90 ? -b.vz * 0.42 : 0;
    }
  }
  if (speed > 430) {
    g.trail.push({ x: b.x, y: b.y, z: b.z, life: 0.22 });
    if (g.trail.length > 26) g.trail.shift();
  }
  postCollision(g, sound);
  if (keeperSaveCheck(g, sound)) return;
  boundsCheck(g, sound);
  if (g.state !== 'play') return;
  // Pickups and interceptions.
  if (b.cooldown <= 0 && b.z < 30) {
    const nowSpeed = Math.hypot(b.vx, b.vy);
    let best = null; let bestD = Infinity;
    for (const p of g.players) {
      if (p.stumble > 0.25) continue;
      const reach = p.role === 'GK' ? 34 : 22;
      const d = dist(p.x, p.y, b.x, b.y);
      const limit = b.intendedFor === p ? 30 : reach;
      if (d < limit && d < bestD) { best = p; bestD = d; }
    }
    if (best) {
      const controlLimit = best.role === 'GK' ? 620 : (b.intendedFor === best ? 780 : 540);
      if (nowSpeed < controlLimit) {
        if (b.intendedFor && b.intendedFor.team !== best.team && best.role !== 'GK') {
          say(g, `Intercepted by ${best.name}! The lane was read early.`);
        }
        gainPossession(g, best, sound);
      } else if (best.role !== 'GK' && Math.random() < 0.5) {
        // Too hot to control: it deflects loose.
        b.vx *= -0.28; b.vy = (Math.random() - 0.5) * 260;
        b.intendedFor = null; b.shotBy = null; b.cooldown = 0.18;
        g.lastTouch = best.team;
      }
    }
  }
}

// ---------- actions from input ----------

export function handleAction(g, ev, input, sound) {
  if (g.state !== 'play') return;
  const me = g.players[g.controlledId];
  const owner = g.ball.owner;
  const move = input.moveVector();
  let aimDir = null;
  if (ev.aim) aimDir = norm(ev.aim.x - me.x, ev.aim.y - me.y);
  else if (move.mag > 0.2) aimDir = norm(move.x, move.y);
  else if (input.mouse.seen) aimDir = norm(input.mouse.x - me.x, input.mouse.y - me.y);

  if (ev.type === 'pass') {
    if (owner && owner.team === 0) {
      const receiver = chooseReceiver(g, owner, aimDir, false);
      if (receiver) passTo(g, owner, receiver, false, sound);
    } else if (owner) tackle(g, me, false, sound);
    else switchPlayer(g);
  } else if (ev.type === 'through') {
    if (owner && owner.team === 0) {
      const receiver = chooseReceiver(g, owner, aimDir, true);
      if (receiver) passTo(g, owner, receiver, true, sound);
    } else if (owner) tackle(g, me, false, sound);
  } else if (ev.type === 'tackle') {
    if (!owner || owner.team !== 0) tackle(g, me, false, sound);
  } else if (ev.type === 'shootDown') {
    if (owner && owner.team === 0) { g.charge.active = true; g.charge.power = 0.08; }
    else if (owner) tackle(g, me, true, sound);
    else tackle(g, me, true, sound);
  } else if (ev.type === 'shootUp') {
    if (g.charge.active && owner && owner.team === 0) {
      const aim = input.mouse.seen ? { x: input.mouse.x, y: input.mouse.y } : null;
      shoot(g, owner, Math.max(0.18, g.charge.power), aim, sound);
    }
    g.charge.active = false; g.charge.power = 0;
  } else if (ev.type === 'switch') {
    switchPlayer(g);
  }
}

export function switchPlayer(g) {
  const ranked = rankedByBall(g, 0);
  const idx = ranked.findIndex((p) => p.id === g.controlledId);
  const next = ranked[(idx + 1) % Math.min(3, ranked.length)] || ranked[0];
  if (next) g.controlledId = next.id;
}

function autoSwitch(g) {
  const owner = g.ball.owner;
  if (owner && owner.team === 0 && owner.role !== 'GK') { g.controlledId = owner.id; return; }
  if (g.ball.intendedFor && g.ball.intendedFor.team === 0 && g.ball.intendedFor.role !== 'GK') {
    g.controlledId = g.ball.intendedFor.id; return;
  }
  const me = g.players[g.controlledId];
  if (!me || me.role === 'GK') {
    const near = nearestToBall(g, 0);
    if (near) g.controlledId = near.id;
  }
}

// ---------- main update ----------

export function update(g, dt, input, sound) {
  g.time += dt;
  updateParticles(g, dt);
  for (const t of g.trail) t.life -= dt;
  g.trail = g.trail.filter((t) => t.life > 0);
  g.shake = Math.max(0, g.shake - dt * 16);
  g.goalFlash = Math.max(0, g.goalFlash - dt * 0.5);
  if (g.banner) { g.banner.t -= dt; if (g.banner.t <= 0) g.banner = null; }
  if (g.commentary.t > 0) g.commentary.t -= dt;
  const danger = g.ball.owner ? 0.35 + Math.abs(g.ball.x - PITCH.cx) / PITCH.w * 0.5 : 0.45;
  g.excitement = lerp(g.excitement, g.state === 'goal' ? 1 : danger, dt * 1.6);
  if (sound) sound.setExcitement(g.excitement);
  if (g.frozen || g.paused) return;

  for (const p of g.players) {
    p.tackleCd = Math.max(0, p.tackleCd - dt);
    p.stumble = Math.max(0, p.stumble - dt);
    p.diveT = Math.max(0, p.diveT - dt);
    p.kickAnim = Math.max(0, p.kickAnim - dt);
  }

  if (g.state === 'menu' || g.state === 'fulltime') {
    for (const p of g.players) {
      const home = pitchPoint(p.homeU, p.homeV, g.dirs[p.team]);
      movePlayer(g, p, home.x, home.y + Math.sin(g.time * 1.4 + p.id * 1.7) * 5, 0.4, false, dt);
    }
    separatePlayers(g);
    return;
  }

  if (g.state === 'kickoff' || g.state === 'restart' || g.state === 'goal') {
    g.stateT -= dt;
    for (const p of g.players) {
      if (g.state === 'goal') {
        const celebrate = p.team === g.lastScorer;
        movePlayer(g, p, p.x, p.y + (celebrate ? Math.sin(g.time * 9 + p.id) * 3 : 0), 0.25, false, dt);
      } else {
        const intent = aiIntent(g, p);
        const isTaker = g.state === 'restart' && g.restart
          && p === nearestToBall(g, g.restart.team, true);
        if (isTaker) movePlayer(g, p, g.restart.x - g.dirs[p.team] * 16, g.restart.y, 1, false, dt);
        else movePlayer(g, p, intent.tx, intent.ty, intent.urgency * 0.8, false, dt);
      }
    }
    separatePlayers(g);
    if (g.state === 'goal') {
      // Let the ball settle in the net.
      g.ball.vx *= Math.exp(-dt * 3.2); g.ball.vy *= Math.exp(-dt * 3.2);
      g.ball.x += g.ball.vx * dt; g.ball.y += g.ball.vy * dt;
      g.ball.z = Math.max(0, g.ball.z - dt * 60);
    }
    if (g.stateT <= 0) {
      if (g.state === 'kickoff') { g.state = 'play'; if (sound) sound.whistle(1); }
      else if (g.state === 'restart') takeRestart(g, sound);
      else if (g.state === 'goal') {
        if (g.clock >= 5399) fullTime(g, sound);
        else toKickoff(g, 1 - g.lastScorer, sound, 'KICK OFF',
          `${g.lastScorer === 0 ? 'Rovers' : 'Comets'} to restart`);
      }
    }
    return;
  }

  if (g.state !== 'play') return;
  if (advanceClock(g, dt, sound)) return;
  autoSwitch(g);
  if (g.charge.active) g.charge.power = clamp(g.charge.power + dt * 1.25, 0, 1);

  const move = input.moveVector();
  for (const p of g.players) {
    if (p.id === g.controlledId) {
      const tx = p.x + move.x * 220;
      const ty = p.y + move.y * 220;
      movePlayer(g, p, tx, ty, move.mag > 0.05 ? 1 : 0.0, input.sprint, dt);
      if (move.mag <= 0.05) { p.vx *= Math.exp(-dt * 8); p.vy *= Math.exp(-dt * 8); }
    } else {
      const intent = aiIntent(g, p);
      movePlayer(g, p, intent.tx, intent.ty, intent.urgency, intent.sprint, dt);
    }
  }
  separatePlayers(g);
  for (const p of g.players) {
    if (p.id !== g.controlledId) aiDecide(g, p, dt, sound);
    if (g.state !== 'play') return;
  }
  updateBall(g, dt, sound);
}

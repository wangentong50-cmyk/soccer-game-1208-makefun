// Deterministic staged moments for screenshots (?shot=cover|menu|goal|fulltime).
// Each is a real match state rendered by the game's own code: a late attacking
// move with the shot away, the menu over the pitch, a goal celebration and the
// full-time stats. The match is frozen so the frame is stable.

import { PITCH, pitchPoint } from './config.js';
import { say } from './engine.js';

function setPlayer(g, id, u, v, angle) {
  const p = g.players[id];
  const spot = pitchPoint(u, v, g.dirs[p.team]);
  p.x = spot.x; p.y = spot.y; p.vx = 0; p.vy = 0;
  p.angle = angle ?? (g.dirs[p.team] > 0 ? 0 : Math.PI);
  p.runPhase = id * 1.37;
  p.speedNow = 150;
  return p;
}

function spreadTeams(g) {
  // Comets (0-5) pushing up, Rovers (6-11) defending their box.
  setPlayer(g, 0, 0.10, 0.52);
  setPlayer(g, 1, 0.34, 0.24);
  setPlayer(g, 2, 0.36, 0.76);
  setPlayer(g, 3, 0.58, 0.30);
  setPlayer(g, 4, 0.66, 0.68);
  setPlayer(g, 5, 0.80, 0.46);
  setPlayer(g, 6, 0.06, 0.50);
  setPlayer(g, 7, 0.20, 0.34);
  setPlayer(g, 8, 0.22, 0.66);
  setPlayer(g, 9, 0.38, 0.44);
  setPlayer(g, 10, 0.42, 0.72);
  setPlayer(g, 11, 0.55, 0.50);
}

export function stageShot(g, name) {
  g.frozen = true;
  g.dirs = [1, -1];
  g.half = 1;
  g.diffIndex = 1;
  spreadTeams(g);

  if (name === 'menu') {
    g.state = 'menu';
    g.score = [0, 0]; g.clock = 0;
    g.ball.owner = g.players[5];
    g.ball.x = PITCH.cx; g.ball.y = PITCH.cy;
    g.players[5].x = PITCH.cx - 18; g.players[5].y = PITCH.cy;
    return;
  }

  if (name === 'goal') {
    g.state = 'goal';
    g.stateT = 2.6;
    g.score = [3, 1]; g.clock = 43 * 60 + 12;
    g.lastScorer = 0;
    g.excitement = 1;
    g.banner = { title: 'GOAL!', sub: 'Finn Marlow scores — Comets 3–1 Rovers', t: 2.6, total: 3.0 };
    say(g, 'GOAL for the Comets! Finn Marlow sends Emberfield wild!', 6);
    g.ball.owner = null;
    g.ball.x = PITCH.right + 18; g.ball.y = PITCH.cy - 26; g.ball.z = 8;
    g.ball.lastKicker = g.players[5];
    g.players[6].diveT = 0.5; g.players[6].diveDir = -1;
    const colors = ['#35b6ff', '#eaf6ff', '#ffd23f'];
    for (let i = 0; i < 110; i++) {
      g.particles.push({
        x: 180 + ((i * 173) % 920), y: 70 + ((i * 97) % 300),
        vx: 0, vy: 0, life: 3, maxLife: 3, size: 4 + (i % 4),
        color: colors[i % 3], confetti: true, rot: i * 0.7,
      });
    }
    g.possTime = [318, 204];
    return;
  }

  if (name === 'fulltime') {
    g.state = 'fulltime';
    g.score = [3, 1]; g.clock = 5400; g.half = 2;
    g.stats[0] = { shots: 11, onTarget: 7, passes: 84, tackles: 9, saves: 4, fouls: 3 };
    g.stats[1] = { shots: 8, onTarget: 5, passes: 71, tackles: 11, saves: 5, fouls: 5 };
    g.possTime = [318, 204];
    g.ball.owner = g.players[5];
    g.ball.x = PITCH.cx + 26; g.ball.y = PITCH.cy;
    say(g, 'Full time — Azure Comets take the derby 3–1!', 8);
    return;
  }

  // Cover: 38th minute, Comets lead 2–1, Marlow's shot is on its way and the
  // Rovers keeper is at full stretch. Whole pitch, both goals, clock visible.
  g.state = 'play';
  g.score = [2, 1];
  g.clock = 37 * 60 + 32;
  g.excitement = 0.92;
  g.controlledId = 5;
  g.players[5].stamina = 0.62;
  g.players[5].kickAnim = 0.18;
  g.players[6].diveT = 0.5;
  g.players[6].diveDir = 1;
  g.players[6].y = PITCH.cy + 30;
  g.ball.owner = null;
  g.ball.lastKicker = g.players[5];
  g.ball.shotBy = 0;
  const shooter = g.players[5];
  g.ball.x = shooter.x + 150;
  g.ball.y = shooter.y - 34;
  g.ball.z = 17;
  g.ball.vx = 760; g.ball.vy = -120;
  for (let i = 1; i <= 7; i++) {
    g.trail.push({
      x: g.ball.x - i * 26, y: g.ball.y + i * 4.4, z: 17 - i * 1.6, life: 0.22 - i * 0.02,
    });
  }
  g.possTime = [286, 191];
  say(g, 'Marlow lets fly — the keeper is at full stretch!', 6);
}

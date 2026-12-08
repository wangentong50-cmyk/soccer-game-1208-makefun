// Deterministic staged moments for screenshots
// (?shot=cover|buildup|goal|fulltime|menu). Each is a real match state
// rendered by the game's own broadcast camera: a shot flying toward the top
// corner with the keeper at full stretch, an attacking build-up with passing
// lanes, pressing defenders and a charging shot, a goal celebration, and the
// full-time stats. The match is frozen so the frame is stable.

import { PITCH, pitchPoint } from './config.js';
import { say } from './engine.js';

function setPlayer(g, id, u, v, angle) {
  const p = g.players[id];
  const spot = pitchPoint(u, v, g.dirs[p.team]);
  p.x = spot.x; p.y = spot.y; p.vx = 0; p.vy = 0;
  p.angle = angle ?? (g.dirs[p.team] > 0 ? 0 : Math.PI);
  p.runPhase = id * 1.37;
  p.speedNow = 170;
  p.diveT = 0; p.kickAnim = 0; p.stumble = 0;
  return p;
}

function spreadTeams(g) {
  // Comets (0-5) pushing up, Rovers (6-11) defending their box. Players sit
  // in the near two-thirds where the broadcast camera makes them largest.
  setPlayer(g, 0, 0.10, 0.55); // Comets keeper
  setPlayer(g, 1, 0.32, 0.30);
  setPlayer(g, 2, 0.34, 0.78);
  setPlayer(g, 3, 0.56, 0.36);
  setPlayer(g, 4, 0.64, 0.70);
  setPlayer(g, 5, 0.79, 0.58); // Marlow, the striker
  setPlayer(g, 6, 0.055, 0.50); // Rovers keeper
  setPlayer(g, 7, 0.19, 0.36);
  setPlayer(g, 8, 0.21, 0.70);
  setPlayer(g, 9, 0.37, 0.48);
  setPlayer(g, 10, 0.42, 0.80);
  setPlayer(g, 11, 0.56, 0.62);
}

export function stageShot(g, name) {
  g.frozen = true;
  g.dirs = [1, -1];
  g.half = 1;
  g.diffIndex = 1;
  g.charge = { active: false, power: 0 };
  g.trail = [];
  g.particles = [];
  g.banner = null;
  spreadTeams(g);

  if (name === 'menu') {
    g.state = 'menu';
    g.score = [0, 0]; g.clock = 0;
    g.ball.owner = g.players[5];
    g.players[5].x = PITCH.cx + 262; g.players[5].y = PITCH.cy + 92;
    g.ball.x = PITCH.cx + 290; g.ball.y = PITCH.cy + 104; g.ball.z = 0;
    say(g, 'Welcome to Emberfield — Comets in azure, Rovers in crimson.', 6);
    return;
  }

  if (name === 'buildup') {
    // Attacking organisation: Brandt carries it, Marlow runs ahead as the
    // highlighted pass, two Rovers press, and the shot is charging.
    g.state = 'play';
    g.score = [1, 1];
    g.clock = 31 * 60 + 47;
    g.excitement = 0.78;
    setPlayer(g, 4, 0.60, 0.66); // Brandt on the ball, near side
    setPlayer(g, 5, 0.83, 0.44); // Marlow making the run
    setPlayer(g, 3, 0.52, 0.34); // Okafor offering the switch
    setPlayer(g, 9, 0.34, 0.50); // Rovers presser, goal-side
    setPlayer(g, 11, 0.26, 0.86); // second presser closing in
    setPlayer(g, 7, 0.13, 0.30); // marking Marlow
    g.controlledId = 4;
    const carrier = g.players[4];
    carrier.stamina = 0.74;
    g.ball.owner = carrier;
    g.ball.x = carrier.x + 32; g.ball.y = carrier.y + 14; g.ball.z = 0;
    g.charge = { active: true, power: 0.58 };
    g.possTime = [214, 168];
    say(g, 'Brandt drives forward — Marlow is making the run, Rovers press in pairs!', 6);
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
    // Scorers celebrate in the near foreground; Rovers stand dejected.
    setPlayer(g, 5, 0.74, 0.72);
    setPlayer(g, 4, 0.66, 0.82);
    setPlayer(g, 3, 0.62, 0.58);
    setPlayer(g, 2, 0.44, 0.80);
    for (const id of [7, 8, 9, 10, 11]) g.players[id].speedNow = 0;
    g.ball.owner = null;
    g.ball.x = PITCH.right + 20; g.ball.y = PITCH.cy - 30; g.ball.z = 10;
    g.ball.lastKicker = g.players[5];
    g.players[6].diveT = 0.5; g.players[6].diveDir = -1;
    g.players[6].y = PITCH.cy - 22;
    const colors = ['#35b6ff', '#eaf6ff', '#ffd23f'];
    for (let i = 0; i < 130; i++) {
      g.particles.push({
        x: 140 + ((i * 173) % 1000), y: 60 + ((i * 97) % 380),
        vx: 0, vy: 0, life: 3, maxLife: 3, size: 5 + (i % 5),
        color: colors[i % 3], confetti: true, rot: i * 0.7,
      });
    }
    g.possTime = [318, 204];
    return;
  }

  if (name === 'fulltime') {
    g.state = 'fulltime';
    g.score = [3, 1]; g.clock = 5400; g.half = 2;
    g.lastScorer = 0;
    g.excitement = 0.9;
    g.stats[0] = { shots: 11, onTarget: 7, passes: 84, tackles: 9, saves: 4, fouls: 3 };
    g.stats[1] = { shots: 8, onTarget: 5, passes: 71, tackles: 11, saves: 5, fouls: 5 };
    g.possTime = [318, 204];
    setPlayer(g, 5, 0.30, 0.78);
    setPlayer(g, 4, 0.22, 0.62);
    g.ball.owner = null;
    g.ball.x = PITCH.cx - 300; g.ball.y = PITCH.cy + 150; g.ball.z = 0;
    say(g, 'Full time — Azure Comets take the derby 3–1!', 8);
    return;
  }

  // Cover: 38th minute, Comets lead 2–1, Marlow's shot is flying toward the
  // top corner and the Rovers keeper is at full stretch. Whole pitch, both
  // goals, scorebug and clock in frame, players large in the near half.
  g.state = 'play';
  g.score = [2, 1];
  g.clock = 37 * 60 + 32;
  g.excitement = 0.95;
  g.controlledId = 5;
  const shooter = g.players[5];
  const keeper = g.players[6];
  keeper.diveT = 0.5;
  keeper.diveDir = -1;
  keeper.y = PITCH.cy - 20;
  setPlayer(g, 5, 0.80, 0.62);
  shooter.stamina = 0.62; shooter.kickAnim = 0.18;
  setPlayer(g, 8, 0.24, 0.84);
  g.ball.owner = null;
  g.ball.lastKicker = shooter;
  g.ball.shotBy = 0;
  g.ball.x = PITCH.right - 148;
  g.ball.y = PITCH.cy - 40;
  g.ball.z = 26;
  g.ball.vx = 760; g.ball.vy = -120;
  for (let i = 1; i <= 6; i++) {
    g.trail.push({
      x: g.ball.x - i * 27, y: g.ball.y + i * 5.5, z: 26 - i * 2.4, life: 3 - i * 0.1,
    });
  }
  g.possTime = [286, 191];
  say(g, 'Marlow lets fly — top corner bound, keeper at full stretch!', 6);
}

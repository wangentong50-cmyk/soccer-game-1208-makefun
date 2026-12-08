// Canvas rendering: floodlit stadium, striped pitch with full markings,
// animated players in readable kits, ball with height and trail, scoreboard
// with clock, commentary ticker, menus and full-time stats. No image assets.

import {
  VIEW, PITCH, GOAL, TEAMS, DIFFICULTIES, MATCH_LENGTHS, MENU_UI,
  clamp, formatClock,
} from './config.js';

const FONT = '"Segoe UI", Arial, Helvetica, sans-serif';
const DISPLAY = '"Arial Black", "Segoe UI", Arial, sans-serif';

// Deterministic crowd so every frame (and screenshot) is stable.
const CROWD = [];
{
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const palette = ['#aebfd2', '#5d84a8', '#b06a72', '#c2ab72', '#74a887', '#9690b4', '#c9c2b2'];
  for (let i = 0; i < 1150; i++) {
    const top = rnd() < 0.52;
    CROWD.push({
      x: 18 + rnd() * (VIEW.w - 36),
      y: top ? 8 + rnd() * 68 : VIEW.h - 52 + rnd() * 44,
      r: 1.7 + rnd() * 1.7, c: palette[Math.floor(rnd() * palette.length)],
      phase: rnd() * Math.PI * 2,
    });
  }
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(ctx, str, x, y, size, color, align = 'center', weight = 700, font = FONT) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawGame(ctx, g, input) {
  ctx.save();
  if (g.shake > 0) {
    ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
  }
  drawStadium(ctx, g);
  drawPitch(ctx, g);
  drawTrail(ctx, g);
  const sorted = [...g.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, g, p);
  drawBall(ctx, g);
  drawParticles(ctx, g);
  ctx.restore();

  if (g.goalFlash > 0) {
    ctx.fillStyle = `rgba(255,255,240,${g.goalFlash * 0.28})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  drawHud(ctx, g, input);
  if (g.state === 'menu') drawMenu(ctx, g);
  if (g.state === 'fulltime') drawFullTime(ctx, g);
  if (g.banner && g.state !== 'menu') drawBanner(ctx, g);
  if (g.paused) drawPaused(ctx);
  drawTouchControls(ctx, g, input);
}

function drawStadium(ctx, g) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#0a1626');
  grad.addColorStop(0.16, '#12283f');
  grad.addColorStop(0.86, '#12283f');
  grad.addColorStop(1, '#081220');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Stands with a bouncing crowd that reacts to the match.
  ctx.fillStyle = '#16293f';
  ctx.fillRect(0, 0, VIEW.w, 92);
  ctx.fillRect(0, VIEW.h - 64, VIEW.w, 64);
  const bounce = 1 + g.excitement * 3.2;
  for (const fan of CROWD) {
    const y = fan.y + Math.sin(g.time * 6 + fan.phase) * bounce * 0.45;
    ctx.fillStyle = fan.c;
    ctx.beginPath();
    ctx.arc(fan.x, y, fan.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Advertising boards.
  const boards = ['EMBERFIELD', 'COMETS', 'DERBY DAY', 'ROVERS', 'EMBERFIELD', 'DERBY DAY'];
  boards.forEach((label, i) => {
    const x = 40 + i * 204;
    ctx.fillStyle = i % 2 ? '#0e4d7a' : '#7a1622';
    rr(ctx, x, 88, 192, 24, 4); ctx.fill();
    text(ctx, label, x + 96, 101, 14, 'rgba(255,255,255,0.92)', 'center', 800);
  });
  // Floodlight glow.
  for (const [fx, fy] of [[70, 60], [VIEW.w - 70, 60], [70, VIEW.h - 40], [VIEW.w - 70, VIEW.h - 40]]) {
    const glow = ctx.createRadialGradient(fx, fy, 4, fx, fy, 300);
    glow.addColorStop(0, 'rgba(255,250,215,0.34)');
    glow.addColorStop(1, 'rgba(255,250,215,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(fx - 300, fy - 300, 600, 600);
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(fx, fy, 7, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPitch(ctx, g) {
  const { x, y, w, h } = PITCH;
  // Apron and mowing stripes.
  ctx.fillStyle = '#1d6b34';
  ctx.fillRect(x - 44, y - 8, w + 88, h + 26);
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#2e9e4f' : '#35ad58';
    ctx.fillRect(x + (w / stripes) * i, y, w / stripes + 1, h);
  }
  const sheen = ctx.createLinearGradient(0, y, 0, y + h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,40,10,0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  // Grass speckle, deterministic.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 260; i++) {
    const sx = x + ((i * 397) % w);
    const sy = y + ((i * 271) % h);
    ctx.fillRect(sx, sy, 7, 2);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath(); ctx.moveTo(PITCH.cx, y); ctx.lineTo(PITCH.cx, y + h); ctx.stroke();
  ctx.beginPath(); ctx.arc(PITCH.cx, PITCH.cy, 82, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(PITCH.cx, PITCH.cy, 4.5, 0, Math.PI * 2); ctx.fill();

  for (const side of [0, 1]) {
    const gx = side === 0 ? x : x + w;
    const dir = side === 0 ? 1 : -1;
    // Penalty box, six-yard box, spot and arc.
    ctx.strokeRect(Math.min(gx, gx + dir * 152), PITCH.cy - 158, 152, 316);
    ctx.strokeRect(Math.min(gx, gx + dir * 60), PITCH.cy - 84, 60, 168);
    ctx.beginPath(); ctx.arc(gx + dir * 108, PITCH.cy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + dir * 108, PITCH.cy, 74, dir > 0 ? -0.93 : Math.PI - 0.93, dir > 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
    drawGoal(ctx, gx, dir);
  }
  // Corner arcs.
  for (const [cx, cy, a0] of [[x, y, 0], [x + w, y, Math.PI / 2], [x + w, y + h, Math.PI], [x, y + h, -Math.PI / 2]]) {
    ctx.beginPath(); ctx.arc(cx, cy, 15, a0, a0 + Math.PI / 2); ctx.stroke();
  }
}

function drawGoal(ctx, gx, dir) {
  const top = PITCH.cy - GOAL.half;
  const netX = gx - dir * GOAL.depth;
  ctx.fillStyle = 'rgba(240,248,255,0.20)';
  ctx.fillRect(Math.min(gx, netX), top, GOAL.depth, GOAL.half * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const nx = gx - dir * (GOAL.depth / 5) * i;
    ctx.beginPath(); ctx.moveTo(nx, top); ctx.lineTo(nx, top + GOAL.half * 2); ctx.stroke();
  }
  for (let i = 1; i < 8; i++) {
    const ny = top + (GOAL.half * 2 / 8) * i;
    ctx.beginPath(); ctx.moveTo(Math.min(gx, netX), ny); ctx.lineTo(Math.max(gx, netX), ny); ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(Math.min(gx, netX), top, GOAL.depth, GOAL.half * 2);
  ctx.fillStyle = '#ffffff';
  for (const py of [top, top + GOAL.half * 2]) {
    ctx.beginPath(); ctx.arc(gx, py, 5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTrail(ctx, g) {
  for (const t of g.trail) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.75, t.life * 3.2)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - t.z * 0.55, 8 * (t.life / 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer(ctx, g, p) {
  const team = TEAMS[p.team];
  const shirt = p.role === 'GK' ? team.keeper : team.shirt;
  const controlled = p.id === g.controlledId && g.state !== 'menu';
  const owner = g.ball.owner === p;
  const diving = p.diveT > 0;
  const celebrate = g.state === 'goal' && p.team === g.lastScorer;
  const hop = celebrate ? Math.abs(Math.sin(g.time * 8 + p.id * 1.3)) * 9 : 0;
  const px = p.x;
  const py = p.y - hop + (diving ? p.diveDir * 14 : 0);

  // Shadow and markers.
  ctx.fillStyle = 'rgba(0,30,8,0.34)';
  ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 15, 17, 6.5, 0, 0, Math.PI * 2); ctx.fill();
  if (controlled) {
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 15, 22, 9, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffe14d';
    ctx.beginPath();
    ctx.moveTo(p.x - 7, py - 44); ctx.lineTo(p.x + 7, py - 44); ctx.lineTo(p.x, py - 34);
    ctx.closePath(); ctx.fill();
  } else if (owner) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(p.x - 6, py - 42); ctx.lineTo(p.x + 6, py - 42); ctx.lineTo(p.x, py - 33);
    ctx.closePath(); ctx.fill();
  }

  ctx.save();
  ctx.translate(px, py);
  if (diving) ctx.rotate(p.diveDir * 1.15);
  const run = Math.sin(p.runPhase) * clamp(p.speedNow / 220, 0, 1.25);
  const kick = p.kickAnim > 0 ? Math.sin((0.28 - p.kickAnim) / 0.28 * Math.PI) : 0;
  // Legs with socks and boots.
  for (const side of [-1, 1]) {
    const swing = side * run * 9 + (side > 0 ? kick * 13 : 0);
    ctx.strokeStyle = p.skin;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 6, 8);
    ctx.lineTo(side * 7 + swing * 0.4, 17);
    ctx.stroke();
    ctx.strokeStyle = team.socks;
    ctx.beginPath();
    ctx.moveTo(side * 7 + swing * 0.4, 15);
    ctx.lineTo(side * 7 + swing, 23);
    ctx.stroke();
    ctx.fillStyle = '#15181d';
    ctx.beginPath(); ctx.ellipse(side * 7 + swing + 2, 24, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Shorts and torso in team colours with a chest stripe.
  ctx.fillStyle = team.shorts;
  rr(ctx, -11, 2, 22, 11, 4); ctx.fill();
  ctx.fillStyle = shirt;
  rr(ctx, -14, -17, 28, 23, 9); ctx.fill();
  ctx.fillStyle = p.role === 'GK' ? 'rgba(20,30,20,0.85)' : team.stripe;
  ctx.fillRect(-14, -8, 28, 6);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1.4;
  rr(ctx, -14, -17, 28, 23, 9); ctx.stroke();
  // Arms swinging opposite the legs (raised when celebrating).
  ctx.strokeStyle = shirt;
  ctx.lineWidth = 6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 13, -13);
    if (celebrate || diving) ctx.lineTo(side * 20, -30);
    else ctx.lineTo(side * 17, -2 - side * run * 6);
    ctx.stroke();
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.arc(side * (celebrate || diving ? 20 : 17), celebrate || diving ? -31 : -1 - side * run * 6, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Head and hair.
  ctx.fillStyle = p.skin;
  ctx.beginPath(); ctx.arc(0, -24, 8.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = p.hair;
  ctx.beginPath(); ctx.arc(0, -26.5, 8.4, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  ctx.fillRect(-8.4, -27.5, 16.8, 3.4);
  // Shirt number, kept upright so kits read at a glance.
  text(ctx, String(p.number), 0, -4.5, 12, p.team === 0 ? '#0b2c4a' : '#ffffff', 'center', 900);
  ctx.restore();

  if (controlled || owner) {
    const label = `${p.number} ${p.name.split(' ')[1] || p.name}`;
    ctx.font = `700 13px ${FONT}`;
    const w = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(6,18,32,0.78)';
    rr(ctx, p.x - w / 2, py - 66, w, 19, 9); ctx.fill();
    text(ctx, label, p.x, py - 56, 13, '#ffffff');
  }
}

function drawBall(ctx, g) {
  const b = g.ball;
  ctx.fillStyle = 'rgba(0,30,8,0.38)';
  ctx.beginPath();
  ctx.ellipse(b.x + 3, b.y + 7, 10 - clamp(b.z * 0.05, 0, 4), 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  const by = b.y - b.z * 0.55;
  const r = 9.5 + clamp(b.z * 0.03, 0, 2.4);
  const grad = ctx.createRadialGradient(b.x - 3, by - 4, 2, b.x, by, r + 2);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#c8d2dc');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(b.x, by, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,40,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#1b2430';
  const spin = g.time * 4 + b.x * 0.02;
  for (let i = 0; i < 5; i++) {
    const a = spin + (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * r * 0.58, by + Math.sin(a) * r * 0.58, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(b.x, by, r * 0.3, 0, Math.PI * 2); ctx.fill();
}

function drawParticles(ctx, g) {
  for (const pt of g.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.translate(pt.x, pt.y);
    if (pt.confetti) ctx.rotate(pt.rot);
    ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.confetti ? pt.size * 0.55 : pt.size);
    ctx.restore();
  }
}

function drawHud(ctx, g, input) {
  // Scoreboard: crests, score, clock, half and difficulty.
  const w = 430; const x = (VIEW.w - w) / 2; const y = 14;
  ctx.fillStyle = 'rgba(5,16,30,0.88)';
  rr(ctx, x, y, w, 62, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.4;
  rr(ctx, x, y, w, 62, 14); ctx.stroke();
  TEAMS.forEach((team, i) => {
    const cx = i === 0 ? x + 34 : x + w - 34;
    ctx.fillStyle = team.shirt;
    ctx.beginPath(); ctx.arc(cx, y + 26, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = team.stripe;
    ctx.fillRect(cx - 17, y + 22, 34, 7);
    text(ctx, team.short, i === 0 ? x + 86 : x + w - 86, y + 26, 24, '#ffffff', 'center', 900);
  });
  text(ctx, `${g.score[0]} – ${g.score[1]}`, VIEW.w / 2, y + 25, 34, '#ffffff', 'center', 900, DISPLAY);
  text(ctx, `${formatClock(g.clock)}  ·  ${g.half === 1 ? '1ST' : '2ND'} HALF  ·  ${g.diff.label.toUpperCase()}`,
    VIEW.w / 2, y + 52, 14, '#ffd23f', 'center', 800);
  // Possession bar under the scoreboard.
  const total = g.possTime[0] + g.possTime[1];
  const share = total > 1 ? g.possTime[0] / total : 0.5;
  ctx.fillStyle = TEAMS[1].shirt;
  rr(ctx, VIEW.w / 2 - 120, y + 68, 240, 6, 3); ctx.fill();
  ctx.fillStyle = TEAMS[0].shirt;
  rr(ctx, VIEW.w / 2 - 120, y + 68, 240 * share, 6, 3); ctx.fill();

  ctx.fillStyle = 'rgba(5,16,30,0.78)';
  rr(ctx, 14, 14, 292, 62, 14); ctx.fill();
  rr(ctx, VIEW.w - 206, 14, 192, 62, 14); ctx.fill();
  text(ctx, 'EMBERFIELD DERBY', 32, 36, 19, '#ffffff', 'left', 900, DISPLAY);
  text(ctx, 'Azure Comets v Crimson Rovers', 32, 60, 14, 'rgba(255,255,255,0.78)', 'left', 600);
  text(ctx, 'P pause · M sound', VIEW.w - 32, 36, 14, 'rgba(255,255,255,0.85)', 'right', 600);
  text(ctx, 'six-a-side · two halves', VIEW.w - 32, 60, 13, 'rgba(255,255,255,0.6)', 'right', 600);

  if (g.state === 'menu') return;
  // Commentary ticker.
  if (g.commentary.t > 0) {
    ctx.font = `600 17px ${FONT}`;
    const tw = Math.min(ctx.measureText(g.commentary.text).width + 36, 880);
    ctx.fillStyle = 'rgba(5,16,30,0.82)';
    rr(ctx, (VIEW.w - tw) / 2, VIEW.h - 48, tw, 34, 17); ctx.fill();
    text(ctx, g.commentary.text, VIEW.w / 2, VIEW.h - 30, 17, '#f4f8ff');
  }
  // Controls reminder (left), stamina / shot power (right), commentary below.
  ctx.fillStyle = 'rgba(5,16,30,0.78)';
  rr(ctx, 14, VIEW.h - 92, 436, 30, 15); ctx.fill();
  text(ctx, 'WASD move · Shift sprint · J pass · K shoot · L through · Q switch',
    232, VIEW.h - 76, 13, 'rgba(255,255,255,0.9)', 'center', 600);
  const me = g.players[g.controlledId];
  const bx = VIEW.w - 224;
  ctx.fillStyle = 'rgba(5,16,30,0.78)';
  rr(ctx, bx - 12, VIEW.h - 92, 222, 30, 15); ctx.fill();
  text(ctx, 'STAMINA', bx, VIEW.h - 76, 12, 'rgba(255,255,255,0.9)', 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rr(ctx, bx + 74, VIEW.h - 82, 126, 11, 5); ctx.fill();
  ctx.fillStyle = me.stamina > 0.3 ? '#39d98a' : '#ff9f43';
  rr(ctx, bx + 74, VIEW.h - 82, 126 * me.stamina, 11, 5); ctx.fill();
  if (g.charge.active) {
    ctx.fillStyle = 'rgba(5,16,30,0.78)';
    rr(ctx, bx - 12, VIEW.h - 126, 222, 30, 15); ctx.fill();
    text(ctx, 'SHOT', bx, VIEW.h - 110, 12, '#ffd23f', 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    rr(ctx, bx + 74, VIEW.h - 116, 126, 11, 5); ctx.fill();
    ctx.fillStyle = g.charge.power > 0.86 ? '#ff4757' : '#ffd23f';
    rr(ctx, bx + 74, VIEW.h - 116, 126 * g.charge.power, 11, 5); ctx.fill();
  }
  // Mouse aim reticle while the Comets have the ball.
  if (g.state === 'play' && g.ball.owner && g.ball.owner.team === 0 && input.mouse.seen) {
    ctx.strokeStyle = 'rgba(255,225,77,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(g.ball.x, g.ball.y);
    ctx.lineTo(input.mouse.x, input.mouse.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(input.mouse.x, input.mouse.y, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(input.mouse.x - 16, input.mouse.y); ctx.lineTo(input.mouse.x - 5, input.mouse.y);
    ctx.moveTo(input.mouse.x + 5, input.mouse.y); ctx.lineTo(input.mouse.x + 16, input.mouse.y);
    ctx.moveTo(input.mouse.x, input.mouse.y - 16); ctx.lineTo(input.mouse.x, input.mouse.y - 5);
    ctx.moveTo(input.mouse.x, input.mouse.y + 5); ctx.lineTo(input.mouse.x, input.mouse.y + 16);
    ctx.stroke();
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(6,18,34,0.90)';
  rr(ctx, x, y, w, h, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.6;
  rr(ctx, x, y, w, h, 22); ctx.stroke();
}

function drawMenu(ctx, g) {
  panel(ctx, 330, 128, 620, 492);
  text(ctx, 'EMBERFIELD', VIEW.w / 2, 182, 54, '#ffffff', 'center', 900, DISPLAY);
  text(ctx, 'D E R B Y', VIEW.w / 2, 228, 34, '#ffd23f', 'center', 900, DISPLAY);
  text(ctx, 'Azure Comets  vs  Crimson Rovers — six-a-side under the lights',
    VIEW.w / 2, 266, 17, 'rgba(255,255,255,0.88)', 'center', 600);
  text(ctx, 'Pass, press, thread the through ball and pick your corner. Two halves, one trophy.',
    VIEW.w / 2, 292, 15, 'rgba(255,255,255,0.68)', 'center', 500);
  text(ctx, 'WASD / arrows move · Shift sprint · J pass or tackle · hold K to shoot',
    VIEW.w / 2, 326, 15.5, '#cfe8ff', 'center', 700);
  text(ctx, 'L through ball · Q switch player · mouse aims, click passes, right-hold shoots',
    VIEW.w / 2, 350, 15.5, '#cfe8ff', 'center', 700);
  text(ctx, 'DIFFICULTY', 440, 428, 14, 'rgba(255,255,255,0.75)', 'right', 800);
  MENU_UI.difficulty.forEach((btn, i) => {
    const selected = g.diffIndex === i;
    ctx.fillStyle = selected ? '#0e7fd8' : 'rgba(255,255,255,0.10)';
    rr(ctx, btn.x, btn.y, btn.w, btn.h, 10); ctx.fill();
    text(ctx, DIFFICULTIES[i].label, btn.x + btn.w / 2, btn.y + btn.h / 2, 17, '#ffffff', 'center', 800);
  });
  text(ctx, 'LENGTH', 440, 482, 14, 'rgba(255,255,255,0.75)', 'right', 800);
  MENU_UI.length.forEach((btn, i) => {
    const selected = g.lengthIndex === i;
    ctx.fillStyle = selected ? '#d92b3a' : 'rgba(255,255,255,0.10)';
    rr(ctx, btn.x, btn.y, btn.w, btn.h, 10); ctx.fill();
    text(ctx, `${MATCH_LENGTHS[i]} min`, btn.x + btn.w / 2, btn.y + btn.h / 2, 17, '#ffffff', 'center', 800);
  });
  const k = MENU_UI.kickoff;
  ctx.fillStyle = '#ffd23f';
  rr(ctx, k.x, k.y, k.w, k.h, 14); ctx.fill();
  text(ctx, '▶  KICK OFF', k.x + k.w / 2, k.y + k.h / 2, 24, '#16283f', 'center', 900, DISPLAY);
}

function drawFullTime(ctx, g) {
  panel(ctx, 360, 118, 560, 502);
  text(ctx, 'FULL TIME', VIEW.w / 2, 162, 42, '#ffd23f', 'center', 900, DISPLAY);
  text(ctx, `COMETS  ${g.score[0]} – ${g.score[1]}  ROVERS`, VIEW.w / 2, 212, 34, '#ffffff', 'center', 900, DISPLAY);
  const [a, b] = g.score;
  text(ctx, a === b ? 'Honours even — the derby ends level.'
    : `${a > b ? 'Azure Comets' : 'Crimson Rovers'} lift the Emberfield trophy!`,
  VIEW.w / 2, 248, 17, 'rgba(255,255,255,0.85)', 'center', 600);
  const total = g.possTime[0] + g.possTime[1] || 1;
  const rows = [
    ['Possession', `${Math.round(g.possTime[0] / total * 100)}%`, `${Math.round(g.possTime[1] / total * 100)}%`],
    ['Shots', g.stats[0].shots, g.stats[1].shots],
    ['On target', g.stats[0].onTarget, g.stats[1].onTarget],
    ['Passes', g.stats[0].passes, g.stats[1].passes],
    ['Tackles won', g.stats[0].tackles, g.stats[1].tackles],
    ['Saves', g.stats[0].saves, g.stats[1].saves],
    ['Fouls', g.stats[0].fouls, g.stats[1].fouls],
  ];
  rows.forEach(([label, va, vb], i) => {
    const y = 292 + i * 34;
    if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,0.06)'; rr(ctx, 420, y - 15, 440, 30, 8); ctx.fill(); }
    text(ctx, String(va), 500, y, 19, '#7fd0ff', 'center', 900);
    text(ctx, label, VIEW.w / 2, y, 16, 'rgba(255,255,255,0.88)', 'center', 600);
    text(ctx, String(vb), 780, y, 19, '#ff9aa5', 'center', 900);
  });
  const r = MENU_UI.rematch;
  ctx.fillStyle = '#ffd23f';
  rr(ctx, r.x, r.y, r.w, r.h, 14); ctx.fill();
  text(ctx, '↻  REMATCH (R)', r.x + r.w / 2, r.y + r.h / 2, 22, '#16283f', 'center', 900, DISPLAY);
}

function drawBanner(ctx, g) {
  const b = g.banner;
  const age = b.total - b.t;
  const scale = clamp(age * 4, 0, 1);
  const alpha = clamp(Math.min(age * 5, b.t * 2.2), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(VIEW.w / 2, 300);
  ctx.scale(0.82 + scale * 0.18, 0.82 + scale * 0.18);
  const isGoal = b.title === 'GOAL!';
  ctx.fillStyle = isGoal ? 'rgba(10,70,140,0.88)' : 'rgba(5,16,30,0.84)';
  rr(ctx, -330, -58, 660, 116, 20); ctx.fill();
  ctx.strokeStyle = isGoal ? '#ffd23f' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 3;
  rr(ctx, -330, -58, 660, 116, 20); ctx.stroke();
  text(ctx, b.title, 0, -18, isGoal ? 62 : 46, isGoal ? '#ffd23f' : '#ffffff', 'center', 900, DISPLAY);
  text(ctx, b.sub, 0, 32, 19, '#ffffff', 'center', 700);
  ctx.restore();
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4,10,20,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 470, 270, 340, 170);
  text(ctx, 'PAUSED', VIEW.w / 2, 322, 40, '#ffffff', 'center', 900, DISPLAY);
  text(ctx, 'Press P or Esc to resume', VIEW.w / 2, 372, 17, 'rgba(255,255,255,0.85)', 'center', 600);
}

function drawTouchControls(ctx, g, input) {
  const isTouch = 'ontouchstart' in window;
  if (!isTouch || g.state === 'menu' || g.state === 'fulltime') { input.touchButtons = []; return; }
  const buttons = [
    { label: 'PASS', action: 'pass', x: VIEW.w - 196, y: VIEW.h - 176 },
    { label: 'SHOOT', action: 'shootDown', x: VIEW.w - 104, y: VIEW.h - 226 },
    { label: 'THRU', action: 'through', x: VIEW.w - 196, y: VIEW.h - 268 },
    { label: 'SWITCH', action: 'switch', x: VIEW.w - 104, y: VIEW.h - 134 },
  ];
  input.touchButtons = buttons.map((b) => ({ ...b, w: 82, h: 82, held: false, touchId: null }));
  for (const b of input.touchButtons) {
    ctx.fillStyle = 'rgba(6,18,34,0.55)';
    ctx.beginPath(); ctx.arc(b.x + 41, b.y + 41, 40, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, b.label, b.x + 41, b.y + 41, 15, '#ffffff', 'center', 800);
  }
  if (input.joy.active) {
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(input.joy.ox, input.joy.oy, 58, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(input.joy.x, input.joy.y, 24, 0, Math.PI * 2); ctx.fill();
  } else {
    text(ctx, '◉ drag to move', 110, VIEW.h - 92, 15, 'rgba(255,255,255,0.7)', 'center', 700);
  }
}

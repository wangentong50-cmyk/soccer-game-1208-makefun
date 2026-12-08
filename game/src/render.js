// Broadcast rendering: TV-style perspective stadium, trapezoid pitch with
// converging mowing stripes, big depth-scaled players in striped kits, a
// large readable ball with trail, 3D goals with net depth, layered stands,
// advertising boards, floodlights, scorebug with clock, passing-lane and
// pressing overlays, commentary ticker, menus and full-time stats.
// All art is drawn in code; the camera lives in broadcast.js.

import {
  VIEW, PITCH, GOAL, TEAMS, DIFFICULTIES, MATCH_LENGTHS, MENU_UI,
  clamp, formatClock,
} from './config.js';
import {
  projectToBroadcast, pitchCorners, bestPassTarget, pressingDefenders,
  FAR_TOUCHLINE_Y,
} from './broadcast.js';

const FONT = '"Segoe UI", Arial, Helvetica, sans-serif';
const DISPLAY = '"Arial Black", "Segoe UI", Arial, sans-serif';

// --- small canvas helpers ---------------------------------------------------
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

function polyPath(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

function segment(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

// A line through pitch coordinates, projected point by point.
function pitchLine(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y, z], i) => {
    const p = projectToBroadcast(x, y, z || 0);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
}

function pitchRectOutline(ctx, x, y, w, h) {
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push([x + (w * i) / 10, y]);
  for (let i = 1; i <= 10; i++) pts.push([x + w, y + (h * i) / 10]);
  for (let i = 1; i <= 10; i++) pts.push([x + w - (w * i) / 10, y + h]);
  for (let i = 1; i <= 10; i++) pts.push([x, y + h - (h * i) / 10]);
  pitchLine(ctx, [...pts, pts[0]]);
}

function pitchArc(ctx, cx, cy, r, a0, a1) {
  const pts = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  pitchLine(ctx, pts);
}

// Deterministic pseudo-random from an integer seed (stable crowd/grass).
function hash01(n) {
  let x = (n * 2654435761) % 4294967296;
  x ^= x >> 13;
  x = (x * 1274126177) % 4294967296;
  return ((x ^ (x >> 16)) >>> 0) / 4294967296;
}

export function drawGame(ctx, g, input) {
  ctx.save();
  if (g.shake > 0) {
    ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
  }
  drawStands(ctx, g);
  drawPitchSurface(ctx, g);
  drawPitchMarkings(ctx);
  drawGoalNets(ctx);
  drawTacticalOverlays(ctx, g);
  drawBallTrail(ctx, g);
  const sorted = [...g.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, g, p);
  drawBall(ctx, g);
  drawGoalFrames(ctx);
  drawParticles(ctx, g);
  drawForegroundCrowd(ctx, g);
  ctx.restore();

  if (g.goalFlash > 0) {
    ctx.fillStyle = `rgba(255,255,240,${g.goalFlash * 0.24})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  drawScorebug(ctx, g);
  if (g.state !== 'menu') drawMatchHud(ctx, g, input);
  if (g.state === 'menu') drawMenu(ctx, g);
  if (g.state === 'fulltime') drawFullTime(ctx, g);
  if (g.banner && g.state !== 'menu') drawBanner(ctx, g);
  if (g.paused) drawPaused(ctx);
  drawTouchControls(ctx, g, input);
}

// --- stadium: layered stands, boards, floodlights ---------------------------
const CROWD_COLORS = ['#8fa8c4', '#5d84a8', '#b06a72', '#c2ab72', '#74a887',
  '#9690b4', '#c9c2b2', '#3f6ea5', '#a03a44', '#d8dde6'];
const SKIN_TONES = ['#f2c79b', '#c68642', '#8d5524', '#ffdbac', '#a9713f'];

function drawStands(ctx, g) {
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  sky.addColorStop(0, '#081426');
  sky.addColorStop(0.2, '#10263f');
  sky.addColorStop(0.85, '#0d2036');
  sky.addColorStop(1, '#060f1c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  // Three raked tiers across the far side, each row of heads + shoulders
  // larger and lower than the last; a Mexican wave rides the excitement.
  const tiers = [
    { y0: 6, rows: 3, rowH: 11, head: 2.6, shade: 'rgba(4,10,20,0.45)' },
    { y0: 44, rows: 3, rowH: 12, head: 3.1, shade: 'rgba(4,10,20,0.28)' },
    { y0: 86, rows: 3, rowH: 13, head: 3.7, shade: 'rgba(4,10,20,0.12)' },
  ];
  tiers.forEach((tier, ti) => {
    ctx.fillStyle = ti % 2 ? '#162c47' : '#132740';
    ctx.fillRect(0, tier.y0 - 4, VIEW.w, tier.rows * tier.rowH + 8);
    for (let row = 0; row < tier.rows; row++) {
      const y = tier.y0 + row * tier.rowH;
      const spacing = 15 - ti;
      for (let i = 0; i * spacing < VIEW.w + spacing; i++) {
        const seed = ti * 10000 + row * 1000 + i;
        if (hash01(seed + 7) < 0.08) continue; // the odd empty seat
        const x = i * spacing + (row % 2) * spacing * 0.5 + hash01(seed) * 5;
        const wave = Math.sin(g.time * 3.2 - x * 0.012 + row) * g.excitement * 2.6;
        const bounce = Math.abs(Math.sin(g.time * 6 + seed)) * g.excitement * 1.6;
        const hy = y + wave - bounce;
        ctx.fillStyle = CROWD_COLORS[Math.floor(hash01(seed + 3) * CROWD_COLORS.length)];
        ctx.beginPath();
        ctx.ellipse(x, hy + tier.head * 1.7, tier.head * 1.55, tier.head * 1.15, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = SKIN_TONES[Math.floor(hash01(seed + 5) * SKIN_TONES.length)];
        ctx.beginPath();
        ctx.arc(x, hy, tier.head, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = tier.shade;
    ctx.fillRect(0, tier.y0 - 4, VIEW.w, tier.rows * tier.rowH + 8);
    ctx.fillStyle = 'rgba(140,190,235,0.20)';
    ctx.fillRect(0, tier.y0 + tier.rows * tier.rowH + 3, VIEW.w, 2);
  });

  drawFloodlight(ctx, 512, 1);
  drawFloodlight(ctx, 768, -1);
  drawFarBoards(ctx);
}

function drawFloodlight(ctx, fx, dir) {
  // Light cone washing the pitch.
  const cone = ctx.createLinearGradient(fx, 40, VIEW.w / 2, 420);
  cone.addColorStop(0, 'rgba(255,248,210,0.16)');
  cone.addColorStop(1, 'rgba(255,248,210,0)');
  ctx.fillStyle = cone;
  polyPath(ctx, [
    { x: fx, y: 44 },
    { x: fx + dir * 430, y: 470 },
    { x: fx + dir * 90, y: 560 },
  ]);
  ctx.fill();
  const glow = ctx.createRadialGradient(fx, 40, 4, fx, 40, 190);
  glow.addColorStop(0, 'rgba(255,250,215,0.5)');
  glow.addColorStop(1, 'rgba(255,250,215,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(fx - 190, -150, 380, 380);
  // Pylon and lamp bank.
  ctx.strokeStyle = '#2c4258';
  ctx.lineWidth = 5;
  segment(ctx, { x: fx, y: 0 }, { x: fx, y: 24 });
  ctx.fillStyle = '#1b2f47';
  rr(ctx, fx - 30, 22, 60, 34, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(180,220,255,0.4)';
  ctx.lineWidth = 1.4;
  rr(ctx, fx - 30, 22, 60, 34, 5); ctx.stroke();
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath();
      ctx.arc(fx - 20 + c * 13.5, 32 + r * 15, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawFarBoards(ctx) {
  const boards = ['EMBERFIELD', 'COMETS', 'DERBY DAY', 'ROVERS', 'EMBERFIELD', 'DERBY DAY'];
  const y = FAR_TOUCHLINE_Y - 27;
  boards.forEach((label, i) => {
    const x = 148 + i * 166;
    const grad = ctx.createLinearGradient(0, y, 0, y + 25);
    if (i % 2) { grad.addColorStop(0, '#1273b8'); grad.addColorStop(1, '#0a4a78'); }
    else { grad.addColorStop(0, '#b81f30'); grad.addColorStop(1, '#70101d'); }
    ctx.fillStyle = grad;
    rr(ctx, x, y, 158, 25, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y, 158, 3);
    text(ctx, label, x + 79, y + 13.5, 15, 'rgba(255,255,255,0.95)', 'center', 900);
  });
}

// Foreground silhouettes along the bottom edge, as on a TV gantry shot.
function drawForegroundCrowd(ctx, g) {
  ctx.fillStyle = '#050d18';
  for (let i = 0; i < 30; i++) {
    const x = i * 46 + hash01(i * 31) * 18 - 10;
    const bob = Math.sin(g.time * 5 + i * 1.7) * g.excitement * 3;
    const hy = VIEW.h + 6 + bob;
    ctx.beginPath();
    ctx.arc(x, hy, 15 + hash01(i * 17) * 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, hy + 22, 26, 15, 0, Math.PI, 0);
    ctx.fill();
    if (g.excitement > 0.75 && i % 3 === 0) {
      ctx.strokeStyle = '#050d18';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      segment(ctx, { x: x - 16, y: hy + 12 }, { x: x - 26, y: hy - 22 - bob });
      segment(ctx, { x: x + 16, y: hy + 12 }, { x: x + 26, y: hy - 22 - bob });
    }
  }
}

// --- pitch surface and markings ----------------------------------------------
function drawPitchSurface(ctx, g) {
  // Apron around the trapezoid, darker than the playing surface.
  const apron = [
    projectToBroadcast(PITCH.x - 62, PITCH.y - 26),
    projectToBroadcast(PITCH.right + 62, PITCH.y - 26),
    projectToBroadcast(PITCH.right + 62, PITCH.bottom + 30),
    projectToBroadcast(PITCH.x - 62, PITCH.bottom + 30),
  ];
  ctx.fillStyle = '#175c2c';
  polyPath(ctx, apron);
  ctx.fill();

  // Mowing stripes as converging quads (vertical bands in pitch space).
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    const x0 = PITCH.x + (PITCH.w / stripes) * i;
    const x1 = PITCH.x + (PITCH.w / stripes) * (i + 1) + 1;
    ctx.fillStyle = i % 2 ? '#2b9a4b' : '#34b356';
    polyPath(ctx, [
      projectToBroadcast(x0, PITCH.y),
      projectToBroadcast(x1, PITCH.y),
      projectToBroadcast(x1, PITCH.bottom),
      projectToBroadcast(x0, PITCH.bottom),
    ]);
    ctx.fill();
  }
  // Floodlight sheen: bright far side, vignette toward the camera.
  const corners = pitchCorners();
  const sheen = ctx.createLinearGradient(0, corners[0].y, 0, corners[2].y);
  sheen.addColorStop(0, 'rgba(255,255,235,0.13)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,35,8,0.20)');
  ctx.fillStyle = sheen;
  polyPath(ctx, corners);
  ctx.fill();
  // Grass texture flecks, projected so they grow toward the camera.
  ctx.fillStyle = 'rgba(255,255,255,0.055)';
  for (let i = 0; i < 300; i++) {
    const wx = PITCH.x + hash01(i * 3 + 1) * PITCH.w;
    const wy = PITCH.y + hash01(i * 3 + 2) * PITCH.h;
    const p = projectToBroadcast(wx, wy);
    ctx.fillRect(p.x, p.y, 3 + p.scale * 4, 1.6);
  }
  // Side advertising boards angled along both goal-line aprons.
  drawSideBoard(ctx, 0);
  drawSideBoard(ctx, 1);
}

function drawSideBoard(ctx, side) {
  const gx = side === 0 ? PITCH.x - 58 : PITCH.right + 58;
  const top = projectToBroadcast(gx, PITCH.y + 30);
  const bottom = projectToBroadcast(gx, PITCH.bottom - 10);
  const inward = side === 0 ? 1 : -1;
  const quad = [
    { x: top.x, y: top.y - 20 },
    { x: top.x + inward * 30, y: top.y - 12 },
    { x: bottom.x + inward * 38, y: bottom.y + 4 },
    { x: bottom.x, y: bottom.y + 12 },
  ];
  ctx.fillStyle = side === 0 ? '#0a4a78' : '#70101d';
  polyPath(ctx, quad);
  ctx.fill();
  ctx.save();
  ctx.translate((quad[0].x + quad[2].x) / 2 + inward * 9, (quad[0].y + quad[2].y) / 2);
  ctx.rotate(Math.atan2(quad[3].y - quad[0].y, quad[3].x - quad[0].x));
  text(ctx, side === 0 ? 'COMETS' : 'ROVERS', 0, 0, 15, 'rgba(255,255,255,0.92)', 'center', 900);
  ctx.restore();
}

function drawPitchMarkings(ctx) {
  ctx.strokeStyle = 'rgba(255,255,255,0.94)';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  pitchRectOutline(ctx, PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  pitchLine(ctx, [[PITCH.cx, PITCH.y], [PITCH.cx, PITCH.cy], [PITCH.cx, PITCH.bottom]]);
  pitchArc(ctx, PITCH.cx, PITCH.cy, 82, 0, Math.PI * 2);
  const spot = projectToBroadcast(PITCH.cx, PITCH.cy);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(spot.x, spot.y, 4.5, 0, Math.PI * 2); ctx.fill();

  for (const side of [0, 1]) {
    const gx = side === 0 ? PITCH.x : PITCH.right;
    const dir = side === 0 ? 1 : -1;
    pitchRectOutline(ctx, Math.min(gx, gx + dir * 152), PITCH.cy - 158, 152, 316);
    pitchRectOutline(ctx, Math.min(gx, gx + dir * 60), PITCH.cy - 84, 60, 168);
    const pen = projectToBroadcast(gx + dir * 108, PITCH.cy);
    ctx.beginPath(); ctx.arc(pen.x, pen.y, 4.5, 0, Math.PI * 2); ctx.fill();
    pitchArc(ctx, gx + dir * 108, PITCH.cy, 74,
      dir > 0 ? -0.93 : Math.PI - 0.93, dir > 0 ? 0.93 : Math.PI + 0.93);
  }
  // Corner arcs and flags.
  const corners = [
    [PITCH.x, PITCH.y, 0], [PITCH.right, PITCH.y, Math.PI / 2],
    [PITCH.right, PITCH.bottom, Math.PI], [PITCH.x, PITCH.bottom, -Math.PI / 2],
  ];
  for (const [cx, cy, a0] of corners) {
    pitchArc(ctx, cx, cy, 15, a0, a0 + Math.PI / 2);
    const base = projectToBroadcast(cx, cy);
    const s = base.scale;
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2.4;
    segment(ctx, base, { x: base.x, y: base.y - 30 * s });
    ctx.fillStyle = '#ffd23f';
    polyPath(ctx, [
      { x: base.x, y: base.y - 30 * s },
      { x: base.x + 15 * s, y: base.y - 25 * s },
      { x: base.x, y: base.y - 20 * s },
    ]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.94)';
    ctx.lineWidth = 3;
  }
}

// --- goals with net depth -----------------------------------------------------
// Frame points for one goal: front posts on the line, raised crossbar, and a
// smaller back frame so the net box has visible top and side planes.
function goalGeometry(side) {
  const gx = side === 0 ? PITCH.x : PITCH.right;
  const dir = side === 0 ? 1 : -1;
  const backX = gx - dir * GOAL.depth;
  const topY = PITCH.cy - GOAL.half;
  const botY = PITCH.cy + GOAL.half;
  const inset = 11;
  return {
    postTop: projectToBroadcast(gx, topY, 0),
    postBot: projectToBroadcast(gx, botY, 0),
    barTop: projectToBroadcast(gx, topY, GOAL.barHeight),
    barBot: projectToBroadcast(gx, botY, GOAL.barHeight),
    backTop: projectToBroadcast(backX, topY + inset, 0),
    backBot: projectToBroadcast(backX, botY - inset, 0),
    backBarTop: projectToBroadcast(backX, topY + inset, GOAL.barHeight - 15),
    backBarBot: projectToBroadcast(backX, botY - inset, GOAL.barHeight - 15),
  };
}

function netPlane(ctx, a, b, c, d) {
  // Quad a-b-c-d with a woven mesh of interpolated lines.
  ctx.fillStyle = 'rgba(235,245,255,0.15)';
  polyPath(ctx, [a, b, c, d]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 1;
  const mix = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  for (let i = 1; i < 6; i++) segment(ctx, mix(a, d, i / 6), mix(b, c, i / 6));
  for (let i = 1; i < 9; i++) segment(ctx, mix(a, b, i / 9), mix(d, c, i / 9));
}

function drawGoalNets(ctx) {
  for (const side of [0, 1]) {
    const q = goalGeometry(side);
    netPlane(ctx, q.backTop, q.backBot, q.backBarBot, q.backBarTop); // back
    netPlane(ctx, q.barTop, q.barBot, q.backBarBot, q.backBarTop); // roof
    netPlane(ctx, q.postTop, q.backTop, q.backBarTop, q.barTop); // far side
    netPlane(ctx, q.postBot, q.backBot, q.backBarBot, q.barBot); // near side
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    segment(ctx, q.backTop, q.backBarTop);
    segment(ctx, q.backBot, q.backBarBot);
    segment(ctx, q.backBarTop, q.backBarBot);
  }
}

function drawGoalFrames(ctx) {
  for (const side of [0, 1]) {
    const q = goalGeometry(side);
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    segment(ctx, q.postTop, q.barTop);
    segment(ctx, q.postBot, q.barBot);
    segment(ctx, q.barTop, q.barBot);
    ctx.fillStyle = '#ffffff';
    for (const p of [q.postTop, q.postBot]) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// --- tactical overlays: passing lanes and pressing rings ----------------------
function drawTacticalOverlays(ctx, g) {
  if (g.state !== 'play' || !g.ball.owner) return;
  const owner = g.ball.owner;
  const from = projectToBroadcast(g.ball.x, g.ball.y);
  if (owner.team === 0) {
    const target = bestPassTarget(g);
    for (const p of g.players) {
      if (p.team !== 0 || p === owner || p.role === 'GK') continue;
      const to = projectToBroadcast(p.x, p.y);
      const isTarget = p === target;
      ctx.strokeStyle = isTarget ? 'rgba(255,225,77,0.95)' : 'rgba(127,208,255,0.38)';
      ctx.lineWidth = isTarget ? 3 : 2;
      ctx.setLineDash([7, 7]);
      segment(ctx, from, { x: to.x, y: to.y - 4 });
      ctx.setLineDash([]);
      if (isTarget) {
        ctx.strokeStyle = '#ffe14d';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(to.x, to.y + 2, 26 * to.scale, 10 * to.scale, 0, 0, Math.PI * 2);
        ctx.stroke();
        text(ctx, 'PASS', to.x - 42, to.y - 92 * to.scale, 13, '#ffe14d', 'center', 900);
      }
    }
  }
  for (const p of pressingDefenders(g)) {
    const at = projectToBroadcast(p.x, p.y);
    ctx.strokeStyle = 'rgba(255,80,90,0.9)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.ellipse(at.x, at.y + 2, 24 * at.scale, 9.5 * at.scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// --- players ------------------------------------------------------------------
function drawPlayer(ctx, g, p) {
  const team = TEAMS[p.team];
  const shirt = p.role === 'GK' ? team.keeper : team.shirt;
  const controlled = p.id === g.controlledId && g.state !== 'menu';
  const owner = g.ball.owner === p;
  const diving = p.diveT > 0;
  const celebrate = (g.state === 'goal' || g.state === 'fulltime')
    && p.team === g.lastScorer && g.score[0] !== g.score[1];
  const feet = projectToBroadcast(p.x, p.y);
  const s = feet.scale;
  const hop = celebrate ? Math.abs(Math.sin(g.time * 8 + p.id * 1.3)) * 11 * s : 0;

  // Ground shadow, selection ring and stamina arc.
  ctx.fillStyle = 'rgba(0,32,8,0.38)';
  ctx.beginPath();
  ctx.ellipse(feet.x + 4 * s, feet.y + 3 * s, 23 * s, 7.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  if (controlled) {
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(feet.x, feet.y + 3 * s, 27 * s, 10.5 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = p.stamina > 0.3 ? '#39d98a' : '#ff9f43';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(feet.x, feet.y + 3 * s, 31 * s, 12.5 * s, 0,
      Math.PI * 0.15, Math.PI * (0.15 + 0.7 * p.stamina));
    ctx.stroke();
  } else if (owner) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(feet.x, feet.y + 3 * s, 25 * s, 9.5 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(feet.x, feet.y - hop - (diving ? 17 * s : 0));
  ctx.scale(s, s);
  if (diving) ctx.rotate(p.diveDir * 1.22);
  else if (p.stumble > 0) ctx.rotate(Math.sin(g.time * 22 + p.id) * 0.16);
  else ctx.rotate(clamp(p.vx * 0.00032, -0.09, 0.09));

  const run = Math.sin(p.runPhase) * clamp(p.speedNow / 220, 0, 1.25);
  const kick = p.kickAnim > 0 ? Math.sin(((0.28 - p.kickAnim) / 0.28) * Math.PI) : 0;

  // Legs: thigh, sock, boot, swinging with the run cycle.
  for (const side of [-1, 1]) {
    const swing = side * run * 10 + (side > 0 ? kick * 16 : 0);
    const lift = Math.max(0, side * run) * 4 + (side > 0 ? kick * 7 : 0);
    ctx.strokeStyle = p.skin;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    segment(ctx, { x: side * 7, y: -16 }, { x: side * 8 + swing * 0.45, y: -8 - lift * 0.4 });
    ctx.strokeStyle = team.socks;
    segment(ctx, { x: side * 8 + swing * 0.45, y: -9 - lift * 0.4 },
      { x: side * 8 + swing, y: -1 - lift });
    ctx.fillStyle = '#14181f';
    ctx.beginPath();
    ctx.ellipse(side * 8 + swing + 3, -1 - lift, 6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Arms behind the torso line: sleeves, then forearms. Raised to celebrate
  // or at full stretch in a dive.
  for (const side of [-1, 1]) {
    const hand = (celebrate || diving)
      ? { x: side * 25, y: -58 }
      : { x: side * 21, y: -22 - side * run * 7 };
    ctx.strokeStyle = shirt;
    ctx.lineWidth = 8;
    segment(ctx, { x: side * 15, y: -42 }, { x: side * 20, y: -33 });
    ctx.strokeStyle = p.skin;
    ctx.lineWidth = 6;
    segment(ctx, { x: side * 20, y: -33 }, hand);
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.arc(hand.x, hand.y, 4.2, 0, Math.PI * 2); ctx.fill();
    if (p.role === 'GK') { // keeper gloves
      ctx.fillStyle = '#f4f8ff';
      ctx.beginPath(); ctx.arc(hand.x, hand.y, 5.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(20,30,40,0.4)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // Shorts.
  ctx.fillStyle = team.shorts;
  polyPath(ctx, [
    { x: -13, y: -24 }, { x: 13, y: -24 }, { x: 12, y: -11 }, { x: 3, y: -11 },
    { x: 0, y: -17 }, { x: -3, y: -11 }, { x: -12, y: -11 },
  ]);
  ctx.fill();
  ctx.fillStyle = team.stripe;
  ctx.fillRect(-13, -24, 26, 3);

  // Torso: broad shoulders tapering to the waist, vertical kit stripes,
  // side shading, and a big readable shirt number.
  const torso = [
    { x: -17, y: -46 }, { x: 17, y: -46 }, { x: 13.5, y: -22 }, { x: -13.5, y: -22 },
  ];
  ctx.fillStyle = shirt;
  polyPath(ctx, torso);
  ctx.fill();
  ctx.save();
  polyPath(ctx, torso);
  ctx.clip();
  ctx.fillStyle = p.role === 'GK' ? 'rgba(20,30,20,0.8)' : team.stripe;
  ctx.fillRect(-5, -46, 10, 24);
  ctx.globalAlpha = 0.55;
  ctx.fillRect(-15, -46, 4.5, 24);
  ctx.fillRect(10.5, -46, 4.5, 24);
  ctx.globalAlpha = 1;
  const shade = ctx.createLinearGradient(-17, 0, 17, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.30)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0.10)');
  shade.addColorStop(1, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = shade;
  ctx.fillRect(-17, -46, 34, 24);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.4;
  polyPath(ctx, torso);
  ctx.stroke();
  const numberColor = p.role === 'GK' || p.team === 0 ? '#ffffff' : '#ffffff';
  ctx.font = `900 17px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = 'rgba(8,18,30,0.75)';
  ctx.strokeText(String(p.number), 0, -33);
  ctx.fillStyle = numberColor;
  ctx.fillText(String(p.number), 0, -33);

  // Head, hair and a simple face so players read as people at speed.
  ctx.fillStyle = p.skin;
  ctx.beginPath(); ctx.arc(0, -55, 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = p.hair;
  const style = p.id % 3;
  ctx.beginPath();
  ctx.arc(0, -57.5, 9.8, Math.PI * 1.02, Math.PI * 1.98);
  ctx.fill();
  if (style === 0) ctx.fillRect(-9.8, -58.5, 19.6, 3.6);
  if (style === 1) { ctx.beginPath(); ctx.arc(0, -64, 5.2, 0, Math.PI * 2); ctx.fill(); }
  if (style === 2) ctx.fillRect(-9.8, -58, 4, 9);
  ctx.fillStyle = '#1c2430';
  ctx.beginPath(); ctx.arc(-3.4, -54, 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3.4, -54, 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Name plate for the controlled player / ball carrier.
  if ((controlled || owner) && g.state !== 'menu') {
    const label = `${p.number} ${p.name.split(' ')[1] || p.name}`;
    const ly = feet.y - hop - 78 * s;
    ctx.font = `800 14px ${FONT}`;
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(5,16,30,0.82)';
    rr(ctx, feet.x - w / 2, ly - 11, w, 22, 11); ctx.fill();
    ctx.strokeStyle = controlled ? '#ffe14d' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.4;
    rr(ctx, feet.x - w / 2, ly - 11, w, 22, 11); ctx.stroke();
    text(ctx, label, feet.x, ly + 0.5, 14, '#ffffff', 'center', 800);
    ctx.fillStyle = controlled ? '#ffe14d' : '#ffffff';
    polyPath(ctx, [
      { x: feet.x - 6, y: ly + 13 }, { x: feet.x + 6, y: ly + 13 }, { x: feet.x, y: ly + 21 },
    ]);
    ctx.fill();
  }

  // Shot-charge bar floating over the controlled player.
  if (controlled && g.charge.active) {
    const w = 72 * s;
    const bx = feet.x - w / 2;
    const by = feet.y - 95 * s;
    ctx.fillStyle = 'rgba(5,16,30,0.8)';
    rr(ctx, bx - 3, by - 3, w + 6, 13, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    rr(ctx, bx, by, w, 7, 3.5); ctx.fill();
    ctx.fillStyle = g.charge.power > 0.86 ? '#ff4757' : '#ffd23f';
    rr(ctx, bx, by, w * clamp(g.charge.power, 0, 1), 7, 3.5); ctx.fill();
  }
}

// --- ball and trail -------------------------------------------------------------
function drawBallTrail(ctx, g) {
  // Staged screenshot frames are frozen while trail life still decays, so a
  // frozen trail is drawn at fixed strength, strongest nearest the ball.
  const pts = g.trail.map((t, i) => ({
    ...projectToBroadcast(t.x, t.y, t.z),
    strength: g.frozen ? 1 - (i / Math.max(1, g.trail.length)) * 0.78
      : clamp(t.life / 0.22, 0, 1),
  }));
  if (pts.length > 1) {
    ctx.strokeStyle = 'rgba(255,225,120,0.85)';
    ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      ctx.lineWidth = 3 + pts[i].strength * 10;
      segment(ctx, pts[i - 1], pts[i]);
    }
  }
  for (const p of pts) {
    ctx.fillStyle = `rgba(255,255,255,${p.strength * 0.85})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16 * p.scale * p.strength, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx, g) {
  const b = g.ball;
  const ground = projectToBroadcast(b.x, b.y, 0);
  const air = projectToBroadcast(b.x, b.y, b.z);
  ctx.fillStyle = 'rgba(0,32,8,0.42)';
  ctx.beginPath();
  ctx.ellipse(ground.x + 4, ground.y + 4,
    (13 - clamp(b.z * 0.09, 0, 6)) * ground.scale, 5 * ground.scale, 0, 0, Math.PI * 2);
  ctx.fill();
  const r = (13 + clamp(b.z * 0.05, 0, 3.5)) * air.scale;
  const grad = ctx.createRadialGradient(air.x - r * 0.35, air.y - r * 0.4, r * 0.2, air.x, air.y, r * 1.15);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#eef3f8');
  grad.addColorStop(1, '#b9c7d4');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(air.x, air.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(18,28,38,0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#18222e';
  const spin = g.time * 4 + b.x * 0.02;
  for (let i = 0; i < 5; i++) {
    const a = spin + (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(air.x + Math.cos(a) * r * 0.6, air.y + Math.sin(a) * r * 0.6, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(air.x, air.y, r * 0.32, 0, Math.PI * 2); ctx.fill();
}

function drawParticles(ctx, g) {
  for (const pt of g.particles) {
    const p = projectToBroadcast(pt.x, pt.y, pt.confetti ? 30 : 0);
    ctx.save();
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.translate(pt.confetti ? pt.x : p.x, pt.confetti ? pt.y : p.y);
    if (pt.confetti) ctx.rotate(pt.rot);
    const size = pt.size * (pt.confetti ? 1.25 : p.scale);
    ctx.fillRect(-size / 2, -size / 2, size, pt.confetti ? size * 0.55 : size);
    ctx.restore();
  }
}

// --- TV scorebug and match HUD --------------------------------------------------
// Compact broadcast bug, top-left: team blocks, score, clock block, half.
// Possession share sits under it; commentary runs along the bottom.
function drawScorebug(ctx, g) {
  const x = 18;
  const y = 16;
  const h = 48;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = 'rgba(5,15,28,0.92)';
  rr(ctx, x, y, 452, h, 9); ctx.fill();
  ctx.restore();
  const blocks = [
    { w: 92, fill: TEAMS[0].shirt, label: 'COM', color: '#ffffff', size: 25 },
    { w: 86, fill: '#f4f8ff', label: `${g.score[0]} – ${g.score[1]}`, color: '#0a1a2e', size: 30 },
    { w: 92, fill: TEAMS[1].shirt, label: 'ROV', color: '#ffffff', size: 25 },
    { w: 104, fill: '#ffd23f', label: formatClock(g.clock), color: '#16283f', size: 26 },
    { w: 78, fill: '#12283f', label: g.half === 1 ? '1ST' : '2ND', color: '#ffd23f', size: 19 },
  ];
  let bx = x;
  blocks.forEach((block, i) => {
    ctx.fillStyle = block.fill;
    if (i === 0) { rr(ctx, bx, y, block.w + 9, h, 9); ctx.fill(); ctx.fillRect(bx + block.w - 4, y, 13, h); }
    else if (i === blocks.length - 1) { rr(ctx, bx - 9, y, block.w + 9, h, 9); ctx.fill(); ctx.fillRect(bx - 9, y, 13, h); }
    else ctx.fillRect(bx, y, block.w, h);
    text(ctx, block.label, bx + block.w / 2, y + h / 2 + 1, block.size,
      block.color, 'center', 900, DISPLAY);
    bx += block.w;
  });
  // Possession share bar + fixture line under the bug.
  const total = g.possTime[0] + g.possTime[1];
  const share = total > 1 ? g.possTime[0] / total : 0.5;
  ctx.fillStyle = 'rgba(5,15,28,0.85)';
  rr(ctx, x, y + h + 6, 452, 24, 7); ctx.fill();
  ctx.fillStyle = TEAMS[1].shirt;
  rr(ctx, x + 152, y + h + 14, 172, 8, 4); ctx.fill();
  ctx.fillStyle = TEAMS[0].shirt;
  rr(ctx, x + 152, y + h + 14, 172 * share, 8, 4); ctx.fill();
  text(ctx, 'EMBERFIELD DERBY', x + 10, y + h + 18.5, 12.5, '#ffffff', 'left', 900);
  text(ctx, `${Math.round(share * 100)}%`, x + 332, y + h + 18.5, 12.5, '#7fd0ff', 'left', 800);
  text(ctx, g.diff.label.toUpperCase(), x + 442, y + h + 18.5, 12.5, '#ffd23f', 'right', 900);

  ctx.fillStyle = 'rgba(5,15,28,0.78)';
  rr(ctx, VIEW.w - 218, 16, 200, 34, 9); ctx.fill();
  text(ctx, 'P pause · M sound', VIEW.w - 118, 33.5, 14, 'rgba(255,255,255,0.88)', 'center', 700);
}

function drawMatchHud(ctx, g, input) {
  // Commentary ticker, bottom centre like a broadcast lower-third.
  if (g.commentary.t > 0) {
    ctx.font = `700 17px ${FONT}`;
    const tw = Math.min(ctx.measureText(g.commentary.text).width + 52, 860);
    const tx = (VIEW.w - tw) / 2;
    ctx.fillStyle = 'rgba(5,15,28,0.88)';
    rr(ctx, tx, VIEW.h - 50, tw, 36, 9); ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(tx, VIEW.h - 50, 6, 36);
    text(ctx, g.commentary.text, VIEW.w / 2 + 3, VIEW.h - 31.5, 17, '#f4f8ff', 'center', 700);
  }
  // Controls reminder, bottom-left.
  ctx.fillStyle = 'rgba(5,15,28,0.80)';
  rr(ctx, 14, VIEW.h - 88, 430, 30, 9); ctx.fill();
  text(ctx, 'WASD move · Shift sprint · J pass · K shoot · L through · Q switch',
    229, VIEW.h - 72.5, 13, 'rgba(255,255,255,0.92)', 'center', 600);
  // Stamina and shot power, bottom-right.
  const me = g.players[g.controlledId];
  const bx = VIEW.w - 236;
  ctx.fillStyle = 'rgba(5,15,28,0.80)';
  rr(ctx, bx - 12, VIEW.h - 88, 234, 30, 9); ctx.fill();
  text(ctx, 'STAMINA', bx, VIEW.h - 72.5, 12, 'rgba(255,255,255,0.92)', 'left', 900);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rr(ctx, bx + 78, VIEW.h - 78, 132, 11, 5); ctx.fill();
  ctx.fillStyle = me.stamina > 0.3 ? '#39d98a' : '#ff9f43';
  rr(ctx, bx + 78, VIEW.h - 78, 132 * me.stamina, 11, 5); ctx.fill();
  if (g.charge.active) {
    ctx.fillStyle = 'rgba(5,15,28,0.85)';
    rr(ctx, bx - 12, VIEW.h - 124, 234, 30, 9); ctx.fill();
    text(ctx, 'SHOT', bx, VIEW.h - 108.5, 12, '#ffd23f', 'left', 900);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    rr(ctx, bx + 78, VIEW.h - 114, 132, 11, 5); ctx.fill();
    ctx.fillStyle = g.charge.power > 0.86 ? '#ff4757' : '#ffd23f';
    rr(ctx, bx + 78, VIEW.h - 114, 132 * clamp(g.charge.power, 0, 1), 11, 5); ctx.fill();
  }
  // Mouse aim reticle while the Comets have the ball.
  if (g.state === 'play' && g.ball.owner && g.ball.owner.team === 0 && input.mouse.seen) {
    const from = projectToBroadcast(g.ball.x, g.ball.y);
    ctx.strokeStyle = 'rgba(255,225,77,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 7]);
    segment(ctx, from, input.mouse);
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(input.mouse.x, input.mouse.y, 11, 0, Math.PI * 2); ctx.stroke();
    segment(ctx, { x: input.mouse.x - 16, y: input.mouse.y }, { x: input.mouse.x - 5, y: input.mouse.y });
    segment(ctx, { x: input.mouse.x + 5, y: input.mouse.y }, { x: input.mouse.x + 16, y: input.mouse.y });
    segment(ctx, { x: input.mouse.x, y: input.mouse.y - 16 }, { x: input.mouse.x, y: input.mouse.y - 5 });
    segment(ctx, { x: input.mouse.x, y: input.mouse.y + 5 }, { x: input.mouse.x, y: input.mouse.y + 16 });
  }
}

function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = 'rgba(6,18,34,0.93)';
  rr(ctx, x, y, w, h, 18); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.6;
  rr(ctx, x, y, w, h, 18); ctx.stroke();
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(x + 24, y, w - 48, 4);
}

// Menu sits in a side panel so the stadium and both teams stay on show.
function drawMenu(ctx, g) {
  panel(ctx, 34, 128, 416, 500);
  const cx = 242;
  text(ctx, 'EMBERFIELD', cx, 176, 42, '#ffffff', 'center', 900, DISPLAY);
  text(ctx, 'D E R B Y', cx, 214, 28, '#ffd23f', 'center', 900, DISPLAY);
  text(ctx, 'Azure Comets vs Crimson Rovers', cx, 248, 17, 'rgba(255,255,255,0.92)', 'center', 700);
  text(ctx, 'Six-a-side under the lights — pass, press,', cx, 274, 15, 'rgba(255,255,255,0.7)', 'center', 500);
  text(ctx, 'thread the through ball, pick your corner.', cx, 294, 15, 'rgba(255,255,255,0.7)', 'center', 500);
  text(ctx, 'WASD / arrows move · Shift sprint', cx, 328, 15, '#cfe8ff', 'center', 700);
  text(ctx, 'J pass or tackle · hold K to shoot', cx, 350, 15, '#cfe8ff', 'center', 700);
  text(ctx, 'L through ball · Q switch · mouse aims', cx, 372, 15, '#cfe8ff', 'center', 700);
  text(ctx, 'DIFFICULTY', 58, 398, 13, 'rgba(255,255,255,0.75)', 'left', 900);
  MENU_UI.difficulty.forEach((btn, i) => {
    const selected = g.diffIndex === i;
    ctx.fillStyle = selected ? '#0e7fd8' : 'rgba(255,255,255,0.10)';
    rr(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.fill();
    if (selected) { ctx.strokeStyle = '#7fd0ff'; ctx.lineWidth = 2; rr(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.stroke(); }
    text(ctx, DIFFICULTIES[i].label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5, 16, '#ffffff', 'center', 800);
  });
  text(ctx, 'MATCH LENGTH', 58, 462, 13, 'rgba(255,255,255,0.75)', 'left', 900);
  MENU_UI.length.forEach((btn, i) => {
    const selected = g.lengthIndex === i;
    ctx.fillStyle = selected ? '#d92b3a' : 'rgba(255,255,255,0.10)';
    rr(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.fill();
    if (selected) { ctx.strokeStyle = '#ff9aa5'; ctx.lineWidth = 2; rr(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.stroke(); }
    text(ctx, `${MATCH_LENGTHS[i]} min`, btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5, 16, '#ffffff', 'center', 800);
  });
  const k = MENU_UI.kickoff;
  ctx.fillStyle = '#ffd23f';
  rr(ctx, k.x, k.y, k.w, k.h, 12); ctx.fill();
  text(ctx, '▶  KICK OFF', k.x + k.w / 2, k.y + k.h / 2 + 1, 24, '#16283f', 'center', 900, DISPLAY);
}

// Full-time panel is centred but narrow: both goals stay visible either side.
function drawFullTime(ctx, g) {
  panel(ctx, 400, 126, 480, 478);
  const cx = VIEW.w / 2;
  text(ctx, 'FULL TIME', cx, 168, 40, '#ffd23f', 'center', 900, DISPLAY);
  text(ctx, `COMETS  ${g.score[0]} – ${g.score[1]}  ROVERS`, cx, 214, 32, '#ffffff', 'center', 900, DISPLAY);
  const [a, b] = g.score;
  text(ctx, a === b ? 'Honours even — the derby ends level.'
    : `${a > b ? 'Azure Comets' : 'Crimson Rovers'} lift the Emberfield trophy!`,
  cx, 248, 16.5, 'rgba(255,255,255,0.88)', 'center', 600);
  const total = g.possTime[0] + g.possTime[1] || 1;
  const rows = [
    ['Possession', Math.round((g.possTime[0] / total) * 100), Math.round((g.possTime[1] / total) * 100), '%'],
    ['Shots', g.stats[0].shots, g.stats[1].shots, ''],
    ['On target', g.stats[0].onTarget, g.stats[1].onTarget, ''],
    ['Passes', g.stats[0].passes, g.stats[1].passes, ''],
    ['Tackles won', g.stats[0].tackles, g.stats[1].tackles, ''],
    ['Saves', g.stats[0].saves, g.stats[1].saves, ''],
    ['Fouls', g.stats[0].fouls, g.stats[1].fouls, ''],
  ];
  rows.forEach(([label, va, vb, suffix], i) => {
    const y = 286 + i * 33;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      rr(ctx, 436, y - 14, 408, 28, 8); ctx.fill();
    }
    text(ctx, `${va}${suffix}`, 492, y, 19, '#7fd0ff', 'center', 900);
    text(ctx, label, cx, y, 15.5, 'rgba(255,255,255,0.9)', 'center', 600);
    text(ctx, `${vb}${suffix}`, 788, y, 19, '#ff9aa5', 'center', 900);
    const share = va + vb > 0 ? va / (va + vb) : 0.5;
    ctx.fillStyle = TEAMS[1].shirt;
    rr(ctx, cx - 62, y + 10, 124, 4, 2); ctx.fill();
    ctx.fillStyle = TEAMS[0].shirt;
    rr(ctx, cx - 62, y + 10, 124 * share, 4, 2); ctx.fill();
  });
  const r = MENU_UI.rematch;
  ctx.fillStyle = '#ffd23f';
  rr(ctx, r.x, r.y, r.w, r.h, 12); ctx.fill();
  text(ctx, '↻  REMATCH (R)', r.x + r.w / 2, r.y + r.h / 2 + 1, 21, '#16283f', 'center', 900, DISPLAY);
}

function drawBanner(ctx, g) {
  const b = g.banner;
  const age = b.total - b.t;
  const scale = clamp(age * 4, 0, 1);
  const alpha = clamp(Math.min(age * 5, b.t * 2.2), 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(VIEW.w / 2, 262);
  ctx.scale(0.82 + scale * 0.18, 0.82 + scale * 0.18);
  const isGoal = b.title === 'GOAL!';
  ctx.fillStyle = isGoal ? 'rgba(8,62,124,0.90)' : 'rgba(5,16,30,0.86)';
  rr(ctx, -320, -54, 640, 108, 18); ctx.fill();
  ctx.strokeStyle = isGoal ? '#ffd23f' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 3;
  rr(ctx, -320, -54, 640, 108, 18); ctx.stroke();
  if (isGoal) {
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(-320, -54, 640, 7);
    ctx.fillRect(-320, 47, 640, 7);
  }
  text(ctx, b.title, 0, -16, isGoal ? 60 : 44, isGoal ? '#ffd23f' : '#ffffff', 'center', 900, DISPLAY);
  text(ctx, b.sub, 0, 30, 19, '#ffffff', 'center', 700);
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

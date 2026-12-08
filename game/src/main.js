// Boot, fixed-step game loop, menu clicks and keyboard shortcuts.
// Emberfield Derby: Azure Comets vs Crimson Rovers, six-a-side soccer.

import { VIEW, MENU_UI, DIFFICULTIES } from './config.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { createGame, startMatch, update, handleAction, say } from './engine.js';
import { drawGame } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const input = new Input(canvas);
const sound = new Sound();
const game = createGame();

input.onAnyGesture = () => sound.ensure();

const shotName = new URLSearchParams(location.search).get('shot');
if (shotName) stageShot(game, shotName);

function resize() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  canvas.width = VIEW.w;
  canvas.height = VIEW.h;
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
window.addEventListener('resize', resize);
resize();

function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function announce() {
  status.textContent = `Emberfield Derby. Comets ${game.score[0]}, Rovers ${game.score[1]}. `
    + `${game.state === 'menu' ? 'Press Enter to kick off.' : game.commentary.text}`;
}

function handleUiEvent(ev) {
  if (ev.type === 'mute') {
    sound.ensure();
    say(game, sound.toggleMute() ? 'Sound off.' : 'Sound on — crowd, whistle and all.', 2.4);
    return true;
  }
  if (game.state === 'menu') {
    if (ev.type === 'difficulty') { game.diffIndex = ev.index; game.diff = DIFFICULTIES[ev.index]; sound.click(); return true; }
    if (ev.type === 'confirm') { startMatch(game, sound); announce(); return true; }
    if (ev.type === 'click') {
      const di = MENU_UI.difficulty.findIndex((r) => inRect(ev.x, ev.y, r));
      if (di >= 0) { game.diffIndex = di; game.diff = DIFFICULTIES[di]; sound.click(); return true; }
      const li = MENU_UI.length.findIndex((r) => inRect(ev.x, ev.y, r));
      if (li >= 0) { game.lengthIndex = li; sound.click(); return true; }
      if (inRect(ev.x, ev.y, MENU_UI.kickoff)) { startMatch(game, sound); announce(); return true; }
    }
    return true; // swallow gameplay keys on the menu
  }
  if (game.state === 'fulltime') {
    if (ev.type === 'restart' || ev.type === 'confirm'
      || (ev.type === 'click' && inRect(ev.x, ev.y, MENU_UI.rematch))) {
      startMatch(game, sound);
      announce();
    }
    return true;
  }
  if (ev.type === 'pause') {
    game.paused = !game.paused;
    return true;
  }
  if (game.paused) return true;
  if (ev.type === 'click') return true; // pass/shoot events accompany clicks
  return false;
}

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
let announcedScore = '';

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const ev of input.drain()) {
    if (!handleUiEvent(ev)) handleAction(game, ev, input, sound);
  }
  accumulator += elapsed;
  while (accumulator >= STEP) {
    update(game, STEP, input, sound);
    accumulator -= STEP;
  }
  drawGame(ctx, game, input);
  const scoreKey = `${game.score[0]}-${game.score[1]}-${game.state}`;
  if (scoreKey !== announcedScore) { announcedScore = scoreKey; announce(); }
  if (!window.__shotReady) window.__shotReady = true;
}
requestAnimationFrame(frame);

// Exposed for local playtesting and screenshot staging.
window.__game = game;
window.__startMatch = () => startMatch(game, sound);

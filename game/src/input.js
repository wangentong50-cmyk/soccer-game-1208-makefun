// Keyboard, mouse and touch input. Movement is polled each frame; actions
// (pass, shoot charge/release, through ball, switch, tackle) are queued as
// events so a tap between frames is never lost.

import { VIEW, clamp } from './config.js';

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.events = [];
    this.mouse = { x: VIEW.w * 0.72, y: VIEW.h / 2, seen: false, down: false };
    this.joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.touchButtons = [];
    this.onAnyGesture = null;
    this.bind();
  }

  toLogical(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: clamp(((clientX - r.left) / r.width) * VIEW.w, 0, VIEW.w),
      y: clamp(((clientY - r.top) / r.height) * VIEW.h, 0, VIEW.h),
    };
  }

  gesture() { if (this.onAnyGesture) this.onAnyGesture(); }

  bind() {
    window.addEventListener('keydown', (e) => {
      this.gesture();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyJ' || e.code === 'KeyZ') this.events.push({ type: 'pass' });
      if (e.code === 'KeyL' || e.code === 'KeyC') this.events.push({ type: 'through' });
      if (e.code === 'KeyQ' || e.code === 'Tab') this.events.push({ type: 'switch' });
      if (e.code === 'KeyK' || e.code === 'KeyX' || e.code === 'Space') this.events.push({ type: 'shootDown' });
      if (e.code === 'KeyE') this.events.push({ type: 'tackle' });
      if (e.code === 'KeyP' || e.code === 'Escape') this.events.push({ type: 'pause' });
      if (e.code === 'KeyM') this.events.push({ type: 'mute' });
      if (e.code === 'Enter') this.events.push({ type: 'confirm' });
      if (e.code === 'KeyR') this.events.push({ type: 'restart' });
      if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
        this.events.push({ type: 'difficulty', index: Number(e.code.slice(-1)) - 1 });
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyK' || e.code === 'KeyX' || e.code === 'Space') this.events.push({ type: 'shootUp' });
    });
    window.addEventListener('blur', () => { this.keys.clear(); });

    this.canvas.addEventListener('mousemove', (e) => {
      const p = this.toLogical(e.clientX, e.clientY);
      this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.seen = true;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      this.gesture();
      const p = this.toLogical(e.clientX, e.clientY);
      this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.seen = true; this.mouse.down = true;
      this.events.push({ type: 'click', x: p.x, y: p.y, button: e.button });
      if (e.button === 0) this.events.push({ type: 'pass', aim: { x: p.x, y: p.y } });
      if (e.button === 2) this.events.push({ type: 'shootDown', aim: { x: p.x, y: p.y } });
    });
    window.addEventListener('mouseup', (e) => {
      this.mouse.down = false;
      if (e.button === 2) this.events.push({ type: 'shootUp' });
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Touch: left half is a floating joystick, right side has action buttons
    // whose rectangles render.js publishes into this.touchButtons.
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.gesture();
      for (const t of e.changedTouches) {
        const p = this.toLogical(t.clientX, t.clientY);
        const btn = this.touchButtons.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
        if (btn) {
          btn.held = true; btn.touchId = t.identifier;
          this.events.push({ type: btn.action, aim: { x: p.x, y: p.y } });
          this.events.push({ type: 'click', x: p.x, y: p.y, button: 0 });
        } else if (!this.joy.active) {
          this.joy = { active: true, id: t.identifier, ox: p.x, oy: p.y, x: p.x, y: p.y };
          this.events.push({ type: 'click', x: p.x, y: p.y, button: 0 });
        }
      }
    }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) {
          const p = this.toLogical(t.clientX, t.clientY);
          this.joy.x = p.x; this.joy.y = p.y;
        }
      }
    }, { passive: false });
    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) this.joy.active = false;
        for (const btn of this.touchButtons) {
          if (btn.touchId === t.identifier) {
            btn.held = false; btn.touchId = null;
            if (btn.action === 'shootDown') this.events.push({ type: 'shootUp' });
          }
        }
      }
    };
    this.canvas.addEventListener('touchend', endTouch);
    this.canvas.addEventListener('touchcancel', endTouch);
  }

  moveVector() {
    let x = 0; let y = 0;
    for (const code of this.keys) {
      const m = MOVE_KEYS[code];
      if (m) { x += m[0]; y += m[1]; }
    }
    if (this.joy.active) {
      const dx = this.joy.x - this.joy.ox;
      const dy = this.joy.y - this.joy.oy;
      const d = Math.hypot(dx, dy);
      if (d > 10) { const s = Math.min(1, d / 62); x = (dx / d) * s; y = (dy / d) * s; }
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y, mag: Math.min(1, l) };
  }

  get sprint() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }
  drain() { const ev = this.events; this.events = []; return ev; }
}

/* Host (canvas, clock, mouse, keys) and the original's dialogs and menus. */
(function (root) {
'use strict';
const C = root.Centurion;
C.TICK_HZ = 1193182 / 0x3FFF;             // PIT divisor set at 0062: 72.8 Hz
C.Quit = class extends Error {};

const DIRS = { ArrowUp: 8, ArrowDown: 4, ArrowLeft: 2, ArrowRight: 1, Numpad8: 8, Numpad2: 4, Numpad4: 2, Numpad6: 1,
  Home: 10, Numpad7: 10, PageUp: 9, Numpad9: 9, End: 6, Numpad1: 6, PageDown: 5, Numpad3: 5 };

C.Host = class {
  constructor(canvas, data) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.img = this.ctx.createImageData(320, 200);
    this.s = new C.Screen(data); this.d = data;
    this.mx = 160; this.my = 100; this.queue = []; this.cursor = null; this.frame = 0; this.down = new Set();
    this.speed = 1; this.t0 = performance.now(); this.base = 0;
    const pos = e => {
      const r = canvas.getBoundingClientRect();
      this.mx = Math.max(0, Math.min(319, Math.floor((e.clientX - r.left) * 320 / r.width)));
      this.my = Math.max(0, Math.min(199, Math.floor((e.clientY - r.top) * 200 / r.height)));
    };
    root.addEventListener('pointermove', pos);
    canvas.addEventListener('pointerdown', e => {
      pos(e); e.preventDefault(); this.held = true; this.buttons = e.buttons;
      this.queue.push({ b: e.button === 2 ? 2 : 1, x: this.mx, y: this.my });
    });
    root.addEventListener('pointerup', e => { this.held = false; this.buttons = e.buttons; }); this.buttons = 0; root.addEventListener('pointercancel', () => { this.held = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('keyup', e => { this.down.delete(e.key); this.down.delete(e.code); }); root.addEventListener('blur', () => this.down.clear());
    root.addEventListener('keydown', e => {
      if (e.ctrlKey && e.key.toLowerCase() === 's' && this.sound) { e.preventDefault(); this.sound.toggle(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      this.down.add(e.key); this.down.add(e.code); if (e.key.startsWith('Arrow')) e.preventDefault();
      const k = e.key === 'Escape' ? '\x1b' : e.key === 'Enter' ? '\r' : e.key.length === 1 ? e.key.toUpperCase() : '';
      if (k && !(e.repeat && k === '\r')) { this.queue.push({ k }); e.preventDefault(); }
    });
  }
  /* Direction bits as in [A2]: 8 up, 4 down, 2 left, 1 right. The numeric keypad gives diagonals. */
  dirs() { let v = 0; for (const k of this.down) v |= DIRS[k] || 0; return v; }
  /* Tune numbers as in the original; asking for the one already playing changes nothing. */
  music(n) { if (this.sound) this.sound.play(n); }
  stop() { if (this.sound) this.sound.stop(); }
  ticks() { return this.base + Math.floor((performance.now() - this.t0) * this.speed * C.TICK_HZ / 1000); }
  present() {
    const { px, pal } = this.s, out = this.img.data;
    let src = px;
    if (this.cursor) { src = px.slice(); this.s.px = src; this.s.blit(this.cursor, this.mx, this.my); this.s.px = px; }
    for (let i = 0, o = 0; i < 64000; i++, o += 4) {
      const p = src[i] * 3;
      out[o] = pal[p] << 2 | pal[p] >> 4; out[o + 1] = pal[p + 1] << 2 | pal[p + 1] >> 4;
      out[o + 2] = pal[p + 2] << 2 | pal[p + 2] >> 4; out[o + 3] = 255;
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
  next() { return new Promise(r => requestAnimationFrame(() => { this.frame++; this.present(); r(); })); }
  /* Next click or key. */
  async event() { this.queue.length = 0; for (;;) { await this.next(); if (this.queue.length) return this.queue.shift(); } }
  async wait(t) { while (this.ticks() < t) await this.next(); }
  /* Wait until `until` ticks; true if the player clicked or pressed a key. */
  async until(until, each) {
    while (this.ticks() < until) { await this.next(); if (each) each(); if (this.queue.length) { this.queue.length = 0; return true; } }
    return false;
  }
};

const PANEL = 0x1A;                       // [6346] MCGA panel colour
C.PANEL = PANEL; C.DIM = 0x10C;           // [6348] dimmed title text
C.STONE = 0x74;                           // [6344] province screen background

C.UI = class {
  constructor(host) {
    this.h = host; this.s = host.s; this.d = host.d; this.ds = host.d.ds;
    const load = (a, n) => host.d.arc[a].sheet(n).map(i => this.sprite(i));
    this.frame = load('CENT', 'MMENU'); this.icons = load('MINIT', 'INIT'); this.faces = load('MINIT', 'INIT2');
  }
  sprite(i) { return { w: i.w, h: i.h, xo: i.xo, yo: i.yo, src: this.d.expand(i) }; }
  picture(arc, name) { return this.sprite(this.d.arc[arc].image(name)); }
  panel(x, y) {                                                                          // 30E6 marble frame
    this.s.fill(x + 4, y + 3, x + 0x92, y + 0x71, PANEL);
    for (const f of this.frame) this.s.blit(f, x, y);
  }
  async message(text, always) {                                                                 // 59D4
    if (!text && !always) return;
    const s = this.s, click = this.d.str(0x3E2E), back = s.save();
    let [x0, y0, x1, y1] = s.measure(text, s.width(click), 1, 0x9F, 0x63);
    x0 -= 7; y0 -= 7; x1 += 7; y1 += 7;
    s.box(x0, y0, x1, y1, PANEL);
    s.color = 0; s.center(text, (x0 + x1) >> 1, y0 + 7);
    s.color = 15; s.center(click, 0x9F, y1 - 15);
    await this.h.event();
    s.restore(back);
  }
  /* Menu record: x0,y0,x1,y1,colour,items*,title*,u8 count. Item (12 bytes): text*,u8 key,u8 disabled,x0,y0,x1,y1 */
  menu(o, count) {
    const d = this.d, items = [], n = count || d.u8(o + 14), it = d.u16(o + 10);
    for (let i = 0; i < n; i++) {
      const p = it + 12 * i;
      items.push({ text: d.strp(p), key: String.fromCharCode(d.u8(p + 2)), off: d.u8(p + 3) !== 0, x0: d.i16(p + 4), y0: d.i16(p + 6), x1: d.i16(p + 8), y1: d.i16(p + 10) });
    }
    return { x0: d.i16(o), y0: d.i16(o + 2), x1: d.i16(o + 4), y1: d.i16(o + 6), color: d.u16(o + 8), items, title: d.strp(o + 12), rail: d.u8(o + 15) !== 0, active: d.u16(o + 16) !== 0 };
  }
  drawMenu(m, style) {                                                                   // 5614, 56B6
    const s = this.s;
    if (style === 2) s.box(m.x0, m.y0, m.x1, m.y1, PANEL);
    else if (style === 1) this.panel(m.x0, m.y0);
    for (const i of m.items) { s.color = i.off ? 6 : m.color; s.text(i.text, m.x0 + i.x0 + 11, m.y0 + i.y0); }
    if (m.active) this.activate(m);
  }
  activate(m) {                                                                          // 56B6
    const s = this.s, rail = (x, a, b) => {
      for (let k = 2; k <= 6; k += 2) s.fill(x + k, a, x + k, b, 8);
      s.fill(x + 1, a, x + 7, a, 8); s.fill(x + 1, b, x + 7, b, 8);
    };
    if (m.rail) rail(m.x0 + m.items[0].x0, m.y0 + m.items[0].y0, m.y0 + m.items.at(-1).y1 - 1);
    else for (const i of m.items) rail(m.x0 + i.x0, m.y0 + i.y0, m.y0 + i.y1 - 1);
    s.color = m.color ^ 15; s.center(m.title, (m.x0 + m.x1) >> 1, m.y0 + 6);
  }
  deactivate(m) {                                                                        // 57F7
    const s = this.s, i = m.items[0], x = m.x0 + i.x0;
    s.fill(x, m.y0 + i.y0, x + 8, m.y0 + m.items.at(-1).y1 - 1, PANEL);
    s.color = 6; s.center(m.title, (m.x0 + m.x1) >> 1, m.y0 + 6);
  }
  mark(m, idx, on) {                                                                     // 585B
    const i = m.items[idx]; if (!i) return;
    const s = this.s, x = m.x0 + i.x0, y = m.y0 + i.y0;
    s.color = on ? 15 : i.off ? 6 : m.color;
    s.text(i.text, x + 11, y);
    // the original only shades the bar as well when no mouse is installed
  }
  /* Returns the item index, or -1 for Escape. */
  async choose(m, esc = true) {                                                                      // 54C8, 552B, 5593
    for (;;) {
      const e = await this.h.event(); let r = -2;
      if (e.k === '\x1b') { if (esc) return -1; continue; }
      if (e.k) r = m.items.findIndex(i => i.key === e.k);
      else if (e.b === 1) {
        const x = e.x - m.x0, y = e.y - m.y0;
        if (e.x >= m.x0 && e.x <= m.x1 && e.y >= m.y0 && e.y <= m.y1)
          r = m.items.findIndex(i => x >= i.x0 && x <= i.x1 && y >= i.y0 && y <= i.y1);
      }
      if (r >= 0) { this.mark(m, r, true); await this.h.until(this.h.ticks() + 8); return r; }
    }
  }
  async confirm(text) {                                                                  // 5C20
    const s = this.s, back = s.save(), m = this.menu(0x3E5A);
    [m.x0, m.y0, m.x1, m.y1] = s.measure(text, 0x4A, 1, 0x9F, 0x63);
    m.x0 -= 7; m.y0 -= 7; m.x1 += 7; m.y1 += 7;
    const w = (m.x1 - m.x0) >> 1, h = m.y1 - m.y0;
    m.active = true;
    Object.assign(m.items[0], { x0: w - 30, y0: h - 16, x1: w - 2, y1: h - 6 });
    Object.assign(m.items[1], { x0: w + 6, y0: h - 16, x1: w + 30, y1: h - 6 });
    this.drawMenu(m, 2);
    s.color = 15; s.center(text, (m.x0 + m.x1) >> 1, m.y0 + 7);
    const r = await this.choose(m);
    s.restore(back);
    return r === 0;
  }
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

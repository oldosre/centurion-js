/* Meeting a foreign ruler: ultimatums, alliances, and Cleopatra. */
(function (root) {
'use strict';
const C = root.Centurion, { PROV, FLEET, LEGION, rank, unrest } = C.addr, { INF, CAV } = C.L;
const div = (a, b) => Math.trunc(a / b);
/* Answers of type 0 and 1 end the talk (withdraw, war), 14-16 name a level of tribute. */
const REPLY_TYPE = 0x40E6, LABEL = 0x4028, KEY = 0x404A, SPEECH = 0x4C92, STEP = 0x4124;

C.Parley = class {
  constructor(game, legion, prov) { Object.assign(this, { g: game, s: game.s, d: game.d, ds: game.ds, h: game.h, ui: game.ui, legion, prov, y: 0x56 }); }
  arc() { return this.d.arc.MNEGO; }
  /* A numbered string from SCOUT.LZW or TEXT?.LZW; alternatives are separated by ~. */
  line(file, n) { let p = C.u16(file, 2 * n), t = ''; const e = C.u16(file, 2 * n + 2); while (p < e && file[p]) t += String.fromCharCode(file[p++]); return t; }
  variant(t) { const v = t.split('~'); return v[Math.min(this.g.rnd(3), v.length - 1)]; }                 // 6501
  say(text, color, quote) {                                                 // 5AE4: word-wrapped, scrolling
    const s = this.s, step = s.lh - 1, bottom = 0xBE; s.color = color;
    if (quote) text = '"' + text + '"';
    const flush = l => {
      if (this.y + step > bottom) {
        s.copy(0x78, 0x56 + step, 0x131, bottom, 0x78, 0x56); this.y -= step;
        s.fill(0x78, this.y, 0x131, this.y + step, C.PANEL);
      }
      s.text(l, 0x78, this.y); this.y += step;
    };
    let l = '';
    for (const w of text.split(' ')) { if (!w) continue; if (l && s.width(l) + s.width(w) > 0xBA) { flush(l); l = ''; } l += w + ' '; }
    flush(l);
  }
  gap(n) { while (n--) this.say('', 0); }
  async pause(t) { await this.h.until(this.h.ticks() + t); }
  async click() {                                                           // 7CB2
    const s = this.s, t = this.d.str(0x3E2E);
    s.color = 4; s.center(t, 0xD4, 0xB7); await this.h.event(); s.color = C.DIM; s.center(t, 0xD4, 0xB7);
  }
  scene() {                                                                 // 6570
    const { s, d, ds, g, ui, prov } = this;
    s.fill(0, 0x41, 319, 199, C.STONE); g.scenery(prov);
    const L = String.fromCharCode(prov + 64);
    s.copy(0x9F, 0, 0xFE, 0x41, 9, 0x50); s.blit(ui.picture('MNEGO', 'LEADER' + L + '.CBM'), 8, 0x4F);
    s.fill(0, 0x92, 319, 199, C.STONE); s.fill(0x69, 0x41, 319, 0x91, C.STONE);
    s.color = 0; s.center(g.name(prov), 0xA0, 0x41);
    s.fill(0x75, 0x52, 0x136, 0xC0, C.PANEL);
    this.tab = this.arc().has('TABHDR.LZW') ? this.d.arc.MNEGO.sheet('TAB').map(i => ui.sprite(i)) : [];
    for (let i = 0; i < 4; i++) s.blit(this.tab[i], 0x71, 0x4F);
    s.fill(9, 0x91, 0x68, 0x91, 0); s.fill(0x68, 0x50, 0x68, 0x91, 0); s.fill(10, 0x92, 0x69, 0x92, 8); s.fill(0x69, 0x51, 0x69, 0x92, 8);   // 32E2
    this.text = this.arc().read('TEXT' + L + '.LZW');
  }
  async scout() {                                                           // 7B56
    const { d, g, prov } = this, P = PROV + 32 * prov;
    this.say(this.line(this.arc().read('SCOUT.LZW'), prov), 0); this.gap(1);
    this.say(d.str(0x5EAB) + g.name(prov) + d.str(0x5EBA) + d.strp(0x5F52 + 2 * div(this.ds[P + 0x18], 40)) + d.str(0x5EBF) +
      d.strp(0x5F5A + 2 * Math.min(3, div(d.u16(P + 6) * 3 + d.u16(P + 4), 2500))) + d.str(0x5ECE) + d.strp(0x5F62 + 2 * div(this.ds[P + 0xE], 25)), 0);
    await this.click(); this.gap(2);
    this.say(d.strp(0x5F1C + 2 * prov) + d.str(0x5EF5) + g.name(prov) + d.str(0x5F06), 0);
  }
  async answer(state) {
    const { s, d, ds, ui } = this, m = ui.menu(0x4080), row = d.u16(0x42EC + 2 * this.prov) + 3 * state, opt = [0, 1, 2].map(i => ds[row + i]);
    const n = opt.indexOf(0x3D) < 0 ? 3 : 2;
    m.items.length = n; m.active = true;
    m.items.forEach((it, i) => { const t = ds[REPLY_TYPE + opt[i]]; it.text = d.strp(LABEL + 2 * t); it.key = String.fromCharCode(ds[KEY + t]); });
    s.fill(10, 0x97, 0x67, 0xC5, C.PANEL); for (let i = 4; i < 8; i++) s.blit(this.tab[i], m.x0, m.y0);
    ui.drawMenu(m, 0);
    const i = await ui.choose(m, false);
    this.say(d.strp(SPEECH + 2 * opt[i]), 9, true);
    return { opt: opt[i], type: ds[REPLY_TYPE + opt[i]], i };
  }
  /* Returns 'peace', 'war' or 'leave'. */
  async run() {                                                             // 5F82
    const { d, ds, g, prov } = this, P = PROV + 32 * prov, l = LEGION + 20 * this.legion;
    this.scene(); await this.scout();
    const table = d.u16(0x455A + 2 * prov), kind = ds[0x4322 + prov];
    let respect = div(ds[unrest], 0x22); if (g.sp(prov, 0x12) > 0x4B && respect) respect--;
    const weaker = d.u16(l + INF) + d.u16(l + CAV) < d.u16(P + 4) + d.u16(P + 6) ? kind : 0;
    let state = ds[0x4092 + prov] > ds[rank] || ds[0x40AE + prov] > ds[unrest] ? 0 : 1;
    for (;;) {
      this.say(this.variant(this.line(this.text, state)), 15, true);
      const a = await this.answer(state);
      if (a.type === 0) { await this.pause(72); return 'leave'; }
      if (a.type === 1) return 'war';
      await this.pause(72);
      if (a.type >= 14) state = ds[0x40CA + prov] > a.type - 14 ? 2 : 3;
      else state = ds[table + 2 * kind * respect + ds[STEP + a.opt] + weaker];
      if (state === 2) {
        ds[P + 0x16] = ds[P + 0x17] = a.i + 1; ds[P + 0x19] = 2; ds[P + 0x1D] = 0; g.w16(0xC106, d.u16(0xC106) + 1);
        g.w16(P + 8, Math.min(d.u16(P + 8) + d.u16(P + 4) + d.u16(P + 6), d.u16(P + 0xA)));
        this.say(this.variant(this.line(this.text, 2)), 15, true); this.gap(1); await this.click();
        if (prov !== 2) return 'peace';
        await this.barge(); state = 15;
      }
      if (prov === 2 && state >= 0x11 && state !== 0x14) {
        if (state <= 0x13) {                                                // shown the door
          this.say(this.variant(this.line(this.text, state)), 15, true); this.gap(1); await this.pause(0x90);
          this.say(d.str(0x4D0C), 0); await this.click();
        } else if (state === 0x15) await this.love();
        return 'peace';
      }
    }
  }
  sheet(n) { return this.arc().sheet(n).map(i => this.ui.sprite(i)); }
  async barge() {                                                           // 62C2
    const { s, d } = this; this.love2 = this.sheet('LOVE2');
    this.h.music(8); s.blit(this.love2[2], 0, 0); s.fill(8, 0x97, 0x6B, 0xC6, C.STONE);
    this.say(d.str(0x4DD4), 0); this.gap(1); this.say(d.str(0x4E28), 0); this.gap(1); await this.click();
    s.blit(this.love2[1], 0, 0); s.blit(this.love2[0], 8, 0x4F);
  }
  async love() {                                                            // 63B0, 4852
    const { s, ds, h } = this, a = this.sheet('LOVE1'), T = 0x3C26;
    this.gap(2); s.fill(8, 0x97, 0x6B, 0xC6, C.STONE);
    const right = i => { if (!ds[T + i]) return; s.blit(a[1], 0xE0, 0); s.blit(a[2], ds[T + i], 0); };
    s.blit(a[0], 0, 0); right(0); await this.pause(72);
    for (let i = 0; i < 28; i++) { if (i < 13) s.blit(a[3 + i], 0x55, 3); right(i); await this.pause(14); }
    await this.pause(0x90); s.fill(8, 0x4F, 0x69, 0x92, C.STONE);
    s.blit(this.love2[2], 0, 0); s.color = 4; s.center(this.d.str(0x3E2E), 0xD4, 0xB8);
    const base = s.save(); let next = h.ticks(); h.queue.length = 0;
    while (!h.queue.length) {
      if (h.ticks() > next + 72 && this.g.rnd(12) < 2) { s.blit(this.love2[3], 0, 0); await this.pause(9); s.restore(base); next = h.ticks(); }
      await h.next();
    }
    h.stop();
  }
};

/* A legion enters a province that isn't Roman; true if Rome ends up holding it. */
C.Game.prototype.confront = async function (legion, prov) {
  const { d, ds } = this, P = PROV + 32 * prov;
  let how = 'war';
  if (ds[P + 0x1B]) await this.ui.message(this.legionName(legion) + d.strp(0x4ECE) + this.name(prov) + d.strp(0x4ED2));
  else how = await new C.Parley(this, legion, prov).run();
  if (how === 'leave') return false;
  if (how === 'war') {
    if (!await this.battle(255, legion, prov)) return false;
    ds[P + 0x19] = 1; ds[P + 0x1D] = 0; ds[P + 0x16] = ds[0x5FC0];
  }
  this.dropFleet(prov); return true;
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

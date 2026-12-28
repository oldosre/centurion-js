/* The amphitheatre: choosing two gladiators, the fight, and thumbs up or down. [gladiator overlay of OVL0.OVL]
 * An animation entry is four bytes: step in x, next entry, picture, flags. Flags: 1 = takes orders, 6 = which blow, 18 = which guard. */
(function (root) {
'use strict';
const C = root.Centurion;
const MAN = 0x7E3E, BEAST = 4, END = 0xFF;                                 // gladiator: name*, number, wins, losses, status, temper, looks, skill
const NUM = 2, WINS = 3, LOSSES = 4, STATUS = 5, TEMPER = 6, LOOKS = 7, SKILL = 8;
const near = s => s << 24 >> 24;

C.Arena = class {
  constructor(game) { Object.assign(this, { g: game, s: game.s, d: game.d, ds: game.ds, h: game.h, ui: game.ui }); }
  f(i, k) { return this.ds[MAN + 10 * i + k]; }
  set(i, k, v) { this.ds[MAN + 10 * i + k] = v; }
  sheet(n) { return this.d.arc.MGLAD.sheet(n).map(i => this.ui.sprite(i)); }
  music(n) { if (this.h.music) this.h.music(n); }

  /* ---- the programme ---- */
  frame() {                                                               // B67C
    const { s, d } = this; s.fill(0, 0, 319, 199, 1);
    for (let o = 0x7BDA; o < 0x7C1A; o += 4) s.fill(0, this.ds[o + 2], 319, this.ds[o + 2], d.u16(o));
    for (let o = 0x7C1E; o < 0x7C72; o += 6) s.blit(this.arena[this.ds[o]], d.i16(o - 4), d.i16(o - 2));
  }
  poster(slot, i, mine) {                                                 // B6EC
    const { s, d, g } = this, x = slot % 3 * 0x6A + 0x38, y = Math.trunc(slot / 3) * 0x64 + 0x57, beast = this.f(i, TEMPER) === BEAST;
    s.color = 15; s.center(d.strp(MAN + 10 * i) + (!beast && this.f(i, NUM) !== 1 ? g.roman(this.f(i, NUM)) : ''), x, y - 0x50);
    if (this.f(i, WINS)) { s.center(d.str(0x7DAD), x, y - 0x46); s.center(g.roman(this.f(i, WINS)), x, y - 0x3C); }
    if (mine) s.blit(this.show[this.f(i, LOOKS)], x - 10, y);
    else s.blit(this.show[this.f(i, LOOKS) + 2], x + 10 + (beast ? 15 : 0), y);
  }
  release(list) { for (const i of list) if (this.f(i, STATUS) === 3) this.set(i, STATUS, 0); }            // B4A3
  async pick(list) {                                                      // B4DA: a gladiator and how well he's trained
    const { h, ui, d, g } = this, talents = C.addr.talents; let i = -1; h.cursor = this.cur;
    while (i < 0) {
      const e = await h.event(); if (e.k === '\x1b') return -1;
      if (e.k) continue;
      const k = [0, 1, 2, 3, 4, 5].findIndex(k => { const x = k % 3 * 0x6A + 7, y = Math.trunc(k / 3) * 0x64 + 2; return e.x >= x && e.x <= x + 0x5B && e.y >= y && e.y <= y + 0x5B; });
      if (k < 0) continue;
      i = list[k]; this.set(i, STATUS, 1); list[k] = this.g.rnd(3) + 10;  // his place on the bill goes to a wild beast
    }
    const m = ui.menu(0x7CB0), names = this.f(i, TEMPER) === BEAST ? 0x7C76 : 0x7C6E;
    m.items.forEach((it, k) => { it.text = d.strp(names + 2 * k) + d.strp(0x7C7E).replace(/\d/, k + 1); });
    ui.drawMenu(m, 1);
    for (;;) {
      const k = await ui.choose(m); if (k < 0) return -1;                 // he stays marked as taken, as in the original
      const cost = 10 * (k + 1);
      if (cost <= d.u16(talents)) { this.set(i, SKILL, k); g.w16(talents, d.u16(talents) - cost); return i; }
      ui.mark(m, k, false); await ui.message(d.str(0x7D7D));
    }
  }
  async bill() {                                                          // B38B
    const { d, g, ui } = this, talents = C.addr.talents, purse = d.u16(talents), list = [], back = () => { this.release(list); return null; };
    if (purse < 20) { await ui.message(d.str(0x7CC2)); return null; }
    this.frame();
    for (let slot = 0; slot < 6; slot++) {
      const from = g.rnd(10); let i = from;
      while (this.f(i, STATUS)) { i = (i + 1) % 10; if (i === from) break; }
      if (!this.f(i, STATUS)) { this.set(i, STATUS, 3); }
      list.push(i); this.poster(slot, i, true);
    }
    await ui.message(d.str(0x7CE4)); const own = await this.pick(list); if (own < 0) return back();
    this.frame(); list.forEach((i, k) => this.poster(k, i, false));
    if (d.u16(talents) < 10) { await ui.message(d.str(0x7D0A)); g.w16(talents, purse); this.set(own, STATUS, 0); return back(); }
    await ui.message(d.str(0x7D59)); const foe = await this.pick(list);
    if (foe < 0) { this.set(own, STATUS, 0); return back(); }             // the first one's price is lost
    this.release(list); return [own, foe];
  }

  /* ---- the fight ---- */
  fighter(i, left) {                                                      // C288
    const { d, ds } = this, k = this.f(i, LOOKS);
    return { i, left, anim: d.u16((left ? 0x7FEC : 0x7FE8) + 2 * k), pics: this.sheet(d.strp((left ? 0x7BD0 : 0x7BCC) + 2 * k)), down: ds[(left ? 0x7ED2 : 0x7ED0) + k], x: left ? 0x7F : 0xC0, y: 0xAF, state: 0, skill: this.f(i, SKILL), life: 10, wait: 0, step: 6, moved: false };
  }
  a(u, k) { return this.ds[this.a0(u) + k]; }
  a0(u) { return u.anim + 4 * u.state; }
  draw() {                                                                // C1A4: whoever is down goes underneath
    const { s, own, foe } = this; s.clip = [0, 0, 319, 0xB9]; s.blit(this.sand, 0, 0x7E); s.clip = null;
    for (const u of foe.state === foe.down ? [foe, own] : [foe.state !== foe.down && foe, own]) if (u) s.blit(u.pics[this.a(u, 2)] || u.pics[0], u.x, u.y);
  }
  life(u) {                                                               // C25F, C302
    const n = Math.trunc((Math.max(0, u.life) << 7) / 50), { s } = this;
    if (u.left) { s.fill(0, 0xBC, n, 0xC1, 4); s.fill(n, 0xBC, 0x80, 0xC1, 0x36); }
    else { s.fill(0x13F, 0xBC, 0x13F - n, 0xC1, 4); s.fill(0x13F - n, 0xBC, 0xBF, 0xC1, 0x36); }
  }
  gauge() { const x = Math.max(0, Math.min(0x91, Math.trunc(0x91 * this.crowd / 30))) + 0x52; this.s.fill(0x52, 0xD, x, 0x11, 15); this.s.fill(x, 0xD, 0xDD, 0x11, C.PANEL); }
  cheer(n) {                                                              // BB3B: excitement 0..30, and the music that goes with it
    this.crowd = Math.max(0, Math.min(30, this.crowd + n)); this.gauge();
    if (n > 0) { this.dull = 0; if (++this.keen <= 3) return; this.keen = 0; this.mood = Math.min(2, this.mood + 1); }
    else { this.keen = 0; if (++this.dull <= 3) return; this.dull = 0; this.mood = Math.max(0, this.mood - 1); }
    this.music(this.ds[0x800A + this.mood]);
  }
  blow(u, v) {                                                            // BBC8
    const hit = this.a(u, 3) & 6; if (!hit || Math.abs(v.x - u.x) >= 0x14) return;
    if ((this.a(v, 3) & 0x18) >> 2 !== hit) v.life -= u.skill + 1;
    this.cheer(1); this.bored = this.h.ticks();
  }
  order() {                                                               // B902: keys, or the numeric keypad
    const u = this.own;
    if (u.life <= 0) u.state = 9;
    else switch (this.h.dirs()) {
      case 1: if (u.x < 0x122) u.state = 2; break;
      case 2: if (u.x > 0x1E) u.state = 1; break;
      case 4: u.state = 5; break;
      case 6: u.state = 4; break;
      case 8: if (u.state === 0) u.state = this.g.rnd(2) ? 6 : 7; break;
      case 10: u.state = 3; break;
      default: u.state = 0;
    }
    u.moved = true;
  }
  think() {                                                               // BC4C
    const { ds, own, foe: u } = this, rnd = n => this.g.rnd(n), temper = this.f(u.i, TEMPER);
    if (u.life <= 0) { u.state = temper === BEAST ? 4 : 9; return; }
    if ((this.eager = this.eager + u.skill + ds[0x490] + 5 & 255) < 30) return;
    this.eager = 0;
    const close = u.x + 0x14 >= own.x, reach = !close && u.x + 0x24 >= own.x;
    if (temper === 0) u.state = close ? (rnd(2) < 1 ? 4 : 3) : 1;
    else if (temper === 1) u.state = reach ? 1 : close ? ds[0x7FF6 + rnd(10)] : 2;
    else if (temper < BEAST) {
      if (close) u.state = ds[0x8000 + rnd(10)]; else if (reach) u.state = 1;
      else u.state = [5, 5, 6, 7][rnd(4)];
    } else if (u.life > 5) u.state = reach ? 1 : close ? 3 : 1;
    else u.state = u.x < 0x1E ? 3 : close ? 3 : 2;
    if (temper !== BEAST) {
      if (u.state === 1 && u.x > 0x122) u.state = 4;
      if (u.state === 2 && u.x < 0x1E) u.state = rnd(2) < 1 ? 5 : 6;
    } else if (u.state === 1 && u.x > 0x122 || u.state === 2 && u.x < 0x1E) u.state = 3;
  }
  async fight() {                                                         // B7FE
    const { h, g, s, own, foe } = this, both = own.skill + foe.skill;
    this.keen = this.dull = 0; this.mood = 1;
    for (let k = 0; k < own.skill; k++) own.life += g.rnd(10);
    for (let k = 0; k < foe.skill; k++) foe.life += g.rnd(10);
    this.life(own); this.life(foe); this.bored = h.ticks(); this.crowd = both + 2;
    this.meter(0x4F, 0xA, 0xEA, 0x14); this.gauge();
    const ready = (u, n, act) => { if (u.wait <= 0) { u.wait = (4 - u.skill) * n; if (u.state !== END && this.a(u, 3) & 1) { act(); u.moved = true; } } u.wait--; u.step--; };
    for (let over = false; !over;) {
      if (own.state === END || foe.state === END) return;
      ready(own, 4, () => this.order()); ready(foe, 2, () => this.think());
      const at = h.ticks(), to = [own, foe].map(u => { const x = u.x + (u.moved ? near(this.a(u, 0)) : 0); u.moved = false; return x; });
      if (to[1] < to[0]) { own.x = to[0]; foe.x = to[1]; }
      else if (g.rnd(2)) { if (own.x > to[1]) foe.x = to[1]; }
      else if (foe.x < to[0]) own.x = to[0];
      this.draw();
      if (!own.step) { this.blow(own, foe); this.life(foe); own.state = this.a(own, 1); own.moved = true; own.step = 6; }
      if (!foe.step) { this.blow(foe, own); this.life(own); foe.state = foe.state === END ? END : this.a(foe, 1); foe.moved = true; foe.step = 6; }
      await h.wait(at + 4);
      if (h.ticks() - this.bored > 0xD8) { this.cheer(-1); this.bored = h.ticks(); }
      const out = u => u.state === 0 || u.state === END; over = (own.state === END || foe.state === END) && out(own) && out(foe);
    }
  }
  meter(x0, y0, x1, y1) {                                                 // 3233
    const { s } = this; s.fill(x0, y0, x1, y1, C.PANEL);
    s.fill(x0, y0, x0, y1, 8); s.fill(x0 + 1, y0 + 1, x0 + 1, y1 - 1, 8); s.fill(x1, y0, x1, y1, 8); s.fill(x1 - 1, y0 + 1, x1 - 1, y1 - 1, 8);
    s.fill(x0, y1, x1, y1, 0); s.fill(x0 + 1, y1 - 1, x1 - 1, y1 - 1, 0); s.fill(x0, y0, x1, y0, 15); s.fill(x0 + 1, y0 + 1, x1 - 1, y0 + 1, 15);
  }

  /* ---- judgement ---- */
  async verdict() {                                                       // BDEA
    const { g, h, s, d, own, foe, ui } = this, won = own.life > 0, lost = foe.life > 0, add = (u, k) => this.set(u.i, k, this.f(u.i, k) + 1);
    const thrilled = (own.skill + foe.skill + 2) * 2 < this.crowd, beast = this.f(foe.i, TEMPER) === BEAST; let upset = 0, dead = [];
    add(own, won ? WINS : LOSSES); if (won) { upset = Math.max(0, foe.skill - own.skill); if (upset) g.addFame(upset); g.addFame(3); }
    add(foe, lost ? WINS : LOSSES); if (lost) { const n = Math.max(0, own.skill - foe.skill); if (n) g.addFame(n); upset += n; }
    if (upset) g.addFame(3);
    if (!won && !lost) { g.addFame(3); dead = [foe, own]; }
    else if (beast) dead = lost ? [own] : [foe];                          // no mercy with beasts
    if (won && lost) { this.buryAll(beast ? dead : []); return; }
    if (!dead.length) {
      const up = won ? own : foe, down = won ? foe : own; down.state = down.down;
      for (let there = false; !there;) {
        const at = h.ticks(); if (this.a(up, 3) & 1) up.state = 1;
        up.x += near(this.a(up, 0)); this.draw(); await h.wait(at + 4);
        there = foe.x >= own.x; up.state = this.a(up, 1); down.state = this.a(down, 1) === END ? down.down : this.a(down, 1);
      }
      down.state = down.down;
      s.blit(this.arena[3], 0x4F, 0x14); this.gauge(); h.cursor = this.cur;
      await ui.message(d.str(0x800E)); let kill = null; h.queue.length = 0; h.down.clear();
      while (kill === null) {
        await h.next(); const e = h.queue.shift();
        if (e && e.b && e.y >= 0x14 && e.y <= 0x51) { if (e.x >= 0x4F && e.x <= 0x9C) kill = false; else if (e.x >= 0x9D && e.x <= 0xEA) kill = true; }
        if (h.dirs() === 8) kill = false; else if (h.dirs() === 4) kill = true;
      }
      if (kill) { up.state = 8; dead = [down]; this.draw(); }
      const n = kill !== thrilled ? 5 : -5; this.cheer(n); g.addFame(n);  // a good fight earns mercy, a dull one doesn't
    }
    this.buryAll(dead);
  }
  buryAll(dead) {                                                         // C0F9: a namesake takes the place of the dead
    for (const u of dead) {
      const i = u.i; this.set(i, LOSSES, 0); this.set(i, WINS, 0); this.set(i, NUM, this.f(i, NUM) + 1);
      if (this.f(i, TEMPER) !== BEAST) { this.set(i, LOOKS, this.g.rnd(2)); this.set(i, TEMPER, this.g.rnd(4)); }
      this.set(i, STATUS, 0);
    }
  }

  async run() {                                                           // B0E0
    const { s, d, ds, h, g, ui } = this; this.cur = h.cursor; h.cursor = null; this.eager = ds[0x800D];
    const stop = () => { if (h.stop) h.stop(); }; this.show = this.sheet('SHOW'); this.arena = this.sheet('ARENA'); this.sand = ui.picture('MGLAD', 'ARENABTM.CBM');
    s.fill(0, 0, 319, 199, 0); s.blit(ui.picture('MGLAD', 'COLOSEUM.CBM'), 0, 0); stop(); this.music(4);
    h.queue.length = 0; await h.until(h.ticks() + 0x1B0); this.music(7);
    const pair = await this.bill(); h.cursor = null; if (!pair) { stop(); h.cursor = this.cur; return; }
    this.music(5); this.frame(); s.color = 15; s.center(d.str(0x7BBF), 0xA0, 0x7D); this.poster(5, pair[0], true); this.poster(3, pair[1], false);
    this.own = this.fighter(pair[0], false); this.foe = this.fighter(pair[1], true); this.music(4);
    await ui.message('', true); s.fill(0, 0, 319, 199, 0); s.blit(this.arena[0], 0, 0); s.blit(this.sand, 0, 0x7E); this.draw(); this.music(5);
    g.w16(0xC100, d.u16(0xC100) + 1); if (near(ds[0xED4]) > 10) ds[0xED4] = 10; g.w16(0xED8, 0);
    await this.fight(); g.w16(0x154C, d.u16(C.addr.turn)); await this.verdict(); stop();
    ds[0x800D] = this.eager; h.cursor = this.cur; await ui.message('', true);
    this.set(pair[0], STATUS, 0); this.set(pair[1], STATUS, 0);
  }
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

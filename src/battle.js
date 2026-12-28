/* Land battles. [overlay at file offset 09A0 of OVL0.OVL]
 * Units stand on a 48x48 grid seen from a corner. Each has up to three orders of (direction, steps);
 * directions: 0 = +x (down right), 1 = +y (down left), 2 = -x, 3 = -y. One turn lasts 12 ticks. */
(function (root) {
'use strict';
const C = root.Centurion, { PROV, LEGION } = C.addr, { INF, CAV, NUM, COURAGE, TYPE, HONOUR, GENERAL } = C.L;
const div = (a, b) => Math.trunc(a / b), N = 48;
const HORSE = 0, ELEPHANT = 1, FOOT = 2, LEADER = 3;
const IDLE = 0, ORDERS = 1, MELEE = 2, PANIC = 3, GONE = 4;               // unit states
const STAND = 0, WALK = 1, TURN = 2, FIGHT = 3, DIE = 4;                  // actions
const NONE = 0x80, WALL = 0xFE;                                           // no order; edge of the field
const WIDE = 0x6AE8, DEEP = 0x6AEC, GEN = 0x1A1C, SCREEN = [0x748E, 0x7496, 0x749E, 0x74A6];

C.Battle = class {
  /* foe: {origin, cav, inf, elephants, leader, courage} */
  constructor(game, legion, prov, foe) {
    Object.assign(this, { g: game, s: game.s, d: game.d, ds: game.ds, h: game.h, ui: game.ui, legion, prov, foe, l: LEGION + 20 * legion });
    this.gen = GEN + 6 * this.ds[this.l + GENERAL]; this.grid = new Uint8Array(N * N); this.idle = [0, 0]; this.moved = [false, false]; this.over = 0;
  }
  rnd(n) { return this.g.rnd(n); }
  wide(u) { return this.ds[WIDE + u.type]; }
  deep(u) { return this.ds[DEEP + u.type]; }

  /* ---- setting up ---- */
  field() {                                                               // BE3C: the diamond visible on screen
    const wall = (x, y) => { if (x >= 0 && x < N && y >= 0 && y < N) this.grid[x * N + y] = WALL; };
    for (let i = 0; i < 19; i++) wall(18 - i, i);
    for (let i = 0; i < 24; i++) { wall(i, i + 0x17); wall(0x2B - i, 0x17 - i); wall(i + 0x17, 0); }
    for (let i = 0; i < 20; i++) wall(i + 0x18, 0x2F - i);
    for (let i = 19; i < 22; i++) wall(0, i);
    wall(0x13, 0);
  }
  scenery() {                                                             // BB97
    const { g, ui, s, ds } = this;
    s.px.set(ui.picture('BATL', ds[PROV + 32 * this.prov + 0xD] === 1 ? 'DESERT.CBM' : 'BATTLENW.CBM').src.px);
    if (ds[PROV + 32 * this.prov + 0xD] !== 1) s.blit(ui.picture('BATL', 'WATER.CBM'), 0, 0);
    this.ground = s.save();
    const o = this.foe.origin, tribal = o >= 0xB && o <= 0xE || o >= 0x17 && o <= 0x1A;
    const swap = Array.from(ds.subarray(0x7252, 0x7262)); swap[4] = ds[0x7262 + o];     // enemy tunics
    const load = (n, sw) => this.d.arc.BATL.sheet(n).map(i => ({ w: i.w, h: i.h, xo: i.xo, yo: i.yo, src: this.d.expand(i, undefined, sw) }));
    this.sprites = [['RI', 0], ['RC', 0x2D], ['RG', 0x75], [tribal ? 'BI' : 'RI', 0xBF, swap], ['RC', 0xEC, swap], [tribal ? 'BG' : 'RG', 0x134, swap], ['EE', 0x17E]]
      .map(([n, first, sw]) => [first, load(n, sw)]).reverse();
  }
  muster() {                                                              // C153, C238
    const { d, ds, l, foe } = this, inf = d.u16(l + INF), cav = d.u16(l + CAV), chunk = Math.min(500, Math.max(div(inf + 11, 12), d.u16(0x7402 + 2 * ds[0x48E])));
    this.u = [null];
    const add = (men, size, type, face, side, morale) => {
      for (; men > 0; men -= size) this.u.push({ i: this.u.length, men: Math.min(men, size), x: 0, y: 0, turning: true, ord: [NONE, NONE, NONE], type, side, morale, state: IDLE, face, frame: 0, cur: STAND, next: STAND, anim: ds[0x7244 + 2 * type + side] });
    };
    const m = ds[l + COURAGE];
    add(cav, 150, HORSE, 3, 0, m); add(inf, chunk, FOOT, 3, 0, m); this.leader = this.u.length; add(5, 5, LEADER, 3, 0, m);
    const own = this.u.length;
    add(foe.elephants, 20, ELEPHANT, 1, 1, foe.courage); add(foe.cav, 150, HORSE, 1, 1, foe.courage); add(foe.inf, 500, FOOT, 1, 1, foe.courage); add(5, 5, LEADER, 1, 1, foe.courage);
    this.foes = this.u.length - own;
  }
  deploy(side, form) {                                                    // C2F2
    const { d, ds } = this, F = d.u16(0x76EC + 2 * form), base = F + 0x24 + 2 * side, mine = this.u.filter(u => u && u.side === side);
    const at = (u, slot) => { const k = side ? -1 : 1; u.x = ds[base] + k * this.sb(F + 2 + 2 * slot); u.y = ds[base + 1] + k * this.sb(F + 3 + 2 * slot); };
    if (side) mine.filter(u => u.type === ELEPHANT).forEach((u, k) => { u.x = ds[0x73DA + 6 * form + k]; u.y = ds[0x73F8 + form]; this.place(u); u.ord[0] = WALL; });
    const horse = mine.filter(u => u.type === HORSE);
    for (let k = 0; k < 4 && k < horse.length; k++) { const u = horse[k], slot = ds[F + 0x28 + k]; at(u, slot); if (side) { u.x--; u.y--; } u.ord[0] = slot; this.place(u); }
    let n = 0;
    for (const u of mine) {
      if (u.ord[0] !== NONE) continue;
      for (let ok = false; !ok && n <= 0x11;) {
        const slot = u.type === LEADER ? 0x10 : n++; ok = u.type === LEADER; at(u, slot);
        if (side) { u.x += 1 - this.wide(u); if (u.type !== FOOT) u.y--; }
        if (!this.probe(u)) ok = true;
        if (ok) { u.ord[0] = slot; this.place(u); }
      }
    }
  }
  sb(o) { return this.ds[o] << 24 >> 24; }
  plan(form, k) { return 0x76F6 + 10 * (5 * form + k); }                  // {name*, 3 offsets into TACTICS, eager}
  brief(side, plan) {                                                     // C525
    for (const u of this.u) if (u && u.side === side) {
      const slot = u.ord[0]; u.ord[0] = NONE;
      if (slot === WALL) u.ord[0] = 0x4B;
      else for (let i = 0; i < 3; i++) {
        const o = this.d.u16(plan + 2 + 2 * i); if (o === 0xFFFF || slot === NONE) { u.ord[i] = NONE; continue; }
        const b = this.tactics[o + slot]; u.ord[i] = side ? ((b >> 6) + 2 & 3) << 6 | b & 63 : b;
      }
      u.state = ORDERS;
    }
  }
  weigh(o) { const r = this.rnd(100); let i = -1, t = 0; do t += this.ds[o + ++i]; while (t <= r && i < 4); return i; }

  /* ---- the grid ---- */
  cells(u, f) {
    const flat = u.face === 0 || u.face === 2, nx = flat ? this.deep(u) : this.wide(u), ny = flat ? this.wide(u) : this.deep(u);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (f((u.x + i) * N + u.y + j) === false) return;
  }
  place(u) {                                                              // CA55
    if (u.state === GONE) return;
    let out = false; this.cells(u, c => { if (!this.grid[c]) this.grid[c] = u.i; if (this.grid[c] === WALL || c < 0 || c >= N * N) { out = true; return false; } });
    if (out) { u.state = GONE; this.lift(u); }
  }
  lift(u) { this.cells(u, c => { if (this.grid[c] === u.i) this.grid[c] = 0; }); }           // CB3C
  probe(u) { let r = 0; this.cells(u, c => { const v = this.grid[c]; if (v === WALL) r = WALL; else if (v && v !== u.i) r = 255; }); return r; }    // C7E7
  probeFoe(u) { let r = 0; this.cells(u, c => { const v = this.grid[c]; if (v === WALL) r = WALL; else if (v && this.u[v].side !== u.side) r = 255; }); return r; }   // C890
  front(u, dir) {                                                         // C948
    const o = [], w = this.wide(u), dp = this.deep(u);
    for (let k = 0; k < w; k++) { const v = this.grid[dir === 0 ? (u.x + dp) * N + u.y + k : dir === 1 ? (u.x + k) * N + u.y + dp : dir === 2 ? (u.x - 1) * N + u.y + k : (u.x + k) * N + u.y - 1]; o.push(v && v < WALL ? this.u[v] : null); }
    return o;
  }

  /* ---- one unit's turn ---- */
  act(u, a) { if (u.next !== DIE) u.next = a; }                           // B925
  flee(u) {                                                               // D08E: run for one's own edge
    if (u.state === GONE) return;
    const dir = u.side ? 3 : 1; u.ord[0] = dir << 6 | (u.side ? u.y : 0x2C - u.y);
    if (u.face !== dir) u.turning = true;
  }
  panic(u) { u.state = PANIC; this.flee(u); }
  nerve(u) {                                                              // B7BE: a living general steadies those near him
    let m = u.morale;
    if (u.side === 0 && this.ds[this.gen + 4] === 0) { const g = this.u[this.leader]; m += Math.max(0, this.ds[this.gen + 2] - Math.abs(g.x - u.x) - Math.abs(g.y - u.y)); }
    return m;
  }
  seek(u) {                                                               // B5E3: head for the nearest enemy
    let best = null, bd = Infinity;
    for (const t of this.u) if (t && t.side !== u.side && t.state !== GONE && t.state !== PANIC) {
      const q = (t.x - u.x) ** 2 + (t.y - u.y) ** 2; if (q < bd || q === bd && t.type === LEADER) { best = t; bd = q; }
    }
    if (!best) { u.ord[0] = NONE; return; }
    const dx = u.x - best.x, dy = u.y - best.y;
    let a = (dx > 0 ? 2 : 0) << 6 | Math.abs(dx) + 1 >> 1, b = (dy > 0 ? 3 : 1) << 6 | Math.abs(dy) + 1 >> 1;
    if (dy > dx) [a, b] = [b, a];
    if (a & 63) { u.ord[0] = a; if (this.front(u, a >> 6).slice(0, 2).some(t => t && t.side === u.side)) u.ord[0] = b; } else u.ord[0] = b;
    u.turning = true;
  }
  march(u) {                                                              // CDC7: true if it did anything but stand
    if (!u.men || u.state === GONE || u.cur === DIE || (u.cur & 15) === TURN) return false;
    const o = u.ord[0]; let n = o & 63, dir = o >> 6, moved = false;
    if (o === NONE || !n) { if (u.state === MELEE) { this.seek(u); return true; } return false; }
    const px = u.x, py = u.y; this.lift(u);
    if (dir === 0) u.x++; else if (dir === 1) u.y++; else if (dir === 2) u.x--; else u.y--;
    n--; this.act(u, WALK);
    const back = () => { n++; u.x = px; u.y = py; };
    if (u.state === PANIC && u.type !== ELEPHANT) { if (this.probeFoe(u) === 255) { back(); this.act(u, STAND); } else moved = true; }
    else if (this.probe(u) !== 255) moved = true;
    else {
      back(); const free = !this.front(u, u.face).some(t => t && t.side !== u.side);
      this.act(u, STAND);
      if (free && u.state === MELEE) { u.ord[0] = NONE; this.seek(u); dir = u.ord[0] >> 6; n = u.ord[0] === NONE ? 0 : u.ord[0] & 63; }
    }
    if (n) u.ord[0] = dir << 6 | n;
    else { u.turning = true; if (u.state === MELEE) { this.seek(u); moved = true; } else u.ord = [u.ord[1], u.ord[2], NONE]; }
    this.place(u);
    if (u.y === 1 || u.y === 0x2C) { u.state = GONE; this.lift(u); }
    this.moved[u.side] = moved; return moved;
  }
  wheel(u) {                                                              // CC7C
    if (!(u.ord[0] & 63)) { u.turning = false; return; }
    this.lift(u); const old = u.face, want = u.ord[0] >> 6;
    if (want === old) u.turning = false;
    else if (u.type === FOOT) { u.turning = false; u.face = want; }
    else {
      const px = u.x, py = u.y; u.face = Math.abs(want - old) === 2 ? want + old >> 1 : want;
      if (u.type === ELEPHANT || u.type === LEADER) { u.x += this.sb(0x740A + 4 * old + u.face); u.y += this.sb(0x741A + 4 * old + u.face); }
      if (this.probe(u) === 255) { u.x = px; u.y = py; u.face = old; this.act(u, STAND); }
      else { if (u.face === want) u.turning = false; this.act(u, old << 4 | TURN); }
    }
    this.place(u);
  }
  blow(a, t) {                                                            // B319
    let k = this.ds[0x6AF0 + (a.type * 3 + t.type) * 4 + (a.face - t.face & 3)]; const lv = this.ds[0x48E];
    if (lv === 0 && t.side === 0 || lv === 3 && t.side === 1) k = k * 3 >> 1; else if (lv === 2 && t.side === 1) k = k * 5 >> 2;
    const max = div(64, k); let n = div(a.men, this.ds[0x6B14 + a.type]) + 1, sum = 0;
    while (n--) sum += this.rnd(max + 1);
    return t.type === ELEPHANT ? sum : Math.max(1, sum);
  }
  fight(u) {                                                              // B0E0
    if (!u.men || u.state === GONE || u.type !== ELEPHANT && u.state === PANIC) return;
    for (const t of this.front(u, u.face)) {
      if (!t || t.side === u.side && u.type !== ELEPHANT) continue;
      this.act(u, FIGHT);
// The original also means elephants to frighten soldiers who have never met any, but it tests the flag of the
      // elephants' own side, which is always clear, so nobody is ever frightened. Kept that way.
      if (t.cur === STAND && u.state < PANIC) { const f = u.face + 2 & 3; if (t.face !== f) { t.turning = true; t.ord[0] = f << 6 | 1; } }
      if (t.type === LEADER) {
        t.men = t.men - 1 & 0xFFFF;                                       // wraps past zero, as in the original
        if (!t.men) {
          this.act(t, DIE);
          for (const v of this.u) if (v && v.side === t.side && v.state !== GONE) { v.morale = Math.max(0, v.morale - 15); if (this.rnd(100) > v.morale) this.panic(v); }   // B4E5
          if (t.side === 0) this.ds[this.gen + 4] = 2;
        }
        t.left = t.men;
      } else if (u.type !== LEADER) t.left = Math.max(0, t.left - this.blow(u, t));
    }
  }
  losses() {                                                              // B405
    for (const u of this.u) {
      if (!u || !u.men || u.type === LEADER) continue;
      const lost = u.men - u.left;
      if (lost * 16 > u.men) { u.morale = Math.max(0, u.morale - (lost >> 1)); if (u.morale < 50 && this.rnd(100) > 2 * this.nerve(u)) this.panic(u); }
      else if (u.type === ELEPHANT && lost && this.rnd(100) > 75) this.panic(u);
      u.men = u.left; if (!u.men) this.act(u, DIE);
    }
  }
  turn(t) {                                                               // E07D
    const { ds } = this, live = this.u.filter(Boolean); this.list = []; live.forEach(u => { u.left = u.men; });
    for (const u of live) {
      if (u.state === GONE) continue;
      if (u.frame === 0) {
        if (!u.turning) {
          if (!this.march(u)) this.fight(u);
          if (u.state === PANIC && u.type === ELEPHANT && u.men) {        // D012: a mad elephant wanders
            this.lift(u); const f = this.rnd(3) ? u.face : this.rnd(4); if (f !== u.face) u.turning = true; u.ord[1] = f << 6 | 2; this.place(u);
          }
        } else this.wheel(u);
        if (u.side && t > 15 && u.state === ORDERS) {                     // B54C: enemy captains break off to charge
          const n = Math.min(13, live.filter(v => v.state !== GONE).length), v = this.foe.leader - ds[0x6B18 + (n - 1 & 0xFC) + div(u.morale, 25)];
          if (v >= 0 && v < this.rnd(100)) u.state = MELEE;
        }
        this.pose(u);
      }
      this.show(u, true);
    }
    this.losses(); this.draw();
    for (const k of [0, 1]) { this.idle[k] = this.moved[k] ? 0 : this.idle[k] + 1; this.moved[k] = false; }
    if (this.eager && this.idle[1] >= 10) for (const u of live) if (u.side && u.state === ORDERS) u.state = MELEE;
  }
  done() {                                                                // E5B8
    const up = k => this.u.some(u => u && u.side === k && u.men && u.type !== LEADER && u.state !== GONE && u.state !== PANIC);
    if (!up(0) || !up(1)) this.over++;
    return this.over > 30;
  }

  /* ---- drawing ---- */
  pose(u) {                                                               // B848
    if (u.cur === DIE) { u.state = GONE; this.lift(u); return; }
    const a = u.next & 15, dir = a === TURN ? u.next >> 4 & 3 : u.face;
    u.anim = this.ds[0x6C24 + (a * 4 + u.type) * 4 + dir] + (a === TURN && (u.face === 1 || u.face === 2) ? 1 : 0);
    u.cur = u.next; u.next = this.ds[0x724C + a];
  }
  show(u, step) {                                                         // B94D
    if (u.state === GONE) return;
    const { d, ds } = this, f = d.u16(0x6DA6 + 2 * u.anim);
    const spr = d.u16(0x6B28 + 2 * u.anim) + (ds[f] === 255 ? u.frame : ds[f + u.frame]) + (u.side ? 0xBF : 0);
    this.list.push({ key: u.y << 8 | u.x, x: u.x, y: u.y, spr, off: d.u16(0x719C + 2 * u.anim) + 2 * u.frame });
    if (step && ++u.frame >= ds[0x6BD0 + u.anim]) u.frame = 0;
  }
  spot(x, y) { return [(x - y) * 8 + 0xA4, (x + y) * 4 - 0x4A]; }         // C7B0
  draw() {                                                                // BA72
    this.s.restore(this.ground); this.list.sort((a, b) => a.key - b.key);
    for (const e of this.list) {
      const [first, sheet] = this.sprites.find(q => q[0] <= e.spr), img = sheet[e.spr - first], [x, y] = this.spot(e.x, e.y);
      if (img) this.s.blit(img, x + this.sb(e.off), y + this.sb(e.off + 1) - 4);
    }
  }
  redraw() { this.list = []; for (const u of this.u) if (u) this.show(u, false); this.draw(); }                 // BB4D

  /* ---- giving orders; the battle is paused meanwhile ---- */
  cellAt(mx, my) { const a = (my - 2) * 2, b = mx - 4; let q = a - b; if (q < 0) q -= 15; return [div(a + b, 16), div(q, 16) + 0x14]; }       // C752
  unitAt(mx, my) {                                                        // D2DD
    const [x, y] = this.cellAt(mx, my), look = (i, j) => { const v = x + i >= 0 && x + i < N && y + j >= 0 && y + j < N ? this.grid[(x + i) * N + y + j] : 0; return v && v < WALL ? this.u[v] : null; };
    let u = look(0, 0); for (let o = 0x74BC; !u && o < 0x74D4; o += 2) u = look(this.sb(o), this.sb(o + 1));
    return u;
  }
  dot(x, y) { this.s.fill(x - 1, y - 1, x + 1, y + 1, 1); }               // 0524
  middle(u, x, y) {                                                       // DBEB
    const flat = u.face === 0 || u.face === 2, a = this.spot(x, y), b = this.spot(x + (flat ? this.deep(u) : this.wide(u)), y + (flat ? this.wide(u) : this.deep(u)));
    return [a[0] + b[0] >> 1, a[1] + b[1] - 8 >> 1];
  }
  path(u) {                                                               // DA35
    if (u.state === GONE) return;
    let { x, y } = u, p = this.middle(u, x, y); this.dot(...p);
    for (const o of u.ord) {
      if (o === NONE) continue;
      const n = o & 63, k = o >> 6; if (k === 0) x += n; else if (k === 1) y += n; else if (k === 2) x -= n; else y -= n;
      const q = this.middle(u, x, y), m = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]), 1);
      for (let i = 0; i <= m; i++) this.dot(Math.round(p[0] + (q[0] - p[0]) * i / m), Math.round(p[1] + (q[1] - p[1]) * i / m));
      p = q;
    }
    if (u.type === LEADER) { const r = this.ds[this.gen + 3]; for (let a = 0; a < 360; a++) this.dot(...this.spot(Math.round(u.x + r * Math.cos(a * Math.PI / 180)), Math.round(u.y + r * Math.sin(a * Math.PI / 180)))); }
  }
  heard(u) {                                                              // D8AD: orders carry as far as the general's voice
    if (this.ds[this.gen + 4]) return false;
    const g = this.u[this.leader], v = this.ds[this.gen + 3]; return v * v >= (g.x - u.x) ** 2 + (g.y - u.y) ** 2;
  }
  card(u) {                                                               // DC72
    const { s, d, ds } = this; if (!u.men) return;
    const left = this.spot(u.x, u.y)[0] < 0x9F;
    if (u.type !== LEADER) {
      const x = left ? 0xF7 : 2; s.box(x, 0x18, x + 0x46, 0x40, C.PANEL); s.color = 15;
      s.text(this.g.roman(u.i) + (u.side ? d.str(0x751A) : d.strp(0x74BA)), x + 5, 0x1D);
      s.text(u.men + d.strp(0x753C + 2 * u.type), x + 5, 0x1D + s.lh);
      const q = div(u.morale, 25); s.color = u.state === PANIC ? 4 : d.u16(0x7544 + 2 * q);
      s.text(u.state === PANIC ? 'Panicked' : d.strp(0x7486 + 2 * q), x + 5, 0x1D + 2 * s.lh);
      return;
    }
    const t = u.side ? d.strp(0x7542) : d.strp(this.gen) + d.str(0x7529) + ds[this.gen + 2] + d.str(0x7534) + ds[this.gen + 3];
    const r = s.measure(t, 0, 0, 0, 0), w = r[2] - r[0] + 14, h = r[3] - r[1] + 14, x = left ? 0x13D - w : 2;
    s.box(x, 0x18, x + w, 0x18 + h, C.PANEL); s.color = 15; s.center(t, x + (w >> 1), 0x1F);
  }
  async loose(u, o) {                                                     // D7E8
    if (u.type === LEADER) return;
    await this.ui.message(this.d.strp(0x74B6) + this.d.strp(0x74BA) + ' ' + this.g.roman(u.i) + '!');
    if (u.state === MELEE) { u.ord[0] &= 0xC0; u.state = ORDERS; }
    if (u.state === ORDERS) { u.state = MELEE; this.seek(u); if (o & 63) { u.ord[1] = u.ord[0]; u.ord[0] = o; } }
  }
  async recall(u, o) {                                                    // D77C
    await this.ui.message(this.d.str(0x74E8)); if (u.state === GONE) return;
    if (u.state === MELEE) u.state = ORDERS;
    this.flee(u); if (o & 63) { u.ord[1] = u.ord[0]; u.ord[0] = o; }
  }
  button(e) {                                                             // D978
    if (e.k) return 'SDMR'.indexOf(e.k);
    return SCREEN.findIndex(o => { const r = [0, 2, 4, 6].map(k => this.d.i16(o + k)); return e.x >= r[0] && e.y >= r[1] && e.x <= r[2] && e.y <= r[3]; });
  }
  async command() {                                                       // D198
    const { s, d, h } = this;
    for (;;) {
      this.redraw(); const clean = s.save();
      SCREEN.forEach((o, i) => { const r = [0, 2, 4, 6].map(k => d.i16(o + k)); s.box(...r, C.PANEL); s.color = 15; s.text(d.strp(0x74AE + 2 * i), r[0] + 5, r[1] + 5); });
      const withBar = s.save(), e = await h.event(), b = this.button(e);
      if (b === 1 || e.k === '\x1b' || e.k === '\r' || e.k === ' ') return;
      if (b === 0) { s.restore(clean); this.u.forEach(u => u && !u.side && this.path(u)); await h.event(); continue; }
      const own = this.u.filter(u => u && !u.side);
      if (b === 2) {
        await this.ui.message(d.strp(0x74B6) + d.strp(0x74B8));
        for (const u of own) { if (u.state === MELEE) { u.ord[0] &= 0xC0; u.state = ORDERS; } if (u.state === ORDERS) { if (u.type === LEADER) u.ord[0] &= 0xC0; else { u.state = MELEE; this.seek(u); } } }
        return;
      }
      if (b === 3) {
        await this.ui.message(d.str(0x74D4));
        for (const u of own) if (u.state !== GONE) { if (u.state === MELEE) u.state = ORDERS; this.flee(u); }
        return;
      }
      if (!e.b) continue;
      let u = this.unitAt(e.x, e.y); if (!u) continue;
      if (u.side) { this.card(u); await h.event(); continue; }
      await this.direct(u, withBar);
    }
  }
  /* One unit is selected: drag from it to set a march, or press Melee / Retreat. */
  async direct(u, bar) {                                                  // D33A
    const { s, h } = this, view = () => { s.restore(bar); this.card(u); this.path(u); };
    view();
    const ok = u.state !== PANIC && this.heard(u); let first = true;
    for (;;) {
      if (!first) {
        const e = await h.event(), b = this.button(e), o = u.ord[0] & 63 ? u.ord[0] & 0xC0 | 1 : 0;
        if (ok && b === 2) return this.loose(u, o);
        if (ok && b === 3) return this.recall(u, o);
        if (!e.b || b >= 0 || this.unitAt(e.x, e.y) !== u || !ok) return;
      }
      first = false;
      let from = this.cellAt(h.mx, h.my).join(), set = false;
      while (h.held) {
        await h.next(); const c = this.cellAt(h.mx, h.my); if (!ok || c.join() === from) continue;
        from = c.join(); set = true; const dx = u.x - c[0], dy = u.y - c[1], ax = Math.abs(dx), ay = Math.abs(dy);          // CBEE
        u.ord = [(ay <= ax ? dx > 0 ? 2 : 0 : dy > 0 ? 3 : 1) << 6 | Math.min(63, Math.max(ax, ay)), NONE, NONE]; view();
      }
      if (set) { u.turning = true; u.state = ORDERS; return; }
    }
  }

  /* ---- start to finish; true if Rome holds the field ---- */
  async run() {                                                           // DF24
    const { s, d, ds, h, g, ui, foe, l } = this, arc = d.arc.BATL;
    this.tactics = arc.read('TACTICS.LZW'); this.field(); this.scenery(); this.muster();
    const m = ui.menu(0x73B6); ui.drawMenu(m, 2);
    const style = ds[PROV + 32 * foe.origin + 0x1A]; this.form = [0, this.weigh(0x77F0 + 5 * (4 * style + (this.foes - 2 >> 2)))];
    const f = await ui.choose(m); if (f < 0) return null; this.form[0] = f;
    this.deploy(0, f); this.deploy(1, this.form[1]); this.redraw();
    const m2 = ui.menu(0x73C8); for (let k = 0; k < 4; k++) m2.items[k].text = d.strp(this.plan(f, k));
    const p = d.u16(0x7986 + 2 * (5 * style + this.form[1])); this.tac = [0, p ? this.weigh(p + 5 * f) : this.rnd(4)];
    this.eager = ds[this.plan(this.form[1], this.tac[1]) + 8] === 1;
    ui.drawMenu(m2, 2); const t = await ui.choose(m2); if (t < 0) return null; this.tac[0] = t;
    this.brief(0, this.plan(f, t)); this.brief(1, this.plan(this.form[1], this.tac[1]));
    if (foe.elephants) ds[l + HONOUR] = 255;
    const land = prov => prov >= 11 && prov <= 14 || prov >= 23 && prov <= 26; this.tune = land(foe.origin) ? 9 : 11;        // BC98: north or south
    if (h.sound && h.sound.on) { h.music(this.tune); h.queue.length = 0; await h.until(h.ticks() + 0x1B0); }                   // the fanfare; here a key cuts it short
    h.music(this.tune + 1); h.queue.length = 0;
    for (let n = 0; !this.done(); n++) {
      const at = h.ticks(); this.turn(n); let ask = false;
      do { await h.next(); if (h.queue.length) { h.queue.length = 0; ask = true; } } while (h.ticks() < at + 12);
      if (ask) await this.command();
    }
    return this.reckon();
  }
  async reckon() {                                                        // E21A
    this.h.stop(); const { d, ds, l, g, foe, s, ui, prov } = this, sum = (side, type) => this.u.reduce((t, u) => t + (u && u.side === side && u.type === type ? u.men : 0), 0);
    const win = this.u.some(u => u && !u.side && u.men && u.type !== LEADER && u.state !== PANIC && u.state !== GONE);
    const inf = sum(0, FOOT), cav = sum(0, HORSE), was = d.u16(l + INF) + d.u16(l + CAV), hisWas = foe.inf + foe.cav + foe.elephants;
    g.w16(l + INF, inf); g.w16(l + CAV, cav);
    Object.assign(foe, { inf: sum(1, FOOT), cav: sum(1, HORSE), elephants: sum(1, ELEPHANT) });
    const left = foe.inf + foe.cav, hisLost = hisWas - left - foe.elephants;
    if (win) {
      ds[l + COURAGE] = ds[l + COURAGE] > 0x5E ? 0x63 : ds[l + COURAGE] + 5;
      if (foe.origin === prov) g.w16(PROV + 32 * prov + 8, Math.min(left, g.pw(prov, 0xA)));
      for (const r of g.near(prov)) if (r < 27) ds[PROV + 32 * r + 0x11] = Math.min(100, g.sp(r, 0x11) + 25);
      g.w16(0xC0FA, d.u16(0xC0FA) + 1);
    } else if (!inf && !cav) g.destroyLegion(this.legion); else ds[l + COURAGE] = Math.max(0, ds[l + COURAGE] - 5);
    const plan = k => d.strp(this.plan(this.form[k], this.tac[k])), name = g.roman(ds[l + NUM]) + d.str(l);
    const text = d.strp(win ? 0x7AD8 : 0x7ADA) + d.strp(0x7ADE) + name + d.strp(0x7AE4) + g.name(foe.origin) + d.strp(0x7AE8) + d.strp(0x5F1C + 2 * foe.origin) + d.strp(0x7AEC) +
      plan(1) + d.strp(0x7AF0) + plan(0) + d.strp(0x7AF4) + d.strp(this.gen) + d.strp(0x7AF8) + d.strp(win ? 0x7AD6 : 0x7AD4) + name + d.strp(0x7B00) + g.name(foe.origin) + d.strp(0x7B04);
    let [x0, y0, x1, y1] = s.measure(text, 0, 0, 0x9F, 0x63); x0 -= 7; y0 -= 7; x1 += 7; y1 += 7;
    this.h.music(this.tune); s.box(x0, y0, x1, y1, C.PANEL); s.color = 0; s.center(text, x0 + x1 >> 1, y0 + 7);
    s.right(was - inf - cav, 0x78, 0x8A); s.text(String(hisLost), 0xC4, 0x8A); s.right(inf + cav, 0x78, 0x95); s.text(String(left), 0xC4, 0x95);
    g.add32(0xC086, was - inf - cav); g.add32(0xC082, hisLost);
    await this.h.event(); this.h.stop();
    if (ds[this.gen + 4] === 2 && ds[l + TYPE] !== 255) await g.assignGeneral(this.legion);
    return win;
  }
};

/* attacker: a raiding army 0-10, or 255 for the province's own forces. */
C.Game.prototype.battle = async function (attacker, legion, prov) {       // B06E
  const { d, ds } = this, P = PROV + 32 * prov, b = 0xC112 + 14 * attacker, home = attacker === 255;
  const foe = home ? { origin: prov, inf: this.pw(prov, 4), cav: this.pw(prov, 6), elephants: ds[P + 0x10], leader: ds[P + 0xF], courage: ds[P + 0xE] }
    : { origin: d.u16(b + 2), inf: d.u16(b + 6), cav: d.u16(b + 4), elephants: ds[b + 10], leader: ds[b + 11], courage: ds[b + 12] };
  this.w16(0xC0F8, d.u16(0xC0F8) + 1);
  const won = await (C.B = new C.Battle(this, legion, prov, foe)).run();
  if (won === null) return false;
  if (!home) { this.w16(b + 4, foe.cav); this.w16(b + 6, foe.inf); ds[b + 10] = foe.elephants; }
  if (foe.origin === prov && !won) { this.w16(P + 6, foe.cav); this.w16(P + 4, foe.inf); ds[P + 0x10] = foe.elephants; }
  return won;
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

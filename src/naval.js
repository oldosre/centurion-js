/* Sea battles. [overlay at file offset 8550 of OVL0.OVL]
 * You steer the flagship in real time; the rest of both fleets fights on by dice. Ship 0 is the enemy, ship 1 yours.
 * Headings run clockwise in 16 steps from 0 = north. */
(function (root) {
'use strict';
const C = root.Centurion, { PROV, FLEET, LEGION } = C.addr, { INF, CAV, COURAGE } = C.L;
const div = (a, b) => Math.trunc(a / b), sub0 = (a, b, lo = 0) => Math.max(lo, a - b);
const RAID = 0xC112, MEN = 0x8EDE, HULL = 0x8EE2, F = i => FLEET + 12 * i;
const DX = 0x987A, DY = 0x989A, SPEED = 0x9818;
const LOST = 1, SUNK = 2, APART = 4, FLED = 8;                            // results; also used for edge flags

C.SeaBattle = class {
  constructor(game, own, foe) { Object.assign(this, { g: game, s: game.s, d: game.d, ds: game.ds, h: game.h, ui: game.ui, own, foe, lv: game.ds[0x491], carry: [0, 0, 0] }); }
  sb(o) { return this.ds[o] << 24 >> 24; }
  rnd(n) { return this.g.rnd(n); }
  music(n) { if (this.h.music) this.h.music(n); }
  stop() { if (this.h.stop) this.h.stop(); }
  since(i) { return this.t - this.at[i]; }
  mark(i) { this.at[i] = this.t; }

  /* ---- preparing ---- */
  async flagship() {                                                      // C274
    const { d, ds, ui } = this, have = [0, 1, 2].filter(k => d.u16(F(this.own) + 2 * k));
    if (have.length < 2) return have.length ? have[0] : -1;
    const m = ui.menu(0x9750, have.length); m.y1 = have.length === 2 ? 0x76 : 0x82;
    m.items.forEach((it, i) => { it.text = d.strp(0x9722 + 2 * have[i]); it.key = String.fromCharCode(ds[0x9728 + have[i]]); });
    ui.drawMenu(m, 2); const r = await ui.choose(m); return r < 0 ? -1 : have[r];
  }
  courage(f, raid) {
    const { ds } = this, l = ds[F(f) + 9];
    return l === 255 ? ds[PROV + 32 * ds[F(f) + 7] + 0xE] : raid ? ds[RAID + 14 * l + 12] : ds[LEGION + 20 * l + COURAGE];
  }
  ship(type, side, sheet) {
    const { ds } = this;
    return { type, side, hull: ds[HULL + type], men: ds[MEN + type], sheet, x: 0, y: 0, fx: 0, fy: 0, head: 0, set: 1, speed: 0, turn: 0, accel: 0, oar: 6, burn: 0, flame: 0, plank: 0, bomb: null, bolt: null, brg: 0 };
  }
  async prepare() {                                                       // BD8A, BF50
    const { d, ds, ui, foe, own } = this, arc = d.arc.MNAVAL;
    const mine = await this.flagship(); if (mine < 0) return false;
    let his = 0; for (let k = 0; k < 3; k++) if (d.u16(F(foe) + 2 * k)) his = k;
    await this.galleys();
    const load = (a, n) => a.sheet(n).map(i => ui.sprite(i));
    this.oars = load(d.arc.NAVL, 'OARS1').concat(load(d.arc.NAVL, 'OARS2')); this.bits = load(arc, 'BOMBS'); this.smoke = load(arc, 'SMOK');
    const c = arc.read('COLLIDE.LZW'), sg = (o, n) => Array.from(c.subarray(o, o + n), v => v << 24 >> 24);
    this.cx = sg(0, 240); this.cy = sg(240, 240); this.cr = c.slice(480, 720); this.rx = sg(720, 48); this.ry = sg(768, 48);
    const sheet = t => load(arc, ['SML', 'MED', 'LRG'][t]);
    this.v = [this.ship(his, 0, sheet(his)), this.ship(mine, 1, sheet(mine))];
    const [e, o] = this.v;
    e.nerve = this.courage(foe, true) + this.sb(0x8EE6 + this.lv); o.nerve = this.courage(own, false) + this.sb(0x8EEA + this.lv);
    if (ds[F(own) + 9] === 255) o.men >>= 1;
    this.count(own, mine, -1); this.count(foe, his, -1); this.place(); return true;
  }
  count(f, t, n) { this.g.w16(F(f) + 2 * t, this.d.u16(F(f) + 2 * t) + n); }
  place() {                                                               // BE0F
    const { ds, d } = this, [e, o] = this.v;
    this.v.forEach((v, i) => Object.assign(v, { fx: 0, fy: 0, set: 1, speed: ds[SPEED + 1 + 5 * v.type], turn: 0, accel: 0, oar: 6, burn: 0, plank: 0, bomb: null, bolt: null }));
    o.head = 12; e.head = 4; o.x = d.i16(0x971A); o.y = d.i16(0x971C); e.x = d.i16(0x971E); e.y = d.i16(0x9720);
    this.front = 1; this.shout = 0; this.event = 0xD8; this.at = new Array(16).fill(this.t);
  }
  /* The painting of the galleys, with glittering sea and waving flag, until a key or click. */
  async galleys() {                                                       // C105, C1BB
    const { s, d, ds, h, ui } = this, pal = s.pal.slice(), flag = d.arc.MNAVAL.sheet('FLAG').map(i => ui.sprite(i));
    this.music(13); s.px.set(d.arc.NAVL.read('GALLEYS.LZW')); const cur = h.cursor; h.cursor = null;
    const cycle = (list, rgb, n, k) => { for (let i = 0; i < n; i++) { const e = d.u16(list + 2 * ((k + i) % n)); for (let j = 0; j < 3; j++) s.pal[e * 3 + j] = d.u16(rgb + 6 * i + 2 * j); } };
    let last = h.ticks(), n = 0, f = 0, a = 0; h.queue.length = 0;
    while (!h.queue.length) {
      const t = h.ticks();
      if (t - last > 3) { last = t; n++; cycle(0x9762, 0x9778, 6, n % 6); cycle(0x976E, 0x979C, 5, n % 5); if (++f > 3) f = 0; s.fill(0x26, 2, 0x44, 0xF, 0x80); s.blit(flag[f], 0x26, 5); }
      await h.next();
    }
    h.queue.length = 0; s.pal.set(pal); h.cursor = cur;
  }

  /* ---- geometry ---- */
  bearing(a, b) {                                                         // C641
    const n = this.dist > 100 ? this.dist >> 2 : this.dist; let best = 0, bd = 0x249F0;
    for (let k = 0; k < 16; k++) {
      const q = (b.x - a.x - div(this.d.i16(DX + 2 * k) * n, 256)) ** 2 + (b.y - a.y - div(this.d.i16(DY + 2 * k) * n, 256)) ** 2;
      if (q < bd) { bd = q; best = k; }
    }
    return best;
  }
  box(img, x, y) { return [x - img.xo, y - img.yo, x - img.xo + img.w, y - img.yo + img.h]; }
  hullBox(v) { return this.box(v.sheet[v.head], v.x, v.y); }
  meet(a, b) { return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]; }
  circles(v) { const o = v.head * 5 + this.ds[0x98F2 + v.type]; return [0, 1, 2, 3, 4].map(k => [v.x + this.cx[o + k], v.y + this.cy[o + k], this.cr[o + k]]); }
  struck(x, y, v) {                                                       // D070
    const b = this.hullBox(v); if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
    return this.circles(v).some(([a, c, r]) => (a - x) ** 2 + (c - y) ** 2 <= r * r);
  }
  touching() {                                                            // CE7E
    const [a, b] = this.v; if (!this.meet(this.hullBox(a), this.hullBox(b))) return false;
    const q = this.circles(b); return this.circles(a).some(([x, y, r]) => q.some(([u, w, t]) => (x - u) ** 2 + (y - w) ** 2 <= (r + t) ** 2));
  }
  /* 8.8 fixed point; the fraction keeps the original's odd handling of negative values. */
  drift(p, dir, n) {
    const go = (f, k) => { const v = this.d.i16(k + 2 * dir) * n + f; return [div(v, 256), v < 0 ? -(v & 255) : v & 255]; };
    let q = go(p.fx, DX); p.x += q[0]; p.fx = q[1]; q = go(p.fy, DY); p.y += q[0]; p.fy = q[1];
  }
  outside(p) { return p.x <= 0 || p.x >= 0x13F || p.y <= 0 || p.y >= 0xB9; }

  /* ---- helm ---- */
  think() {                                                               // B6A0: the enemy captain
    const { ds } = this, [e, o] = this.v, ram = ds[0x99C2 + e.type] * 4 >= o.hull, shy = o.nerve * o.men > e.nerve * e.men;
    if (!e.turn) {
      let q = e.head - e.brg & 15; if (q === 8) q = this.rnd(16);
      let k = this.sb(0x93A6 + q); if (q === 0) this.catapult(e);
      if (!k) {
        let a = this.sb(0x93C6 + e.head) * (e.y - o.y), b = this.sb(0x93B6 + e.head) * (e.x - o.x);
        if (b) a = Math.abs(a); if (a) b = Math.abs(b);
        if (a < b) k = this.sb(0x93D6 + e.head); else if (a > b) k = -this.sb(0x93D6 + e.head);
      }
      if (ram || shy || this.dist > 0x5F) e.turn = k;
      if (o.bomb) e.turn = this.rnd(3) - 1;                               // dodge
    }
    e.accel = (ram ? 3 : 2) >= e.set ? this.rnd(2) : this.rnd(3) - 1;
    // The original also means the enemy to board here, but never arms his gangplank. Kept that way.
  }
  steer(v) {                                                              // C3D3
    const i = 8 * v.side + 3; if (this.since(i) <= this.ds[0x9828 + v.type]) return;
    if (v.speed && v.turn) { v.head = v.head + v.turn & 15; this.mark(i); }
    v.turn = 0;
  }
  throttle(v) {                                                           // C422
    const i = 8 * v.side + 4; if (this.since(i) <= this.ds[0x982C + v.type]) return;
    if (v.accel) {
      v.set += v.accel;
      if (v.set > 4) { v.set = 4; this.mark(i); v.accel = 0; }
      else if (v.set > 0) { if (v.side) this.shout = 10; this.mark(i); v.accel = 0; }
      else if (v.oar !== 6) v.set++; else { v.set = 0; v.accel = 0; }
    }
    v.speed = this.ds[SPEED + 5 * v.type + v.set];
    if (v.side) { if (v.speed) this.music(this.ds[0x9704 + v.set]); else this.stop(); }
  }
  row(v) {                                                                // B7FA
    const i = 8 * v.side + 2; if (this.since(i) <= this.ds[0x93FE + v.speed]) return;
    if (v.speed && ++v.oar > 6) v.oar = 0;
    this.drift(v, v.head, this.ds[0x93F6 + v.speed]); this.mark(i);
  }
  edges() {                                                               // D242
    const [e, o] = this.v; let flags = 0;
    for (const [ax, fr, lo, hi, k] of [['y', 'fy', 15, 0xAA, 1], ['x', 'fx', 15, 0x130, 0]]) {
      const off = v => v[ax] < lo ? lo - v[ax] : v[ax] > hi ? hi - v[ax] : 0; let a = off(o), b = off(e);
      if (a && b) {
        if ((a < 0) === (b < 0)) { if (b < a) b = 0; else a = 0; }
        else for (const [v, m] of [[o, a], [e, b]]) { const q = Math.abs(this.ds[(m < 0 ? 0x9928 : 0x992A) + k] - v.head); if (q < 4 || q > 12) flags |= this.ds[0x9926 + v.side]; }
      }
      o[ax] += a; o[fr] += a * 256; e[ax] += b; e[fr] += b * 256;
      for (const v of this.v) for (const p of [v.bomb, v.bolt]) if (p) p[fr] += a + b;
    }
    return flags;
  }

  /* ---- weapons ---- */
  catapult(v) {                                                           // C846
    if (v.bomb || v.bolt || this.since(8 * v.side + 5) <= 0x90) return;
    this.mark(8 * v.side + 5); const o = this.v[v.side ^ 1], k = this.sb(0x98D0 + Math.abs(v.head - o.head));
    let lead = k ? div(this.dist, k) : 0; if (o.speed < 4) lead = div(lead, 2);
    v.bomb = { x: v.x, y: v.y, fx: 0, fy: 0, dir: v.head, frame: 0, range: Math.max(0x5A, this.dist - lead), splash: false };
  }
  bombs(v) {                                                              // CB11
    const i = 8 * v.side + 1, b = v.bomb; if (!b || this.since(i) <= 6) return; this.mark(i);
    if (b.splash) { if (++b.frame > 0x39) v.bomb = null; return; }
    b.frame ^= 16; b.range -= 15;
    if (b.range > 0) { this.drift(b, b.dir, 15); if (this.outside(b)) v.bomb = null; return; }
    const t = this.v[v.side ^ 1]; let hit = false;
    for (let n = b.range + 15; n > 0 && !hit; n--) { this.drift(b, b.dir, 1); hit = this.struck(b.x, b.y, t); }
    if (!hit) { b.splash = true; b.frame = 0x33; return; }
    const dmg = this.sb((t.side ? 0x98C4 : 0x98C0) + this.lv);
    t.hull -= dmg; t.men = sub0(t.men, this.rnd(2 * dmg)); t.burn = this.rnd(50) + 10; v.bomb = null;
  }
  archers(v) {                                                            // C92B
    if (v.bolt || v.bomb || this.dist >= 0x5A || !v.men) return;
    v.bolt = { x: v.x, y: v.y, fx: 0, fy: 0, dir: v.brg, range: sub0(this.dist, 10, 7) };
  }
  bolts(v) {                                                              // C9A3
    const i = 8 * v.side + 1, b = v.bolt; if (!b || this.since(i) <= 8) return; this.mark(i);
    if (b.range <= 0) { v.bolt = null; return; }
    b.range -= 6; this.drift(b, b.dir, 6);
    const t = this.v[v.side ^ 1];
    if (b.range <= 0 && this.meet(this.box(this.bits[0x20 + b.dir], b.x, b.y), this.hullBox(t))) {               // D11B
      const x = b.x + this.sb(0x98F6 + b.dir), y = b.y + this.sb(0x9906 + b.dir), r = this.ds[0x9916 + b.dir];
      if (this.circles(t).some(([u, w, q]) => (x - u) ** 2 + (y - w) ** 2 <= (r + q) ** 2)) {
        const pct = this.ds[(t.side ? 0x98CC : 0x98C8) + this.lv]; let n = 0; for (let k = 0; k < 10; k++) if (this.rnd(100) < pct) n++;
        t.men = sub0(t.men, n);
      }
    }
    if (this.outside(b)) v.bolt = null;
  }
  ram() {                                                                 // CFDD, CD96
    const tip = v => { const o = v.type * 16 + v.head; return [v.x + this.rx[o], v.y + this.ry[o]]; };
    let f = this.v[this.front], o = this.v[this.front ^ 1];
    if (!this.struck(...tip(f), o) && this.struck(...tip(o), f)) { this.front ^= 1; [f, o] = [o, f]; }
    if (!this.touching()) return 0;
    const q = Math.abs(f.head - o.head); let dmg = this.rnd(16) + this.ds[0x99BC + f.type + (f.side ? 3 * this.lv : 6)] * f.set - 8 & 255;
    if (q <= 2 || q >= 14) dmg >>= 1;
    const hurt = v => { v.hull -= dmg << 24 >> 24; v.men = sub0(v.men, this.rnd(dmg)); };
    hurt(o); let r = this.ds[0x95D2 + f.side];
    if (q >= 6 && q <= 10) { hurt(f); r |= this.ds[0x95D2 + o.side]; }
    return r;
  }
  plank(v) {                                                              // BA7A: run out the gangplank
    if (!v.plank) return 0;
    v.plank--; const { s } = this, q = v.head - v.brg & 15, o = v.type * 16 + v.head;
    if (q === 0 || q === 8) { v.plank = 0; return 0; }
    const port = q < 8, k = this.ds[(port ? 0x95D4 : 0x95E4) + v.head], x = v.x + this.sb((port ? 0x95F4 : 0x9654) + o), y = v.y + this.sb((port ? 0x9624 : 0x9684) + o);
    s.blit(this.bits[0x3A + k], x, y);
    return this.struck(x + this.sb(0x96B4 + k), y + this.sb(0x96BC + k), this.v[v.side ^ 1]) ? this.ds[0x95D2 + v.side] : 0;
  }

  /* ---- the rest of the fleets ---- */
  skirmish() {                                                            // DA50; true once a fleet is gone
    const { d, ds, g } = this, [e, o] = this.v, own = F(this.own), foe = F(this.foe), pct = n => this.rnd(100) <= n;
    let his = 0, ours = 0, men = 0, foes = 0; const l = ds[own + 9], r = ds[foe + 9];
    if (l !== 255) { men = d.u16(LEGION + 20 * l + INF) + d.u16(LEGION + 20 * l + CAV); for (let n = 0; n < men; n += 500) if (pct(5)) his++; }
    let ships = 0;
    for (let k = 0; k < 3; k++) { const n = d.u16(own + 2 * k), p = ds[(o.hull > 0 ? 0x99BC : 0x99C8) + 3 * this.lv + k]; ships += n; for (let j = 0; j < n; j++) if (pct(p)) his++; }
    if (ships) for (let j = 0; j < ds[0x99D4 + this.lv]; j++) if (this.rnd(100) <= div(Math.max(0, o.hull), 4)) his++;
    if (r !== 255) { foes = d.u16(RAID + 14 * r + 4) + d.u16(RAID + 14 * r + 6); for (let n = 0; n < foes; n += 500) if (pct(5)) ours++; }
    const them = d.u16(foe + 2 * e.type), p = ds[(e.hull > 0 ? 0x99C2 : 0x99CE) + e.type];
    for (let j = 0; j < them; j++) if (pct(p)) ours++;
    if (them) for (let j = 0; j < 4; j++) if (this.rnd(100) <= div(Math.max(0, e.hull), 4)) ours++;
    if (ships) {                                                          // DD2E
      let lost = 0;
      for (let k = 0; k < 3; k++) { const n = d.u16(own + 2 * k), t = n * ours + this.carry[k], x = Math.min(n, div(t, ships)); this.carry[k] = t % ships; lost += x; g.w16(own + 2 * k, n - x); }
      g.add32(0xC08E, lost);
      if (lost && men) {
        const p = LEGION + 20 * l, cav = d.u16(p + CAV), inf = d.u16(p + INF), wet = ds[own + 10] * lost & 0xFFFF, a = Math.min(cav, div(wet * cav & 0xFFFF, men) >> 2), b = Math.min(inf, Math.max(0, wet - a));
        g.w16(p + CAV, cav - a); g.w16(p + INF, inf - b); g.add32(0xC086, a + b);
      }
    }
    if (them) {                                                           // DE51
      const lost = Math.min(them, his); g.w16(foe + 2 * e.type, them - lost);
      if (lost) {
        g.add32(0xC08A, lost);
        if (foes) {
          const p = RAID + 14 * r, el = ds[p + 10], cav = d.u16(p + 4), inf = d.u16(p + 6); let wet = ds[foe + 10] * lost & 0xFFFF;
          const x = Math.min(el, div(el * wet & 0xFFFF, foes) >> 3); ds[p + 10] = el - x; wet -= x;
          const y = Math.min(cav, div(wet * cav & 0xFFFF, foes) >> 2); g.w16(p + 4, cav - y); wet -= y;
          const z = Math.min(inf, Math.max(0, wet)); g.w16(p + 6, inf - z); g.add32(0xC082, x + y + z);
        }
      }
    }
    return !this.total(this.own) || !this.total(this.foe);
  }
  total(f) { return [0, 1, 2].reduce((t, k) => t + this.d.u16(F(f) + 2 * k), 0); }

  /* ---- drawing ---- */
  sail(...ships) {                                                        // B8E3, B96A, CD4B: all oars first, then the hulls
    for (const v of ships) this.s.blit(this.oars[v.oar + this.ds[0x93E6 + v.head]], v.x, v.y);
    for (const v of ships) this.hullOf(v);
  }
  hullOf(v) {
    const { s } = this; s.blit(v.sheet[v.head], v.x, v.y);
    if (v.burn) { v.burn--; if (!(v.burn & 15)) v.hull--; if (++v.flame > 2) v.flame = 0; s.blit(this.bits[0x30 + v.flame], v.x, v.y); }
  }
  sea() { this.s.fill(0, 0, 319, 0xB9, 9); }
  missiles() { for (const v of this.v) { if (v.bomb) this.s.blit(this.bits[v.bomb.frame + (v.bomb.splash ? 0 : v.bomb.dir)], v.bomb.x, v.bomb.y); if (v.bolt) this.s.blit(this.bits[0x20 + v.bolt.dir], v.bolt.x, v.bolt.y); } }
  status() {                                                              // BEAE, C71B, DC8E
    const { s, d } = this, [e, o] = this.v; s.font(0xA3B4);
    for (const v of this.v) if (v.hull <= 0) { v.hull = 0; v.men = 0; }
    s.fill(0, 0xBA, 319, 0xBA, 0); s.fill(0, 0xBB, 319, 199, C.PANEL); s.color = 0;
    s.center(d.str(0x97BA), 0x9F, 0xBB);
    const a = div(0x73 * e.hull, 0x3C), b = div(0x73 * o.hull, 0x3C);
    if (a) s.fill(0, 0xBE, a - 1, 0xC4, 4); if (b) s.fill(0x140 - b, 0xBE, 0x13F, 0xC4, 4);
    if (this.shout) { this.shout--; s.center(d.strp(0x9870 + 2 * o.set), 0x9F, 0xC1); }
    else { s.center(d.str(0x98BA), 0x9F, 0xC1); s.text(String(o.men), 0xAE, 0xC1); s.right(e.men, 0x90, 0xC1); }
    s.text(String(this.total(this.own)), 0xAE, 0xBB); s.right(this.total(this.foe), 0x90, 0xBB);
    s.font(0xA05C);
  }
  frame() { const p = this.plank(this.v[1]) | this.plank(this.v[0]); this.missiles(); this.status(); return p; }

  /* ---- the duel ---- */
  keys() {                                                                // C366
    const { h } = this, o = this.v[1], k = h.dirs();
    if (k & 8) o.accel = 1; if (k & 4) o.accel = -1; if (k & 2) o.turn = -1; if (k & 1) o.turn = 1;
    let quit = false;
    while (h.queue.length) { const e = h.queue.shift(); if (e.k === '\r' || e.k === '+' || e.k === 'B') o.plank = 20; else if (e.k === ' ') this.catapult(o); else if (e.k === 'R') quit = true; }
    return quit;
  }
  async duel() {                                                          // B248; returns the edge flag that ended it
    const { h } = this, [e, o] = this.v;
    for (;;) {
      const now = h.ticks(); if (now - this.t > 40) this.t = now - 40;
      while (this.t < now) {
        this.t++;
        this.dist = Math.round(Math.hypot(o.x - e.x, o.y - e.y)); o.brg = this.bearing(o, e); e.brg = o.brg + 8 & 15;
        const quit = this.keys(); this.think();
        for (const f of ['steer', 'throttle', 'row']) { this[f](o); this[f](e); }
        const edge = this.edges(); let grip = this.ram();
        for (const f of ['bombs', 'archers', 'bolts']) { this[f](o); this[f](e); }
        if (this.since(8) > this.event) { this.mark(8); this.skirmish(); this.event = (this.rnd(9) + 2) * 72; }
        if (this.since(0) > 2) { this.mark(0); this.sea(); this.sail(this.v[this.front ^ 1], this.v[this.front]); grip |= this.frame(); }
        if (o.hull <= 0 || e.hull <= 0) return 0;
        if (grip) { await this.boarding(grip); return 0; }
        if (quit) return APART;
        if (edge & APART) {
          this.music(13);
          if (!await this.ui.confirm(this.d.str(0x935A))) return APART;
          this.t = h.ticks(); this.place(); h.queue.length = 0; break;
        }
        if (edge & FLED) return FLED;
      }
      await h.next();
    }
  }
  async boarding(mask) {                                                  // BB7E: a fight to the last man
    const { h, d, s } = this, [e, o] = this.v; this.music(16);
    if (mask & 2) e.nerve += 10; if (mask & 1) o.nerve += 10;
    for (const v of this.v) { v.oar = 6; v.bomb = v.bolt = null; }
    const mx = e.x + o.x >> 1, my = e.y + o.y >> 1; let wait = 0x48, last = h.ticks(), at = last, left = 20;
    while (left || e.men && o.men) {
      await h.next(); const t = h.ticks(); if (t - last <= 8) continue; last = t; if (left) left--;
      if (t - at > wait) { at = t; wait = this.rnd(0x6C); const kill = v => { let n = 0; for (let i = 0; i < v.men; i++) if (this.rnd(100) < v.nerve && this.rnd(100) < 25) n++; return n; }; const a = kill(e), b = kill(o); o.men = sub0(o.men, a); e.men = sub0(e.men, b); }
      this.sea(); this.sail(o); this.sail(e); s.blit(this.smoke[this.rnd(3)], mx, my); this.status();
    }
    if (!e.men) e.hull = 0;
    let end = 0x96CA; if (!o.men) { o.hull = 0; end = e.hull ? 0x96C8 : 0x96CC; }
    await this.ui.message(d.strp(mask & 2 ? 0x96C4 : 0x96C6) + d.strp(0x96D0) + d.strp(end));
  }
  async pause(at, n) { await this.h.wait(at + n); return this.h.ticks(); }
  async disengage(mask) {                                                 // D3F2: the victor backs off, the loser swings round to sink
    if (mask !== 1 && mask !== 2) return;
    const { d, s, h } = this, dead = this.v[mask === 1 ? 1 : 0], live = this.v[mask === 1 ? 0 : 1], way = dead.head > 4 && dead.head < 12 ? -1 : 1;
    const wreck = [0, 2, 4, 6].map((k, i) => d.i16(0x9932 + 8 * dead.type + k) + (i & 1 ? dead.y : dead.x));
    live.oar = 6; dead.oar = 3; const mx = dead.x + live.x >> 1, my = dead.y + live.y >> 1;
    for (let done = false; !done;) {
      const at = h.ticks(), near = this.meet(this.hullBox(live), wreck); this.sea();
      if (near) { live.x += this.sb(0x9958 + live.head); live.y += this.sb(0x9968 + live.head); if (--live.oar < 0) live.oar = 6; if (live.oar === 5) live.oar = 3; }
      if (dead.head === 4) done = !near; else dead.head = dead.head + way & 15;
      this.sail(live); this.sail(dead); s.blit(this.smoke[this.rnd(3)], mx, my); this.status(); await this.pause(at, 14);
    }
  }
  async sink(mask) {                                                      // D60C
    if (!mask) return;
    const { d, h, s, ui } = this, arc = d.arc.MNAVAL, shark = arc.sheet('SHARK').map(i => ui.sprite(i));
    const go = this.v.filter(v => mask & (v.side ? 1 : 2)).map(v => {
      const top = d.i16(0x9934 + 8 * v.type) + v.y, low = Math.min(0xB9, d.i16(0x9938 + 8 * v.type) + v.y);
      return { v, img: arc.sheet(['SSINK', 'MSINK', 'LSINK'][v.type]).map(i => ui.sprite(i)), n: d.u16(0x994A + 2 * v.type), fx: d.i16(0x9932 + 8 * v.type) + v.x, fy: low + 4 >= 0xB9 ? top - 2 : low + 4, k: v.side ? 0 : 1 };
    });
    for (let f = 0; go.some(a => f < a.n); f++) {
      const at = h.ticks(); this.sea(); for (const v of this.v) if (!(mask & (v.side ? 1 : 2))) this.sail(v);
      for (const a of go) {
        if (f < a.n) s.blit(a.img[f], a.v.x, a.v.y);
        a.fx++; s.blit(shark[a.k], a.fx, a.fy); if (++a.k === 5) { if (this.rnd(10)) a.k = 2; } else if (a.k === 8) a.k = 0;
      }
      this.status(); await this.pause(at, 14);
    }
  }

  /* Returns bits: 1 own fleet destroyed, 2 enemy fleet destroyed, 4 both survive; 0 if you wouldn't choose a flagship. */
  async run() {                                                           // B12A
    const { d, ds, g, h, ui, own, foe, s } = this; this.t = h.ticks(); this.stop();
    if (!await this.prepare()) return 0;
    this.t = h.ticks(); this.at.fill(this.t); g.w16(0xC0FC, d.u16(0xC0FC) + 1);
    const cur = h.cursor; h.cursor = null; h.queue.length = 0;
    const flag = await this.duel(), [e, o] = this.v;
    const down = (o.hull <= 0 ? 1 : 0) | (e.hull <= 0 ? 2 : 0);
    if (down & 1) g.add32(0xC08E, 1); else this.count(own, o.type, 1);
    if (down & 2) g.add32(0xC08A, 1); else this.count(foe, e.type, 1);
    this.shout = 0; this.music(13); await this.disengage(down); await this.sink(down);
    if (flag === FLED) e.hull = 0;
    if (o.hull <= 0 || e.hull <= 0) for (let n = 0; !this.skirmish() && n < 2000; n++) { this.status(); await h.next(); }
    h.cursor = cur;
    const a = this.total(own), b = this.total(foe); let r = a && b ? APART : 0;
    if (!a) { ds[F(own) + 8] = 255; if (ds[F(own) + 9] !== 255) g.destroyLegion(ds[F(own) + 9]); r |= LOST; }
    if (!b) { ds[F(foe) + 8] = 255; if (ds[F(foe) + 9] !== 255) g.w16(RAID + 14 * ds[F(foe) + 9] + 8, 0); r |= SUNK; }
    const duel = flag === FLED ? 0x8FF2 : [0, 0x8F52, 0x8EEE, 0x8F96][down]; let end = 0x9318;                   // B59F
    if (r === LOST) end = flag === FLED ? 0x90B0 : down & 1 ? 0x913C : 0x9220;
    else if (r === SUNK) { g.w16(0xC0FE, d.u16(0xC0FE) + 1); end = flag === FLED ? 0x904C : down & 1 ? 0x9104 : 0x9198; }
    else if (r === 3) end = 0x92B2;
    await ui.message(d.strp(0x1100 + 2 * own) + d.strp(0x934C) + d.strp(0x1100 + 2 * foe) + d.strp(0x9350) + g.name(ds[F(own) + 6]) + d.strp(0x9354) + (duel ? d.str(duel) : '') + d.str(end)); this.stop();
    return r;
  }
};
C.Game.prototype.seaBattle = async function (foe, own) { const r = await new C.SeaBattle(this, own, foe).run(); this.drawMap(); return r; };
})(typeof globalThis !== 'undefined' ? globalThis : this);

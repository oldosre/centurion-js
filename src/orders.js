/* Legion and fleet orders, plunder, provincial games, raids and random events. */
(function (root) {
'use strict';
const C = root.Centurion, { PROV, FLEET, LEGION, talents, fame, rank, unrest, turn } = C.addr;
const div = (a, b) => Math.trunc(a / b), clampAdd = (v, n, m) => Math.min(v + n, m), clampSub = (v, n, m) => Math.max(v - n, m);
const INF = 6, CAV = 8, NUM = 10, COURAGE = 11, LOC = 12, TYPE = 13, STATUS = 14, HONOUR = 15, GENERAL = 16, ABOARD = 17, HOME = 18;
C.L = { INF, CAV, NUM, COURAGE, LOC, TYPE, STATUS, HONOUR, GENERAL, ABOARD, HOME };
const NPROV = 27, RAID = 0xC112, GEN = 0x1A1C, COST = 0x1EC8, SHIP = 0x8EDE;
const L = i => LEGION + 20 * i, F = i => FLEET + 12 * i;

Object.assign(C.Game.prototype, {
  legionName(i) { return this.roman(this.ds[L(i) + NUM]) + this.d.str(L(i)); },
  spend(n) { this.w16(talents, this.d.u16(talents) - n); },

  /* ---- the strip at the top of the screen listing up to three units ---- */
  local(loc) { const o = []; for (let i = 0; i < 12; i++) if (this.ds[L(i) + TYPE] !== 255 && this.ds[L(i) + LOC] === loc) o.push(i); return o; },
  legionRow(i, y) {                                                         // 3DB7
    const { s, d, ds } = this, l = L(i); s.color = 0;
    s.right(this.roman(ds[l + NUM]), 0x23, y); s.text(d.str(l), 0x25, y); s.text(d.strp(0x1C64 + 2 * ds[l + TYPE]), 0x4D, y);
    s.right(d.u16(l + INF), 0x90, y); s.right(d.u16(l + CAV), 0xBC, y);
    s.center(d.strp(0x7486 + 2 * div(ds[l + COURAGE], 25)), 0xEC, y); s.center(d.strp(0x1B54 + 2 * ds[l + STATUS]), 0x124, y);
  },
  fleetRow(i, y) {                                                          // 2E96
    const { s, d, ds } = this, f = F(i), l = ds[f + 9]; s.color = 0;
    s.text(d.strp(0x1100 + 2 * i), 0x19, y); s.right(d.u16(f), 0x68, y); s.right(d.u16(f + 2), 0xA2, y); s.right(d.u16(f + 4), 0xD8, y);
    s.center(l === 255 ? d.str(0x139E) : this.roman(ds[L(l) + NUM]), 0x100, y); s.center(d.strp(0x1B54 + 2 * ds[f + 8]), 0x127, y);
  },
  strip(rows, title, fleets) {                                              // 3CB0, 2DB2
    const { s, d, ui } = this;
    if (!rows.length) return null;
    rows = rows.slice(0, 3);
    if (!this.stripBack) {
      const top = title ? 15 : 5, m = ui.menu(0x1B7E); m.items.length = rows.length; m.y1 = (rows.length + 1) * 10 + top + 7;
      this.stripBack = s.save(); s.box(m.x0, m.y0, m.x1, m.y1, C.PANEL);
      s.color = 0; s.text(d.str(fleets ? 0x1314 : 0x1EFA), fleets ? 0x50 : 0x73, top);
      rows.forEach((r, i) => fleets ? this.fleetRow(r, top + 10 + 10 * i) : this.legionRow(r, top + 10 + 10 * i));
      this.stripMenu = m;
    }
    if (title) { s.fill(7, 5, 0x138, 15, C.PANEL); s.color = 15; s.center(title, 0xA0, 5); }
    return this.stripMenu;
  },
  closeStrip() { if (this.stripBack) this.s.px.set(this.stripBack.subarray(0, 320 * (this.stripMenu.y1 + 1))); this.stripBack = null; },   // 3F23
  async pick(all, ready, any, fleets) {                                     // 3BAF, 2C6F
    const { d, ui } = this, rows = all.slice(0, 3), one = fleets ? 0x1348 : 0x1D0E, every = fleets ? 0x136A : 0x1D32;
    if (!rows.length) return -1;
    if (rows.length > 1 || ready(rows[0])) this.strip(rows, all.some(ready) || any ? d.str(fleets ? 0x1390 : 0x1F5E) : '', fleets);
    if (rows.length > 1 && (all.some(ready) || any)) {
      const m = this.stripMenu; ui.activate(m);
      for (;;) {
        const r = await ui.choose(m); if (r < 0) return -1;
        if (ready(rows[r]) || any) { ui.deactivate(m); return rows[r]; }
        await ui.message(d.str(one));
      }
    }
    if (!ready(rows[0]) && !any) { await ui.message(d.str(rows.length > 1 ? every : one)); return -1; }
    return rows[0];
  },
  async pickLegion(loc, any) { const r = await this.pick(this.local(loc), i => this.ds[L(i) + STATUS] === 0, any, false); if (!any) this.closeStrip(); return r; },
  async pickFleet(sea) {
    const all = [0, 1, 2].filter(i => this.ds[F(i) + 8] !== 255 && this.ds[F(i) + 6] === sea);
    const r = await this.pick(all, i => this.ds[F(i) + 8] === 0, false, true); this.closeStrip(); return r;
  },

  /* ---- legion menu; true when a legion marched off, which closes the province screen ---- */
  async legions(prov) {                                                     // 4065
    const { d, ds, ui } = this, m = ui.menu(0x1C0A);
    const list = () => this.strip(this.local(prov), d.str(0x1D58));
    const draw = () => { ui.drawMenu(m, 1); list(); };
    draw();
    for (;;) {
      const r = await ui.choose(m);
      if (r < 0 || r >= m.items.length - 1) { this.closeStrip(); return false; }
      if (r === 0) {
        const n = Array.from({ length: 12 }, (_, i) => i).filter(i => ds[L(i) + TYPE] !== 255).length;
        if (n === 12) await ui.message(d.str(0x1C9C));
        else if (ds[0x595E + ds[rank]] <= n) await ui.message(d.str(0x1CBA));
        else await this.raiseMenu(prov);
        this.closeStrip(); draw();
      } else if (r === 4) { this.closeStrip(); await this.legionList(); list(); }
      else {
        ui.deactivate(m);
        const l = await this.pickLegion(prov, r !== 2);
        if (l >= 0) {
          if (r === 1) await this.strengthen(prov, l);
          else if (r === 3) await this.upgrade(l);
          else {
            this.closeStrip(); this.drawMap(); await this.moveLegion(l); return true;
          }
          this.info(prov);
        }
        this.closeStrip(); draw();
      }
    }
  },
  async raiseMenu(prov) {
    const { d, ds, ui } = this, m = ui.menu(0x1C1C); ui.drawMenu(m, 1);
    for (;;) {
      const t = await ui.choose(m);
      if (t < 0 || t > 2) return;
      if (t === 2 && ds[rank] < 6) await ui.message(d.str(0x1DD0));
      else if (t && ds[rank] < 2) await ui.message(d.str(0x1D9E));
      else if (await this.raise(prov, t)) return;
      ui.mark(m, t, false);
    }
  },
  async raise(prov, t) {                                                    // 4392
    const { d, ds, ui } = this, P = PROV + 32 * prov, men = d.i16(P + 8);
    if (men < 100) { await ui.message(d.str(0x1E98)); return false; }
    if (ds[COST + t] > d.u16(talents)) { await ui.message(d.str(0x1D6A)); return false; }
    let inf = d.u16(0x1AAC + 2 * t), cav = d.u16(0x1AB2 + 2 * t);
    if (inf + cav > men) { if (cav > men) { cav = men; inf = 0; } else inf = men - cav; }
    let i = 0; while (i < 12 && ds[L(i) + TYPE] !== 255) i++;
    if (i < 12) {
      const l = L(i), home = d.strp(0x1C2E + 2 * prov);
      for (let k = 0; k <= home.length; k++) ds[l + k] = home.charCodeAt(k) || 0;
      this.w16(l + INF, inf); this.w16(l + CAV, cav);
      ds[P + 0x1C] = ds[P + 0x1C] >= 50 ? 1 : ds[P + 0x1C] + 1;
      Object.entries({ [NUM]: ds[P + 0x1C], [COURAGE]: ds[P + 0xE], [LOC]: prov, [TYPE]: t, [STATUS]: 2, [HONOUR]: 0, [ABOARD]: 255, [HOME]: prov }).forEach(([k, v]) => { ds[l + +k] = v; });
      this.w16(P + 8, men - inf - cav);
      this.spend(ds[COST + t]); this.info(prov);
      await this.assignGeneral(i);
    } else this.spend(ds[COST + t]);
    return true;
  },
  async assignGeneral(i) {                                                  // 4733
    const { d, ds } = this, l = L(i), free = [];
    if (ds[l + TYPE] === 255) return;
    for (let g = 0; g < 24; g++) if (ds[GEN + 6 * g + 4] === 1) free.push(g);
    if (!free.length) for (let g = 0; g < 24; g++) if (ds[GEN + 6 * g + 4]) { ds[GEN + 6 * g + 4] = 1; free.push(g); }
    if (!free.length) return;
    const g = free[this.rnd(free.length)]; ds[l + GENERAL] = g; ds[GEN + 6 * g + 4] = 0;
    await this.ui.message(d.strp(GEN + 6 * g) + d.str(0x1F89) + (i < 12 ? this.legionName(i) : this.roman(ds[l + NUM]) + d.str(l)));
  },
  destroyLegion(i) {                                                        // 4816
    const { ds } = this, l = L(i), g = GEN + 6 * ds[l + GENERAL] + 4;
    ds[l + TYPE] = 255; if (ds[g] !== 2) ds[g] = 1; ds[l + LOC] = 255;
  },
  async upgrade(i) {                                                        // 3F97
    const { d, ds, ui } = this, t = ds[L(i) + TYPE];
    if (t > 1) return ui.message(d.str(0x1E02));
    if (ds[rank] < (t ? 6 : 2)) return ui.message(d.str(t ? 0x1DD0 : 0x1D9E));
    const cost = ds[COST + t + 1] - ds[COST + t];
    if (cost > d.u16(talents)) return ui.message(d.str(0x1D6A));
    this.spend(cost); ds[L(i) + TYPE] = t + 1;
    return ui.message(this.d.str(L(i)) + d.str(t ? 0x1E26 : 0x1E4C));
  },
  async strengthen(prov, i) {                                               // 453B
    const { d, ds, ui } = this, l = L(i), P = PROV + 32 * prov, t = ds[l + TYPE];
    const mi = d.u16(0x1AAC + 2 * t), mc = d.u16(0x1AB2 + 2 * t), inf = d.u16(l + INF), cav = d.u16(l + CAV), full = mi + mc, cost = ds[COST + t];
    if (inf === mi && cav === mc) return ui.message(d.str(0x1E74));
    const men = d.u16(P + 8); let n = Math.min(men, cost > d.u16(talents) ? div(d.u16(talents) * full, cost) : men), c = 0, f = 0;
    if (cav < mc) c = Math.min(mc - cav, Math.min(men >> 2, n));
    n -= c;
    if (inf < mi) f = Math.min(mi - inf, n);
    this.w16(l + CAV, cav + c); this.w16(l + INF, inf + f);
    const add = c + f; this.w16(P + 8, men - add);
    if (add) { ds[l + COURAGE] = div(add * ds[P + 0xE] + ds[l + COURAGE] * (inf + cav), add + inf + cav); ds[l + STATUS] = 2; }
    this.spend(div(add * cost, full));
  },

  /* ---- marching ---- */
  announce(origin, loc, number, name) {                                     // 4BAC
    const d = this.d;
    return this.ui.message(d.strp(0x3D7A) + this.name(origin) + d.strp(0x3D7E) + this.name(loc) + d.strp(0x3D82) + number + name + d.strp(0x3D88) + d.strp(loc < NPROV ? 0x3D8C : 0x3D8E));
  },
  /* Men the fleet can hold; the overflow is left on the quay. Four men's room per horse. */
  berths(f, l) {                                                            // 3A32
    let room = 0; for (let k = 0; k < 3; k++) room += this.d.u16(F(f) + 2 * k) * this.ds[SHIP + k];
    room = Math.min(room, 10000);
    let cav = this.d.u16(L(l) + CAV), inf = this.d.u16(L(l) + INF), left = 0;
    if (cav * 4 >= room) { left = cav - (room >> 2); cav = room >> 2; room = 0; } else room -= cav * 4;
    if (inf > room) { left += inf - room; inf = room; }
    return { inf, cav, left };
  },
  load(f, b) { const d = this.d, n = d.u16(F(f)) + d.u16(F(f) + 2) + d.u16(F(f) + 4); this.ds[F(f) + 10] = n ? div(b.cav * 4 + b.inf, n) : 0; },
  async board(f, l, prov) {                                                 // 3AE4
    const b = this.berths(f, l), P = PROV + 32 * prov;
    if (b.left && !await this.ui.confirm(b.left + this.d.str(0x1F28))) return false;
    this.w16(L(l) + CAV, b.cav); this.w16(L(l) + INF, b.inf); this.load(f, b);
    this.w16(P + 8, Math.min(this.d.u16(P + 8) + b.left, this.d.u16(P + 0xA)));
    return true;
  },
  async moveLegion(i) {                                                     // 382A
    const { s, ds, ui } = this, l = L(i), from = ds[l + LOC], near = this.near(from), ship = near.map(() => -1);
    near.forEach((r, k) => {
      if (r < NPROV) s.blit(ui.icons[3], ...this.spot(r));
      else if (from < NPROV && r !== 255) for (let f = 0; f < 3; f++) if (ds[F(f) + 6] === r && ds[F(f) + 8] !== 255 && ds[F(f) + 9] === 255) {
        ship[k] = f; const [x, y] = this.spot(r); s.blit(ui.icons[3], x - 3, y - 4); break;
      }
    });
    for (;;) {
      const e = await this.h.event();
      if (e.k === '\x1b') break;
      if (!e.b) continue;
      const to = await this.hit(e.x, e.y); if (to === from) break;
      const k = to === 255 ? -1 : near.indexOf(to); if (k < 0) continue;
      if (to >= NPROV) {
        if (ship[k] < 0 || !await this.board(ship[k], i, from)) continue;
        ds[F(ship[k]) + 9] = i; ds[l + ABOARD] = ship[k]; ds[l + STATUS] = 1; ds[l + LOC] = to;
        break;
      }
      ds[l + STATUS] = 1; this.h.stop();
      let ok = await this.meetRaiders(to, i);
      if (ok && !this.p(to, 0x19)) { ok = await this.confront(i, to); if (ok) this.addFame(to > 5 ? 5 : to === 2 ? 30 : 15); }
      if (ok) {
        ds[l + LOC] = to;
        if (from >= NPROV) { ds[F(ds[l + ABOARD]) + 9] = 255; ds[l + ABOARD] = 255; }
      }
      break;
    }
    this.drawMap();
  },
  async meetRaiders(prov, i) {                                              // 4B3F
    let ok = true;
    for (let r = 0; r < 11; r++) {
      const b = RAID + 14 * r; if (!this.d.u16(b + 8) || this.ds[b + 1] !== prov) continue;
      await this.announce(this.d.u16(b + 2), prov, this.roman(this.ds[L(i) + NUM]), this.d.str(L(i)));
      if (await this.battle(r, i, prov)) this.w16(b + 8, 0); else { ok = false; if (this.ds[L(i) + TYPE] === 255) break; }
    }
    return ok;
  },
  /* Taking a province removes the fleet based there. */
  dropFleet(prov) { for (let i = 3; i < 6; i++) if (this.ds[F(i) + 7] === prov) this.ds[F(i) + 8] = 255; },    // 53F8
  freeFleet(prov) {                                                         // 541F: a lost homeland gets its fleet back
    for (let i = 3; i < 6; i++) {
      const f = F(i); if (this.ds[f + 7] !== prov) continue;
      const kind = this.d.u16(0x3D90 + 2 * (i - 3)), max = this.d.u16(0x3D96 + 2 * (i - 3)); let n = 0;
      for (let k = 0; k < 3; k++) { n += this.d.u16(f + 2 * k); this.w16(f + 2 * k, 0); }
      this.w16(f + 2 * kind, n ? max : div(max, 5)); this.ds[f + 8] = 0;
    }
  },

  /* ---- plunder and games ---- */
  async plunder(prov, m) {                                                  // 6DB2
    const { d, ds, ui } = this, P = PROV + 32 * prov;
    if (!this.local(prov).length) return ui.message(d.str(0x57CC));
    ui.deactivate(m);
    if (!await ui.confirm(d.str(0x57BE))) return;
    const k = ds[P + 0x19] === 1 ? 1 : 2, anger = this.sp(prov, 0x12);
    ds[unrest] >>= k; ds[P + 0x12] = Math.min(anger, k === 1 ? 50 : 25) << k;
    const got = ds[P + 0x18]; this.spend(-got); this.add32(0xC09A, got);
    if (!got) await ui.message(d.str(0x5834));
    else { ds[P + 0x13] >>= 1; ds[P + 0x18] = 0; await ui.message(d.str(0x57F4) + got + d.str(0x5812)); }
    this.info(prov);
  },
  async provincialGames(prov) {                                             // 3342
    const { d, ds, ui } = this, poor = () => ui.message(d.strp(0x15D8)), P = PROV + 32 * prov;
    if (ds[0x15D4] > d.u16(talents)) return poor();
    const m = ui.menu(0x15B0); ui.drawMenu(m, 1);
    const k = await ui.choose(m); if (k < 0 || k > 3) return;
    if (ds[0x15D4 + k] > d.u16(talents)) return poor();
    let a = this.sp(prov, 0x12); a = k === 0 ? a - 10 : k === 1 ? div(3 * a, 4) : k === 2 ? div(a, 2) : div(a, 4);
    this.spend(ds[0x15D4 + k]); await ui.message(d.strp(0x15DA));
    ds[P + 0x12] = Math.max(1, a); this.w16(0xC100, d.u16(0xC100) + 1);
    if ((ds[0xED5] << 24 >> 24) > 10) ds[0xED5] = 10;
    if (ds[0xED6] === prov) { this.w16(0xEDA, 0); ds[0xED6] = 0; }
    this.info(prov);
  },

  /* ---- fleets ---- */
  port(prov) { const s = this.ds[0x50EC + 8 * prov]; return s >= NPROV && s !== 255 ? s : -1; },          // 2A07
  async buildFleet(prov) {                                                  // 2458
    const { d, ds, ui } = this, sea = this.port(prov), say = o => ui.message(d.str(o));
    const n = [0, 1, 2].filter(i => ds[F(i) + 8] !== 255).length, max = ds[0x5968 + ds[rank]];
    let i = [0, 1, 2].findIndex(k => ds[F(k) + 8] !== 255 && ds[F(k) + 6] === sea); const isNew = i < 0;
    if (sea < 0) return say(0x1274);
    if (!max) return say(0x1218);
    if ([3, 4, 5].some(k => ds[F(k) + 8] !== 255 && ds[F(k) + 6] === sea)) return say(0x128C);
    if (n === 3 && isNew) return say(0x12B6);
    if (max <= n && isNew) return say(0x1244);
    if (isNew) i = [0, 1, 2].findIndex(k => ds[F(k) + 8] === 255);
    const f = F(i), had = [0, 1, 2].map(k => d.u16(f + 2 * k)), m = ui.menu(0x11DC), bought = [0, 0, 0];
    const draw = () => {                                                    // 2A32
      for (let k = 0; k < 3; k++) m.items[k].text = d.strp(0x116A + 12 * k).split('\n')[0] + '\n ' + d.u16(f + 2 * k) + ' ships';
      ui.drawMenu(m, 1);
      this.s.blit(ui.icons[9], 0x5A, 0x60); this.s.blit(ui.icons[10], 0x52, 0x79); this.s.blit(ui.icons[11], 0x41, 0x96);
      this.s.color = 0; this.s.center(d.strp(0x1100 + 2 * i), 0x6D, 0xB7);
    };
    draw();
    for (;;) {
      const r = await ui.choose(m); if (r < 0 || r > 2) break;
      await this.buyShips(f, r, had[r], bought); this.info(prov); draw();
    }
    const now = [0, 1, 2].reduce((t, k) => t + d.u16(f + 2 * k), 0), was = had[0] + had[1] + had[2];
    if (isNew ? now : now > was) {
      ds[f + 8] = 2;
      if (isNew) { ds[f + 9] = 255; ds[f + 7] = prov; ds[f + 6] = sea; }
    }
  },
  async buyShips(f, t, min, bought) {                                       // 26D0
    const { s, d, ds, ui } = this, back = s.save(), m = ui.menu(0x11CA, 4), cost = ds[0x11FB + 14 * t]; let n = d.u16(f + 2 * t), add = 0, purse = d.u16(talents), last = -1;
    const shown = { ...m, items: m.items.slice(0, 2) };
    ui.drawMenu(shown, 2); s.blit(ui.icons[12], 0x5A, 0x51); s.blit(ui.icons[13], 0x5A, 0x5B);
    s.color = 0; s.text(d.str(0x11EE + 14 * t), 0x7C, 0x55); s.text(d.str(0x12DA), 0xBE, 0x55); s.text(String(cost), 0xD6, 0x55); s.text(d.str(0x12E0), 0x72, 0x74);
    for (;;) {
      s.fill(0x65, 0x54, 0x77, 0x5F, 15); s.color = 0; s.right(bought[t] + add, 0x77, 0x55);
      s.fill(0xC2, 0x74, 0xE5, 0x7E, C.PANEL); s.text(String(purse), 0xC2, 0x74);
      let e = null, r = -1;
      if (last >= 2 && this.h.held) { await this.h.until(this.h.ticks() + 10); if (this.h.held) r = last; }                  // button held down
      if (r < 0) e = await this.h.event();
      if (e && e.k) r = e.k === '\r' ? 0 : e.k === '\x1b' ? 1 : m.items.findIndex(i => i.key === e.k);
      else if (e) { const x = e.x - m.x0, y = e.y - m.y0; r = m.items.findIndex(i => x >= i.x0 && x <= i.x1 && y >= i.y0 && y <= i.y1); }
      last = r;
      if (r === 0) { bought[t] += add; this.w16(f + 2 * t, n); this.w16(talents, purse); break; }
      if (r === 1) break;
      if (r === 2 && n < 999 && cost <= purse) { n++; add++; purse -= cost; }
      if (r === 3 && n > min) { n--; add--; purse += cost; }
    }
    s.restore(back);
  },
  async moveFleet(i) {                                                      // 2B40
    const { s, ds, ui } = this, f = F(i), from = ds[f + 6], near = this.near(from);
    for (const r of near) if (r >= NPROV && r !== 255) s.blit(ui.icons[7], ...this.spot(r));
    for (;;) {
      const e = await this.h.event();
      if (e.k === '\x1b') break;
      if (!e.b) continue;
      const to = await this.hit(e.x, e.y); if (to === from) break;
      if (to < NPROV || to === 255 || !near.includes(to)) continue;
      ds[f + 8] = 1;
      if (await this.meetFleets(i, to)) { ds[f + 6] = to; if (ds[f + 9] !== 255) ds[L(ds[f + 9]) + LOC] = to; }
      break;
    }
    this.drawMap();
  },
  async meetFleets(i, sea) {                                                // 4ADA, naval overlay B0E0
    for (let r = 0; r < 11; r++) {
      const b = RAID + 14 * r; if (!this.d.u16(b + 8) || this.ds[b + 1] !== sea) continue;
      await this.announce(this.d.u16(b + 2), sea, '', this.d.strp(0x1100 + 2 * i));
      this.raidShips(r); if (!(await this.seaBattle(6, i) & 2)) return false;
    }
    for (let k = 3; k < 6; k++) if (this.ds[F(k) + 6] === sea && this.ds[F(k) + 8] !== 255 && !(await this.seaBattle(k, i) & 2)) return false;
    return true;
  },
  raidShips(r) {                                                            // 531F: a raiding army at sea becomes fleet 6
    const { d, ds } = this, b = RAID + 14 * r, k = this.rnd(3), men = (ds[b + 10] * 2 + d.u16(b + 4)) * 4 + d.u16(b + 6);
    let n = div(men, ds[SHIP + k]); n += n >> 3;
    for (let j = 0; j < 3; j++) this.w16(F(6) + 2 * j, j === k ? n : 0);
    ds[F(6) + 6] = ds[b + 1]; ds[F(6) + 8] = 0; ds[F(6) + 9] = r; ds[F(6) + 10] = n ? div(men, n) : 0;
  },
  // naval battles live in naval.js
  async flee(i) {                                                           // 5244: away from Rome's reach, to a sea without enemies
    const { ds } = this, f = F(i), from = ds[f + 6];
    const to = this.near(from).find(a => a >= NPROV && a !== 255 && ds[0x3D55 + a] <= ds[0x3D55 + from] && ![3, 4, 5].some(k => ds[F(k) + 8] !== 255 && ds[F(k) + 6] === a));
    if (to !== undefined) { ds[f + 6] = to; if (ds[f + 9] !== 255) ds[L(ds[f + 9]) + LOC] = to; return; }
    await this.ui.message(this.d.str(0x3DCE)); ds[f + 8] = 255; if (ds[f + 9] !== 255) this.destroyLegion(ds[f + 9]);
  },

  /* ---- raids by unconquered peoples, from turn 5 ---- */
  async raids() {                                                           // 4C24
    const { d, ds } = this; if (d.u16(turn) < 5) return;
    for (let r = 0; r < 11; r++) if (d.u16(RAID + 14 * r + 8)) await this.raidMoves(r);
    ds[0x3D9C] = Math.min(ds[0x3D9C] + 10, 50);
    if (this.rnd(100) < ds[0x3D9C]) { this.majorRaid(); ds[0x3D9C] = 10; }
    else { let n = 0; for (let i = 0; i < NPROV; i++) if (this.p(i, 0x19)) n++; if (ds[0x3D52 + div(n, 5)] > this.rnd(100)) this.minorRaid(); }
    for (let r = 0; r < 11; r++) {
      const b = RAID + 14 * r; if (!d.u16(b + 8)) continue;
      const o = d.u16(b + 2); this.w16(b + 6, Math.min(this.pw(o, 0), d.u16(b + 6) + 100)); this.w16(b + 4, Math.min(this.pw(o, 2), d.u16(b + 4) + 20));
    }
    for (let i = 3; i < 6; i++) {                                           // rival fleets rebuild and embark
      const f = F(i); if (ds[f + 8] === 255) continue;
      const kind = d.u16(0x3D90 + 2 * (i - 3)), cap = d.u16(0x3D96 + 2 * (i - 3)), b = RAID + 14 * (8 + i);
      let n = d.u16(f + 2 * kind); if (n < cap) this.w16(f + 2 * kind, ++n);
      const men = Math.min(n * ds[SHIP + kind] & 0xFFFF, Math.min(d.u16(b + 6) + 100, 8000));
      this.w16(b + 6, men); ds[f + 10] = n ? div(men, n) : 0;
    }
  },
  majorRaid() {                                                             // 4DB5
    const era = Math.min(this.d.u16(turn) - 5 >> 3, 4), x = this.rnd(100); let i = 0, t = 0;
    for (; i < 7; i++) { t += this.ds[0x3D2E + 7 * era + i]; if (t > x) break; }
    const b = RAID + 14 * i; if (this.d.u16(b + 8)) return this.minorRaid();
    this.ds[b] = 0; this.muster(i, this.ds[0x3D60 + i], this.ds[0x3D58 + i]);
  },
  minorRaid() {                                                             // 4E2D
    let r = 7; while (r < 11 && this.d.u16(RAID + 14 * r + 8)) r++;
    let any = false; for (let i = 1; i < NPROV; i++) if (!this.p(i, 0x19)) any = true;
    if (r > 10 || !any) return;
    let p; do p = this.rnd(26) + 1; while (this.p(p, 0x19));
    this.ds[RAID + 14 * r] = this.rnd(10) > 4 ? 0 : 1; this.muster(r, p, p);
  },
  muster(r, loc, origin) {                                                  // 4EC1
    if (this.p(loc, 0x19)) return;
    const b = RAID + 14 * r, { ds } = this; ds[b + 1] = loc; this.w16(b + 2, origin); this.w16(b + 6, this.pw(loc, 0)); this.w16(b + 4, this.pw(loc, 2));
    ds[b + 10] = this.p(loc, 0x10); ds[b + 11] = this.p(loc, 0xF); ds[b + 12] = this.p(loc, 0xE); this.w16(b + 8, 0xFFFF);
  },
  async raidMoves(r) {                                                      // 4F27
    const { d, ds } = this, b = RAID + 14 * r, at = ds[b + 1], near = this.near(at).filter(x => x !== 255), origin = d.u16(b + 2);
    const gap = x => ds[x < NPROV ? PROV + 32 * x + 0x1E : 0x3D55 + x];     // steps to Italia
    if (!ds[b] && at === 0) { this.w16(b + 8, 0); return; }
    const go = ds[b] === 1 ? near : near.filter(x => gap(at) > gap(x));
    if (!go.length) return;
    const to = go[this.rnd(go.length)];
    if (to >= NPROV) {
      ds[b + 1] = to;
      for (let i = 0; i < 3; i++) if (ds[F(i) + 8] !== 255 && ds[F(i) + 6] === to) {
        await this.announce(origin, to, '', d.strp(0x1100 + 2 * i)); this.raidShips(r);
        const res = await this.seaBattle(6, i); if (res & 2) break; if (res & 4) await this.flee(i);
      }
      return;
    }
    for (let i = 0; i < 12; i++) if (ds[L(i) + TYPE] !== 255 && ds[L(i) + LOC] === to) {
      await this.announce(origin, to, this.roman(ds[L(i) + NUM]), d.str(L(i)));
      if (await this.battle(r, i, to)) { this.w16(b + 8, 0); break; }
    }
    if (to === 0 && d.u16(b + 8) && this.p(0, 0x19)) {                      // Rome's own garrison is legion slot 12
      await this.ui.message(d.str(0x3D9D) + this.name(origin) + d.str(0x3DB4));
      const g = L(12); ds[g + COURAGE] = this.p(0, 0xE); ds[g + TYPE] = 2; ds[g + ABOARD] = 255; for (const k of [NUM, LOC, STATUS, HONOUR, HOME]) ds[g + k] = 0;
      if (ds[g + GENERAL] === 255 || ds[GEN + 6 * ds[g + GENERAL] + 4]) await this.assignGeneral(12);
      this.w16(g + INF, this.pw(0, 4)); this.w16(g + CAV, this.pw(0, 6));
      if (await this.battle(r, 12, 0)) { this.w16(PROV + 4, d.u16(g + INF)); this.w16(PROV + 6, d.u16(g + CAV)); this.w16(b + 8, 0); }
    }
    if (!d.u16(b + 8)) return;
    for (let i = 0; i < 12; i++) if (ds[L(i) + LOC] === to && ds[L(i) + TYPE] !== 255) this.destroyLegion(i);
    ds[b + 1] = to;
    if (this.p(to, 0x19)) {
      const P = PROV + 32 * to; ds[P + 0x1B] = 255; ds[P + 0x19] = 0; this.freeFleet(to);
      ds[unrest] = div(5 * ds[unrest] * 25, 100); this.addFame(to > 5 ? -5 : to === 2 ? -30 : -15);
    }
  },

  /* ---- demands and random events, from turn 5 ---- */
  async demands() {                                                         // 21A4
    const { d, ds } = this;
    const pct = o => ds[o] << 24 >> 24, creep = o => { ds[o] = Math.min(pct(o) + 5, 100); };                   // signed: the provinces start at -20
    if (!d.u16(0xEDA) && this.rnd(100) < pct(0xED4)) this.w16(0xED8, 0xFFFF);
    if (!d.u16(0xED8) && this.rnd(100) < pct(0xED5)) this.w16(0xEDA, 0xFFFF);
    creep(0xED4); creep(0xED5);
    if (d.u16(0xED8)) { if (this.p(0, 0x19) === 4) await this.ui.message(d.str(0xF6E)); return; }
    if (!d.u16(0xEDA)) return;
    if (!ds[0xED6]) { const own = []; for (let i = 1; i < NPROV; i++) if (this.p(i, 0x19)) own.push(i); if (own.length) ds[0xED6] = own[this.rnd(own.length)]; }
    if (ds[0xED6]) await this.ui.message(d.str(0xFB2) + this.name(ds[0xED6]) + d.str(0xFC3)); else this.w16(0xEDA, 0);
  },
  async events(total) {                                                     // 1E98
    const { d, ds } = this; await this.demands();
    if (d.u16(0xED8) || d.u16(0xEDA) || this.rnd(100) >= 20) return;
    let k; do k = this.rnd(19); while (ds[0xF02 + 3 * k] !== 1 && (ds[0xF02 + 3 * k] !== 0 || d.u16(0xEDC + 2 * k)));
    this.w16(0xEDC + 2 * k, 0xFFFF);
    let text;
    if (k < 2) {                                                            // storms
      const pct = (k ? 0 : 10) + this.rnd(10); let lost = 0;
      for (let i = 0; i < 3; i++) {
        const f = F(i); if (ds[f + 8] === 255 || ds[f + 6] >= 0x22) continue;
        for (let t = 0; t < 3; t++) { const n = d.u16(f + 2 * t); if (!n) continue; let x = div(n * pct, 100); if (x === 1) x = 2; lost += x; this.w16(f + 2 * t, n - x); }
        const l = ds[f + 9]; if (l !== 255) { const b = this.berths(i, l); this.w16(L(l) + INF, b.inf); this.w16(L(l) + CAV, b.cav); this.load(i, b); }
      }
      if (!lost) return;
      text = d.strp(0xF3C) + d.strp(k ? 0xF42 : 0xF40) + lost + d.strp(0xF3E);
    } else if (k === 3) {                                                   // disease
      const live = []; for (let i = 0; i < 12; i++) if (ds[L(i) + TYPE] !== 255) live.push(i);
      if (!live.length) return;
      const loc = ds[L(live[this.rnd(live.length)]) + LOC];
      for (let i = 0; i < 12; i++) if (ds[L(i) + LOC] === loc) this.w16(L(i) + INF, d.u16(L(i) + INF) - div(d.u16(L(i) + INF), 10));
      text = d.strp(0xF44) + this.name(loc) + d.strp(0xF46);
    } else text = d.strp(0xF48 + 2 * k) + (k === 2 ? d.strp(0x5974 + 2 * ds[rank]) + d.str(0xED1) : '');
    this.addFame(ds[0xF03 + 3 * k] << 24 >> 24);
    const t = ds[0xF04 + 3 * k] << 24 >> 24, have = d.u16(talents);
    if (t === -128) this.w16(talents, Math.max(0, have - (total >> 1)));
    else if (t === 127) this.w16(talents, Math.max(0, have - total));
    else this.w16(talents, Math.max(0, have + t));
    await this.ui.message(text);
  }
});
})(typeof globalThis !== 'undefined' ? globalThis : this);

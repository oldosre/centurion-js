/* Strategic layer. All game state lives in the data segment, at the original's own offsets. */
(function (root) {
'use strict';
const C = root.Centurion;
const PROV = 0x526C, NPROV = 27, FLEET = 0x110E, LEGION = 0x1918;
C.addr = { PROV, FLEET, LEGION, unrest: 0x634E, turn: 0x634C, talents: 0x634A, fame: 0x594A, rank: 0x5971, difficulty: 0x48E };
const A = C.addr, div = (a, b) => Math.trunc(a / b), clampAdd = (v, n, m) => Math.min(v + n, m), clampSub = (v, n, m) => Math.max(v - n, m);

/* Province record (32 bytes): +0/+2 max infantry/cavalry, +4/+6 current, +8 manpower, +A max manpower,
 * +E courage, +F leader, +11 calm offset, +12 anger, +13 wealth, +14 contentment, +15 tribute,
 * +16 tribute policy, +17 tolerance, +18 plunder, +19 status (0 = not Roman), +1B revolt, +1D turns since change */
C.Game = class {
  constructor(host, ui) {
    this.h = host; this.ui = ui; this.s = host.s; this.d = host.d; this.ds = host.d.ds;
    this.map = ui.picture('MMAP', 'MAP.CBM');
    const t = Date.now(); this.w16(0xC8, t & 0xFFFF); this.w16(0xCA, t / 65536 & 0xFFFF);
    this.home = null;                                                       // [C080] last Roman province clicked
  }
  p(i, o) { return this.ds[PROV + 32 * i + o]; }
  sp(i, o) { return this.p(i, o) << 24 >> 24; }
  pw(i, o) { return this.d.u16(PROV + 32 * i + o); }
  w16(o, v) { this.ds[o] = v; this.ds[o + 1] = v >> 8; }
  w8(o, v) { this.ds[o] = v; }
  /* The original's generator: two 16-bit congruential halves. */
  rnd(n) {                                                                  // 076B
    const { d } = this, a = d.u16(0xC8) * 0x7ABD + 0x1B0F & 0xFFFF, b = d.u16(0xCA) * 0x1B0F + 0x7ABD & 0xFFFF;
    this.w16(0xC8, a); this.w16(0xCA, b);
    return Math.floor((a ^ b) * n / 65536);
  }
  add32(o, v) { const t = this.d.u16(o) + this.d.u16(o + 2) * 65536 + v; this.w16(o, t & 0xFFFF); this.w16(o + 2, Math.floor(t / 65536) & 0xFFFF); }
  near(loc) { return Array.from(this.ds.subarray(0x50EC + 8 * loc, 0x50F4 + 8 * loc)); }   // neighbours, FF = none
  name(i) { return this.d.strp(0x5222 + 2 * i); }
  mood(i) { return Math.max(0, Math.min(3, div(this.sp(i, 0x14) - this.sp(i, 0x12) + this.sp(i, 0x11), 25))); }   // 6C26

  /* NEWGAME.LZW is a saved game: the memory blocks listed at DS:5BDE, back to back. */
  newGame() { this.loadBlocks(this.d.arc.CENT.read('NEWGAME.LZW')); }      // 752E, 75E8
  loadBlocks(b) {
    let o = 0;
    for (let t = 0x5BDE; t < 0x5C42; t += 4) { const p = this.d.u16(t), n = this.d.u16(t + 2); this.ds.set(b.subarray(o, o + n), p); o += n; }
  }

  /* ---- map ---- */
  flood(x, y, c) {                                                          // 22EA: scan-line fill
    const s = this.s, t = s.get(x, y), q = [[x, y]];
    if (t === c) return;
    while (q.length) {
      [x, y] = q.shift();
      if (x >= 319 || y >= 199) continue;
      while (s.get(x, y) === t) x--;
      let up = true, dn = true;
      for (x++; x < 319 && s.get(x, y) === t; x++) {
        s.put(x, y, c);
        if (s.get(x, y - 1) === t) { if (up) q.push([x, y - 1]); up = false; } else up = true;
        if (s.get(x, y + 1) === t) { if (dn) q.push([x, y + 1]); dn = false; } else dn = true;
      }
    }
  }
  spot(loc) { return [this.d.i16(0x1AB8 + 4 * loc), this.d.i16(0x1ABA + 4 * loc)]; }
  drawMap() {                                                               // 494A
    const { s, d, ds, ui } = this;
    s.px.set(this.map.src.px);                                                // opaque copy
    for (let i = 0; i < NPROV; i++) if (this.p(i, 0x19)) this.flood(d.i16(0x3C52 + 4 * i), d.i16(0x3C54 + 4 * i), 9);
    const box = o => [0, 2, 4, 6].map(k => d.i16(o + k)), end = box(0x3C42), date = box(0x3C4A);
    const y = 275 - d.u16(A.turn);
    s.box(...date, C.PANEL); s.color = 15;
    s.center(Math.abs(y) + (y > 0 ? ' BC' : ' AD'), (date[0] + date[2]) >> 1, date[1] + 4);
    s.box(...end, C.PANEL); s.text(d.str(0x3CC6), end[0] + 5, end[1] + 4);
    this.boxes = { end, date };
    for (let i = 0, f = FLEET; i < 6; i++, f += 12) if (ds[f + 8] !== 255) s.blit(ui.icons[i < 3 ? 6 : 8], ...this.spot(ds[f + 6]));
    for (let i = 0, l = LEGION; i < 12; i++, l += 20) if (ds[l + 13] !== 255) s.blit(ui.icons[ds[l + 12] >= NPROV ? 4 : 2], ...this.spot(ds[l + 12]));
    for (let i = 0, b = 0xC112; i < 11; i++, b += 14) if (d.u16(b + 8)) s.blit(ui.icons[ds[b + 1] < NPROV ? 5 : 8], ...this.spot(ds[b + 1]));
    this.h.music(1);
  }
  /* Region under a pixel. Each row is {region, run length} pairs; FF = border, FE = the indomitable village. */
  async hit(x, y) {                                                         // 6C67
    let p = this.d.u16(0x3A96 + 2 * y), sum = 0, r;
    do { r = this.ds[p]; sum += this.ds[p + 1]; p += 2; } while (x >= sum && sum < 319);
    if (r === 0xFE) { await this.ui.message(this.d.strp(0x57BC)); r = 0xFF; }
    return r;
  }

  /* ---- main loop ---- */
  async run() {                                                             // 07A0
    this.h.cursor = this.ui.icons[0];
    this.drawMap();
    for (;;) {
      const e = await this.h.event(), inside = b => e.b && e.x >= b[0] && e.y >= b[1] && e.x <= b[2] && e.y <= b[3];
      const k = e.k;
      if (k === 'E' || (e.b && inside(this.boxes.end))) await this.endTurn();
      else if (k === '\x1b' || (e.b && inside(this.boxes.date))) { this.h.stop(); await this.control(); this.drawMap(); }
      else if (k === 'F') await this.fleetList();
      else if (k === 'L') await this.legionList();
      else if (k === 'M') this.drawMap();
      else if (k === 'P') await this.provinceList();
      else if (k === 'Q') { if (await this.ui.confirm(this.d.str(0x172))) return; }
      else if (e.b) {
        const r = await this.hit(e.x, e.y);
        if (r === 0xFF) continue;
        let fleet = -1; if (r >= NPROV) for (let i = 0; i < 6; i++) if (this.ds[FLEET + 12 * i + 6] === r && this.ds[FLEET + 12 * i + 8] !== 255) fleet = i;
        if (r < NPROV ? !this.p(r, 0x19) : fleet < 0) await this.identify(r);
        else if (e.b === 1) {
          this.h.stop(); if (r === 0) { this.home = 0; await this.rome(); } else if (r < NPROV) { this.home = r; await this.province(r); }
          else if (fleet >= 3) await this.identify(r);
          else { const f = await this.pickFleet(r); if (f >= 0) await this.moveFleet(f); }
        } else { const l = await this.pickLegion(r, false); if (l >= 0) await this.moveLegion(l); }
      }
      if (this.ds[A.rank] === 8) { await this.ending(); return; }
      if (this.fallen()) { await this.ui.message(this.d.str(0x17F)); return; }
    }
  }
  fallen() { for (let i = 0; i < NPROV; i++) if (this.p(i, 0x19)) return false; return true; }

  async identify(r) {                                                       // 720B
    let t = '';
    for (let b = 0xC112; b < 0xC1AC && !t; b += 14) if (this.d.u16(b + 8) && this.ds[b + 1] === r) t = this.d.str(0x58E3) + this.name(this.d.u16(b + 2)) + this.d.str(0x58F6);
    if (!t && r > 0x1A) for (let i = 3; i < 6; i++) {
      const f = FLEET + 12 * i;
      if (this.ds[f + 8] !== 255 && this.ds[f + 6] === r) { t = this.d.strp(0x1100 + 2 * i) + '\nin '; break; }
    }
    await this.ui.message(t + this.name(r));
  }

  /* ---- province screens ---- */
  scenery(i) {                                                              // 70BA, 71BB
    const { s, ds, ui } = this, L = n => String.fromCharCode(n);
    if (i === 0) s.blit(ui.picture('MNEGO', 'ROME.CBM'), 0, 0);
    else {
      s.fill(0, 0, 319, 31, 0x17);
      if (ds[0x58A6 + i] <= this.rnd(100)) s.blit(ui.picture('MNEGO', 'SKY' + this.rnd(4) + '.CBM'), 0, 0);
      const bg = 'NEGBG' + L(ds[0x588A + i] + 65) + '.CBM';
      if (this.d.arc.MNEGO.has(bg)) s.blit(ui.picture('MNEGO', bg), 0, 0);
      s.blit(ui.picture('MNEGO', 'NEGFG' + L(i + 64) + '.CBM'), 0, 31);
    }
    s.fill(1, 63, 319, 63, 0); s.fill(2, 64, 319, 64, 8);
    s.put(0, 63, C.STONE); s.put(0, 64, C.STONE); s.put(1, 64, C.STONE);
  }
  provinceScreen(i) {                                                       // 6CB8, 7411
    const { s, d, ds, ui } = this;
    this.scenery(i);
    s.fill(0, 0x41, 319, 199, C.STONE);
    s.color = 0; s.center(i ? this.name(i) : d.str(0x5A42), 0xA0, 0x41);
    this.info(i);
  }
  info(i) {                                                                 // 3512, 6F0C
    const { s, d, ds, ui } = this;
    ui.panel(0xA4, 0x4F);
    s.color = 0;
    s.text(d.str(0x1692) + d.strp(0x5972 + 2 * ds[A.rank]) + d.str(0x1699) + d.u16(A.talents), 0xAB, 0x9C);
    const m = this.mood(i);
    s.center(d.str(0x59CC) + d.strp(0x5734 + 2 * m), 0xEF, 0x56);
    s.text(d.str(0x584F) + d.strp(0x57B2 + 2 * this.p(i, 0x19)) + d.str(0x5858) + this.p(i, 0x15) + d.str(0x5863) + this.pw(i, 8) +
      d.str(0x586F) + d.strp(0x7486 + 2 * div(this.p(i, 0xE), 25)), 0xAB, 0x6A);
    s.blit(ui.faces[m], 0x118, 0x83);
    const lv = ds.subarray(A.difficulty, A.difficulty + 4);
    s.center((lv.every(v => v === lv[0]) ? d.strp(0x484 + 2 * lv[0]) : d.strp(0x48C)) + d.str(0x587A), 0xEF, 0xB4);
  }
  async rome() {                                                            // 7366
    this.provinceScreen(0);
    for (;;) {
      const m = this.ui.menu(0x5A30); this.ui.drawMenu(m, 1);
      const r = await this.ui.choose(m);
      if (r === -1 || r === 6) break;
      if (r === 0) { if (await this.legions(0)) break; }
      else if (r === 1) await this.tribute(0);
      else if (r === 2) { if (await this.holdGames()) this.provinceScreen(0); }
      else if (r === 3) { await this.buildFleet(0); this.ui.panel(m.x0, m.y0); this.info(0); }
      else if (r === 4) await this.tributeAll();
      else if (r === 5) await this.provinceList();
    }
    this.drawMap();
  }
  async holdGames() {                                                       // 3457: true once a show has been put on
    const { d, ui } = this, turn = d.u16(A.turn), purse = () => d.u16(A.talents), m = ui.menu(0x15C2); ui.drawMenu(m, 1);
    const r = await ui.choose(m), no = async t => { await ui.message(d.str(t)); return false; };
    if (r === 0) {
      if (d.u16(0x154E) === turn) return no(0x15DC);
      if (purse() < 5) return no(0x15F3);
      await new C.Race(this).run(); return true;
    }
    if (r !== 1) return false;
    if (!d.u16(0x154A)) {
      if (purse() < 50) return no(0x161E);
      ui.deactivate(m); if (!await ui.confirm(d.str(0x164E))) return false;
      this.w16(A.talents, purse() - 50); this.w16(0x15D2, 0xFFFF); this.w16(0x154A, 0xFFFF);
    } else if (d.u16(0x154C) === turn) return no(0x167A);
    await new C.Arena(this).run(); return true;
  }
  async province(i) {                                                       // 6CB8
    this.provinceScreen(i);
    const sea = this.ds[0x50EC + 8 * i];
    for (;;) {
      const m = this.ui.menu(0x5790); m.items[4].off = sea < NPROV || sea === 255; this.ui.drawMenu(m, 1);
      const r = await this.ui.choose(m);
      if (r === -1 || r === 6) break;
      if (r === 0) { if (await this.legions(i)) break; }
      else if (r === 1) await this.plunder(i, m);
      else if (r === 2) await this.tribute(i);
      else if (r === 3) await this.provincialGames(i);
      else if (r === 4) { await this.buildFleet(i); this.info(i); }
      else if (r === 5) await this.provinceList();
    }
    this.drawMap();
  }
  async pickTribute(o, cur) {
    const m = this.ui.menu(o); this.ui.drawMenu(m, 1); this.ui.mark(m, cur, true);
    const r = await this.ui.choose(m);
    return r >= 0 && r < 5 ? r : -1;
  }
  async tribute(i) {                                                        // 7CE0
    const r = await this.pickTribute(0x6054, this.p(i, 0x16));
    if (r >= 0) this.w8(PROV + 32 * i + 0x16, r);
  }
  async tributeAll() {                                                      // 7D42
    const r = await this.pickTribute(0x60AE, this.ds[0x5FC0]);
    if (r < 0) return;
    this.w8(0x5FC0, r);
    for (let i = 0; i < NPROV; i++) if (this.p(i, 0x19)) this.w8(PROV + 32 * i + 0x16, r);
  }

  /* ---- lists ---- */
  async provinceList() {                                                    // 69CC, 6BA2
    const { s, d, ds } = this, back = s.save(), own = [];
    for (let k = 0; k < NPROV; k++) if (this.p(ds[0x5718 + k], 0x19)) own.push(ds[0x5718 + k]);
    if (!own.length) return;
    const n = Math.min(own.length, 14), h = n * s.fh + 3 * (s.lh + 4), y0 = 90 - (h >> 1), y1 = y0 + h;
    s.box(0x18, y0, 0x127, y1, C.PANEL);
    s.color = 15; s.center(d.str(0x56EF), 0xA0, y0 + 6); s.center(d.str(0x3E2E), 0xA0, y1 - s.lh - 2);
    s.color = 0;
    for (let t = 0x57A2; t < 0x57B2; t += 4) s.text(d.strp(t), d.i16(t + 2), y0 + s.lh + 6);
    const top = y0 + 2 * (s.lh + 3);
    for (let page = 0; page < own.length; page += 14) {
      if (page) s.fill(0x1E, top, 0x121, y1 - s.lh - 2, C.PANEL);
      s.color = 0;
      own.slice(page, page + 14).forEach((i, r) => {
        const y = top + r * s.fh;
        s.text(this.name(i), 0x1E, y); s.text(d.strp(0x57B2 + 2 * this.p(i, 0x19)), 0x60, y);
        s.text(d.strp(0x5734 + 2 * this.mood(i)), 0x8E, y); s.right(this.pw(i, 8), 0xE2, y); s.right(this.p(i, 0x15), 0x119, y);
      });
      await this.h.event();
    }
    s.restore(back);
  }
  roman(n) {                                                                // 6738
    const d = this.d; if (n > 999) return d.str(0x4F54);
    return d.strp(0x4F82 + 2 * div(n, 100)) + d.strp(0x4F6E + 2 * (div(n, 10) % 10)) + d.strp(0x4F5A + 2 * (n % 10));
  }
  async listBox(rows, title, heads, hx, draw) {
    const { s, d } = this, back = s.save(), h = ((rows.length + 3) * s.fh + s.lead + 12) & 255, y0 = (200 - h) >> 1;
    s.box(2, y0, 0x13D, y0 + h, C.PANEL);
    s.color = 15; s.center(title + d.str(0x3E2E), 0xA0, y0 + 5);
    s.color = 0; s.text(heads, hx, y0 + 2 * (s.fh + 3));
    let y = y0 + s.lead + 5 + 2 * s.fh;
    for (const r of rows) { y += s.fh; s.color = 0; draw(r, y); }
    await this.h.event(); s.restore(back);
  }
  async legionList() {                                                      // 4280, 3DB7
    const { s, d, ds } = this, rows = [];
    for (let i = 0; i < 12; i++) if (ds[LEGION + 20 * i + 13] !== 255) rows.push(LEGION + 20 * i);
    if (rows.length) await this.listBox(rows, d.str(0x1F70), d.str(0x1ECC), 0x73, (l, y) => {
      s.right(this.roman(ds[l + 10]), 0x19, y); s.text(d.str(l), 0x1B, y); s.text(d.strp(0x1C64 + 2 * ds[l + 13]), 0x4D, y);
      s.right(d.u16(l + 6), 0x90, y); s.right(d.u16(l + 8), 0xBC, y);
      s.center(ds[l + 17] === 255 ? this.name(ds[l + 12]) : d.strp(0x1100 + 2 * ds[l + 17]), 0xEC, y);
      s.center(d.strp(0x1B54 + 2 * ds[l + 14]), 0x124, y);
    });
  }
  async fleetList() {                                                       // 2FD6, 2E96
    const { s, d, ds } = this, rows = [0, 1, 2].filter(i => ds[FLEET + 12 * i + 8] !== 255);
    if (rows.length) await this.listBox(rows, d.str(0x13A3), d.str(0x1314), 0x50, (i, y) => {
      const f = FLEET + 12 * i, l = ds[f + 9];
      s.text(d.strp(0x1100 + 2 * i), 0x19, y);
      s.right(d.u16(f), 0x68, y); s.right(d.u16(f + 2), 0xA2, y); s.right(d.u16(f + 4), 0xD8, y);
      s.center(l === 255 ? d.str(0x139E) : this.roman(ds[LEGION + 20 * l + 10]), 0x100, y);
      s.center(d.strp(0x1B54 + 2 * ds[f + 8]), 0x127, y);
    });
  }

  /* ---- saved games: the original's 0.CSV-8.CSV format, kept in browser storage ---- */
  saveBlocks() {                                                            // 75A3
    const out = [];
    for (let t = 0x5BDE; t < 0x5C42; t += 4) { const p = this.d.u16(t); out.push(...this.ds.subarray(p, p + this.d.u16(t + 2))); }
    return Uint8Array.from(out);
  }
  slot(i) {
    try { const v = localStorage.getItem('centurion.' + i + '.csv'); return v ? Uint8Array.from(atob(v), c => c.charCodeAt(0)) : null; } catch { return null; }
  }
  slotName(b) { let t = ''; for (let i = 4; i < 52 && b[i]; i++) t += String.fromCharCode(b[i]); return t; }
  async slots(title) {                                                      // 7784, 78F0
    const { ui, d, s } = this, m = ui.menu(0x5BCC); m.title = d.str(title);
    ui.drawMenu(m, 2);
    const names = m.items.map((_, i) => { const b = this.slot(i); return b ? this.slotName(b) : ''; });
    s.color = 0; names.forEach((n, i) => s.text(n, 0x41, 0x3F + 10 * i));
    const r = await ui.choose(m);
    return { r, name: names[r] || '' };
  }
  async saveGame() {                                                        // 7852
    const { s, d, h, ds } = this; let { r, name } = await this.slots(0x5B18);
    if (r < 0) return;
    s.color = C.DIM; s.center(d.str(0x5B18), 0xA0, 0x2E); s.color = 15; s.center(d.str(0x5B30), 0xA0, 0x2E);
    const type = e => { if (e.key === 'Backspace') { name = name.slice(0, -1); e.preventDefault(); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && e.key >= ' ' && e.key <= '~' && name.length < 47 && s.width(name + e.key) < 0x90) name += e.key; };
    root.addEventListener('keydown', type);
    let k; do {
      s.fill(0x41, 0x3F + 10 * r, 0xD9, 0x47 + 10 * r, C.PANEL); s.color = 0; s.text(name, 0x41, 0x3F + 10 * r);
      const x = 0x41 + s.width(name); s.fill(x, 0x40 + 10 * r, x + 4, 0x46 + 10 * r, 15);
      k = (await h.event()).k;
    } while (k !== '\r' && k !== '\x1b');
    root.removeEventListener('keydown', type);
    if (k === '\x1b') return;
    ds.fill(0, 0xA8F0, 0xA920); [...(name || d.str(0x5CDB))].forEach((c, i) => { ds[0xA8F0 + i] = c.charCodeAt(0); });
    try { localStorage.setItem('centurion.' + r + '.csv', btoa(String.fromCharCode(...this.saveBlocks()))); }
    catch { await this.ui.message(d.str(0x5C51)); }
  }
  async loadGame() {                                                        // 76C2
    const { r } = await this.slots(0x5B4A), b = r >= 0 && this.slot(r);
    if (b) this.loadBlocks(b); else if (r >= 0) await this.ui.message(this.d.str(0x5C95));
  }

  /* ---- game control menu ---- */
  async control() {                                                         // 1A8B
    const { ui, d, ds } = this, back = this.s.save(), m = ui.menu(0x5A6);
    ui.drawMenu(m, 2);
    const r = await ui.choose(m);
    if (r === 0) await this.saveGame();
    else if (r === 1) await this.loadGame();
    else if (r === 2) this.newGame();
    else if (r === 3) { this.s.restore(back); await ui.message(d.str(0x5EE) + d.str(0x46E)); }
    else if (r === 4) {
      const lv = A.difficulty;
      for (;;) {
        const m2 = ui.menu(0x5B8); ui.drawMenu(m2, 2);
        const l = ds.subarray(lv, lv + 4); ui.mark(m2, l.every(v => v === l[0]) ? l[0] : 4, true);
        const q = await ui.choose(m2);
        if (q >= 0 && q < 4) { ds.fill(q, lv, lv + 4); break; }
        if (q === 4) { await this.fineTune(); continue; }
        break;
      }
    } else if (r === 5 && await ui.confirm(d.str(0x672))) throw new C.Quit();
  }
  async fineTune() {                                                        // 19BC
    const { ui, d, ds, s } = this;
    for (;;) {
      const m = ui.menu(0x5CA); ui.drawMenu(m, 2); s.color = 15;
      for (let i = 0; i < 4; i++) s.text(d.strp(0x484 + 2 * ds[A.difficulty + i]), 0xC3, 0x66 + 10 * i);
      const r = await ui.choose(m);
      if (r < 0 || r > 3) return;
      const m2 = ui.menu(0x5DC); m2.title = m.items[r].text + d.str(0x426);
      ui.drawMenu(m2, 2); ui.mark(m2, ds[A.difficulty + r], true);
      const q = await ui.choose(m2); if (q >= 0 && q < 4) ds[A.difficulty + r] = q;
    }
  }

  /* ---- end of turn ---- */
  addFame(n) { this.w16(A.fame, n >= 0 ? clampAdd(this.d.i16(A.fame), n, 256) : clampSub(this.d.i16(A.fame), -n, 0)); }        // 7330
  async endTurn() {                                                         // 09BA
    const { d, ds } = this; let total = 0;
    this.w8(A.unrest, clampAdd(ds[A.unrest], 5, 100));                      // the empire's authority recovers
    const sulk = d.u16(0xED8) ? 0 : d.u16(0xEDA) ? this.ds[0xED6] : -1;     // a refused demand for games
    if (sulk >= 0) this.w8(PROV + 32 * sulk + 0x12, clampAdd(this.sp(sulk, 0x12), 15, 100));
    for (let i = 0, l = LEGION; i < 12; i++, l += 20) {
      const kind = ds[l + 13]; if (kind === 255) continue;
      this.w8(l + 14, 0); this.w8(l + 11, clampAdd(ds[l + 11], 2, 99));
      if (ds[l + 17] === 255) {
        this.w16(l + 6, clampAdd(d.i16(l + 6), 100, d.i16(0x1AAC + 2 * kind)));
        if (kind) this.w16(l + 8, clampAdd(d.i16(l + 8), 10, d.i16(0x1AB2 + 2 * kind)));
      }
    }
    for (let i = 0; i < 3; i++) if (ds[FLEET + 12 * i + 8] !== 255) this.w8(FLEET + 12 * i + 8, 0);
    for (let i = 0; i < NPROV; i++) {
      const P = PROV + 32 * i, w = o => d.i16(P + o);
      this.w8(P + 0x1D, ds[P + 0x1D] + 1);
      if (!ds[P + 0x19] || i === 0) { this.w16(P + 4, clampAdd(w(4), 100, w(0))); this.w16(P + 6, clampAdd(w(6), 25, w(2))); }
      if (!ds[P + 0x19]) continue;
      const max = d.u16(P + 0xA);
      this.w16(P + 8, clampAdd(w(8), Math.max(50, div(max, 40)), max));
      const levy = ds[P + 0x13] * ds[P + 0x19] >> 2, pol = ds[P + 0x16]; let anger = this.sp(i, 0x12), trib = ds[P + 0x15];
      if (pol === 0) { trib = 0; anger = clampSub(anger, 10, 0); }
      else if (pol === 1) { trib = levy >> 2; anger = clampSub(anger, 5, 0); }
      else if (pol === 2) { trib = levy >> 1; anger = clampAdd(anger, 5, 100); }
      else if (pol === 3) { trib = levy * 3 >> 2; anger = clampAdd(anger, 10, 100); }
      else if (pol === 4) { trib = levy; anger = clampAdd(anger, 20, 100); }
      this.w8(P + 0x15, trib); trib &= 255;
      if (ds[P + 0x17] < pol) this.w8(A.unrest, ds[A.unrest] < 15 ? 0 : ds[A.unrest] - 15);
      this.w8(P + 0x12, Math.max(1, anger)); this.w8(P + 0xC, levy);
      const base = div(50 * d.u16(P + 8) & 0xFFFF, max) + div(-50 * trib, levy + 1) + 50;
      const c = i === 0 ? div(ds[A.unrest] * base * d.i16(A.fame), 0x639C)
        : div(((ds[A.unrest] * ds[P + 0x19] & 0xFFFF) * base) & 0xFFFF, 400);
      this.w8(P + 0x14, Math.max(1, Math.min(99, c)));
      await this.revolt(i);
      if (ds[P + 0x19] && this.p(0, 0x19)) {
        total += trib;
        if ((25 * ds[P + 0x19] & 255) < ds[A.unrest] && ds[P + 0x1D] > 5 && this.mood(i) >= 2) {        // promotion of the province
          this.w8(P + 0x1D, 0);
          if (++ds[P + 0x19] > 4) this.w8(P + 0x19, 4); else this.addFame(1);
        }
      }
    }
    await this.raids();
    if (ds[A.unrest] > 0x4B) this.addFame(1);
    this.promote();
    this.w16(A.turn, d.u16(A.turn) + 1);
    this.drawMap();
    this.w16(A.talents, d.u16(A.talents) + total);
    // Original bug, kept: the lifetime tribute counter reads one record past the last province (a byte of
    // the text "Rebellious") instead of this turn's total, so it always grows by 108.
    const life = d.u16(0xC092) + this.p(NPROV, 0x15); this.w16(0xC092, life); this.w16(0xC094, d.u16(0xC094) + (life >> 16));
    if (d.u16(A.turn) > 4) await this.events(total);
  }
  promote() {                                                               // 72DE
    let r = 0; while (r < 8 && this.d.i16(0x594E + 2 * r) < this.d.i16(A.fame)) r++;
    if (this.ds[A.rank] < r) this.w8(A.rank, r);
    if (this.ds[A.rank] === 8) for (let i = 0; i < NPROV; i++) if (!this.p(i, 0x19)) { this.w8(A.rank, 7); break; }
  }
  async revolt(i) {                                                         // 0D13
    const { ds, d } = this, P = PROV + 32 * i;
    if (this.sp(i, 0x12) - this.sp(i, 0x11) <= this.sp(i, 0x14)) return;
    this.w8(A.unrest, div((5 - ds[P + 0x19]) * ds[A.unrest] * 25, 100));
    const fame = i > 5 ? 5 : i === 2 ? 30 : 15; this.addFame(-fame);
    this.w8(P + 0x19, 0); this.w8(P + 0x1B, 255);
    this.w16(P + 4, 20 * this.sp(i, 0x12) + d.u16(P + 8)); this.w16(P + 6, 0);
    for (let k = 0, l = LEGION; k < 12; k++, l += 20) if (ds[l + 13] !== 255 && ds[l + 12] === i) {
      await this.ui.message(d.strp(0x1B4) + this.name(i) + d.strp(0x1B8) + this.roman(ds[l + 10]) + d.str(l) + d.strp(0x1BE));
      if (await this.battle(255, k, i)) { this.w8(P + 0x19, 1); this.w8(P + 0x1B, 0); this.addFame(fame); this.drawMap(); break; }
      this.destroyLegion(k); this.drawMap();
    }
    if (ds[P + 0x1B]) this.freeFleet(i);
    await this.ui.message(ds[P + 0x1B] ? d.strp(0x1C0) + this.name(i) + d.strp(0x1C4) : d.strp(0x1C6) + this.name(i) + d.strp(0x1CA));
  }
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

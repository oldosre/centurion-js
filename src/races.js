/* Chariot races and the closing triumph. [race overlay of OVL0.OVL]
 * The four chariots are linked trees of sprites in the data segment, and much of the physics leans on how the records are
 * laid out, so this module works on the original addresses. Chariot i, 18 bytes at CAR + 18 i:
 *   0 word distance   4 word racing   6 laps   7 province   8 chariot   9 top speed   A wanted speed   B actual speed
 *   C lean   D state   E command   F wheels   10 whip   11 crash timer
 * States and commands: 0 none, 1 whip horses, 2/3 whip left/right, 5 crashing, 7 out, 8 brake, 9 left, 10 right, 11 crash.
 * The player is chariot 3. Sprite node: 0 next*, 2 child*, 4 picture, 6 offsets*, 8 dx, 9 dy, A shown, C frames, D frame, E tick, F moves. */
(function (root) {
'use strict';
const C = root.Centurion;
const CAR = 0xC2BE, PREV = 0xC30A, POS = 0xC30C, DONE = 0xC31A, FRAME = 0xC322, WHIPPED = 0xC324, X = 0xC334, Y = 0xC336, NEAR = 0xC344, LAP = 0xC350;
const OVER = 0xC32C, NEWWHIP = 0xC330, NEWLAP = 0xC332, NEWHULL = 0xC36C, BET = 0xC366, TEMPER = 0xC368, NERVE = 0xAAC2, ROOTS = 0x83CC, TRACK = 368, ME = 3;
const RACING = 4, LAPS = 6, HOME = 7, TEAM = 8, TOP = 9, WANT = 10, SPEED = 11, LEAN = 12, STATE = 13, CMD = 14, WHEELS = 15, WHIP = 16, TIMER = 17;
const SAND = 0x11, FULL = null, TURF = [0, 0x3D, 319, 0xAA], div = (a, b) => Math.trunc(a / b), sgn = v => v << 24 >> 24, sgn16 = v => v << 16 >> 16;

C.Race = class {
  constructor(game) { Object.assign(this, { g: game, s: game.s, d: game.d, ds: game.ds, h: game.h, ui: game.ui }); }
  b(o) { return this.ds[o]; }
  B(o, v) { this.ds[o] = v; }
  w(o) { return this.ds[o] | this.ds[o + 1] << 8; }
  i(o) { return sgn16(this.w(o)); }
  W(o, v) { this.ds[o] = v; this.ds[o + 1] = v >> 8; }
  rnd(n) { return this.g.rnd(n); }
  str(o) { return this.d.strp(o); }
  car(i, k) { return this.ds[CAR + 18 * i + k]; }
  set(i, k, v) { this.ds[CAR + 18 * i + k] = v; }
  music(n) { if (this.h.music) this.h.music(n); }
  stop() { if (this.h.stop) this.h.stop(); }

  /* ---- sprite trees ---- */
  node(i, n) { let o = ROOTS + 2 * i; for (; n >= 0; n--) o = this.w(o); return o; }                       // n-th in the chariot's list
  show(o, on) { this.W(o + 10, on ? 0xFFFF : 0); }
  build(o, pics, n) {                                                     // BCA0
    for (; o; o = this.w(o)) { this.W(o + 4, this.b(pics + n.v)); this.W(o + 10, this.w(0x83A4 + 2 * n.v)); n.v++; if (this.w(o + 2)) this.build(this.w(o + 2), pics, n); }
  }
  harness(team, i) {                                                      // BBAD
    const a = this.node(i, 1), c = this.node(i, 2); this.W(a + 4, this.b(0x83C4 + team)); this.W(c + 4, this.b(0x83C8 + team)); this.W(c + 6, this.w(0x83E4 + 2 * team));
    this.show(a, true); this.show(c, false);
  }
  tree(o, x, y) {                                                         // BD0A
    for (; o; o = this.w(o)) {
      if (!this.w(o + 10)) continue;
      const f = this.b(o + 13), t = this.w(o + 6) + 2 * f, X = x + sgn(this.b(o + 8)) + sgn(this.b(t)), Y = y + sgn(this.b(o + 9)) + sgn(this.b(t + 1));
      const pic = this.pics[this.w(o + 4) + f]; if (pic) this.s.blit(pic, X, Y);
      this.B(o + 14, this.b(o + 14) + 1);
      if (this.b(o + 14) <= this.b(o + 15)) { this.B(o + 14, 0); this.B(o + 13, this.b(o + 13) + 1); if (this.b(o + 12) <= this.b(o + 13)) this.B(o + 13, 0); }
      if (this.w(o + 2)) this.tree(this.w(o + 2), X, Y);
    }
  }
  swing(i, n) {                                                           // BA28: which arm the driver uses
    const st = this.car(i, STATE); if (st === n || st === 11 || st >= 4 && st <= 7) return;
    const first = this.w(this.node(i, 1) + 2); let o = first;
    for (let k = 0; k < 4; k++) { this.show(o, false); if (this.w(o)) o = this.w(o); }
    o = first; for (let k = 0; k < n; k++) if (this.w(o)) o = this.w(o);
    this.show(o, true);
  }

  /* ---- turf ---- */
  pebbles(move) {                                                         // B11C
    let n = 0; if (move) { const v = this.w(0x83EA) + this.car(ME, WANT); n = v >> 4; this.W(0x83EA, v & 15); }
    for (let o = 0xAA7A; o < 0xAAB6; o += 6) {
      const x = this.w(o - 2), y = this.i(o); let bits = this.w(o + 2);
      for (let k = 0; k < 16; k++, bits <<= 1) if (bits & 0x8000 && y + k >= 0x3D && y + k <= 0xAA) { this.s.put(x, y + k, 0x52); this.s.put(x + 1, y + k, 0x56); }
      this.W(o, y + n); if (this.i(o) > 0xAA) { this.W(o - 2, this.rnd(77) * 4 + 5); this.W(o, 0x2D); this.W(o + 2, this.rnd(0xFFFF)); }
    }
  }
  ground(move) { this.s.fill(0, 0x3D, 319, 0xAA, SAND); this.pebbles(move); }

  /* ---- who touches whom ---- */
  contacts(i) {                                                           // D5E1: two bytes for each of six edges; 10h body, 20h wheel, + chariot
    for (let o = NEAR; o < NEAR + 12; o++) this.B(o, 0);
    const x = this.i(X + 4 * i), y = this.i(Y + 4 * i), r = (o, x, y) => [this.i(o) + x, this.i(o + 2) + y, this.i(o + 4) + x, this.i(o + 6) + y];
    const meet = (a, b) => Math.min(a[2], b[2]) >= Math.max(a[0], b[0]) && Math.min(a[3], b[3]) >= Math.max(a[1], b[1]);
    for (let k = 0; k < 6; k++) {
      const a = r(0x8AB4 + 8 * k, x, y); let n = 0;
      for (let j = 0; j < 4; j++) {
        if (j === i || !this.w(CAR + 18 * j + RACING)) continue;
        const u = this.i(X + 4 * j), v = this.i(Y + 4 * j);
        if (meet(a, r(0x8AE4, u, v))) this.B(NEAR + 2 * k + n++, j | 16); if (meet(a, r(0x8AEC, u, v))) this.B(NEAR + 2 * k + n++, j | 32);
      }
    }
  }
  touch(k) { return this.b(NEAR + 2 * k); }                               // 0 right front, 1 right wheel, 2 left wheel, 3 left front, 4 ahead, 5 behind
  faster(i, n) {                                                          // B7D2
    if (this.touch(4)) return false;
    this.set(i, WANT, Math.max(20, this.car(i, WANT) + n)); return true;
  }
  slower(i) { if (this.touch(5)) return false; this.set(i, WANT, Math.max(20, this.car(i, WANT) - 5)); return true; }                                       // B810
  right(i) { if (this.touch(0) || this.touch(1)) return false; this.W(X + 4 * i, Math.min(0x118, this.i(X + 4 * i) + 2)); return true; }                    // B84E
  left(i) { if (this.touch(3) || this.touch(2)) return false; this.W(X + 4 * i, Math.max(0, this.i(X + 4 * i) - 2)); return true; }                         // B886
  damage(j, n) {                                                          // D53E: wheels
    this.set(j, WHEELS, Math.max(0, sgn(this.car(j, WHEELS)) - n)); if (j === ME) this.W(NEWHULL, 0xFFFF);
    if (!this.car(j, WHEELS) && this.car(j, STATE) !== 11) this.set(j, CMD, 11);
  }
  tire(j, n) {                                                            // D590
    this.set(j, WHIP, Math.max(0, sgn(this.car(j, WHIP)) - n)); if (j === ME) this.W(NEWWHIP, 0xFFFF);
    this.set(j, WANT, Math.min(this.car(j, TOP), this.car(j, WANT)));
  }
  scrape(a, j, wheel) {                                                   // B9C9
    let n = 0; for (let k = 0; k < 2; k++) if (this.b(0x87EA + this.car(a, TEAM)) > this.rnd(100)) n++;
    if (n) wheel ? this.damage(j, n) : this.tire(j, 1);
  }
  bump(i, k) {                                                            // B977
    if (!this.w(CAR + 18 * i + RACING)) return;
    let q = this.touch(k); const z = this.b(NEAR + 2 * k + 1); if (z & 32 && q & 16) q = z;
    this.scrape(i, q & 15, q & 32);
  }
  lash(i, k) {                                                            // B8BC: whip a neighbour
    if (!this.w(CAR + 18 * i + RACING)) return;
    let q = this.touch(k); const z = this.b(NEAR + 2 * k + 1), j = () => q & 15; if (z & 16 && q & 32) q = z;
    if (q & 32) this.damage(j(), 1);
    else if (q & 16) { this.set(j(), WANT, Math.max(20, this.car(j(), WANT) + this.rnd(10) & 255)); this.W(WHIPPED + 2 * j(), this.w(FRAME)); this.tire(j(), 1); }
  }

  /* ---- one chariot, one frame ---- */
  screenY(i) {                                                            // BAC5: true while on screen
    const o = Y + 4 * i; let v = this.w(PREV + 4 * ME) - this.w(PREV + 4 * i); if (v > 0xB8) v -= TRACK; else if (v < -0xB8) v += TRACK;
    const to = v * 8 + 0x64; let y = this.i(o);
    if (Math.abs(v) > 0x18 || y > 0xAA && v > 0xAA || y < -0x16 && v < -0x16) y = to;
    else { y = Math.max(-0x16, Math.min(0xAA, y)); const n = Math.min(4, Math.abs(to - y)); y += y > to ? -n : y < to ? n : 0; }
    this.W(o, y); return y <= 0xAA && y >= -0x16;
  }
  async crashing(i, seen) {                                               // B6CB
    this.show(this.node(i, 2), false); this.show(this.node(i, 3), true);
    if (!seen) { this.set(i, CMD, 7); this.set(i, STATE, 7); this.W(CAR + 18 * i + RACING, 0); }
    const t = this.car(i, TIMER) + 1 & 255; this.set(i, TIMER, t);
    if (t < 0x18) { if (this.car(ME, WANT) > 0x46) this.slower(i); else this.faster(i, this.rnd(10) + 10); if (!this.rnd(2)) { this.set(i, CMD, 9); return; } }
    else if (i === ME) {
      if (!this.w(0xAAB4)) { for (let j = 0; j < 4; j++) this.W(CAR + 18 * j + RACING, 0); this.show(this.node(ME, 3), false); await this.medics(); return; }
      if (t > 0x30 && this.car(i, TOP) < this.car(i, WANT) || this.car(i, WANT) > 0x46) this.slower(i);
    } else if (this.car(i, TOP) >> 3 < this.car(i, WANT)) this.slower(i);
    this.set(i, CMD, 10);
  }
  drive(i, was) {                                                         // B460
    const cmd = this.car(i, CMD), y = Y + 4 * i;
    if (cmd === 8) { if (!this.slower(i)) this.bump(i, 5); }
    else if (cmd === 0 || cmd === 9 || cmd === 10) {
      if (cmd === 10) { if (!this.right(i) && this.touch(1)) this.bump(i, 1); }
      else if (cmd === 9 && !this.left(i) && this.touch(2)) this.bump(i, 2);
      if (this.i(y) > was && this.touch(5)) { this.W(y, was); this.bump(i, 5); }
      if (this.i(y) < was && this.touch(4)) { this.W(y, was); this.bump(this.touch(4) & 15, 5); }
    }
    const at = n => { const o = this.node(i, n); return this.w(o + 10) && !this.b(o + 13); };
    if (at(1) || at(2)) {
      if (this.car(i, TOP) < this.car(i, WANT)) this.set(i, WANT, this.car(i, TOP));
      const c = this.car(i, CMD), lash = (k, n) => { if (this.touch(k)) { this.lash(i, k); this.swing(i, n); } else this.set(i, CMD, 1); };
      if (c === 0 || c >= 8 && c <= 10) this.swing(i, 0); else if (c === 2) lash(3, 2); else if (c === 3) lash(0, 3);
      else if (c === 11) { this.show(this.node(i, 1), false); this.show(this.node(i, 2), true); }
      if (this.car(i, CMD) === 1 && !this.touch(4)) {
        if (this.car(i, WHIP)) { this.faster(i, this.rnd(10) + 10); this.set(i, WHIP, this.car(i, WHIP) - 1); if (i === ME) this.W(NEWWHIP, 0xFFFF); }
        else this.faster(i, this.rnd(10));
        this.swing(i, 1); this.W(WHIPPED + 2 * i, this.w(FRAME));
      }
      const st = this.car(i, CMD); this.set(i, STATE, st); this.set(i, CMD, 0);
      if (st === 5) { this.show(this.node(i, 2), false); this.show(this.node(i, 3), true); }
      if (st === 5 || st === 11) this.set(i, CMD, 5);
    }
    this.tree(this.w(ROOTS + 2 * i), this.i(X + 4 * i), this.i(y));
  }
  async frame() {                                                         // B190
    const { s } = this; this.W(0xAAB4, 0); this.W(FRAME, this.w(FRAME) + 1); s.clip = TURF;
    for (let o = PREV; o < DONE; o += 4) this.W(o, this.w(o + 2));
    this.ground(true);
    for (let i = 0; i < 4; i++) {
      const c = CAR + 18 * i, p = POS + 4 * i; if (!this.w(c + RACING)) continue;
      this.contacts(i); let v = this.car(i, SPEED);
      if (this.touch(4)) v = Math.min(v, this.car(this.touch(4) & 15, SPEED)); if (this.touch(5)) v = Math.max(v, this.car(this.touch(5) & 15, SPEED));
      this.W(c, this.w(c) + v); this.W(p, div(this.w(c), 75));
      if (this.w(p) >= TRACK) {
        this.W(c, this.w(c) - TRACK * 75); this.W(p, this.w(p) - TRACK); this.set(i, LAPS, this.car(i, LAPS) + 1);
        if (sgn(this.car(i, LAPS)) > sgn(this.b(LAP))) { this.W(NEWLAP, 0xFFFF); this.B(LAP, this.b(LAP) + 1); if (this.b(LAP) === 2) this.lastLap = true; }
      }
      if (this.car(i, LAPS) === 3 && this.car(i, STATE) !== 7) { this.set(i, STATE, 7); this.W(DONE + 2 * i, this.w(FRAME)); }
      const was = this.i(Y + 4 * i), seen = this.screenY(i);
      if (i !== ME) { if (seen) this.W(0xAAB4, 0xFFFF); else if (this.car(ME, STATE) === 5) { this.set(i, CMD, 7); this.set(i, STATE, 7); this.W(c + RACING, 0); } }
      if (this.car(i, STATE) === 5) await this.crashing(i, seen);
      if (this.w(c + RACING)) this.drive(i, was);
    }
    s.clip = FULL; for (let y = 0x16; y <= 0x27; y++) s.px.set(this.map.subarray(y * 320 + 0x68, y * 320 + 0x114), y * 320 + 0x68);
    if (this.lastLap) s.fill(0x78, 0x16, 0x78, 0x1C, 15);
    let left = 0;
    for (let i = 0; i < 4; i++) if (this.w(CAR + 18 * i + RACING) && this.car(i, LAPS) !== 3) { left++; const q = this.track[this.w(POS + 4 * i)]; if (q) s.put(q[0], q[1], this.w(0x87DE + 2 * i)); }
    if (!this.w(CAR + 18 * ME + RACING) || this.car(ME, STATE) === 7) this.W(OVER, 0xFFFF);
    else if (left === 1 && this.car(ME, STATE) !== 5 && this.car(ME, STATE) !== 11) { this.W(OVER, 0xFFFF); this.W(DONE + 2 * ME, this.w(FRAME) + 1); }
  }

  /* ---- curves ---- */
  bend(p) { return p && p < 0x2A || p > 0xAC && p < 0xD5; }
  ahead(p) { return p > 0x152 || p > 0x8E && p < 0xAC; }
  curves() {                                                              // D17A
    for (let i = 0; i < 4; i++) {
      if (!this.w(CAR + 18 * i + RACING) || this.car(i, STATE) === 11 || this.car(i, CMD) === 11) continue;
      const p = this.w(POS + 4 * i), bend = this.bend(p), want = this.car(i, WANT); let lean = sgn(this.car(i, LEAN));
      if (!bend && !this.ahead(p)) { lean = Math.max(0, lean - 3); this.set(i, LEAN, lean); this.B(this.node(i, 1) + 8, lean); this.set(i, SPEED, want); continue; }
      const lane = Math.abs(this.i(X + 4 * i)) >> 4;
      if (bend) this.set(i, SPEED, want + div(this.b(0x8AA0 + lane) * want, (-15 - lane) * 4));             // the inner lane is shorter
      const spare = sgn((lane + 15) * 4 - want); let to = spare > 0 ? 15 - Math.min(15, spare >> 2) : 15;
      if (to > lean) lean = Math.min(lean + 3, to); else if (to < lean) lean = Math.max(lean - 3, to);
      lean = Math.max(0, lean);
      if (spare < 0) { to = -spare; if (bend && this.rnd(15) < to) this.set(i, CMD, 11); }                 // too fast: over she goes
      if (bend && to > 8) {
        this.contacts(i); const a = this.touch(1), z = this.b(NEAR + 3);
        if (this.car(i, STATE) !== 5) for (const q of a & 32 ? [a] : z & 32 ? [z] : []) { this.scrape(i, q & 15, true); this.scrape(q & 15, i, true); }
        if (!a && !z && lane < 14) this.W(X + 4 * i, this.i(X + 4 * i) + (to >> 3) + 1);
      }
      lean = Math.min(15, lean); this.set(i, LEAN, lean); this.B(this.node(i, 1) + 8, lean);
    }
  }
  /* The rival drivers. The original means the leader to weave about, but compares places with a word it never clears,
   * so nobody ever counts as leading; that branch is left out here. */
  rivals() {                                                              // DABA
    const { ds } = this, plan = 0x8BA8, hold = 0x8BAC;
    for (let i = 0; i < ME; i++) {
      const st = this.car(i, STATE), p = this.w(POS + 4 * i); if (!this.w(CAR + 18 * i + RACING) || st === 11 || st === 5) continue;
      if (this.car(ME, STATE) === 5) { this.set(i, CMD, 8); continue; }
      const lane = Math.min(15, Math.abs(this.i(X + 4 * i)) >> 4), safe = (lane + 14) * 4, go = (c, keep) => { this.set(i, CMD, c); this.B(plan + i, keep); this.B(hold + i, 25); };
      this.contacts(i);
      if (!this.ahead(p) && !this.bend(p)) {
        if (ds[hold + i]) { if (!--ds[hold + i]) this.B(plan + i, 0); this.set(i, CMD, ds[plan + i]); }
        else if ((this.touch(1) & 15) === ME) go(10, 10); else if ((this.touch(0) & 15) === ME) go(3, 0);
        else if ((this.touch(2) & 15) === ME) go(9, 9); else if ((this.touch(3) & 15) === ME) go(2, 0);
        else if (this.touch(4)) lane < 7 ? go(10, 10) : go(9, 9);
        else if (lane > 10 && this.rnd(2) === 0) go(9, 9);
        else { this.set(i, CMD, 1); this.B(plan + i, 0); }
        continue;
      }
      const skill = this.rnd(100) - ds[NERVE + i], n = Math.abs(skill), level = ds[0x48F], temper = ds[TEMPER + i]; let v = safe;
      if (skill < 0 && level < 2 && temper < 3) v = this.rnd(n) + safe - (level ? [n >> 3, n >> 2, 3 * n >> 3] : [n >> 2, n >> 1, 3 * n >> 2])[temper] & 255;
      if (level && this.rnd([0, 3, 8, 4][level]) === 0) this.set(i, CMD, 9);
      this.set(i, WANT, Math.max(20, Math.min(v, this.car(i, WANT))));
    }
  }
  controls() {                                                            // CECC
    const { h } = this, k = h.dirs(); h.queue.length = 0; if (!this.w(CAR + 18 * ME + RACING) || this.car(ME, STATE) === 11 || this.car(ME, CMD) === 11) return;
    let way = 0, whip = 0; const dx = h.mx - this.lx, dy = h.my - this.ly; this.lx = h.mx; this.ly = h.my;
    if (Math.abs(dy) < Math.abs(dx)) { if (dx > 2) way = 1; else if (dx < -2) way = 2; } else if (dy > 2) way = 8;
    const b = h.buttons & 3; if (b === 3) whip = 1; else if (b === 2) whip = 3; else if (b === 1) whip = 2;
    if (k & 8) { if (this.car(ME, STATE) === 0) whip = k & 1 ? 3 : k & 2 ? 2 : 1; } else { if (k & 4) way |= 8; if (k & 2) way |= 2; else if (k & 1) way |= 1; }
    if (way & 2) this.set(ME, CMD, 9); else if (way & 1) this.set(ME, CMD, 10); else if (way & 8) this.set(ME, CMD, 8);
    if (whip) this.set(ME, CMD, whip);
  }

  /* ---- dials ---- */
  dials(all) {                                                            // D3C2
    const { s } = this, bar = (y, v, of, c) => { const n = Math.max(0, div(0x6E * v, of)); s.fill(0xC7, y, n + 0xC7, y + 2, c); s.fill(n + 0xC7, y, 0x135, y + 2, 7); };
    if (this.car(ME, STATE) !== 5) {
      const n = div(0x6E * this.car(ME, WANT), 0x82), lane = Math.min(15, Math.abs(this.i(X + 4 * ME)) >> 4), x = div((lane + 15) * 4 * 0x6E, 0x82) + 13;
      s.fill(0xE, 0xB7, n + 0xE, 0xBA, 2); s.fill(n + 0xE, 0xB7, 0x7C, 0xBA, 7); s.fill(x, 0xB7, x, 0xBA, 4);
      if (all || this.w(NEWWHIP)) bar(0xB3, sgn(this.car(ME, WHIP)), 0x3C, 4); if (all || this.w(NEWHULL)) bar(0xBC, sgn(this.car(ME, WHEELS)), 0x14, 1);
    }
    if (all || this.w(NEWLAP)) s.blit(this.laps[Math.max(0, Math.min(3, sgn(this.b(LAP))))], 0x86, 0xB9);        // the original has no picture for a rival a full lap ahead and draws rubbish
    for (const o of [NEWHULL, NEWWHIP, NEWLAP, 0xC32E]) this.W(o, 0);
  }
  trace() {                                                               // CBE6: the course on the little map, 368 points
    const pts = [], P = o => [this.i(o), this.i(o + 2)]; let [px, py] = P(0x896A); px++;
    for (let o = 0x896A; o < 0x8A8A; o += 4) {
      const [x, y] = P(o);
      if (x === -1) { pts.push([-1, -1], [-1, -1]); [px, py] = P(o + 4); continue; }
      if (Math.abs(px - x) > 1) for (let t = px, k = x < px ? -1 : 1; k < 0 ? t >= x : t <= x; t += k) pts.push([t, y]);
      else if (Math.abs(py - y) > 1) for (let t = py, k = y < py ? -1 : 1; k < 0 ? t >= y : t <= y; t += k) pts.push([x, t]);
      else pts.push([x, y]);
      px = x; py = y;
    }
    return pts;
  }

  /* ---- the unhappy end ---- */
  async medics() {                                                        // D738
    const { s, d, h } = this, med = this.med, dead = this.rnd(2) !== 0, tick = async f => { const at = h.ticks(); s.clip = TURF; this.ground(false); f(); s.clip = FULL; await h.wait(at + 7); };
    this.stop(); const list = dead ? 0x8B20 : 0x8B04, spots = dead ? 0x8B72 : 0x8B3A, count = dead ? 26 : 28, first = dead ? 25 : 0;
    const cx = this.i(X + 4 * ME); let cy = this.i(Y + 4 * ME); const x = cx + 9, y = cy + 0x1D, fall = div(this.car(ME, WANT) << 3, 75);
    const n = (0xAA - y >> 1) + 15; let mx = x - 2 * n - 0x13, my = y + 2 * (n + 6), skip = false; h.queue.length = 0;
    const esc = () => { while (h.queue.length) if (h.queue.shift().k === '\x1b') skip = true; };
    for (let k = 0; k < n && !skip; k++) await tick(() => {
      if (cy >= -0x16) { cy -= fall; this.tree(this.w(ROOTS + 2 * ME), cx, cy); }
      s.blit(med[29], x + 14, y + 6); s.blit(med[k & 1], mx, my); mx += 2; my -= 2; esc();
    });
    for (let k = 0; k < count && !skip; k++) await tick(() => {
      if (k <= 7) s.blit(med[29], x + 14, y + 6); if (!dead && k > 0x13) s.blit(med[29], x - 9, y + 7);
      s.blit(med[this.b(list + k)], x + sgn(this.b(spots + 2 * k)), y + sgn(this.b(spots + 2 * k + 1))); esc();
    });
    mx += dead ? 36 : 27; my -= dead ? 20 : 18;
    for (let k = 1; !skip && mx < 0x13F && my > 0x15; k++) await tick(() => { if (!dead) s.blit(med[29], x - 9, y + 7); s.blit(med[(k & 1) + first], mx, my); mx += 2; my -= 2; esc(); });
    s.clip = TURF; this.ground(false); s.clip = FULL;
  }

  /* ---- parades ---- */
  chariot(kind, x, f) { const { s, art } = this; s.blit(art[kind + 5], x + 0x32, 0x8E); s.blit(art[f + 8], x, 0x82); s.blit(art[(f & 1) + 14], x + 0x43, 0x9E); }     // C23D
  stand() {                                                               // C299: the gallery and its trumpeters
    const { s } = this; s.blit(this.gallery, 0, 0); s.blit(this.road, 0, 0x82); s.blit(this.art[this.b(0x8418)], 0x124, 0x23); this.B(0x8418, (this.b(0x8418) + 1) % 5);
  }
  async step(f) { const { h } = this, at = h.ticks(); this.stand(); f(); await h.wait(at + 7); return h.queue.length > 0; }
  async entrance() {                                                      // BE10
    const { h, s } = this; this.music(2); h.queue.length = 0; s.fill(0, 0, 319, 199, 0); let x = 0x14B, f = 0, end = false;
    while (!end && x > 0x38) { x -= 6; end = await this.step(() => this.chariot(0, x, f)); f = f + 1 & 3; }
    x = 0x3E; f = 0;
    while (!end) { end = await this.step(() => this.chariot(0, x - 8, f + 4)); if (!this.rnd(25)) { f ^= 1; x += x > 0x3E ? -1 : 1; } }
    h.queue.length = 0; this.stop();
  }
  async triumph(caesar) {                                                 // BF6A
    const { h, s } = this, n = caesar ? 10 : 4, L = n - 1, q = []; this.music(caesar ? 0 : 2); s.fill(0, 0, 319, 199, 0); h.queue.length = 0;
    for (let k = 0; k < n; k++) q.push({ kind: caesar ? this.rnd(3) : this.car(k, TEAM), x: 0x14B + 0x5A * k, f: 0, on: true });
    const me = q[L]; me.x += 0x2D; me.kind = 0; let end = false;
    while (!end && me.x > 0x38) end = await this.step(() => {
      q.forEach((c, k) => { if (!c.on) return; c.x -= 6; this.chariot(c.kind, c.x, c.f); if (caesar && k === L) s.blit(this.art[20], c.x + 0x32, 0x8E); if (c.x <= -0x5A) c.on = false; c.f = c.f + 1 & 3; });
    });
    me.f = 0; let t = 0, c = 0;
    while (!end) {
      end = await this.step(() => { this.chariot(t < 4 ? t + 11 : 0, me.x, me.f + 4); if (caesar) s.blit(this.art[t < 4 ? 21 + t : 20], me.x + 0x32, 0x8E); });
      c++; if (sgn(this.b(0x8412 + t)) < c) t++;
      if (t <= 4 && !this.rnd(15)) { me.f ^= 1; me.x += me.x > 0x38 ? -1 : 1; }
      if (c > 0x4B) end = true;
    }
    h.queue.length = 0; if (!caesar) this.stop();
  }

  /* ---- before the race ---- */
  card(i) {                                                               // CDCE
    const { s, d } = this, x = this.i(0x8A8A + 4 * i), y = this.i(0x8A8C + 4 * i), team = this.car(i, TEAM), c = x + 0x32;
    s.box(x, y, x + 0x64, y + 0x50, C.PANEL); s.color = this.w(0x87DE + 2 * i); s.center(this.str(0x5222 + 2 * this.car(i, HOME)), c, y + 6);
    if (i !== ME) s.center(this.str(0x8804 + 2 * this.b(TEMPER + i)), c, y + s.lh + 6);
    s.center(this.str(0x87FE + 2 * team), c, y - s.lh - 6 + 0x50); s.blit(this.pics[this.b(0x87F6 + team)], x + 0x21, y + 0x24);
  }
  scene() { const { s } = this; s.blit(this.circus, 0, 0); s.fill(0, 0x3D, 319, 0xC7, SAND); }
  purse(n) { const { s } = this; s.fill(0xD3, 0xA7, 0xD3 + 0x37, 0xA7 + s.fh, C.PANEL); s.color = 0; s.text(String(n), 0xD3, 0xA7); }                   // 44E5
  async load() {
    const { d, ui } = this, a = d.arc.MRACE, sheet = n => a.sheet(n).map(i => ui.sprite(i));
    this.pics = sheet('RACE'); this.laps = sheet('LAPS'); this.med = sheet('MED'); this.art = sheet('RACE2');
    this.gallery = ui.picture('MRACE', 'GALLERY1.CBM'); this.road = ui.picture('MRACE', 'RACEEST.CBM'); this.circus = ui.picture('MRACE', 'CIRCUS.CBM');
    for (let i = 0; i < 4; i++) this.build(this.w(ROOTS + 2 * i), this.w(0x83BC + 2 * i), { v: 0 });
  }
  async prepare() {                                                       // C2DE; false if you'd rather not
    const { g, s, d, ds, ui } = this, T = C.addr.talents, no = async () => ui.confirm(this.str(0x8814)); await this.load(); this.W(FRAME, 0); this.scene();
    for (let i = 0; i < 4; i++) {
      if (this.w(0x892E) !== this.w(C.addr.turn)) {                       // DA5A: this year's field, fourth entry included for the dice
        this.set(i, HOME, this.rnd(27)); this.set(i, TEAM, this.rnd(3)); let t = this.rnd(4); if (t === 3) t = 1; this.B(TEMPER + i, t); this.B(NERVE + i, ds[0x8BA6] + this.rnd(11) - 5);
      }
      this.W(CAR + 18 * i + RACING, 0xFFFF); this.W(WHIPPED + 2 * i, 0);
    }
    this.W(0x892E, this.w(C.addr.turn)); for (let i = 0; i < 3; i++) this.card(i); this.set(ME, HOME, 0);
    let m = ui.menu(0x88E6); ui.drawMenu(m, 2);
    for (;;) {
      const k = await ui.choose(m); if (k >= 0) ui.mark(m, k, false);
      if (k < 0 || k > 2) { if (await no()) return false; continue; }
      const cost = ds[0x87F2 + k]; if (cost > this.w(T)) { await ui.message(this.str(0x880A)); continue; }
      this.set(ME, TEAM, k); this.W(T, this.w(T) - cost); s.fill(6, 0x59, 0x9D, 0xC7, SAND); this.card(ME); await ui.message('', true); break;
    }
    this.scene(); const lane = this.rnd(4);
    for (let i = 0; i < 4; i++) {
      const t = this.car(i, TEAM), top = i === ME ? 100 : 110; this.harness(t, i);
      const put = { [TOP]: top, [WHIP]: ds[0x87E6 + t], [WANT]: top >> 3, [SPEED]: top >> 3, [LEAN]: 0, [WHEELS]: ds[0x87FA + t], [LAPS]: ds[LAP], [STATE]: 0, [CMD]: 0, [TIMER]: 0 };
      for (const k in put) this.set(i, +k, put[k]);
      this.W(CAR + 18 * i, 0x4074); this.W(DONE + 2 * i, 0xFFFF); this.W(X + 4 * i, (lane + i & 3) * 0x46); this.W(Y + 4 * i, 0x64);
    }
    this.bribed = 0; this.physician = this.gods = false; this.W(BET, 0);
    for (;;) {
      this.cash = this.w(T) - this.w(BET); g.info(0); this.purse(this.cash); m = ui.menu(0x88F8); ui.drawMenu(m, 1);
      const k = await ui.choose(m);
      if (k === 0) { if (this.w(BET) || !this.cash || await ui.confirm(d.str(0x87BA))) break; }
      else if (k === 1) await this.skulduggery(); else if (k === 2) await this.bet();
      else if (await no()) return false;
    }
    this.W(T, this.w(T) - this.w(BET)); this.h.cursor = null; await this.entrance(); this.scene(); s.box(1, 0xAB, 0x13E, 0xC6, 0);
    const frame = (a, b, c, e) => C.Arena.prototype.meter.call(this, a, b, c, e); frame(0xB, 0xB4, 0x7F, 0xBD); frame(0xC4, 0xB0, 0x138, 0xB8); frame(0xC4, 0xB9, 0x138, 0xC1);
    s.font(0xA3B4); s.color = 15; s.text(d.str(0x87D8), 7, 0xB5); s.text(d.str(0x87DA), 0xBF, 0xB1); s.text(d.str(0x87DC), 0xBF, 0xBA); s.font(0xA05C);
    this.dials(true); this.track = this.trace(); this.map = s.px.slice(); this.lastLap = false;
    for (let i = 0; i < 4; i++) { this.W(PREV + 4 * i, 0xDC); this.W(POS + 4 * i, 0xDC); }
    this.W(0xC102, this.w(0xC102) + 1); this.W(0xC100, this.w(0xC100) + 1); return true;
  }
  async skulduggery() {                                                   // C730
    const { g, ui, ds } = this, T = C.addr.talents, purse = this.w(T), m = ui.menu(0x891C); let spent = 0; this.W(T, this.cash); ui.drawMenu(m, 1);
    const pay = n => { this.W(T, this.w(T) - n); spent += n; }, say = o => ui.message(this.str(o));
    for (;;) {
      g.info(0); const k = await ui.choose(m); if (k < 0 || k === 3) break;
      if (this.w(T) < [10, 30, 50][k]) await say(0x880A);
      else if (k === 0) {
        if (this.bribed >= 3) await ui.message(this.d.str(0x8930));
        else { pay(10); await ui.message(this.str(0x8818 + 2 * this.bribed) + this.str(0x881E)); this.set(this.bribed, TOP, this.car(this.bribed, TOP) - this.rnd(10)); this.bribed++; }
      } else if (k === 1) { if (this.physician) await say(0x8824); else { this.physician = true; pay(30); await say(0x8820); this.set(ME, TOP, this.car(ME, TOP) + this.rnd(10)); } }
      else if (this.gods) await say(0x8824); else { this.gods = true; pay(50); await say(0x8822); this.set(ME, WHIP, this.car(ME, WHIP) + this.rnd(10) + 10); }
      ui.mark(m, k, false);
    }
    this.W(T, purse - spent);
  }
  async bet() {                                                           // C88E
    const { s, d, ui } = this, m = ui.menu(0x890A), cap = Math.min(100, this.w(C.addr.talents)); ui.drawMenu(m, 1);
    for (;;) {
      this.purse(this.w(C.addr.talents) - this.w(BET)); s.fill(0xA, 0x96, 0x91, 0xB4, C.PANEL); s.color = 0;
      s.center(d.str(0x8945) + this.w(BET) + d.str(0x8950) + this.b(0x87EE + this.car(ME, TEAM)) + d.str(0x8960), 0x4E, 0x96);
      const k = await ui.choose(m); if (k < 0 || k === 3) break;
      this.W(BET, k === 0 ? Math.min(cap, this.w(BET) + 10) : k === 1 ? Math.max(0, this.w(BET) - 10) : cap); ui.mark(m, k, false);
    }
  }

  /* ---- after it ---- */
  async result() {                                                        // C9B6
    const { g, ds, ui } = this, T = C.addr.talents, o = [0, 1, 2, 3], odds = 0x87EE + this.car(ME, TEAM), worse = () => { if (ds[odds] < 5) ds[odds]++; };
    for (let a = 1; a <= 3; a++) for (let k = 3; k >= a; k--) {
      const p = o[k - 1], q = o[k], f = i => this.w(DONE + 2 * i), v = i => this.w(CAR + 18 * i);
      if (f(p) > f(q) || f(p) === f(q) && (v(q) > v(p) || v(q) === v(p) && !this.rnd(1))) { o[k - 1] = q; o[k] = p; }
    }
    if (this.w(DONE + 2 * ME) === 0xFFFF) { await ui.message(this.str(0x8816)); worse(); }
    else {
      const place = o.indexOf(ME); await ui.message(this.str(0x880C + 2 * place));
      if (place === 0) {
        g.addFame(10); ds[C.addr.unrest] = Math.min(100, ds[C.addr.unrest] + 1); const won = (ds[odds] + 1) * this.w(BET); this.W(T, this.w(T) + won); g.add32(0xC096, won);
        if (ds[odds] > 1) ds[odds]--; this.W(0xC104, this.w(0xC104) + 1); await this.triumph(false);
      } else if (place === 1) g.addFame(5); else { if (place === 2) g.addFame(1); worse(); }
      ds[0x8BA6] = Math.max(0x4B, Math.min(0x5F, sgn(ds[0x8BA6] + ds[0x8966 + place] + [-3, 3, 6, 0][ds[0x48F]])));      // the field adjusts to you
    }
    if (o[0] !== ME) { const p = C.addr.PROV + 32 * this.car(o[0], HOME) + 0x12; ds[p] = Math.max(1, sgn(ds[p]) - 10); }           // a winner's homeland is content
  }
  async run() {                                                           // D084
    const { h, ds, s } = this, cur = h.cursor; this.B(LAP, 0xFF);
    for (let o = 0xAA7A; o < 0xAAB6; o += 6) { this.W(o - 2, this.rnd(77) * 4 + 5); this.W(o, this.rnd(0x6D) + 0x2D); this.W(o + 2, this.rnd(0xFFFF)); }
    this.stop(); if (!await this.prepare()) { this.stop(); return false; }
    this.W(0x154E, this.w(C.addr.turn)); for (const o of [0xC32E, NEWHULL, NEWWHIP, NEWLAP, OVER]) this.W(o, 0);
    this.music(3); h.cursor = null; this.lx = h.mx; this.ly = h.my;
    while (!this.w(OVER)) {
      const at = h.ticks(); this.rivals(); this.controls(); this.curves(); await this.frame();
      for (let i = 0; i < 4; i++) if (this.w(WHIPPED + 2 * i) + 0x96 <= this.w(FRAME)) { this.set(i, WHIP, Math.min(sgn(this.car(i, WHIP)) + 1, ds[0x87E6 + this.car(i, TEAM)])); this.W(WHIPPED + 2 * i, this.w(FRAME)); if (i === ME) this.W(NEWWHIP, 0xFFFF); }
      this.dials(false); await h.wait(at + 7);
    }
    this.stop(); h.cursor = cur; await this.result(); return true;
  }
};

/* Rome is yours: your life in numbers, a farewell, the triumph and the credits. [DF58, DF74; credits B9A1] */
C.Game.prototype.ending = async function () {
  const { d, s, h, ui } = this, r = new C.Race(this), t = o => d.str(o), n = o => d.u16(o), long = o => String(n(o) + 65536 * n(o + 2));
  h.cursor = null; let m = t(0x8CD0);
  if (n(0xC106)) m += t(0x8D03) + n(0xC106) + t(0x8D1C) + (n(0xC106) === 1 ? '' : t(0x8D26)) + t(0x8D28);
  m += t(0x8D2B) + n(0xC0FA) + t(0x8D30) + (n(0xC0F8) - n(0xC0FA)) + t(0x8D43) + long(0xC086) + t(0x8D57) + long(0xC082) + t(0x8D76);
  if (n(0xC0FC)) {
    const won = n(0xC0FE), lost = n(0xC0FC) - won; m += t(0x8D94) + (won ? t(0x8D99) + won + t(0x8D9E) : '') + t(0x8DB2) + (lost === 1 ? t(0x8DB8) : (lost || t(0x8DC9)) + t(0x8DCC));
    m += t(0x8DDB) + long(0xC08E) + t(0x8DE7) + long(0xC08A) + t(0x8E05);
  }
  if (n(0xC100)) m += t(0x8E1F) + n(0xC100) + t(0x8E2E) + (n(0xC102) || t(0x8E3F)) + t(0x8E42) + (n(0xC104) || t(0x8E53)) + t(0x8E58);
  m += t(0x8E5C) + long(0xC092) + t(0x8E6B) + long(0xC096) + t(0x8E81) + long(0xC09A) + t(0x8E98);
  await ui.message(m); await ui.message(d.strp(0x8CCE));
  await r.load(); await r.triumph(true); ui.panel(0x54, 0x28);
  const page = async (o, ticks) => {
    const head = d.strp(o), body = d.strp(o + 2), b = s.measure(body, s.width(head), 0, 0x9F, 0x63); s.color = 1; s.center(head, 0x9F, 0x2F); s.color = 0; s.center(body, 0x9F, b[1]);
    const key = await h.until(h.ticks() + ticks); s.fill(b[0], 0x2F, b[2], b[3], C.PANEL); return key;
  };
  h.queue.length = 0; for (let o = 0x6A6E; o < 0x6AB6; o += 4) if (await page(o, 0xD8)) break;
  await page(0x6AB6, 0x168); if (h.stop) h.stop();
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

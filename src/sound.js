/* Music. The game's own AdLib driver (ADLIB.LZW, by Rob Hubbard) redone in JavaScript, playing the game's CN*.LZW songs
 * into an emulated OPL2 chip. The driver file is still read, for its instruments and tables; [hex] are offsets in it. */
(function (root) {
'use strict';
const C = root.Centurion;

/* ---- Yamaha YM3812, nine two-operator voices; rhythm mode isn't used by the game so it isn't here ---- */
const RATE = 49716, LOGSIN = new Uint16Array(256), EXP = new Uint16Array(256);
for (let i = 0; i < 256; i++) { LOGSIN[i] = Math.round(-Math.log2(Math.sin((i + 0.5) * Math.PI / 512)) * 256); EXP[i] = Math.round(2 ** ((255 - i) / 256) * 1024); }
const KSL = [0, 32, 40, 45, 48, 51, 53, 55, 56, 58, 59, 60, 61, 62, 63, 64], KSHIFT = [8, 1, 2, 0], MULT = [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 20, 24, 24, 30, 30];
const STEP = [[0, 0, 0, 0], [1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 1, 0]], ATTACK = 0, DECAY = 1, SUSTAIN = 2, RELEASE = 3;

C.OPL2 = class {
  constructor() {
    this.op = Array.from({ length: 18 }, () => ({ am: 0, vib: 0, egt: 0, ksr: 0, mult: 0, ksl: 0, tl: 0, ar: 0, dr: 0, sl: 0, rr: 0, wave: 0, key: 0, gen: RELEASE, env: 0x1FF, phase: 0, out: 0, last: 0, ks: 0, level: 0 }));
    this.ch = Array.from({ length: 9 }, (_, i) => ({ f: 0, block: 0, fb: 0, add: 0, a: this.op[i], c: this.op[i + 9] }));
    this.waves = this.nts = this.deepA = this.deepV = this.time = this.trem = this.vibe = this.egTimer = this.half = this.egAdd = 0;
  }
  write(r, v) {
    const n = r & 31, k = n < 22 && n % 8 < 6 ? (n >> 3) * 3 + n % 8 % 3 + (n % 8 > 2 ? 9 : 0) : -1, o = this.op[k], c = this.ch[r & 15];
    switch (r >> 5) {
      case 0: if (r === 1) this.waves = v >> 5 & 1; else if (r === 8) this.nts = v >> 6 & 1; break;
      case 1: if (o) { o.am = v >> 7; o.vib = v >> 6 & 1; o.egt = v >> 5 & 1; o.ksr = v >> 4 & 1; o.mult = MULT[v & 15]; } break;
      case 2: if (o) { o.ksl = KSHIFT[v >> 6]; o.tl = (v & 63) << 2; } break;
      case 3: if (o) { o.ar = v >> 4; o.dr = v & 15; } break;
      case 4: if (o) { o.sl = v >> 4 === 15 ? 31 : v >> 4; o.rr = v & 15; } break;
      case 5:
        if (r === 0xBD) { this.deepA = v >> 7; this.deepV = v >> 6 & 1; break; }
        if (!c) break;
        if (r & 16) { c.f = c.f & 255 | (v & 3) << 8; c.block = v >> 2 & 7; c.a.key = c.c.key = v >> 5 & 1; if (!c.a.key) c.a.gen = c.c.gen = RELEASE; } else c.f = c.f & 768 | v;
        c.a.ks = c.c.ks = c.block << 1 | c.f >> 9 - this.nts & 1; c.a.level = c.c.level = Math.max(0, (KSL[c.f >> 6] << 2) - (8 - c.block << 5)); break;
      case 6: if (c) { c.fb = v >> 1 & 7; c.add = v & 1; } break;
      case 7: if (o) o.wave = v & 3; break;
    }
  }
  envelope(o) {
    const reset = o.key && o.gen === RELEASE, reg = reset || o.gen === ATTACK ? o.ar : o.gen === DECAY ? o.dr : o.gen === SUSTAIN && o.egt ? 0 : o.rr;
    const rate = (o.ks >> (o.ksr ? 0 : 2)) + (reg << 2), hi = Math.min(15, rate >> 2), lo = rate & 3; let shift = 0;
    if (reg) {
      if (hi < 12) { if (this.half) { const e = hi + this.egAdd; shift = e === 12 ? 1 : e === 13 ? lo >> 1 & 1 : e === 14 ? lo & 1 : 0; } }
      else { shift = Math.min(3, (hi & 3) + STEP[lo][this.egTimer & 3]); if (!shift) shift = this.half; }
    }
    let e = o.env, inc = 0; const off = (e & 0x1F8) === 0x1F8;
    if (reset && hi === 15) e = 0;
    if (o.gen !== ATTACK && !reset && off) e = 0x1FF;
    if (o.gen === ATTACK) { if (!o.env) o.gen = DECAY; else if (o.key && shift && hi !== 15) inc = ~o.env >> 4 - shift; }
    else { if (o.gen === DECAY && o.env >> 4 === o.sl) o.gen = SUSTAIN; else if (!off && !reset && shift) inc = 1 << shift - 1; }
    o.env = e + inc & 0x1FF; if (reset) o.gen = ATTACK; if (!o.key) o.gen = RELEASE;
    return reset;
  }
  run(o, c, mod, am) {
    const lvl = o.env + o.tl + (o.level >> o.ksl) + (o.am ? am : 0), reset = this.envelope(o); let f = c.f;
    if (o.vib) { let r = f >> 7 & 7; const p = this.vibe; if (!(p & 3)) r = 0; else if (p & 1) r >>= 1; r >>= 1 - this.deepV; f += p & 4 ? -r : r; }
    const at = (o.phase >> 9) + mod & 1023; o.phase = (reset ? 0 : o.phase) + ((f << c.block >> 1) * o.mult >> 1) & 0x7FFFF;
    const w = this.waves ? o.wave : 0, i = at & 256 ? ~at & 255 : at & 255; let s = LOGSIN[i], neg = at & 512 && w === 0;
    if (w === 1 && at & 512) s = 0x1000; else if (w === 3) s = at & 256 ? 0x1000 : LOGSIN[at & 255];
    const l = Math.min(0x1FFF, s + (Math.min(0x1FF, lvl) << 3)), v = EXP[l & 255] << 1 >> (l >> 8);
    o.last = o.out; o.out = neg ? ~v : v; return o.out;
  }
  sample() {
    const am = (this.trem < 105 ? this.trem : 210 - this.trem) >> (this.deepA ? 2 : 4); let sum = 0;
    for (const c of this.ch) {
      if (c.c.env === 0x1FF && !c.c.key && c.a.env === 0x1FF) { c.a.gen = c.c.gen = RELEASE; continue; }
      const { a } = c, m = this.run(a, c, c.fb ? a.last + a.out >> 9 - c.fb : 0, am), v = this.run(c.c, c, c.add ? 0 : m, am); sum += c.add ? m + v : v;
    }
    this.time++; if (!(this.time & 63)) this.trem = (this.trem + 1) % 210; if (!(this.time & 1023)) this.vibe = this.vibe + 1 & 7;
    if (this.half) { this.egTimer = this.egTimer + 1 & 0xFFFFFFF; let k = 0; while (k < 13 && !(this.egTimer >> k & 1)) k++; this.egAdd = k > 12 ? 0 : k + 1; }
    this.half ^= 1; return sum;
  }
};

/* ---- the driver: 73 ticks a second. A song is a start offset, voice assignments at 22h, then MIDI-like events ---- */
C.Player = class {
  constructor(driver, song, write) {                                      // [403]
    this.b = driver; this.s = song; this.write = write; this.v = [];
    write(1, 0x20); write(4, 0xE0); for (let i = 0x64; i >= 0; i--) write(this.b[0xD6 + i], 0); for (let i = 0x11; i >= 0; i--) write(this.b[0x13B + i], 0x3F);        // [929]
    for (let i = 0; i < 9; i++) this.v.push({ part: song[0x22 + i], on: false, note: 0, age: 0, shift: 0, drum: this.b[0x380 + i], pitch: this.b[0x389 + i], level: 0, lo: 0, hi: 0 });
    this.v.forEach((v, i) => { if (v.part === 9) this.patch(i, this.b[0x392 + i]); });
    this.start = this.at = song[0] | song[1] << 8; this.wait = 0; this.playing = true; this.status = this.part = this.two = this.skip = 0; this.mute = false;
  }
  patch(i, n) {                                                           // [7FB]
    const { b, write } = this, o = 0x167 + 2 * b[0x14F + n], p = b[o] | b[o + 1] << 8, m = b[0x34A + i], c = b[0x353 + i], v = this.v[i];
    [0x20, 0x40, 0x60, 0x80].forEach((r, k) => write(r + m, b[p + k])); [0x20, 0x40, 0x60, 0x80].forEach((r, k) => write(r + c, b[p + 4 + k]));
    v.level = b[p + 5]; write(0xC0 + i, b[p + 8]); v.shift = b[p + 9]; write(0xE0 + m, b[p + 10]); write(0xE0 + c, b[p + 11]);
  }
  pitch(i, note, on, vel) {                                               // [73F]
    const { b, write } = this, v = this.v[i], o = 0x14 + 2 * (note & 127), w = b[o] | b[o + 1] << 8;
    if (on) write(0x40 + b[0x353 + i], v.level - (vel >> 2) & 255);
    write(0xA0 + i, v.lo = w & 255); write(0xB0 + i, v.hi = w >> 8 | (on ? 0x20 : 0));
  }
  noteOn(i, note, vel) { const v = this.v[i]; v.on = true; v.note = note; this.pitch(i, note + v.shift & 255, true, vel); }
  bend(i, amount) {                                                       // [7A3]
    const v = this.v[i], w = Math.floor((v.hi & 3) << 8 | v.lo) * amount >>> 13 & 0xFFFF; this.write(0xA0 + i, w & 255); this.write(0xB0 + i, w >> 8 | v.hi & 0xFC);
  }
  tick() {                                                                // [4A9]
    const { s, v } = this; if (!this.playing) return;
    for (const x of v) if (x.on) x.age = x.age + 1 & 0xFFFF;
    if (this.wait) { this.wait--; return; }
    for (;;) {
      const c = s[this.at++]; let cmd = this.status, run = false;
      if (c < 0x80) { this.at--; if (this.skip) { this.at += this.two ? 2 : 1; run = true; } }
      else if (c === 0xFC) { if (s[this.at++] !== 0x80) { this.playing = false; return; } this.at = this.start; continue; }
      else { this.part = c & 15; cmd = this.status = c & 0xF0; }
      if (!run) this.event(cmd);
      const w = s[this.at++]; if (w) { this.wait = w - 1; return; }
      if (w === undefined) { this.playing = false; return; }
    }
  }
  event(cmd) {
    const { s, v, part } = this, mine = v.map((_, i) => i).filter(i => v[i].part === part);
    if (cmd === 0xE0) { this.two = 1; const lo = s[this.at++], hi = s[this.at++], n = hi >> 1 << 8 | lo | (hi & 1 ? 0x80 : 0); for (const i of mine) if (v[i].on) this.bend(i, n); return; }
    this.skip = 0; this.two = 1;
    if (cmd === 0xC0) { this.two = 0; const n = s[this.at++]; if (part !== 9) for (const i of mine) this.patch(i, n); return; }
    if (cmd !== 0x90 && cmd !== 0x80) { this.at += 2; this.skip = 1; return; }
    const note = s[this.at++], vel = s[this.at++];
    if (cmd === 0x80 || !vel) {                                           // [6AB]
      const i = mine.find(i => v[i].note === note); if (i === undefined) return;
      const x = v[i], was = part === 9 ? x.pitch : x.note; x.on = false; x.note = 0; x.age = 0; this.pitch(i, was + x.shift & 255, false); return;
    }
    if (part === 9) {                                                     // [708]
      const i = mine.find(i => v[i].drum === note); if (i !== undefined) { v[i].on = true; v[i].note = note; this.pitch(i, v[i].pitch, true, vel); } return;
    }
    const free = mine.find(i => !v[i].on); if (free !== undefined) return this.noteOn(free, note, vel);
    let old = -1, age = 0; for (const i of mine) if (v[i].age > age) { age = v[i].age; old = i; }        // steal the oldest
    if (old >= 0) { this.write(0xA0 + old, v[old].lo = 0); this.write(0xB0 + old, v[old].hi = 0); v[old].age = 0; this.noteOn(old, note, vel); }
  }
};

/* ---- the jukebox: song numbers index the table at DS:3EF0 ---- */
const ARC = { 0: 'MRACE', 2: 'BATL', 3: 'CENT', 5: 'MMAP', 6: 'MGLAD', 7: 'MNEGO', 8: 'MNAVAL' };
C.Sound = class {
  constructor(data) {
    this.d = data; this.on = true; this.song = -1; this.ctx = null;
    const wake = () => { if (!this.ctx) this.open(); else if (this.ctx.state === 'suspended') this.ctx.resume(); };
    for (const e of ['pointerdown', 'keydown']) root.addEventListener(e, wake, true);
  }
  open() {
    const A = root.AudioContext || root.webkitAudioContext; if (!A) return;
    this.ctx = new A(); this.gain = this.ctx.createGain(); this.gain.gain.value = 0.7; this.gain.connect(this.ctx.destination);
    const n = this.song; this.song = -1; if (n >= 0) this.play(n);
    setInterval(() => this.fill(), 40);
  }
  tune(n) { const o = 0x3EF0 + 4 * n, a = this.d.arc[ARC[this.d.u16(o + 2)]]; return a.read(this.d.strp(o).toUpperCase() + '.LZW'); }
  play(n) {                                                               // 5D29: the same tune just carries on
    if (n === this.song) return; this.quiet(); this.song = n; if (!this.ctx || !this.on) return;
    this.driver = this.driver || this.d.arc.CENT.read('ADLIB.LZW'); this.opl = new C.OPL2(); this.player = new C.Player(this.driver, this.tune(n), (r, v) => this.opl.write(r, v));
    this.left = 0; this.when = this.ctx.currentTime + 0.03; this.bus = this.ctx.createGain(); this.bus.connect(this.gain); this.fill();
  }
  fill() {
    const { ctx } = this; if (!this.player || ctx.state !== 'running') return; if (this.when < ctx.currentTime) this.when = ctx.currentTime + 0.03;
    while (this.when < ctx.currentTime + 0.25) {
      const n = 4096, buf = ctx.createBuffer(1, n, RATE), out = buf.getChannelData(0);
      for (let i = 0; i < n; i++) { if (this.left <= 0) { this.player.tick(); this.left += RATE / C.TICK_HZ; } this.left--; out[i] = Math.max(-1, Math.min(1, this.opl.sample() / 8192)); }
      const q = ctx.createBufferSource(); q.buffer = buf; q.connect(this.bus); q.start(this.when); this.when += n / RATE;
    }
  }
  quiet() { if (this.bus) { const g = this.bus, t = this.ctx.currentTime; g.gain.setTargetAtTime(0, t, 0.01); setTimeout(() => g.disconnect(), 200); } this.bus = this.player = null; }
  stop() { this.quiet(); this.song = -1; }
  toggle() { this.on = !this.on; const n = this.song; if (this.on) { this.song = -1; if (n >= 0) this.play(n); } else this.quiet(); }                              // Ctrl+S
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

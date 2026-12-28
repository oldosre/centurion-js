/* File formats of Centurion: Defender of Rome (DOS, 1990).
 * Works as a classic <script> (global Centurion) and as a CommonJS module. */
(function (root) {
'use strict';
const C = root.Centurion = root.Centurion || {};

/* LZSS, 4K window pre-filled with spaces, write position starts at 0xFEE. [CENTURIO.EXE 01D8] */
C.unlz = function (src, pos, end, size) {
  const out = new Uint8Array(size), win = new Uint8Array(4096).fill(0x20);
  let r = 0xFEE, flags = 0, o = 0;
  while (o < size) {
    flags >>= 1;
    if (!(flags & 0x100)) { if (pos >= end) break; flags = src[pos++] | 0xFF00; }
    if (flags & 1) {
      if (pos >= end) break;
      win[r] = out[o++] = src[pos++]; r = (r + 1) & 4095;
    } else {
      if (pos + 1 >= end) break;
      const lo = src[pos++], hi = src[pos++];
      const from = lo | (hi & 0xF0) << 4, n = (hi & 15) + 3;
      for (let i = 0; i < n && o < size; i++) {
        win[r] = out[o++] = win[(from + i) & 4095]; r = (r + 1) & 4095;
      }
    }
  }
  if (o !== size) throw new Error('LZ data ended early: ' + o + '/' + size);
  return out;
};

const u16 = (b, p) => b[p] | b[p + 1] << 8;
const u32 = (b, p) => (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0;
C.u16 = u16; C.u32 = u32;

/* .DIR = 20-byte records {u32 offset, u16 size, char name[13], u8 flags}.
 * flags: 0x80 = LZ-compressed, 0x40 = single image with its own header. */
C.Archive = class {
  constructor(name, dir, dat) {
    this.name = name; this.dat = dat; this.entries = new Map();
    if (u32(dat, 0) !== 0xD0D0CACA) throw new Error(name + '.DAT: bad signature');
    for (let p = 0; p + 20 <= dir.length; p += 20) {
      let n = ''; for (let i = 6; i < 19 && dir[p + i]; i++) n += String.fromCharCode(dir[p + i]);
      this.entries.set(n.toUpperCase(), { name: n, offset: u32(dir, p), size: u16(dir, p + 4), flags: dir[p + 19] });
    }
  }
  has(n) { return this.entries.has(n.toUpperCase()); }
  entry(n) {
    const e = this.entries.get(n.toUpperCase());
    if (!e) throw new Error(this.name + ': ' + n + ' not found');
    return e;
  }
  /* Raw file contents (decompressed). */
  read(n) {
    const e = this.entry(n), end = e.offset + e.size;
    if (!(e.flags & 0x80)) return this.dat.slice(e.offset, end);
    if (e.flags & 0x40) throw new Error(n + ' is an image, use image()');
    return C.unlz(this.dat, e.offset + 4, end, u32(this.dat, e.offset));
  }
  /* A .CBM entry: 10-byte header, then (compressed) 4bpp pixels. */
  image(n) {
    const e = this.entry(n), d = this.dat, end = e.offset + e.size, p = e.offset;
    const h = C.header(d, p);
    h.name = n;
    h.packed = e.flags & 0x80 ? C.unlz(d, p + 14, end, u32(d, p + 10)) : d.slice(p + 10, end);
    h.offset = 0;
    return h;
  }
  /* A sprite sheet: <n>HDR.LZW (14-byte headers) + <n>DAT.LZW (pixels). */
  sheet(n) {
    const hdr = this.read(n + 'HDR.LZW'), dat = this.read(n + 'DAT.LZW'), list = [];
    for (let p = 0; p + 14 <= hdr.length; p += 14) {
      const h = C.header(hdr, p);
      h.name = n + '#' + list.length; h.offset = u16(hdr, p + 10) - 2; h.packed = dat;   // pixels are loaded at seg:0002
      list.push(h);
    }
    return list;
  }
};

/* {u16 width, i16 xoff, i16 yoff, u8 bytesPerRow, u8 height, u8 transparent, u8 palette, u16 off, u16 seg} */
C.header = (b, p) => ({
  w: u16(b, p), xo: (u16(b, p + 2) << 16) >> 16, yo: (b[p + 4] | b[p + 5] << 8) << 16 >> 16,
  stride: b[p + 6], h: b[p + 7], key: b[p + 8], pal: b[p + 9]
});

/* The original's data segment sits uncompressed at 0xB400 of OVL0.OVL. */
C.DS_OFFSET = 0xB400;
C.CMAP_TABLE = 0x60C0;   // 16-byte nibble -> VGA colour tables

C.Data = class {
  /* files: Map/obj of UPPERCASE name -> Uint8Array */
  constructor(files) {
    const need = n => { if (!files[n]) throw new Error('Missing game file ' + n); return files[n]; };
    const ovl = need('OVL0.OVL');
    if (ovl.length !== 96272) throw new Error('OVL0.OVL is not version 1.00A (expected 96272 bytes)');
    this.ds = ovl.slice(C.DS_OFFSET);
    this.arc = {};
    for (const n of ['CENT', 'BATL', 'NAVL', 'MGLAD', 'MINIT', 'MMAP', 'MNAVAL', 'MNEGO', 'MRACE'])
      this.arc[n] = new C.Archive(n, need(n + '.DIR'), need(n + '.DAT'));
  }
  u8(o) { return this.ds[o]; }
  u16(o) { return u16(this.ds, o); }
  i16(o) { return u16(this.ds, o) << 16 >> 16; }
  str(o) { let s = ''; while (this.ds[o]) s += String.fromCharCode(this.ds[o++]); return s; }
  strp(o) { return this.str(this.u16(o)); }
  strs(o, n) { return Array.from({ length: n }, (_, i) => this.strp(o + i * 2)); }
  /* Expand to one byte per pixel of VGA colour index; returns {w,h,px,mask}. pal overrides the header's. */
  expand(img, pal, swap) {   // swap: optional 16-entry nibble substitution
    const w = img.stride * 2, n = w * img.h, px = new Uint8Array(n), mask = new Uint8Array(n);
    const t = C.CMAP_TABLE + 16 * (pal === undefined ? img.pal : pal), s = img.packed, key = img.key;
    for (let i = 0; i < n; i++) {
      const b = s[img.offset + (i >> 1)], v = i & 1 ? b & 15 : b >> 4;
      px[i] = this.ds[t + (swap ? swap[v] : v)]; mask[i] = v === key ? 0 : 1;
    }
    return { w, h: img.h, px, mask, xo: img.xo, yo: img.yo };
  }
};
if (typeof module !== 'undefined') module.exports = C;
})(typeof globalThis !== 'undefined' ? globalThis : this);

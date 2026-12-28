/* 320x200 indexed screen with the original's drawing primitives.
 * Hex tags are routine addresses in the unpacked CENTURIO.EXE. */
(function (root) {
'use strict';
const C = root.Centurion;
const W = 320, H = 200;

C.Screen = class {
  constructor(data) {
    this.d = data; this.ds = data.ds;
    this.px = new Uint8Array(W * H);
    this.pal = new Uint8Array(768);
    // CMAP.BIN holds only 250 of the 256 colours the game loads; the rest are never used by art.
    this.pal.set(data.arc.CENT.read('CMAP.BIN'));
    this.font(0xA05C);
    this.clip = null;                                                // [C0DA] limits for blit, or the whole screen
    this.color = 0;                                                  // [9B69] text colour
  }
  /* Font descriptor: widths*, vertical offsets*, bitmaps*, u8 height, leading, spacing. A05C normal, A3A4 and A3B4 small. */
  font(o) {
    const d = this.d; this.fw = d.u16(o); this.fy = d.u16(o + 2); this.fg = d.u16(o + 4);
    this.fh = d.u8(o + 6); this.lead = d.u8(o + 7); this.sp = d.u8(o + 8); this.lh = this.fh + this.lead;
  }
  get(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? -1 : this.px[y * W + x]; }     // 83BD
  put(x, y, c) { if (x >= 0 && y >= 0 && x < W && y < H) this.px[y * W + x] = c; }        // 82DE
  fill(x0, y0, x1, y1, c) {                                                              // 7E74
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, W - 1); y1 = Math.min(y1, H - 1);
    for (let y = y0; y <= y1; y++) this.px.fill(c, y * W + x0, y * W + x1 + 1);
  }
  save() { return this.px.slice(); }
  restore(b) { this.px.set(b); }
  copy(x0, y0, x1, y1, dx, dy) {                                                         // 950E
    const w = x1 - x0 + 1, rows = [];
    for (let y = y0; y <= y1; y++) rows.push(this.px.slice(y * W + x0, y * W + x0 + w));
    rows.forEach((r, i) => this.px.set(r, (dy + i) * W + dx));
  }
  /* Transparent blit, anchored at the image's hotspot. */
  blit(img, x, y) {                                                                      // 8E62
    const w = Math.min(img.w, img.src.w), src = img.src, [x0, y0, x1, y1] = this.clip || [0, 0, W - 1, H - 1]; x -= img.xo; y -= img.yo;
    for (let j = 0; j < src.h; j++) {
      const Y = y + j; if (Y < y0 || Y > y1) continue;
      for (let i = 0; i < w; i++) {
        const X = x + i, p = j * src.w + i;
        if (X >= x0 && X <= x1 && src.mask[p]) this.px[Y * W + X] = src.px[p];
      }
    }
  }
  width(s) {                                                                             // 8C58
    let n = 0;
    for (const ch of s) { const c = ch.charCodeAt(0); if (c === 10) break; if (c >= 32) n += this.ds[this.fw + c - 32] + this.sp; }
    return n;
  }
  /* Text colour: low nibble goes through remap table (colour >> 8). */
  text(s, x, y) {                                                                        // 899C
    const c = this.ds[C.CMAP_TABLE + (this.color >> 8 & 63) * 16 + (this.color & 15)];
    let cx = x;
    for (const ch of s) {
      const k = ch.charCodeAt(0);
      if (k === 10) { cx = x; y += this.lh; continue; }
      if (k < 32) continue;
      const g = k - 32, w = this.ds[this.fw + g], top = y + this.ds[this.fy + g];
      for (let j = 0; j < this.fh; j++) {
        const bits = this.ds[this.fg + g * this.fh + j];
        for (let i = 0; i < w; i++) if (bits & 0x80 >> i) this.put(cx + i, top + j, c);
      }
      cx += w + this.sp;
    }
  }
  center(s, x, y) {                                                                      // 8BE4
    for (const l of s.split('\n')) { this.text(l, x - (this.width(l) >> 1), y); y += this.lh; }
  }
  right(s, x, y) { this.text(String(s), x - this.width(String(s)), y); }                 // 8C3A
  /* Rectangle needed for a multi-line string, centred on cx,cy. */
  measure(s, minw, extra, cx, cy) {                                                      // 8C9F
    let w = minw, n = extra;
    if (s) for (const l of s.split('\n')) { w = Math.max(w, this.width(l)); n++; }
    w >>= 1; const h = n * this.lh >> 1;
    return [cx - w, cy - h, cx + w, cy + h];
  }
  /* Bevelled box. */
  box(x0, y0, x1, y1, c) {                                                               // 3134
    if (c >= 0) this.fill(x0, y0, x1, y1, c);
    const v = (x, a, b, k) => this.fill(x, a, x, b, k), h = (a, y, b, k) => this.fill(a, y, b, y, k);
    v(x0, y0, y1, 8); v(x0 + 1, y0 + 1, y1 - 1, 8);
    v(x1, y0, y1, 8); v(x1 - 1, y0 + 1, y1 - 1, 8);
    v(x0 + 3, y0 + 3, y1 - 3, 8); h(x0 + 3, y1 - 3, x1 - 3, 8);
    v(x1 - 3, y0 + 3, y1 - 3, 8); h(x0 + 3, y0 + 3, x1 - 3, 8);
    h(x0, y1, x1, 0); h(x0 + 1, y1 - 1, x1 - 1, 0);
    h(x0, y0, x1, 15); h(x0 + 1, y0 + 1, x1 - 1, 15);
  }
};
})(typeof globalThis !== 'undefined' ? globalThis : this);

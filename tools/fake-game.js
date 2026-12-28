/* A stand-in for the game's files, for tests: right formats and names, but every byte is made up here. It has a title, a map
 * with one Roman province, working menus and a two-note tune, and no readable text. node tools/fake-game.js <folder> writes it out. */
'use strict';
const u16 = (b, o, ...v) => v.forEach((x, i) => { b[o + 2 * i] = x; b[o + 2 * i + 1] = x >> 8; });
function archive(entries) {
  const dir = [], dat = [0xCA, 0xCA, 0xD0, 0xD0];
  for (const [name, body, flags = 0] of entries) {
    const r = new Uint8Array(20), at = dat.length; u16(r, 0, at & 65535, at >> 16, body.length); [...name].forEach((c, i) => { r[6 + i] = c.charCodeAt(0); });
    r[19] = flags; dir.push(...r); for (const x of body) dat.push(x);
  }
  return [Uint8Array.from(dir), Uint8Array.from(dat)];
}
const head = (w, h, key) => { const b = new Uint8Array(10); u16(b, 0, w); b[6] = w / 2; b[7] = h; b[8] = key; return b; };
const image = (w, h, f) => { const b = new Uint8Array(10 + w * h / 2); b.set(head(w, h, 255)); for (let i = 0; i < w * h; i += 2) b[10 + i / 2] = f(i % w, i / w | 0) << 4 | f(i % w + 1, i / w | 0); return b; };
function sprites(n, count, w, h, v) {
  const hdr = new Uint8Array(14 * count), dat = new Uint8Array(w * h / 2).fill(v * 17);
  for (let i = 0; i < count; i++) { hdr.set(head(w, h, 0), 14 * i); u16(hdr, 14 * i + 10, 2); }
  return [[n + 'HDR.LZW', hdr], [n + 'DAT.LZW', dat]];
}

module.exports = function fakeGame() {
  const ovl = new Uint8Array(96272), ds = ovl.subarray(0xB400), pal = new Uint8Array(750); let free = 0x2800;
  for (let i = 0; i < 250; i++) pal.set([i * 7 & 63, i * 13 & 63, i * 29 & 63], 3 * i);
  for (let i = 0; i < 1024; i++) ds[0x60C0 + i] = i & 15;                               // colour tables: as they come
  const menu = (o, box, keys) => {                                                     // see C.UI.menu
    u16(ds, o, ...box, 0, free); ds[o + 14] = keys.length;
    [...keys].forEach((k, i) => { ds[free + 2] = k.charCodeAt(0); u16(ds, free + 4, 2, 10 + 10 * i, 100, 19 + 10 * i); free += 12; });
  };
  menu(0x3E5A, [0, 0, 0, 0], 'YN'); menu(0x5BCC, [50, 40, 230, 160], '012345678'); menu(0x5A6, [50, 40, 200, 140], 'SLRADQ');
  u16(ds, 0x3C42, 200, 180, 300, 195, 10, 180, 60, 195);                                // the map's two buttons
  ds[0x526C + 0x19] = 1; u16(ds, 0x5BDE, 0xA8EC, 100);                                  // province 0 is Roman; a save is 100 bytes and has the name at +4
  for (let i = 0; i < 200; i++) u16(ds, 0x3A96 + 2 * i, free); ds[free] = 255; ds[free + 1] = 255; ds[free + 2] = 255; ds[free + 3] = 255; free += 4;
  [...'TUNE'].forEach((c, i) => { ds[free + i] = c.charCodeAt(0); }); for (let i = 0; i < 9; i++) u16(ds, 0x3EF0 + 4 * i, free, 3);

  const drv = new Uint8Array(0x400), song = new Uint8Array(0x40);                       // offsets: see C.Player
  for (let i = 0; i < 128; i++) u16(drv, 0x14 + 2 * i, (i / 12 | 0) << 10 | Math.round(345 * 2 ** (i % 12 / 12)));
  [0, 1, 2, 8, 9, 10, 16, 17, 18].forEach((o, i) => { drv[0x34A + i] = o; drv[0x353 + i] = o + 3; });
  u16(drv, 0x167, 0x3C0); drv.set([0x21, 0x3F, 0xF0, 0x0F, 0x21, 0x1F, 0xF0, 0x0F], 0x3C0);
  u16(song, 0, 0x2B); song.set([0xC0, 0, 1, 0x90, 52, 127, 40, 0x90, 52, 0, 1, 0x90, 57, 127, 40, 0x90, 57, 0, 1, 0xFC, 0x80], 0x2B);

  const newgame = new Uint8Array(100), files = { 'OVL0.OVL': ovl };
  const arcs = {
    CENT: [['CMAP.BIN', pal], ['NEWGAME.LZW', newgame], ['ADLIB.LZW', drv], ['TUNE.LZW', song], ['MMENUHDR.LZW', []], ['MMENUDAT.LZW', []]],
    MINIT: [['WORLD.LZW', Uint8Array.from({ length: 64000 }, (_, i) => i % 320 >> 4)], ['ROMULUS.CBM', image(320, 200, (x, y) => x >> 4 & 7 | y >> 2 & 8), 0x40], ['TITLE.CBM', image(320, 40, () => 14), 0x40],
      ...sprites('INIT', 9, 16, 16, 15), ...sprites('INIT2', 1, 16, 16, 3)],
    MMAP: [['MAP.CBM', image(320, 200, (x, y) => x < 160 ? y < 100 ? 1 : 2 : y < 100 ? 3 : 4), 0x40]]
  };
  for (const n of ['CENT', 'BATL', 'NAVL', 'MGLAD', 'MINIT', 'MMAP', 'MNAVAL', 'MNEGO', 'MRACE']) [files[n + '.DIR'], files[n + '.DAT']] = archive(arcs[n] || []);
  return files;
};
if (require.main === module) {
  const fs = require('fs'), path = require('path'), out = process.argv[2]; if (!out) { console.error('node tools/fake-game.js <folder>'); process.exit(1); }
  fs.mkdirSync(out, { recursive: true }); for (const [n, b] of Object.entries(module.exports())) fs.writeFileSync(path.join(out, n), b);
}

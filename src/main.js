/* Finds the player's own copy of the game, then runs it. No game data ships with this project. */
(function (root) {
'use strict';
const C = root.Centurion, $ = id => document.getElementById(id);
const NAMES = ['OVL0.OVL'].concat(...['CENT', 'BATL', 'NAVL', 'MGLAD', 'MINIT', 'MMAP', 'MNAVAL', 'MNEGO', 'MRACE'].map(n => [n + '.DIR', n + '.DAT']));

async function unzip(buf) {
  const b = new Uint8Array(buf), v = new DataView(buf), out = {};
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054B50) e--;
  if (e < 0) throw new Error('Not a zip file');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n--;) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)).split('/').pop().toUpperCase(), h = v.getUint32(p + 42, true);
    if (NAMES.includes(name)) {
      const s = h + 30 + v.getUint16(h + 26, true) + v.getUint16(h + 28, true), raw = b.slice(s, s + size);
      out[name] = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
C.fromFiles = async function (list) {
  const out = {};
  for (const f of list) {
    const n = f.name.toUpperCase();
    if (n.endsWith('.ZIP')) Object.assign(out, await unzip(await f.arrayBuffer()));
    else if (NAMES.includes(n)) out[n] = new Uint8Array(await f.arrayBuffer());
  }
  return out;
};
/* server.js serves gamedata/ */
C.fromServer = async function () {
  if (!location.protocol.startsWith('http')) return null;
  const out = {};
  const ok = await Promise.all(NAMES.map(async n => { const r = await fetch('gamedata/' + n); if (r.ok) out[n] = new Uint8Array(await r.arrayBuffer()); return r.ok; }));
  return ok.every(Boolean) ? out : null;
};
C.acquire = async function () {
  const got = await C.fromServer().catch(() => null); if (got) return new C.Data(got);
  $('pick').hidden = false;
  return new Promise(res => {
    const take = async list => { try { const d = new C.Data(await C.fromFiles(list)); $('pick').hidden = true; res(d); } catch (e) { $('err').textContent = e.message; } };
    $('file').onchange = e => take(e.target.files);
    root.addEventListener('dragover', e => e.preventDefault());
    root.addEventListener('drop', e => { e.preventDefault(); take(e.dataTransfer.files); });
  });
};
C.start = async function () {
  const data = await C.acquire(), host = C.host = new C.Host($('screen'), data), sound = host.sound = new C.Sound(data), ui = new C.UI(host), q = new URLSearchParams(location.search);
  $('screen').hidden = false;
  for (;;) {
    const game = C.game = new C.Game(host, ui); game.newGame();
    if (!q.has('map')) await C.intro(host, ui);
    try { await game.run(); } catch (e) { if (!(e instanceof C.Quit)) throw e; }
  }
};
})(globalThis);

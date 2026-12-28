/* Native shell: the same game in a real window with real sound, without a browser or server. Adapted from Jill-JS's src/sdl.js.
 *
 *   node src/sdl.js [game folder or zip] [--fullscreen] [--map]
 *
 * The engine is not changed for this. It asks very little of a browser (a canvas, a few window events, requestAnimationFrame,
 * localStorage, sound), so this file provides just those on top of SDL. Saved games are written to ~/.centurionjs. */
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const sdl = require('@kmamal/sdl');
require('./formats.js'); require('./screen.js'); require('./ui.js'); require('./sound.js'); require('./intro.js'); require('./game.js'); require('./orders.js');       // in index.html's order
require('./diplomacy.js'); require('./battle.js'); require('./naval.js'); require('./gladiators.js'); require('./races.js'); require('./main.js');
const C = globalThis.Centurion, STORE = path.join(os.homedir(), '.centurionjs'), TITLE = 'Centurion: Defender of Rome';

/* ---- window events: the engine listens on the global object, as it would on a browser's window ---- */
const listeners = new Map();
globalThis.addEventListener = (type, f) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(f); };
globalThis.removeEventListener = (type, f) => { listeners.get(type)?.delete(f); };
function fire(type, props) { for (const f of [...listeners.get(type) || []]) f({ type, preventDefault() { }, ...props }); }

/* ---- saved games: the engine stores 'centurion.N.csv' as base64; on disk it is the plain N.CSV ---- */
const slotFile = key => { const m = /^centurion\.(\d)\.csv$/.exec(key); if (!m) throw new Error('unexpected storage key ' + key); return path.join(STORE, m[1] + '.CSV'); };
const storage = {
  getItem(key) { const f = slotFile(key); return fs.existsSync(f) ? fs.readFileSync(f).toString('base64') : null; },
  setItem(key, v) {                                      // by way of a second file, so that a failed write cannot spoil an old save
    const f = slotFile(key); fs.mkdirSync(STORE, { recursive: true }); fs.writeFileSync(f + '.tmp', Buffer.from(v, 'base64')); fs.renameSync(f + '.tmp', f);
  }
};
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });       // newer Nodes have one of their own

/* ---- keyboard. Named keys come from SDL's scancodes. Characters come from textInput, which knows the keyboard layout and Shift ---- */
const SC = sdl.keyboard.SCANCODE, SC_NAME = []; for (const [n, v] of Object.entries(SC)) SC_NAME[v] = n;
const KEYS = { UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight', HOME: 'Home', END: 'End', PAGEUP: 'PageUp', PAGEDOWN: 'PageDown',
  RETURN: 'Enter', KP_ENTER: 'Enter', ESCAPE: 'Escape', BACKSPACE: 'Backspace' };
let plain = true;                                        // false while Ctrl or Alt make the next text a shortcut
function onKey(e, isDown) {
  const n = SC_NAME[e.scancode]; if (!n) return;
  const pad = /^KP_(\d)$/.exec(n), key = KEYS[n], label = e.key && e.key.length === 1 ? e.key : n;
  plain = e.altgr || !!e.ctrl === !!e.alt;               // Windows reports AltGr as Ctrl + Alt
  if (isDown && !e.repeat && (n === 'F11' || n === 'RETURN' && e.alt)) return toggleFullscreen();
  fire(isDown ? 'keydown' : 'keyup', { key: key || (e.ctrl ? label : 'Unidentified'), code: pad ? 'Numpad' + pad[1] : key || n, repeat: !!e.repeat, ctrlKey: !!e.ctrl, altKey: !!e.alt, metaKey: !!e.super });
}
function onText(e) {
  if (plain) for (const key of e.text) for (const type of ['keydown', 'keyup']) fire(type, { key, code: '', repeat: false, ctrlKey: false, altKey: false, metaKey: false });
}

/* ---- mouse ---- */
let buttons = 0;
const BUTTON = { 1: [0, 1], 2: [1, 4], 3: [2, 2] };      // SDL's number -> the browser's button and its bit in buttons
function onMouse(type, e) {
  const b = BUTTON[e.button]; if (type !== 'pointermove' && !b) return;
  if (type === 'pointerdown') buttons |= b[1]; else if (type === 'pointerup') buttons &= ~b[1];
  const k = win.pixelWidth / win.width || 1;             // the mouse is in window units, the picture in pixels
  fire(type, { clientX: e.x * k, clientY: e.y * k, button: b ? b[0] : -1, buttons });
}
function onBlur() { fire('blur', {}); if (buttons) { buttons = 0; fire('pointerup', { button: 0, buttons }); } }

/* ---- window: 320x200 stretched to 4:3 (pixels 5 wide by 6 tall), nearest neighbour ---- */
let win = null, rect = null, dropped = null;
function fit() {
  const W = win.pixelWidth || win.width, H = win.pixelHeight || win.height;
  let w = W, h = Math.floor(W * 3 / 4); if (h > H) { h = H; w = Math.floor(H * 4 / 3); }
  rect = { x: W - w >> 1, y: H - h >> 1, width: Math.max(1, w), height: Math.max(1, h) };
}
function openWindow(opts = {}) {
  win = sdl.video.createWindow({ title: TITLE, width: 1280, height: 960, resizable: true, accelerated: true, vsync: true, ...opts });
  win.on('resize', fit); win.on('close', () => process.exit(0));
  win.on('keyDown', e => onKey(e, true)); win.on('keyUp', e => onKey(e, false)); win.on('textInput', onText); win.on('blur', onBlur);
  win.on('mouseMove', e => onMouse('pointermove', e)); win.on('mouseButtonDown', e => onMouse('pointerdown', e)); win.on('mouseButtonUp', e => onMouse('pointerup', e));
  win.on('dropFile', e => { if (dropped) dropped(e.file); });
  fit(); return win;
}
function toggleFullscreen() { try { win.setFullscreen(!win.fullscreen); } catch { /* some platforms refuse */ } fit(); }
const canvas = {
  getContext: () => ({
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(img) {                                  // 'abgr8888' is R,G,B,A in memory
      if (!win.destroyed) win.render(320, 200, 320 * 4, 'abgr8888', Buffer.from(img.data.buffer), { scaling: 'nearest', dstRect: rect });
    }
  }),
  getBoundingClientRect: () => ({ left: rect.x, top: rect.y, width: rect.width, height: rect.height }),
  addEventListener: globalThis.addEventListener
};

/* ---- frame pacing: 60 a second. With vsync, render() has already waited, and then this must not wait again. But it must always
 * go through the event loop, or the sound feeder and SDL's own event polling would never run ---- */
const FRAME = 1000 / 60; let due = 0, began = 0;
globalThis.requestAnimationFrame = f => {
  due = Math.max(due + FRAME, began); const wait = due - performance.now(), go = () => { began = performance.now(); f(began); };
  if (wait > 1) setTimeout(go, wait - 1); else setImmediate(go);
};

/* ---- sound: the engine's own OPL2 and driver, resampled into an SDL queue that is kept a little ahead of the speaker ---- */
const OPL_RATE = 49716, AHEAD = 0.15, CHUNK = 1024, FADE = 0.04;
class SdlSound extends C.Sound {
  constructor(data) {
    super(data); this.ctx = { state: 'running' };        // nothing to unlock here, unlike in a browser
    this.old = null; this.at = 1; this.a = this.b = 0; this.dev = null;
    try {
      const d = sdl.audio.devices.find(d => d.type === 'playback'); if (!d) throw new Error('no playback device');
      this.dev = sdl.audio.openDevice(d, { channels: 2, frequency: 44100, format: 'f32lsb', buffered: 1024 }); this.dev.play();
      setInterval(() => this.fill(), 25);
    } catch (e) { this.dev = null; console.error('No sound (' + e.message + '); carrying on without.'); }
  }
  play(n) {
    if (n === this.song) return; this.quiet(); this.song = n; if (!this.on || !this.dev) return;
    this.driver = this.driver || this.d.arc.CENT.read('ADLIB.LZW'); this.opl = new C.OPL2(); this.player = new C.Player(this.driver, this.tune(n), (r, v) => this.opl.write(r, v)); this.left = 0;
  }
  quiet() { if (this.player) this.old = { opl: this.opl, gain: 1 }; this.player = null; }       // the last notes fade, to avoid a click
  sample() {                                             // one at the chip's own rate
    let v = 0;
    if (this.player) { if (this.left <= 0) { this.player.tick(); this.left += OPL_RATE / C.TICK_HZ; } this.left--; v = this.opl.sample(); }
    if (this.old) { v += this.old.opl.sample() * this.old.gain; this.old.gain -= 1 / (FADE * OPL_RATE); if (this.old.gain <= 0) this.old = null; }
    return Math.max(-1, Math.min(1, v / 8192)) * 0.7;
  }
  fill() {
    const { dev } = this, step = OPL_RATE / dev.frequency;
    while (dev.queued < dev.frequency * AHEAD * 8) {
      const out = Buffer.allocUnsafe(CHUNK * 8);
      for (let i = 0; i < CHUNK; i++) {
        while (this.at >= 1) { this.a = this.b; this.b = this.sample(); this.at--; }
        const v = this.a + (this.b - this.a) * this.at; this.at += step; out.writeFloatLE(v, i * 8); out.writeFloatLE(v, i * 8 + 4);
      }
      dev.enqueue(out);
    }
  }
}

/* ---- the player's own copy of the game: a folder, a zip, or a folder with the zip in it. Only the game's files are read ---- */
const entry = f => ({ name: path.basename(f), arrayBuffer: async () => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
async function gather(place) {
  if (!fs.statSync(place).isDirectory()) return C.fromFiles([entry(place)]);
  const all = fs.readdirSync(place, { withFileTypes: true }).filter(e => !e.isDirectory()).map(e => entry(path.join(place, e.name))), zip = e => /\.zip$/i.test(e.name);
  const out = await C.fromFiles(all.filter(e => !zip(e))); if (Object.keys(out).length) return out;
  for (const z of all.filter(zip)) { try { const got = await C.fromFiles([z]); if (Object.keys(got).length) return got; } catch { /* some other zip */ } }
  return out;
}
async function find(places) {
  let why = 'No game files found in ' + places.join(' or ') + '.';
  for (const p of places) {
    if (!fs.existsSync(p)) continue;
    let got; try { got = await gather(p); if (!Object.keys(got).length) continue; return { data: new C.Data(got), from: p }; } catch (e) { why = p + ': ' + e.message; }
  }
  return { why };
}
/* Nothing found: let the player drop the game on the window, several files at a time if need be. */
async function ask(why) {
  console.error(why + '\nDrop your own copy of the DOS game (version 1.00A), a zip or its folder, onto the window.');
  win.setTitle(TITLE + ': drop your game zip or folder here');
  const files = {}, queue = []; let wake = () => { }; dropped = f => { queue.push(f); wake(); };
  for (;;) {
    if (!queue.length) { await new Promise(r => { wake = r; }); continue; }
    const f = queue.shift();
    try { Object.assign(files, await gather(f)); const data = new C.Data(files); dropped = null; win.setTitle(TITLE); return data; }
    catch (e) { if (!queue.length) { console.error(path.basename(f) + ': ' + e.message); win.setTitle(TITLE + ': ' + e.message); } }
  }
}

/* opts.places: where to look when the command line names nothing (the executable passes its own folder). opts.fatal: how to report the end. */
async function main(opts = {}) {
  const fatal = opts.fatal || (m => { console.error(m); process.exit(1); }), args = process.argv.slice(2), flags = args.filter(a => a.startsWith('--')), named = args.filter(a => !a.startsWith('--'));
  const bad = flags.find(f => !['--fullscreen', '--map'].includes(f));
  if (bad || named.length > 1) return fatal((bad ? 'Unknown option ' + bad : 'Too many arguments') + '\nUsage: [game folder or zip] [--fullscreen] [--map]');
  if (named.length && !fs.existsSync(named[0])) return fatal(named[0] + ' does not exist.');
  const found = await find(named.length ? named : opts.places || [path.join(__dirname, '..', 'gamedata')]);
  try { openWindow({ fullscreen: flags.includes('--fullscreen') }); } catch (e) { return fatal('Could not open a window (' + e.message + '). Is there a display?'); }
  const data = found.data || await ask(found.why); if (found.from) console.log('Game files: ' + found.from);
  console.log('Saved games: ' + STORE + '\nF11 or Alt+Enter: full screen. Ctrl+S: music off and on.');
  sdl.mouse.hideCursor();                                // the game draws its own
  const host = C.host = new C.Host(canvas, data), ui = (host.sound = new SdlSound(data), new C.UI(host));
  for (;;) {                                             // as C.start in main.js, except that Quit really quits
    const game = C.game = new C.Game(host, ui); game.newGame();
    if (!flags.includes('--map')) await C.intro(host, ui);
    try { await game.run(); } catch (e) { if (e instanceof C.Quit) process.exit(0); throw e; }
    if (data.u8(C.addr.rank) !== 8 && !game.fallen()) process.exit(0);          // neither won nor lost: it was Q on the map
  }
}

module.exports = { C, main, openWindow, canvas, storage, STORE, SdlSound, gather, find, ask, onKey, onText, onMouse, onBlur, window: () => win, rect: () => rect };
if (require.main === module) main();

/* Tests the native shell without the game's files or a display: npm test. Saves go to a scratch folder, never to the real ~/.centurionjs. */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'centurion-')); process.env.HOME = process.env.USERPROFILE = tmp;
process.env.SDL_VIDEODRIVER = process.env.SDL_AUDIODRIVER = 'dummy';
const shell = require('../src/sdl.js'), sdl = require('@kmamal/sdl'), { C } = shell, SC = sdl.keyboard.SCANCODE, fake = require('./fake-game.js')();
const sleep = ms => new Promise(r => setTimeout(r, ms)), ok = t => console.log('ok  ' + t);
const key = (n, o = {}) => ({ scancode: SC[n], key: n, repeat: false, ctrl: 0, alt: 0, altgr: 0, super: 0, ...o });
const tap = (n, o) => { shell.onKey(key(n, o), true); shell.onKey(key(n, o), false); };
const type = (n, text) => { shell.onKey(key(n), true); shell.onText({ text }); shell.onKey(key(n), false); };

function zip(files) {
  const parts = [], dir = []; let at = 0;
  Object.entries(files).forEach(([n, b], i) => {
    const name = Buffer.from('CENT/' + n.toLowerCase()), data = i % 2 ? zlib.deflateRawSync(b) : Buffer.from(b), h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034B50, 0); h.writeUInt16LE(i % 2 * 8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(name.length, 26);
    d.writeUInt32LE(0x02014B50, 0); d.writeUInt16LE(i % 2 * 8, 10); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(b.length, 24); d.writeUInt16LE(name.length, 28); d.writeUInt32LE(at, 42);
    parts.push(h, name, data); dir.push(d, name); at += 30 + name.length + data.length;
  });
  const cd = Buffer.concat(dir), end = Buffer.alloc(22), n = Object.keys(files).length; end.writeUInt32LE(0x06054B50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, cd, end]);
}

(async () => {
  /* ---- finding the game ---- */
  const loose = path.join(tmp, 'loose'), zipped = path.join(tmp, 'zipped'), empty = path.join(tmp, 'empty'); for (const d of [loose, zipped, empty]) fs.mkdirSync(d);
  for (const [n, b] of Object.entries(fake)) fs.writeFileSync(path.join(loose, n.toLowerCase()), b);
  fs.writeFileSync(path.join(zipped, 'a.zip'), 'not a zip'); fs.writeFileSync(path.join(zipped, 'game.zip'), zip(fake)); fs.writeFileSync(path.join(empty, 'readme.txt'), 'x');
  const { data, from } = await shell.find([path.join(tmp, 'nowhere'), empty, loose]); assert.equal(from, loose); assert(data);
  assert((await shell.find([zipped])).data, 'folder with a zip in it'); assert((await shell.find([path.join(zipped, 'game.zip')])).data, 'the zip itself');
  assert.match((await shell.find([empty])).why, /No game files/); fs.unlinkSync(path.join(loose, 'cent.dat')); assert.match((await shell.find([loose])).why, /Missing game file CENT.DAT/);
  ok('game files from a folder, a zip, and a folder with a zip');

  /* ---- a file dropped on the window ---- */
  const log = console.error; console.error = () => { };
  const win = shell.openWindow({ width: 1000, height: 600 }), asked = shell.ask('none'); win.emit('dropFile', { file: path.join(empty, 'readme.txt') }); await sleep(20);
  win.emit('dropFile', { file: path.join(zipped, 'game.zip') }); assert(await asked instanceof C.Data); console.error = log; ok('game dropped on the window');

  /* ---- mouse: the 1000x600 window shows an 800x600 picture, 100 in from the left ---- */
  assert.deepEqual(shell.rect(), { x: 100, y: 0, width: 800, height: 600 });
  const host = new C.Host(shell.canvas, data); shell.onMouse('pointermove', { x: 500, y: 300 }); assert.deepEqual([host.mx, host.my], [160, 100]);
  shell.onMouse('pointermove', { x: 5, y: 599 }); assert.deepEqual([host.mx, host.my], [0, 199]);
  shell.onMouse('pointerdown', { x: 100, y: 0, button: 3 }); assert.deepEqual(host.queue.pop(), { b: 2, x: 0, y: 0 }); assert.equal(host.buttons, 2); assert(host.held);
  shell.onMouse('pointerdown', { x: 100, y: 0, button: 1 }); assert.equal(host.buttons, 3); shell.onMouse('pointerup', { x: 100, y: 0, button: 3 }); assert.equal(host.buttons, 1);
  shell.onBlur(); assert.equal(host.buttons, 0); assert(!host.held); ok('mouse position, buttons, letterbox');

  /* ---- keyboard ---- */
  host.queue.length = 0; type('E', 'e'); type('A', 'q'); type('SPACE', ' '); tap('RETURN'); tap('RETURN', { repeat: true }); tap('ESCAPE'); tap('KP_ENTER'); tap('F1');
  assert.deepEqual(host.queue.map(e => e.k), ['E', 'Q', ' ', '\r', '\x1b', '\r']); host.queue.length = 0;
  shell.onKey(key('UP'), true); shell.onKey(key('LEFT'), true); assert.equal(host.dirs(), 10); shell.onKey(key('UP'), false); shell.onKey(key('LEFT'), false); assert.equal(host.dirs(), 0);
  shell.onKey(key('KP_7'), true); shell.onText({ text: '7' }); assert.equal(host.dirs(), 10, 'keypad, held, with NumLock'); shell.onKey(key('KP_7'), false); assert.equal(host.dirs(), 0);
  shell.onKey(key('HOME'), true); assert.equal(host.dirs(), 10); shell.onBlur(); assert.equal(host.dirs(), 0);
  let toggled = 0; host.sound = { toggle() { toggled++; } }; host.queue.length = 0; tap('S', { ctrl: 1 }); assert.equal(toggled, 1); shell.onKey(key('S', { alt: 1 }), true); shell.onText({ text: 's' }); assert.equal(host.queue.length, 0); ok('keys, layout, keypad, Ctrl+S');

  /* ---- saving, through the game's own save screen; the shell's file is the game's bare save block ---- */
  host.sound = null; const ui = new C.UI(host), game = new C.Game(host, ui); game.newGame();
  const saving = game.saveGame(); await sleep(60); type('3', '3'); await sleep(350); type('A', 'A'); type('B', 'b'); type('C', 'c'); tap('BACKSPACE'); type('1', '!'); await sleep(60); tap('RETURN'); await saving;
  const file = path.join(tmp, '.centurionjs', '3.CSV'), saved = fs.readFileSync(file); assert.equal(saved.length, 100); assert.equal(game.slotName(saved), 'Ab!'); assert.deepEqual([...game.slot(3)], [...saved]); assert.equal(game.slot(4), null); ok('saved game in ' + path.basename(file));

  /* ---- frame rate ---- */
  const real = win.render; let blocked = 0; for (const vblank of [0, 1000 / 60, 1000 / 144]) {                           // no vsync, and render() waiting for a 60 Hz and a 144 Hz display
    let timers = 0; const iv = setInterval(() => timers++, 5); let next = performance.now(); win.render = (...a) => { real.apply(win, a); if (vblank) { next = Math.max(next + vblank, performance.now()); while (performance.now() < next) blocked++; } };
    await host.next(); const t = performance.now(); for (let i = 0; i < 40; i++) await host.next(); const each = (performance.now() - t) / 40; clearInterval(iv);
    assert(each > 14 && each < 21, 'frame took ' + each); assert(timers >= 30, 'timers starved: ' + timers);
  } win.render = real; ok('60 frames a second, with and without vsync');

  /* ---- sound ---- */
  const sound = new shell.SdlSound(data); assert(sound.dev, 'dummy audio device'); let peak = 0; const put = sound.dev.enqueue; sound.dev.enqueue = b => { for (let i = 0; i < b.length; i += 4) peak = Math.max(peak, Math.abs(b.readFloatLE(i))); return put.call(sound.dev, b); };
  sound.play(1); await sleep(400); assert(peak > 0.05 && peak <= 1, 'peak ' + peak); assert(sound.dev.queued > 0); const p = sound.player; sound.play(1); assert.equal(sound.player, p, 'same tune carries on');
  sound.toggle(); await sleep(300); peak = 0; await sleep(200); assert.equal(peak, 0, 'music off is silent'); sound.toggle(); await sleep(200); assert(peak > 0.05); sound.stop(); assert.equal(sound.song, -1); ok('music plays, stops and toggles');
  console.log('all passed'); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

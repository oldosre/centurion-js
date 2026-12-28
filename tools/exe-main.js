/* Entry point of the single-file executable (built by tools/build-exe.mjs): the SDL shell, looking for the game files next to
 * the executable, and keeping the console window open on Windows after an error so that the message can be read. */
'use strict';
const path = require('node:path'), dir = path.dirname(process.execPath);
async function fatal(m) {
  console.error(m);
  if (process.platform === 'win32' && process.stdin.isTTY) { console.error('\nPress Enter to close this window.'); process.stdin.resume(); await new Promise(r => process.stdin.once('data', r)); }
  process.exit(1);
}
process.on('uncaughtException', e => fatal(e && e.stack || String(e)));
process.on('unhandledRejection', e => fatal(e && e.stack || String(e)));
require('../src/sdl.js').main({ places: [path.join(dir, 'gamedata'), dir], fatal });

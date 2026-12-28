#!/usr/bin/env node
/* node server.js [game folder] [port] */
const http = require('http'), fs = require('fs'), path = require('path');
const game = path.resolve(process.argv[2] || path.join(__dirname, 'gamedata')), port = +process.argv[3] || 8080;
const types = { '.html': 'text/html', '.js': 'text/javascript' };
http.createServer((q, r) => {
  let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400); return r.end(); }
  let f;
  if (p.startsWith('/gamedata/')) {                      // case-insensitive lookup, no subfolders
    const n = path.basename(p).toUpperCase(), hit = fs.existsSync(game) && fs.readdirSync(game).find(x => x.toUpperCase() === n);
    f = hit && path.join(game, hit);
  } else {
    f = path.join(__dirname, path.normalize(p === '/' ? '/index.html' : p));
    if (!f.startsWith(__dirname + path.sep)) f = null;
  }
  fs.readFile(f || '\0', (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); });
}).on('error', e => { console.error(e.message); process.exit(1); })
  .listen(port, '127.0.0.1', () => console.log('http://localhost:' + port + '  game files: ' + game));

// Minimal static server: node serve.js [port]. Web MIDI needs a secure context; localhost counts.
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, port = +process.argv[2] || 8144;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const lastStatus = {};
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/status') { // the page reports its clock state here (local debugging)
    let body = '';
    req.on('data', (c) => (body += c));
    const ua = req.headers['user-agent'] || '?';
    const who = /Electron/.test(ua) ? 'app-pane' : /Edg\//.test(ua) ? 'edge' : /Chrome\//.test(ua) ? 'chrome' : 'other';
    req.on('end', () => { if (body !== lastStatus[who]) { lastStatus[who] = body; console.log(`[status ${who}]`, body); } res.end(); });
    return;
  }
  const p = path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^([/\\])+/, '');
  const file = path.join(root, p || 'index.html');
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`visualisers on http://localhost:${port}`));

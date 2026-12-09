// المنقلة السورية - authoritative multiplayer server (Node.js, no dependencies)
// Run: node server.js   (PORT env var optional, default 3000)
// Serves the game files and a small API: rooms, Server-Sent Events stream, moves.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const M = require('./engine.js');
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const STATIC = new Set(['/index.html', '/engine.js', '/fb.js', '/config.js', '/hand3d.js', '/vendor/three.module.min.js', '/assets/hand.png']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.png': 'image/png' };
const rooms = new Map(); // id -> { state, players:{1:{token,name,photo,fbId,clients:Set},2:...}, lastMove, touched }
const ROOMS_FILE = path.join(ROOT, 'rooms.json');
const KEEP_MS = 14 * 864e5; // turn-based games with friends can last days

// ---- persistence: games survive a server restart ----
function loadRooms() {
  try {
    const data = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8'));
    for (const [id, r] of Object.entries(data)) {
      for (const p of [1, 2]) if (r.players[p]) r.players[p].clients = new Set();
      rooms.set(id, r);
    }
    console.log(`loaded ${rooms.size} saved game(s)`);
  } catch (e) { if (e.code !== 'ENOENT') console.warn('could not read rooms.json', e.message); }
}
let saveTimer = null;
function saveRooms() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const out = {};
    for (const [id, r] of rooms) {
      const players = {};
      for (const p of [1, 2]) players[p] = r.players[p] ? { token: r.players[p].token, name: r.players[p].name, photo: r.players[p].photo, fbId: r.players[p].fbId } : null;
      out[id] = { state: r.state, players, lastMove: r.lastMove, touched: r.touched };
    }
    fs.writeFile(ROOMS_FILE + '.tmp', JSON.stringify(out), err => { if (!err) fs.rename(ROOMS_FILE + '.tmp', ROOMS_FILE, () => {}); });
  }, 300);
}
loadRooms();

const send = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' });
  res.end(JSON.stringify(obj));
};
const readBody = req => new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e4) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
const newCode = () => { let c; do { c = String(Math.floor(1000 + Math.random() * 9000)); } while (rooms.has(c)); return c; };
const cleanName = n => String(n || '').slice(0, 30);
const cleanPhoto = u => (typeof u === 'string' && u.startsWith('https://') && u.length < 1000) ? u : null;
const cleanId = v => (typeof v === 'string' && /^[0-9]{1,32}$/.test(v)) ? v : null;
const newPlayer = (body, fallbackName) => ({ token: crypto.randomBytes(16).toString('hex'), name: cleanName(body.name) || fallbackName,
  photo: cleanPhoto(body.photo), fbId: cleanId(body.fbId), clients: new Set() });

function publicPlayers(room) {
  const out = {};
  for (const p of [1, 2]) { const pl = room.players[p]; out[p] = pl ? { name: pl.name, photo: pl.photo || null, online: pl.clients.size > 0 } : null; }
  return out;
}
function broadcast(room, msg) {
  const data = `data: ${JSON.stringify(Object.assign({ state: room.state, players: publicPlayers(room) }, msg))}\n\n`;
  for (const p of [1, 2]) if (room.players[p]) for (const c of room.players[p].clients) c.write(data);
}
function auth(room, token) {
  for (const p of [1, 2]) if (room && room.players[p] && room.players[p].token === token) return p;
  return 0;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204, {});

  // Create or join a room. Body: { room?, name, options? }
  if (url.pathname === '/api/room' && req.method === 'POST') {
    const body = await readBody(req);
    let id = body.room ? String(body.room).slice(0, 64) : null;
    let room = id && rooms.get(id);
    if (room) {
      if (body.token && auth(room, body.token)) return send(res, 200, { room: id, player: auth(room, body.token), token: body.token }); // reconnect
      // same Facebook player on another device: give back their seat
      const fbId = cleanId(body.fbId);
      for (const p of [1, 2]) if (fbId && room.players[p] && room.players[p].fbId === fbId) return send(res, 200, { room: id, player: p, token: room.players[p].token });
      if (room.players[2]) return send(res, 409, { error: 'هذه المباراة ممتلئة' });
      room.players[2] = newPlayer(body, 'اللاعب ٢');
      room.touched = Date.now(); saveRooms();
      broadcast(room, { type: 'joined' });
      return send(res, 200, { room: id, player: 2, token: room.players[2].token });
    }
    if (body.joinOnly) return send(res, 404, { error: 'الغرفة غير موجودة' });
    id = id || newCode();
    const p1 = newPlayer(body, 'اللاعب ١');
    rooms.set(id, { state: M.InitializeGame(body.options), players: { 1: p1, 2: null }, lastMove: null, touched: Date.now() });
    saveRooms();
    return send(res, 200, { room: id, player: 1, token: p1.token });
  }

  // Live updates. Query: room, token
  if (url.pathname === '/api/stream') {
    const room = rooms.get(url.searchParams.get('room'));
    const p = auth(room, url.searchParams.get('token'));
    if (!p) return send(res, 403, { error: 'غير مصرح' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*' });
    room.players[p].clients.add(res);
    res.write(`data: ${JSON.stringify({ type: 'sync', state: room.state, players: publicPlayers(room) })}\n\n`);
    broadcast(room, { type: 'presence' });
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); room.players[p].clients.delete(res); broadcast(room, { type: 'presence' }); });
    return;
  }

  // Make a move. Body: { room, token, pit }
  if (url.pathname === '/api/move' && req.method === 'POST') {
    const body = await readBody(req);
    const room = rooms.get(String(body.room));
    const p = auth(room, body.token);
    if (!p) return send(res, 403, { error: 'غير مصرح' });
    if (!room.players[2]) return send(res, 400, { error: 'بانتظار انضمام الخصم' });
    const v = M.ValidateMove(room.state, p, Number(body.pit));
    if (!v.ok) return send(res, 400, { error: v.reason });
    const r = M.ExecuteMove(room.state, p, Number(body.pit));
    room.state = r.state; room.touched = Date.now();
    room.lastMove = { player: p, pit: Number(body.pit), path: r.path, captured: r.captured };
    saveRooms();
    broadcast(room, { type: 'move', move: room.lastMove });
    return send(res, 200, { ok: true });
  }

  // Rematch. Body: { room, token }
  if (url.pathname === '/api/rematch' && req.method === 'POST') {
    const body = await readBody(req);
    const room = rooms.get(String(body.room));
    if (!auth(room, body.token)) return send(res, 403, { error: 'غير مصرح' });
    room.state = M.InitializeGame(room.state.options); room.touched = Date.now();
    saveRooms();
    broadcast(room, { type: 'sync' });
    return send(res, 200, { ok: true });
  }

  // Static files
  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  if (STATIC.has(file)) {
    return fs.readFile(path.join(ROOT, file), (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Access-Control-Allow-Origin': '*' }); res.end(data);
    });
  }
  res.writeHead(404); res.end('Not found');
});

// Drop games idle for 14 days
setInterval(() => { const now = Date.now(); let n = 0; for (const [id, r] of rooms) if (now - r.touched > KEEP_MS) { rooms.delete(id); n++; } if (n) saveRooms(); }, 36e5);
server.listen(PORT, () => console.log(`المنقلة السورية server: http://localhost:${PORT}`));

/* Karabasan oyun sunucusu — ek paket gerektirmez (yalnızca Node.js).
   index.html, game.js ve sim.js dosyalarını yayınlar, /ws adresinde WebSocket ile odaları yönetir. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const KB = require('./sim.js');

const PORT = process.env.PORT || 3000;
const FILES = { '/index.html': 'text/html; charset=utf-8', '/game.js': 'text/javascript; charset=utf-8', '/sim.js': 'text/javascript; charset=utf-8' };
const MAX_PLAYERS = 16;
const LETTERS = 'ABCDEFGHJKLMNPRSTUVYZ';

const world = new KB.World(null);
const rooms = new Map();
let nextId = 1;

/* ---------- HTTP ---------- */
const server = http.createServer((req, res) => {
  let u;
  try { u = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end(); return; }
  if (u === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }
  if (u === '/') u = '/index.html';
  const type = FILES[u];
  if (!type) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Bulunamadı'); return; }
  fs.readFile(path.join(__dirname, u.slice(1)), (e, d) => {
    if (e) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Dosya okunamadı'); return; }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(d);
  });
});

/* ---------- WebSocket (RFC 6455, yalnızca metin) ---------- */
class Conn {
  constructor(sock) {
    this.s = sock; this.buf = Buffer.alloc(0); this.frag = []; this.open = true; this.onmsg = null; this.onclose = null;
    sock.on('data', d => { this.buf = Buffer.concat([this.buf, d]); this.parse(); });
    sock.on('close', () => this.close());
    sock.on('error', () => this.close());
  }
  parse() {
    while (this.open && this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1], fin = b0 & 0x80, op = b0 & 0x0f, masked = b1 & 0x80;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 65536) { this.close(); return; }
      const mo = off; if (masked) off += 4;
      if (this.buf.length < off + len) return;
      let pl = Buffer.from(this.buf.subarray(off, off + len));
      if (masked) { const m = this.buf.subarray(mo, mo + 4); for (let i = 0; i < pl.length; i++) pl[i] ^= m[i & 3]; }
      this.buf = this.buf.subarray(off + len);
      if (op === 8) { this.frame(8, Buffer.alloc(0)); this.close(); return; }
      if (op === 9) { this.frame(10, pl); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 0) {
        this.frag.push(pl);
        if (fin) { const msg = Buffer.concat(this.frag).toString('utf8'); this.frag = []; if (this.onmsg) try { this.onmsg(msg); } catch (e) { console.error(e); } }
      }
    }
  }
  frame(op, data) {
    if (!this.open || this.s.destroyed) return;
    if (op === 1 && this.s.writableLength > 512 * 1024) return; // yavaş istemci: kare atla
    const len = data.length; let h;
    if (len < 126) h = Buffer.from([0x80 | op, len]);
    else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
    try { this.s.write(Buffer.concat([h, data])); } catch (e) { this.close(); }
  }
  send(o) { this.frame(1, Buffer.from(JSON.stringify(o))); }
  close() {
    if (!this.open) return; this.open = false;
    try { this.s.end(); this.s.destroy(); } catch (e) {}
    if (this.onclose) this.onclose();
  }
}
server.on('upgrade', (req, sock) => {
  let p = '';
  try { p = new URL(req.url, 'http://x').pathname; } catch (e) {}
  const key = req.headers['sec-websocket-key'];
  if (p !== '/ws' || !key) { sock.destroy(); return; }
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  sock.setNoDelay(true);
  onConn(new Conn(sock));
});

/* ---------- odalar ---------- */
function newCode() { let c; do { c = Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join(''); } while (rooms.has(c)); return c; }
const cleanName = n => String(n || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16) || 'Gezgin';
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
function cast(r, o) { const s = JSON.stringify(o), b = Buffer.from(s); for (const c of r.conns.values()) c.frame(1, b); }
function lobbyMsg(r) { return { t: 'lobby', code: r.code, host: r.host, mode: r.mode, phase: r.phase, players: [...r.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team })) }; }
function startMsg(r) { return { t: 'start', seed: r.seed, mode: r.mode, notes: r.notes, taken: r.taken, players: [...r.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, x: p.x, z: p.z })) }; }
const r2 = v => Math.round(v * 100) / 100;
function snap(r) {
  const K = r.K;
  return { t: 's', T: r2(r.t), p: [...r.players.values()].map(p => [p.id, r2(p.x), r2(p.z), r2(p.yaw), r2(p.pitch), p.light ? 1 : 0, p.alive ? 1 : 0, p.team]), k: [K.on ? 1 : 0, r2(K.x), r2(K.z), r2(K.yaw), K.jump] };
}
function join(c, r, name) {
  c.room = r; r.conns.set(c.id, c);
  const p = r.add(c.id, name);
  if (r.phase === 'end') p.alive = false;
  c.send({ t: 'joined', you: c.id, code: r.code });
  cast(r, lobbyMsg(r));
  if (r.phase === 'play') c.send(startMsg(r));
}
function leave(c) {
  const r = c.room; if (!r) return; c.room = null;
  r.conns.delete(c.id); r.remove(c.id);
  if (!r.players.size) { rooms.delete(r.code); return; }
  cast(r, lobbyMsg(r));
}
function onConn(c) {
  c.id = nextId++; c.room = null; c.rate = 0;
  c.onclose = () => leave(c);
  c.onmsg = raw => {
    if (++c.rate > 120) return; // saniyede en fazla 120 mesaj
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    const r = c.room, p = r && r.players.get(c.id);
    switch (m.t) {
      case 'create': {
        if (r) return;
        if (rooms.size > 200) { c.send({ t: 'err', m: 'Sunucu şu an dolu, biraz sonra tekrar dene.' }); return; }
        const nr = new KB.Room(newCode()); nr.conns = new Map(); nr.mode = m.mode === 'teams' ? 'teams' : 'coop';
        rooms.set(nr.code, nr); join(c, nr, cleanName(m.name)); break;
      }
      case 'join': {
        if (r) return;
        const nr = rooms.get(String(m.code || '').toUpperCase().slice(0, 4));
        if (!nr) { c.send({ t: 'err', m: 'Bu kodla bir oda yok. Kodu kontrol et.' }); return; }
        if (nr.players.size >= MAX_PLAYERS) { c.send({ t: 'err', m: 'Oda dolu.' }); return; }
        join(c, nr, cleanName(m.name)); break;
      }
      case 'team': if (p && r.phase !== 'play') { p.team = m.team ? 1 : 0; cast(r, lobbyMsg(r)); } break;
      case 'mode': if (p && r.host === c.id && r.phase !== 'play') { r.mode = m.mode === 'teams' ? 'teams' : 'coop'; cast(r, lobbyMsg(r)); } break;
      case 'start': if (p && r.host === c.id && r.phase !== 'play') { r.start(crypto.randomInt(0, 2 ** 32 - 1), world); cast(r, lobbyMsg(r)); cast(r, startMsg(r)); } break;
      case 'lobby': if (p && r.host === c.id && r.phase === 'end') { r.phase = 'lobby'; cast(r, lobbyMsg(r)); } break;
      case 'st':
        if (p && r.phase === 'play' && p.alive) {
          const nx = KB.clamp(num(m.x, p.x), -KB.BOUND, KB.BOUND), nz = KB.clamp(num(m.z, p.z), -KB.BOUND, KB.BOUND);
          if (Math.hypot(nx - p.x, nz - p.z) < 12) { p.x = nx; p.z = nz; }
          p.yaw = num(m.y, p.yaw); p.pitch = KB.clamp(num(m.p, p.pitch), -1.3, 1.3); p.light = !!m.l;
        }
        break;
      case 'take': if (p) { const i = m.i | 0, t = r.take(c.id, i, world); if (t) cast(r, { t: 'took', i, by: c.id, team: t.team }); } break;
      case 'dead': if (p && p.alive && r.phase === 'play') { r.kill(c.id); cast(r, { t: 'died', id: c.id }); } break;
    }
  };
}

/* ---------- oyun döngüsü (20 Hz) ---------- */
setInterval(() => {
  for (const r of rooms.values()) {
    if (r.phase !== 'play') continue;
    r.tick(0.05, world, Math.random);
    cast(r, snap(r));
    if (r.phase === 'end') { cast(r, { t: 'end', res: r.result }); cast(r, lobbyMsg(r)); }
  }
}, 50);
setInterval(() => { for (const r of rooms.values()) for (const c of r.conns.values()) { c.rate = 0; } }, 1000);
setInterval(() => { for (const r of rooms.values()) for (const c of r.conns.values()) c.frame(9, Buffer.alloc(0)); }, 20000);

server.listen(PORT, () => console.log(`Karabasan sunucusu ${PORT} portunda çalışıyor`));

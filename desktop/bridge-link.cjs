// A private local link between OnePieceIt Camera and JARVIS (the same file lives in both apps).
// Each app runs a tiny server on 127.0.0.1 (this computer only) on a random port with a random secret, and writes
// both to %APPDATA%\OnePieceIt Bridge\<name>.json, which only programs running as this Windows user can read.
// Callers must send the secret. Requests from web pages are refused: browsers always add an Origin header.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MAX_BODY = 64 * 1024;

function folder(appData) {
  return process.env.OPI_BRIDGE_DIR || path.join(appData, 'OnePieceIt Bridge');
}

const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Starts this app's end of the link. `handle(cmd, args)` returns a result (anything JSON) or throws an Error whose
 * message is sent back. Returns { close() }.
 */
function serve(appData, name, handle) {
  const token = crypto.randomBytes(32).toString('hex');
  const file = path.join(folder(appData), `${name}.json`);
  const reply = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const server = http.createServer((req, res) => {
    if (req.headers.origin) return reply(res, 403, { ok: false, error: 'Not for web pages.' });
    if (!same(req.headers.authorization || '', `Bearer ${token}`)) return reply(res, 401, { ok: false, error: 'Wrong secret.' });
    if (req.method !== 'POST' || req.url !== '/v1/call') return reply(res, 404, { ok: false, error: 'Unknown path.' });
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reply(res, 413, { ok: false, error: 'Too big.' });
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', async () => {
      if (res.writableEnded) return;
      let msg;
      try {
        msg = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch {
        return reply(res, 400, { ok: false, error: 'Not JSON.' });
      }
      if (typeof msg.cmd !== 'string' || msg.cmd.length > 60) return reply(res, 400, { ok: false, error: 'No command.' });
      try {
        const result = await handle(msg.cmd, msg.args && typeof msg.args === 'object' ? msg.args : {});
        reply(res, 200, { ok: true, result: result ?? null });
      } catch (err) {
        reply(res, 200, { ok: false, error: String((err && err.message) || err) });
      }
    });
  });
  server.on('error', (err) => console.error(`[bridge] ${name} link failed`, err));
  server.listen(0, '127.0.0.1', () => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ port: server.address().port, token, pid: process.pid }), { mode: 0o600 });
    } catch (err) {
      console.error(`[bridge] could not write ${file}`, err);
    }
  });
  return {
    close() {
      server.close();
      try {
        // Only remove the file if it is still ours (another copy may have started since).
        const now = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (now.token === token) fs.unlinkSync(file);
      } catch {
        /* already gone */
      }
    },
  };
}

/** Calls the other app. Throws "<name> is not running" when its link file or server is missing. */
async function call(appData, name, cmd, args = {}, timeoutMs = 15000) {
  let info;
  try {
    info = JSON.parse(fs.readFileSync(path.join(folder(appData), `${name}.json`), 'utf8'));
  } catch {
    throw new Error(`${name === 'jarvis' ? 'JARVIS' : 'OnePieceIt Camera'} is not running.`);
  }
  let res;
  try {
    res = await fetch(`http://127.0.0.1:${info.port}/v1/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${info.token}` },
      body: JSON.stringify({ cmd, args }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new Error(`${name === 'jarvis' ? 'JARVIS' : 'OnePieceIt Camera'} is not running.`);
  }
  const body = await res.json().catch(() => ({ ok: false, error: `Bad reply (${res.status}).` }));
  if (!body.ok) throw new Error(body.error || `Failed (${res.status}).`);
  return body.result;
}

module.exports = { serve, call, folder };

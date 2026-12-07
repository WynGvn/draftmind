// Fantasy Scout AI advice server.
// Keeps the Anthropic API key off users' phones: the app sends the draft situation here,
// and this server asks Claude which player to take.
//
// Run:  ANTHROPIC_API_KEY=sk-... node server/index.mjs
// Env:  PORT (default 8787), ANTHROPIC_MODEL (default claude-sonnet-5-5),
//       RATE_LIMIT_PER_MIN (default 20 requests per IP).

import http from 'node:http';

const PORT = Number(process.env.PORT ?? 8787);
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5';
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN ?? 20);
const MAX_BODY = 32 * 1024;

if (!API_KEY) {
  console.error('Set ANTHROPIC_API_KEY before starting the server.');
  process.exit(1);
}

const hits = new Map(); // ip -> timestamps in the last minute

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_LIMIT;
}

function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Request too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const str = (v, max = 60) => String(v ?? '').slice(0, max);
const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 10) / 10 : 0);

/** Accepts only the fields the prompt needs, with length limits. */
function sanitize(body) {
  const player = (p) => ({
    id: str(p.id, 20),
    name: str(p.name),
    pos: str(p.pos, 4),
    team: str(p.team, 4),
    proj: num(p.proj),
    vor: num(p.vor),
    injury: p.injury ? str(p.injury, 20) : null,
  });
  return {
    format: str(body.format, 80),
    slots: str(body.slots, 120),
    round: num(body.round),
    totalRounds: num(body.totalRounds),
    pickInRound: num(body.pickInRound),
    picksUntilNextTurn: num(body.picksUntilNextTurn),
    roster: (Array.isArray(body.roster) ? body.roster : []).slice(0, 30).map(player),
    candidates: (Array.isArray(body.candidates) ? body.candidates : []).slice(0, 15).map(player),
  };
}

const SYSTEM = `You are a sharp fantasy football draft assistant inside a mock draft app.
Pick the single best player for the user from the candidate list, considering league format,
roster needs, positional scarcity, value over replacement (vor), injury status, and whether a
similar player will still be there at the user's next pick. Kickers and defenses go last.
Respond with JSON only: {"pickId": "<candidate id>", "headline": "<under 12 words>", "reasoning": "<2-3 short sentences>"}`;

async function askClaude(situation) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 400,
      system: SYSTEM,
      messages: [{ role: 'user', content: `Draft situation:\n${JSON.stringify(situation, null, 1)}` }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic API error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('AI reply was not JSON');
  const parsed = JSON.parse(match[0]);
  const ids = new Set(situation.candidates.map((c) => c.id));
  if (!ids.has(String(parsed.pickId))) throw new Error('AI picked a player who is not available');
  return { pickId: String(parsed.pickId), headline: str(parsed.headline, 120), reasoning: str(parsed.reasoning, 600) };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, model: MODEL });
  if (req.method !== 'POST' || req.url !== '/draft-advice') return send(res, 404, { error: 'Not found' });

  const ip = req.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
  if (rateLimited(ip)) return send(res, 429, { error: 'Too many requests. Wait a minute.' });

  try {
    const situation = sanitize(JSON.parse(await readBody(req)));
    if (situation.candidates.length === 0) return send(res, 400, { error: 'No candidates sent' });
    send(res, 200, await askClaude(situation));
  } catch (err) {
    console.error(err);
    send(res, 502, { error: 'Could not get AI advice right now.' });
  }
});

setInterval(() => {
  const now = Date.now();
  for (const [ip, times] of hits) if (times.every((t) => now - t > 60_000)) hits.delete(ip);
}, 60_000).unref();

server.listen(PORT, () => console.log(`Fantasy Scout AI server on http://localhost:${PORT} (model ${MODEL})`));

import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

process.env.FS_PHOTO_GAP_MS = '0';
const { fillFocus } = await import('../scripts/photoFocus.mts');

const CACHE_FILE = 'sports-photo-focus-v3.json';

/** A photo of a head, encoded for real, plus a server that serves it or refuses. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'fs-focus-srv-'));
  const file = join(dir, 'face.jpg');
  execFileSync('convert', ['-size', '250x375', 'xc:rgb(46,120,54)', '-fill', 'rgb(198,150,118)',
    '-draw', 'ellipse 125,70 17,23 0,360', '-quality', '95', `jpg:${file}`]);
  return { dir, bytes: readFileSync(file) };
}

async function serve(handler: (url: string) => { status: number; body?: Buffer }) {
  const srv = createServer((req, res) => {
    const out = handler(req.url ?? '');
    res.writeHead(out.status, { 'content-type': 'image/jpeg' });
    res.end(out.body);
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as { port: number }).port;
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise<void>((r) => srv.close(() => r())) };
}

test('a rate-limited photo is left unmeasured, not recorded as faceless', async () => {
  const { dir, bytes } = fixture();
  try {
    const srv = await serve((url) => (url.includes('busy') ? { status: 429 } : { status: 200, body: bytes }));
    try {
      const players = [{ photo: `${srv.base}/good.jpg` }, { photo: `${srv.base}/busy.jpg` }] as
        { photo: string; focus?: readonly number[] | null }[];
      await fillFocus(players, dir, 10);
      const cache = JSON.parse(await readFile(join(dir, CACHE_FILE), 'utf8')) as Record<string, unknown>;
      assert.ok(cache[`${srv.base}/good.jpg`], 'the photo we could read is remembered');
      assert.equal(cache[`${srv.base}/busy.jpg`], undefined, 'the refusal is not remembered as an answer');
      assert.ok(players[0].focus, 'the readable photo is framed on its face');
      assert.equal(players[1].focus, undefined, 'the refused one keeps the fallback framing');
    } finally { await srv.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a photo that is simply gone is remembered, so it is not asked for again', async () => {
  const { dir } = fixture();
  try {
    const srv = await serve(() => ({ status: 404 }));
    try {
      const players = [{ photo: `${srv.base}/gone.jpg` }] as { photo: string; focus?: readonly number[] | null }[];
      await fillFocus(players, dir, 10);
      const cache = JSON.parse(await readFile(join(dir, CACHE_FILE), 'utf8')) as Record<string, { focus: unknown }>;
      assert.equal(cache[`${srv.base}/gone.jpg`]?.focus, null, 'settled: there is no face here');
    } finally { await srv.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('sustained refusals stop the run instead of filling the cache with them', async () => {
  const { dir } = fixture();
  try {
    let asked = 0;
    const srv = await serve(() => { asked++; return { status: 429 }; });
    try {
      const players = Array.from({ length: 60 }, (_, i) => ({ photo: `${srv.base}/p${i}.jpg` }));
      await fillFocus(players, dir, 60);
      assert.ok(asked < 30, `gives up early rather than asking all 60 (asked ${asked})`);
      assert.ok(players.every((p) => !(p as { focus?: unknown }).focus), 'nobody is framed on a guess');
    } finally { await srv.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a measured photo is not measured again', async () => {
  const { dir, bytes } = fixture();
  try {
    let hits = 0;
    const srv = await serve(() => { hits++; return { status: 200, body: bytes }; });
    try {
      const players = [{ photo: `${srv.base}/one.jpg` }] as { photo: string; focus?: readonly number[] | null }[];
      await fillFocus(players, dir, 10);
      await fillFocus(players, dir, 10);
      assert.equal(hits, 1, 'the second build reads the answer off the cache');
      assert.ok(players[0].focus, 'and still frames the player');
    } finally { await srv.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

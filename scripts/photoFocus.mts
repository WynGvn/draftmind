/**
 * Measure where each player's face is in his photograph, once, and remember it.
 *
 * The app frames a photo on the head. Until now it guessed the head's position from the
 * image's proportions, which is all it can see at render time, and over a full league
 * roughly a third of the badges came out as a forehead, a shirt, or a man too distant to
 * recognise. This step looks at the pixels instead, during the hourly build, and writes
 * the answer into the data the app already downloads.
 *
 * Decoding is ImageMagick, which is installed on the runner, so this adds no dependency.
 * Results are cached by photo URL and the cache outlives the run, so a photo is measured
 * once and then costs nothing. New photos are measured a few hundred per run — the
 * fallback still frames them in the meantime, so there is no hurry and no reason to
 * spend the build's whole budget downloading pictures.
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { findFace, windowFromFace } from '../src/lib/faceWindow.ts';

const run = promisify(execFile);

/** [x, y, side, width, height] in the photo's own pixels, or null if no face was found. */
export type Focus = [number, number, number, number, number];

interface Entry { focus: Focus | null; at: number }

let HAVE_MAGICK: boolean | null = process.env.FS_DECODER === 'ffmpeg' ? false : null;
const WORK_WIDTH = 140; // enough to find a head, small enough that the arithmetic is free
// Wikimedia refuses anonymous clients, and quite right too: the rest of this build
// identifies itself, and so must this.
const UA = { 'user-agent': 'Fantasy Scout data builder (https://github.com/WynGvn/draftmind)', accept: 'image/*' };

/**
 * What kind of image this is, from its first bytes.
 *
 * These files come from the open web, and ImageMagick decides what to do with a file by
 * sniffing it too — including formats that can reference other files. Naming the format
 * explicitly keeps it to the three that actually turn up here.
 */
function imageKind(buf: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buf.length < 16) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** The pixels of a binary PPM (P6), which is what ImageMagick hands back. */
function readPpm(buf: Buffer): { rgb: Uint8Array; w: number; h: number } | null {
  if (buf.length < 10 || buf[0] !== 0x50 || buf[1] !== 0x36) return null;
  // Header: P6, width, height, maxval — whitespace-separated, '#' comments allowed.
  const fields: number[] = [];
  let i = 2;
  while (fields.length < 3 && i < buf.length) {
    const c = buf[i];
    if (c === 0x23) { while (i < buf.length && buf[i] !== 0x0a) i++; continue; }
    if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) { i++; continue; }
    let n = 0;
    while (i < buf.length && buf[i] >= 0x30 && buf[i] <= 0x39) { n = n * 10 + (buf[i] - 0x30); i++; }
    fields.push(n);
  }
  i++; // the single whitespace byte after maxval
  const [w, h, max] = fields;
  if (!w || !h || max !== 255 || buf.length - i < w * h * 3) return null;
  return { rgb: new Uint8Array(buf.subarray(i, i + w * h * 3)), w, h };
}

/** The photo's own size, and its pixels at working width, however this machine can.
 *
 * ImageMagick and ffmpeg are both ordinary parts of a CI image, but which one is present
 * has changed under us before, so this tries one and falls back to the other rather than
 * assuming. Either way the format is pinned from the magic bytes: these files come from
 * the open web, and both tools will otherwise sniff a file and act on what they find.
 */
async function decode(spec: string, kind: string): Promise<{ rgb: Uint8Array; w: number; h: number; fullW: number; fullH: number } | null> {
  const magick = async () => {
    const size = await run('identify', ['-format', '%w %h', spec], { timeout: 20_000 });
    const [fullW, fullH] = size.stdout.trim().split(/\s+/).map(Number);
    if (!fullW || !fullH) return null;
    const { stdout } = await run('convert', [spec, '-resize', `${WORK_WIDTH}x`, '-colorspace', 'sRGB', '-depth', '8', 'ppm:-'], {
      timeout: 20_000, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer',
    });
    const img = readPpm(stdout as unknown as Buffer);
    return img && { ...img, fullW, fullH };
  };
  const ff = async () => {
    const file = spec.slice(spec.indexOf(':') + 1);
    const probe = await run('ffprobe', ['-v', 'error', '-f', kind === 'jpeg' ? 'image2' : kind,
      '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { timeout: 20_000 });
    const [fullW, fullH] = probe.stdout.trim().split(',').map(Number);
    if (!fullW || !fullH) return null;
    // Both sides pinned, so the size of the buffer that comes back is known exactly.
    const w = WORK_WIDTH;
    const h = Math.max(1, Math.round((fullH * WORK_WIDTH) / fullW));
    const { stdout } = await run('ffmpeg', ['-v', 'error', '-f', kind === 'jpeg' ? 'image2' : kind, '-i', file,
      '-vf', `scale=${w}:${h}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], {
      timeout: 20_000, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer',
    });
    const buf = stdout as unknown as Buffer;
    if (buf.length < w * h * 3) return null;
    return { rgb: new Uint8Array(buf.subarray(0, w * h * 3)), w, h, fullW, fullH };
  };
  const first = HAVE_MAGICK === false ? ff : magick;
  try {
    return await first();
  } catch (err) {
    if (HAVE_MAGICK === null && String(err).includes('ENOENT')) {
      HAVE_MAGICK = false;
      return ff();
    }
    throw err;
  }
}

/** Measure one photo already in hand. Null when it cannot be read or holds no face. */
export async function measureBuffer(buf: Buffer, dir: string): Promise<Focus | null> {
  const kind = imageKind(buf);
  if (!kind) return null;
  const file = join(dir, `in.${kind}`);
  await writeFile(file, buf);
  const img = await decode(`${kind}:${file}`, kind);
  if (!img) return null;
  const face = findFace(img.rgb, img.w, img.h);
  if (!face) return null;
  // Back to the photo's own pixels, which is the frame the app works in.
  const k = img.fullW / img.w;
  const win = windowFromFace(img.fullW, img.fullH, { x0: face.x0 * k, y0: face.y0 * k, x1: face.x1 * k, y1: face.y1 * k });
  return [Math.round(win.x), Math.round(win.y), Math.round(win.side), img.fullW, img.fullH];
}

/** Download a photo and measure it. */
async function measure(url: string, dir: string): Promise<Focus | null> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return measureBuffer(Buffer.from(await res.arrayBuffer()), dir);
}

/**
 * Fill in `focus` for every player who has a photo, measuring the ones not seen before.
 *
 * `budget` caps how many new photos this run downloads. Players beyond it keep their
 * fallback framing and are measured next time.
 */
export async function fillFocus(
  players: { photo?: string | null; focus?: readonly number[] | null }[],
  cacheDir: string,
  budget = 400,
): Promise<void> {
  // v2: v1 was written by a build that sent no user-agent and was refused every photo,
  // so every entry in it is a false "no face here".
  const file = join(cacheDir, 'sports-photo-focus-v2.json');
  let known: Record<string, Entry> = {};
  try { known = JSON.parse(await readFile(file, 'utf8')) as Record<string, Entry>; } catch { /* first run */ }

  const urls = [...new Set(players.map((p) => p.photo).filter((u): u is string => !!u))];
  // A failed measurement is worth retrying in a week; a successful one never expires,
  // because the answer is a property of the pixels and those do not move.
  const stale = (e: Entry | undefined) => !e || (!e.focus && Date.now() - e.at > 7 * 86_400_000);
  const todo = urls.filter((u) => stale(known[u])).slice(0, budget);

  if (todo.length) {
    const dir = await mkdtemp(join(tmpdir(), 'fs-focus-'));
    try {
      let found = 0;
      const why = new Map<string, number>();
      for (const url of todo) {
        try {
          const focus = await measure(url, dir);
          known[url] = { focus, at: Date.now() };
          if (focus) found++;
          else why.set('no face found', (why.get('no face found') ?? 0) + 1);
        } catch (err) {
          known[url] = { focus: null, at: Date.now() };
          const reason = err instanceof Error ? err.message.slice(0, 60) : String(err).slice(0, 60);
          why.set(reason, (why.get(reason) ?? 0) + 1);
        }
      }
      // Say why the misses missed. The first version of this reported only the count,
      // and when every single photo was refused it looked exactly like a league of
      // unrecognisable faces.
      const reasons = [...why.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([r, n]) => `${n} ${r}`).join('; ');
      console.log(`  photo framing: measured ${todo.length}, found a face in ${found}${reasons ? ` (${reasons})` : ''}`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    await mkdir(cacheDir, { recursive: true });
    await writeFile(file, JSON.stringify(known));
  }

  for (const p of players) {
    const hit = p.photo ? known[p.photo]?.focus : null;
    if (hit) p.focus = hit;
  }
}

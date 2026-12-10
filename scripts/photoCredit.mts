/**
 * Who took each photograph, and under what licence.
 *
 * Nearly every soccer photo in Fantasy Scout comes from Wikimedia Commons, and almost
 * all of them are CC-BY or CC-BY-SA. Both licences are free to use and both require the
 * photographer to be credited. Showing the picture without the credit is a licence
 * breach, which is a problem for the App Store and, more to the point, unfair to the
 * people who took the photographs and gave them away on the condition that their name
 * went with them.
 *
 * Commons returns the author and licence in one request per fifty files, so this is
 * cheap. Credits are cached by file name and never expire: who shot a photograph in
 * 2019 is not going to change.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface Credit {
  /** The photographer, as plain text. */
  artist: string;
  /** "CC BY-SA 4.0" and the like. */
  licence: string;
  /** Where the licence is written out. */
  licenceUrl: string | null;
  /** The file's page on Commons, which is the canonical credit. */
  page: string;
}

const UA = { 'user-agent': 'Fantasy Scout data builder (https://github.com/WynGvn/draftmind)', accept: 'application/json' };

/**
 * The Commons file name inside a photo URL, or null if this photo is not from Commons.
 *
 * Three shapes turn up: a thumbnail (…/commons/thumb/a/ab/Name.jpg/250px-Name.jpg),
 * an original (…/commons/a/ab/Name.jpg), and Special:FilePath/Name.jpg.
 */
export function commonsFileName(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (!/(^|\.)wikimedia\.org$/.test(u.hostname) && !/(^|\.)wikipedia\.org$/.test(u.hostname)) return null;
  const path = decodeURIComponent(u.pathname);
  const filePath = path.match(/\/Special:FilePath\/(.+)$/);
  if (filePath) return filePath[1];
  const parts = path.split('/').filter(Boolean);
  const thumb = parts.indexOf('thumb');
  // In a thumbnail URL the real file is the second-to-last segment; the last is the
  // rendered size. In an original it is simply the last.
  const name = thumb >= 0 ? parts[parts.length - 2] : parts[parts.length - 1];
  return name && /\.(jpe?g|png|gif|svg|webp)$/i.test(name) ? name : null;
}

/**
 * One spelling for a file name.
 *
 * A URL carries `Marc_Bartra_2013.jpg` and the API answers about `Marc Bartra 2013.jpg`.
 * MediaWiki treats the two as the same page and hands back whichever it prefers, so
 * both sides are folded to underscores before anything is looked up. Keying the cache
 * by the raw spelling silently lost the credit for almost every photograph.
 */
export function canonicalFileName(name: string): string {
  return name.replace(/ /g, '_');
}

/** Strip the HTML Commons puts in the author field, leaving the name. */
function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

interface ExtMeta {
  Artist?: { value?: string };
  LicenseShortName?: { value?: string };
  LicenseUrl?: { value?: string };
  License?: { value?: string };
}

/**
 * Look up credits for photo URLs, using and updating a cache.
 *
 * Returns a map keyed by the photo URL as given, so the caller does not have to know
 * anything about how Commons names things.
 */
export async function fetchCredits(urls: string[], cacheDir: string, budget = 500): Promise<Map<string, Credit>> {
  // v2: v1 was keyed by whichever spelling of the file name happened to arrive, so
  // nearly every credit was written under one key and looked up under another.
  const file = join(cacheDir, 'sports-photo-credits-v2.json');
  let known: Record<string, Credit | null> = {};
  try { known = JSON.parse(await readFile(file, 'utf8')) as Record<string, Credit | null>; } catch { /* first run */ }

  const byFile = new Map<string, string[]>();
  for (const url of new Set(urls)) {
    const raw = commonsFileName(url);
    if (!raw) continue;
    const name = canonicalFileName(raw);
    const list = byFile.get(name) ?? [];
    list.push(url);
    byFile.set(name, list);
  }

  const todo = [...byFile.keys()].filter((n) => known[n] === undefined).slice(0, budget);
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    const api =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata' +
      `&iiextmetadatafilter=Artist%7CLicenseShortName%7CLicenseUrl%7CLicense&titles=${encodeURIComponent(batch.map((n) => `File:${n}`).join('|'))}`;
    try {
      const res = await fetch(api, { headers: UA, signal: AbortSignal.timeout(20_000) });
      // A refusal says nothing about these files, so leave them unanswered for next run.
      if (!res.ok) break;
      const data = (await res.json()) as {
        query?: { pages?: Record<string, { title?: string; imageinfo?: { extmetadata?: ExtMeta }[] }> };
      };
      const seen = new Set<string>();
      for (const page of Object.values(data.query?.pages ?? {})) {
        const name = canonicalFileName((page.title ?? '').replace(/^File:/, ''));
        const meta = page.imageinfo?.[0]?.extmetadata;
        seen.add(name);
        const artist = meta?.Artist?.value ? plainText(meta.Artist.value) : '';
        const licence = meta?.LicenseShortName?.value ?? meta?.License?.value ?? '';
        if (!artist && !licence) { known[name] = null; continue; }
        known[name] = {
          artist: artist || 'Unknown photographer',
          licence: plainText(licence) || 'see file page',
          licenceUrl: meta?.LicenseUrl?.value ?? null,
          page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name)}`,
        };
      }
      // Files the API did not mention at all are settled too: nothing to credit.
      for (const n of batch) if (!seen.has(n) && known[n] === undefined) known[n] = null;
    } catch {
      break; // network trouble: keep the rest for the next run
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  if (todo.length) {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(file, JSON.stringify(known));
  }

  const out = new Map<string, Credit>();
  for (const [name, urlList] of byFile) {
    const credit = known[name];
    if (credit) for (const u of urlList) out.set(u, credit);
  }
  return out;
}

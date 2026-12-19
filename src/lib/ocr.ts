/**
 * Reading text out of a screenshot, in the browser.
 *
 * Tesseract is fetched from a CDN the first time someone scans something, rather than
 * bundled: it and its language data are several megabytes, and almost nobody who opens
 * the app will scan anything. Loading it on demand keeps the app's own download the
 * size it was. Measured on a roster screenshot, recognition takes a second or two.
 *
 * Web only. The app runs as a page on a phone's home screen, so that is where this is
 * used; on a native build the caller is told plainly rather than left waiting.
 */

const CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

interface TesseractLike {
  recognize: (image: string, lang: string) => Promise<{ data: { text: string } }>;
}

declare global {
  // eslint-disable-next-line no-var
  var Tesseract: TesseractLike | undefined;
}

let loading: Promise<TesseractLike | null> | null = null;

function load(): Promise<TesseractLike | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (loading) return loading;
  loading = new Promise<TesseractLike | null>((resolve) => {
    const tag = document.createElement('script');
    tag.src = CDN;
    tag.async = true;
    tag.onload = () => resolve(globalThis.Tesseract ?? null);
    tag.onerror = () => {
      loading = null; // a failed load should not poison the next attempt
      resolve(null);
    };
    document.head.appendChild(tag);
  });
  return loading;
}

export function canScan(): boolean {
  return typeof document !== 'undefined';
}

/** The text in an image, or null when the reader could not be loaded. */
export async function readImageText(dataUrl: string): Promise<string | null> {
  const t = await load();
  if (!t) return null;
  try {
    const out = await t.recognize(dataUrl, 'eng');
    return out.data.text ?? '';
  } catch {
    return null;
  }
}

/**
 * Ask for a picture and hand back a data URL.
 *
 * A file input is used rather than a camera API because on a phone it offers the photo
 * library and the camera both, which is what someone with a screenshot already saved
 * actually wants.
 */
export function pickImage(): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

/** Watch for an image pasted onto the page. Returns an unsubscribe. */
export function onPastedImage(handler: (dataUrl: string) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const listener = (e: ClipboardEvent) => {
    const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    e.preventDefault();
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === 'string') handler(reader.result); };
    reader.readAsDataURL(file);
  };
  document.addEventListener('paste', listener);
  return () => document.removeEventListener('paste', listener);
}

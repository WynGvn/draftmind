// The markup shown the instant index.html parses, before any JavaScript has run.
//
// It exists because the exported site is a single-page app: between the browser painting
// the document and React mounting there is a window of a second or more on a phone, and
// without this the user stares at a blank page. Everything here is inline — no stylesheet,
// no webfont, no separate image request — so it paints on the first frame.
//
// The mark used to be hand-drawn SVG with the letters FS set in live text, which was a
// mistake with an obvious symptom: a webfont cannot have loaded on the frame before any
// request has finished, so the brand appeared in whatever the browser had lying around —
// Impact, usually. The real icon has the lettering baked into the artwork, so it cannot
// fall back to anything. It is inlined at 168px as WebP, about 4.7KB of base64, which is
// small enough to sit in the HTML and arrive with it.
//
// If assets/icon.png is ever redrawn, regenerate assets/boot-mark.webp from it.
//
// The app removes #fs-boot once it mounts (see src/app/_layout.tsx); the timers below are
// the fallback for when it never does.
import { readFile } from 'node:fs/promises';

const markData = `data:image/webp;base64,${(await readFile(new URL('../assets/boot-mark.webp', import.meta.url))).toString('base64')}`;

export const BOOT_BG = '#0D1522';

/*
  No font is named anywhere below. Naming the app's own face would be asking for the
  fallback again; a system stack is what the browser already has, so the shell looks
  deliberate at the moment it appears rather than approximate.
*/
const SYSTEM = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";

export const bootScreen = `
<div id="fs-boot" role="status" aria-live="polite" aria-label="Loading Fantasy Scout">
  <div class="fs-boot-in">
    <img class="fs-mark" src="${markData}" width="104" height="104" alt="" aria-hidden="true">
    <div class="fs-word">FANTASY SCOUT</div>
    <div class="fs-bar"><i></i></div>
    <div class="fs-note" id="fs-boot-note">Loading your board</div>
  </div>
</div>`;

export const bootStyles = `
#fs-boot{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;
  background:${BOOT_BG};transition:opacity .32s ease;}
#fs-boot.fs-done{opacity:0;pointer-events:none;}
.fs-boot-in{display:flex;flex-direction:column;align-items:center;}
.fs-mark{display:block;border-radius:23px;animation:fs-rise .5s cubic-bezier(.2,.7,.3,1) both;}
.fs-word{margin-top:18px;color:#F0F3F8;font-family:${SYSTEM};
  font-size:16px;font-weight:700;letter-spacing:3.2px;animation:fs-rise .5s .07s cubic-bezier(.2,.7,.3,1) both;}
.fs-bar{margin-top:22px;width:168px;height:3px;border-radius:2px;background:#212E49;overflow:hidden;}
.fs-bar i{display:block;width:40%;height:100%;border-radius:2px;background:#5B9DFF;animation:fs-slide 1.15s ease-in-out infinite;}
.fs-note{margin-top:13px;color:#8E9BB3;font-family:${SYSTEM};font-size:13px;}
.fs-note a{color:#5B9DFF;}
@keyframes fs-rise{from{opacity:0;transform:translateY(9px) scale(.97)}to{opacity:1;transform:none}}
@keyframes fs-slide{0%{transform:translateX(-105%)}100%{transform:translateX(320%)}}
@media (prefers-reduced-motion:reduce){.fs-mark,.fs-word{animation:none}.fs-bar i{width:100%;animation:none}}`;

// Two timers, and both tell the truth. At 9s the wait is unusual but the app may still be
// coming, so say so. At 22s something is wrong — a failed chunk, a dead network — and a
// spinner that keeps spinning is a lie, so offer the one thing that helps.
export const bootScript = `
(function(){
  var n=document.getElementById('fs-boot-note');
  var slow=setTimeout(function(){ if(n) n.textContent='Still loading — first visit takes a moment'; },9000);
  var dead=setTimeout(function(){ if(n) n.innerHTML='This is taking longer than it should. <a href="javascript:location.reload()">Reload</a>'; },22000);
  window.__fsBootDone=function(){
    clearTimeout(slow); clearTimeout(dead);
    var el=document.getElementById('fs-boot'); if(!el) return;
    el.className='fs-done';
    setTimeout(function(){ el.remove(); },340);
  };
})();`;

// The markup shown the instant index.html parses, before any JavaScript has run.
//
// It exists because the exported site is a single-page app: between the browser painting
// the document and React mounting there is a window of a second or more on a phone, and
// without this the user stares at a blank page. Everything here is inline — no stylesheet,
// no webfont, no image request — so it paints on the first frame. The mark is drawn as
// SVG rather than linked or base64'd: the real logo is 51KB as a data URI, which is more
// than the rest of the shell put together and would arrive after the thing it is meant to
// cover. The app removes #fs-boot once it mounts (see src/app/_layout.tsx); the timers
// below are the fallback for when it never does.

export const BOOT_BG = '#0B131E';

export const bootScreen = `
<div id="fs-boot" role="status" aria-live="polite" aria-label="Loading Fantasy Scout">
  <div class="fs-boot-in">
    <svg class="fs-mark" viewBox="0 0 120 128" width="116" height="124" aria-hidden="true">
      <defs>
        <linearGradient id="fsRim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFFFFF"/><stop offset="0.5" stop-color="#CBD5E1"/><stop offset="1" stop-color="#8E9CB0"/>
        </linearGradient>
        <linearGradient id="fsGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FBBF24"/><stop offset="1" stop-color="#D97706"/>
        </linearGradient>
        <linearGradient id="fsLens" x1="0.15" y1="0" x2="0.6" y2="1">
          <stop offset="0" stop-color="#26354B"/><stop offset="1" stop-color="#0A1119"/>
        </linearGradient>
      </defs>
      <!-- Crown first, so the lens laps over its feet the way it does in the mark. -->
      <path d="M24 36 L27 4 L41 19 L53 0 L65 19 L79 4 L82 36 Z" fill="url(#fsGold)"/>
      <rect x="76" y="86" width="14" height="40" rx="7" fill="url(#fsRim)" transform="rotate(-45 83 106)"/>
      <circle cx="53" cy="68" r="36" fill="url(#fsLens)" stroke="url(#fsRim)" stroke-width="7"/>
      <text x="53" y="68" fill="#F8FAFC" font-family="Archivo, Impact, 'Arial Black', system-ui, sans-serif"
            font-size="38" font-weight="900" letter-spacing="-1"
            text-anchor="middle" dominant-baseline="central" transform="skewX(-8)" dx="9.6">FS</text>
    </svg>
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
.fs-mark{animation:fs-rise .5s cubic-bezier(.2,.7,.3,1) both;}
.fs-word{margin-top:18px;color:#F8FAFC;font-family:Archivo,system-ui,-apple-system,'Segoe UI',sans-serif;
  font-size:17px;font-weight:800;letter-spacing:3.4px;animation:fs-rise .5s .07s cubic-bezier(.2,.7,.3,1) both;}
.fs-bar{margin-top:22px;width:168px;height:3px;border-radius:2px;background:#1C2938;overflow:hidden;}
.fs-bar i{display:block;width:40%;height:100%;border-radius:2px;background:#10B981;animation:fs-slide 1.15s ease-in-out infinite;}
.fs-note{margin-top:13px;color:#94A3B8;font-family:Archivo,system-ui,-apple-system,'Segoe UI',sans-serif;font-size:13px;}
.fs-note a{color:#10B981;}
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

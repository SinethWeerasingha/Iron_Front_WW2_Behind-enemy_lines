/* IRON FRONT: WW2 — entry point. Starts the game, registers the service worker (offline play + safe updates),
 * and wires the PWA install prompt. The service worker only registers over HTTPS or localhost. */
(function (IF) {
  'use strict';

  function fatal(e) {
    console.error(e);
    const t = document.getElementById('loadtext');
    if (t) t.textContent = 'Something went wrong while starting: ' + (e && e.message ? e.message : e) + '. Try reloading the page.';
  }

  window.addEventListener('DOMContentLoaded', () => {
    try { IF.Game.init(); } catch (e) { fatal(e); }
  });

  window.addEventListener('error', (ev) => {
    if (IF.Game && IF.Game.state === 'loading') fatal(ev.error || ev.message);
  });

  // ---- PWA install prompt ----
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    IF.UI.installEvt = e;
  });
  window.addEventListener('appinstalled', () => { IF.UI.installEvt = null; IF.UI.refreshInstall(); IF.UI.flash('Installed. Launch it from your apps.'); });

  // ---- service worker (relative path keeps it working under a GitHub Pages project URL) ----
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) {
    let updating = false;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            // a new version finished installing while an old one controls the page: offer the update
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              IF.UI.updateToast(() => { updating = true; nw.postMessage('SKIP_WAITING'); });
            }
          });
        });
      }).catch(() => { /* offline support is optional; the game still runs */ });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
  }
})(window.IF = window.IF || {});

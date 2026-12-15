/* Sandfall as an installable app.
 *
 * 1. Registers the service worker (sw.js), which caches the game so it
 *    loads offline. Service workers only run over https or on localhost.
 * 2. Shows the install button when the game can be installed:
 *    - Chrome, Edge and Android fire `beforeinstallprompt`; we keep it and
 *      show the browser's own install dialog when the button is tapped.
 *    - iPhone and iPad have no install prompt, so the button opens short
 *      "Add to Home Screen" instructions instead.
 * 3. Hides it all when the game is already running as an installed app.
 */
(() => {
  'use strict';
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* the game still works without it */ });
    });
  }

  // Count visits with Vercel Web Analytics (no cookies, nothing personal stored).
  // This file is left out of the Cozy Hill app, so the app has no tracking.
  // It also waits while an old-address visit is being moved (move-home.js).
  if (location.protocol === 'https:' && !window.SANDFALL_MOVING) {
    const analytics = document.createElement('script');
    analytics.defer = true;
    analytics.src = '/_vercel/insights/script.js';
    document.head.append(analytics);
  }

  const installBtn = document.getElementById('installBtn');
  const sheet = document.getElementById('installSheet');
  const installed = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if (installed) {
    document.documentElement.classList.add('installed');
    return;
  }

  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS reports as a Mac
  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();          // we'll show it from our own button instead
    deferredPrompt = e;
    installBtn.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installBtn.hidden = true;
  });
  if (isIOS && secure) installBtn.hidden = false;

  installBtn.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      installBtn.hidden = true;
    } else {
      sheet.hidden = false;
    }
  });
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet || e.target.closest('[data-close]')) sheet.hidden = true;
  });
})();

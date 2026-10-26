/* Brick & Decor PWA v0.18.6.1 — remove public campaign query parameters.
   This runs synchronously in <head> before any application boot code.
   Only tracking keys (utm_*) are removed. Never touch authentication
   fragments (#access_token...), public signing tokens (?sign / ?docsign),
   other app query parameters, or the current history entry state. */
(function () {
  'use strict';
  try {
    var url = new URL(window.location.href);
    var removed = false;
    Array.from(url.searchParams.keys()).forEach(function (key) {
      if (/^utm_/i.test(key)) {
        url.searchParams.delete(key);
        removed = true;
      }
    });
    if (removed) {
      window.history.replaceState(
        window.history.state,
        '',
        url.pathname + url.search + url.hash
      );
    }
  } catch (_) {
    // URL cleanup is non-essential and must never block login or signing.
  }
})();

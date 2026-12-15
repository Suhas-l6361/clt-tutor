/**
 * Google tag (gtag.js) — Google Ads on public marketing pages.
 * Tag ID: AW-762412452
 * Loaded from site-protection.js (public) and directly on key pages.
 */
(function () {
  'use strict';

  var CLAT_GOOGLE_TAG_IDS = ['AW-762412452'];

  function splitIds(raw) {
    return String(raw || '')
      .split(/[,;\s]+/)
      .map(function (s) {
        return s.trim();
      })
      .filter(function (id) {
        return id && /^(AW-|G-|GTM-)/i.test(id);
      });
  }

  try {
    var meta = document.querySelector('meta[name="google-ads-id"]');
    if (meta) {
      var fromMeta = splitIds(meta.getAttribute('content'));
      if (fromMeta.length) CLAT_GOOGLE_TAG_IDS = fromMeta;
    }
  } catch (e) {}

  try {
    var scripts = document.querySelectorAll('script[data-protection-mode="public"]');
    for (var i = 0; i < scripts.length; i++) {
      var fromAttr = splitIds(scripts[i].getAttribute('data-google-tag'));
      if (fromAttr.length) {
        CLAT_GOOGLE_TAG_IDS = fromAttr;
        break;
      }
    }
  } catch (e2) {}

  var ids = CLAT_GOOGLE_TAG_IDS;
  if (!ids.length || window.__clatGoogleTagQueued) return;
  window.__clatGoogleTagQueued = true;

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = window.gtag || gtag;

  gtag('js', new Date());
  ids.forEach(function (id) {
    gtag('config', id);
  });

  var primary = ids[0];
  var s = document.createElement('script');
  s.async = true;
  // Standard Google Ads / Google tag loader (Ads detects this reliably).
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(primary);
  (document.head || document.documentElement).appendChild(s);
})();

/**
 * OpenAI Ads pixel — public marketing pages only.
 * Pixel ID: VFsyhC4RAcSg3nbBkgCF5G
 * Loaded once from site-protection.js when data-protection-mode="public".
 */
(function (w, d, s, u) {
  'use strict';
  if (w.oaiq) return;
  var q = function () {
    q.q.push(arguments);
  };
  q.q = [];
  w.oaiq = q;
  var j = d.createElement(s);
  j.async = 1;
  j.src = u;
  var f = d.getElementsByTagName(s)[0];
  if (f && f.parentNode) {
    f.parentNode.insertBefore(j, f);
  } else {
    (d.head || d.documentElement).appendChild(j);
  }
  w.oaiq('init', {
    pixelId: 'VFsyhC4RAcSg3nbBkgCF5G',
    debug: false
  });
})(window, document, 'script', 'https://bzrcdn.openai.com/sdk/oaiq.min.js');

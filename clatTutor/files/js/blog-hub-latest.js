/**
 * blog.html — optional live CRM hydrate.
 * Featured card stays on its dedicated article page unless data-live-feature="1".
 */
(function () {
  'use strict';

  function clearSlot(slot) {
    if (!slot) return;
    slot.hidden = true;
    slot.innerHTML = '';
  }

  function init() {
    var BC = window.BlogContent;
    if (!BC) return;

    var card = document.getElementById('blog-hero-card');
    var image1 = document.getElementById('blog-live-image-1');
    var image2 = document.getElementById('blog-live-image-2');
    var tableBox = document.getElementById('blog-live-table');
    clearSlot(image1);
    clearSlot(image2);
    clearSlot(tableBox);

    // New hub uses dedicated pages per click — do not replace featured strategy card.
    if (!card || card.getAttribute('data-live-feature') !== '1') return;

    var loadBlog =
      typeof BC.fetchLatestBlog === 'function' ? BC.fetchLatestBlog : BC.fetchFeaturedBlog;
    if (typeof loadBlog !== 'function') return;

    loadBlog()
      .then(function (row) {
        if (!row || !row.blog) return;
        var parsed = BC.parseBlogText(row.blog);
        var dateLabel = BC.formatDisplayDate(row.created_at);
        var href =
          (window.APP_CONFIG && window.APP_CONFIG.BLOG_HTML_URL) ||
          'html_files/blog-latest.html';
        if (/^https?:\/\/[^/]*amazonaws\.com/i.test(href)) {
          href = 'html_files/blog-latest.html';
        }
        if (
          /^https?:\/\/(?:www\.)?clatutor\.com$/i.test(window.location.origin) &&
          !/^https?:\/\//i.test(href)
        ) {
          href =
            window.location.origin.replace(/\/$/, '') +
            '/' +
            String(href).replace(/^\/+/, '');
        }

        card.href = href;
        card.setAttribute('data-live-blog-id', String(row.id != null ? row.id : ''));

        var tag = document.getElementById('blog-hero-tag');
        if (tag) tag.textContent = 'Featured · ' + dateLabel;

        var title = document.getElementById('blog-hero-title');
        if (title) title.textContent = parsed.title;

        var excerpt = document.getElementById('blog-hero-excerpt');
        if (excerpt) {
          excerpt.textContent =
            parsed.subtitle && parsed.excerpt === parsed.subtitle
              ? parsed.subtitle
              : parsed.excerpt || '';
        }

        var meta = document.getElementById('blog-hero-meta');
        if (meta) meta.textContent = dateLabel + ' · CLATutor Team';
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

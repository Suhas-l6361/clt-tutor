/**
 * blog.html — replace featured hero with the latest CRM blog post (always newest).
 */
(function () {
  'use strict';

  function init() {
    var BC = window.BlogContent;
    if (!BC || typeof BC.fetchLatestBlog !== 'function') return;

    var card = document.getElementById('blog-hero-card');
    if (!card) return;

    BC.fetchLatestBlog()
      .then(function (row) {
        if (!row || !row.blog) return;
        var parsed = BC.parseBlogText(row.blog);
        var dateLabel = BC.formatDisplayDate(row.created_at);
        var href = 'html_files/blog-latest.html';

        card.href = href;

        var tag = document.getElementById('blog-hero-tag');
        if (tag) {
          tag.innerHTML =
            '<i class="fa-solid fa-star" aria-hidden="true"></i> New · ' +
            BC.escapeHtml(dateLabel);
        }

        var title = document.getElementById('blog-hero-title');
        if (title) title.textContent = parsed.title;

        var excerpt = document.getElementById('blog-hero-excerpt');
        if (excerpt) {
          var ex = parsed.excerpt || '';
          if (parsed.subtitle && parsed.excerpt === parsed.subtitle) {
            // keep subtitle as short deck; pull a longer line if available
            excerpt.textContent = parsed.subtitle;
          } else {
            excerpt.textContent = ex;
          }
        }

        var meta = document.getElementById('blog-hero-meta');
        if (meta) {
          meta.innerHTML =
            '<i class="fa-regular fa-clock" aria-hidden="true"></i> ' +
            BC.escapeHtml(dateLabel) +
            ' · CLATutor Team';
        }

        var go = document.getElementById('blog-hero-go');
        if (go) go.textContent = 'Read article →';
      })
      .catch(function () {
        // Keep static fallback card if API is empty / unreachable
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

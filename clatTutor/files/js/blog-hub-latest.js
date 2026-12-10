/**
 * blog.html — latest CRM post layout (vertical only):
 *   1) first image
 *   2) title / info card
 *   3) second image
 *   4) any extra images (still one under another)
 *   5) table preview
 */
(function () {
  'use strict';

  function clearSlot(slot) {
    if (!slot) return;
    slot.hidden = true;
    slot.innerHTML = '';
  }

  function makeShot(src, alt, eager) {
    var fig = document.createElement('figure');
    fig.className = 'blog-live__shot';
    var img = document.createElement('img');
    img.src = src;
    img.alt = alt || '';
    img.loading = eager ? 'eager' : 'lazy';
    img.decoding = 'async';
    fig.appendChild(img);
    return fig;
  }

  function fillOne(slot, src, alt) {
    if (!slot) return;
    if (!src) {
      clearSlot(slot);
      return;
    }
    slot.hidden = false;
    slot.innerHTML = '';
    slot.appendChild(makeShot(src, alt, true));
  }

  function init() {
    var BC = window.BlogContent;
    if (!BC) return;
    // Always show the absolute newest CRM post. Image inheritance (if newest has none)
    // is handled inside fetchLatestBlog / fetchFeaturedBlog — never hide new text.
    var loadBlog =
      typeof BC.fetchLatestBlog === 'function' ? BC.fetchLatestBlog : BC.fetchFeaturedBlog;
    if (typeof loadBlog !== 'function') return;

    var card = document.getElementById('blog-hero-card');
    var image1 = document.getElementById('blog-live-image-1');
    var image2 = document.getElementById('blog-live-image-2');
    var tableBox = document.getElementById('blog-live-table');
    if (!card) return;

    loadBlog()
      .then(function (row) {
        if (!row || !row.blog) return;
        var parsed = BC.parseBlogText(row.blog);
        var dateLabel = BC.formatDisplayDate(row.created_at);
        // Direct SSR HTML (no JS) so Google / ChatGPT can read the article.
        // Never fall back to an amazonaws URL — readers should stay on clatutor.com.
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
        var images = BC.normalizeImgUrl(row.img_url);

        card.href = href;
        card.setAttribute('data-live-blog-id', String(row.id != null ? row.id : ''));
        card.classList.add('blog-live__story--ready');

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
          excerpt.textContent =
            parsed.subtitle && parsed.excerpt === parsed.subtitle
              ? parsed.subtitle
              : parsed.excerpt || '';
        }

        var meta = document.getElementById('blog-hero-meta');
        if (meta) {
          meta.innerHTML =
            '<i class="fa-regular fa-clock" aria-hidden="true"></i> ' +
            BC.escapeHtml(dateLabel) +
            ' · CLATutor Team';
        }

        var go = document.getElementById('blog-hero-go');
        if (go) go.textContent = 'Read full article →';

        // Never put two images in the same slot
        fillOne(
          image1,
          images[0] ? BC.resolveBlogImageUrl(images[0]) : '',
          parsed.title || ''
        );

        if (image2) {
          image2.innerHTML = '';
          if (images.length > 1) {
            image2.hidden = false;
            images.slice(1).forEach(function (item, idx) {
              var src = BC.resolveBlogImageUrl(item);
              if (!src) return;
              image2.appendChild(makeShot(src, parsed.title || '', idx === 0));
            });
          } else {
            clearSlot(image2);
          }
        }

        if (tableBox && typeof BC.extractTablesHtml === 'function') {
          var tablesHtml = BC.extractTablesHtml(row.blog, 1, { explicitOnly: true });
          if (tablesHtml) {
            tableBox.hidden = false;
            tableBox.innerHTML =
              '<div class="blog-live__table-head">' +
              '<h3>At a glance</h3>' +
              '<a href="' +
              href +
              '">Open full article →</a>' +
              '</div>' +
              tablesHtml;
          } else {
            tableBox.hidden = true;
            tableBox.innerHTML = '';
          }
        }
      })
      .catch(function () {
        // Keep static fallback if API unreachable
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

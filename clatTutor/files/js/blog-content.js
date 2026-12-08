/**
 * Shared blog helpers — fetch latest CRM post + turn pasted text into HTML.
 * Paste format (CRM Blog box):
 *   line 1 = title
 *   line 2 = subtitle / deck
 *   then body (paragraphs, tab tables, • bullets, FAQ)
 *
 * Explicit tables (recommended when pasting from Word):
 *   (Table Start)
 *   header\tcol2\tcol3
 *   row\t...\t...
 *   (Table Ends)
 * Markers are never shown on the public Blog pages.
 */
(function (global) {
  'use strict';

  function apiUrl() {
    var c = global.APP_CONFIG || {};
    return c.BLOG_API ? String(c.BLOG_API).trim() : '';
  }

  function blogBucket() {
    var c = global.APP_CONFIG || {};
    return c.BLOG_S3_BUCKET ? String(c.BLOG_S3_BUCKET).trim() : 'blog-image-clatutor';
  }

  function blogRegion() {
    var c = global.APP_CONFIG || {};
    return c.BLOG_S3_REGION ? String(c.BLOG_S3_REGION).trim() : 'ap-south-1';
  }

  function normalizeImgUrl(value) {
    if (value == null || value === '') return [];
    var parsed = value;
    if (typeof value === 'string') {
      var t = value.trim();
      if (!t) return [];
      if (t.charAt(0) === '[') {
        try {
          parsed = JSON.parse(t);
        } catch (_) {
          return [t];
        }
      } else {
        return [t];
      }
    }
    if (!Array.isArray(parsed)) {
      if (parsed && typeof parsed === 'object') {
        var one = String(parsed.url || parsed.fileUrl || parsed.key || '').trim();
        return one ? [one] : [];
      }
      return [];
    }
    return parsed
      .map(function (item) {
        if (item == null) return '';
        if (typeof item === 'object') {
          return String(item.url || item.fileUrl || item.key || '').trim();
        }
        return String(item).trim();
      })
      .filter(Boolean);
  }

  function resolveBlogImageUrl(keyOrUrl) {
    var s = String(keyOrUrl || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    var key = s.replace(/^\/+/, '');
    var bucket = blogBucket();
    var region = blogRegion();
    var encoded = key
      .split('/')
      .map(function (part) {
        return encodeURIComponent(part);
      })
      .join('/');
    if (region === 'us-east-1') {
      return 'https://' + bucket + '.s3.amazonaws.com/' + encoded;
    }
    return 'https://' + bucket + '.s3.' + region + '.amazonaws.com/' + encoded;
  }

  function renderImageFiguresHtml(list, startIndex) {
    var html = '';
    (list || []).forEach(function (item, idx) {
      var src = resolveBlogImageUrl(item);
      if (!src) return;
      html +=
        '<figure class="blog-article__figure">' +
        '<img src="' +
        escapeHtml(src) +
        '" alt="" loading="' +
        (startIndex + idx === 0 ? 'eager' : 'lazy') +
        '" decoding="async" />' +
        '</figure>';
    });
    return html;
  }

  function renderImagesHtml(imgUrl) {
    var list = normalizeImgUrl(imgUrl);
    if (!list.length) return '';
    return (
      '<div class="blog-article__gallery" data-count="' +
      list.length +
      '">' +
      renderImageFiguresHtml(list, 0) +
      '</div>'
    );
  }

  /** First image only — use above article body. */
  function renderFirstImageHtml(imgUrl) {
    var list = normalizeImgUrl(imgUrl);
    if (!list.length) return '';
    return (
      '<div class="blog-article__gallery blog-article__gallery--lead" data-count="1">' +
      renderImageFiguresHtml(list.slice(0, 1), 0) +
      '</div>'
    );
  }

  /** Remaining images — use below article body. */
  function renderRestImagesHtml(imgUrl) {
    var list = normalizeImgUrl(imgUrl).slice(1);
    if (!list.length) return '';
    return (
      '<div class="blog-article__gallery blog-article__gallery--tail" data-count="' +
      list.length +
      '">' +
      renderImageFiguresHtml(list, 1) +
      '</div>'
    );
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function linkify(escaped) {
    return escaped
      .replace(
        /(https?:\/\/[^\s<]+)/g,
        '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
      )
      .replace(
        /\b(slat-test\.org|consortiumofnlus\.ac\.in|nationallawuniversitydelhi\.in)\b/g,
        '<a href="https://$1" target="_blank" rel="noopener noreferrer">$1</a>'
      );
  }

  function formatDisplayDate(raw) {
    var d = raw ? new Date(raw) : new Date();
    if (Number.isNaN(d.getTime())) d = new Date();
    try {
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch (_) {
      return d.toISOString().slice(0, 10);
    }
  }

  function formatIsoDate(raw) {
    var d = raw ? new Date(raw) : new Date();
    if (Number.isNaN(d.getTime())) d = new Date();
    return d.toISOString().slice(0, 10);
  }

  function splitLines(text) {
    return String(text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map(function (l) {
        return l.replace(/\s+$/g, '');
      });
  }

  function isTableStartMarker(line) {
    return /^\(\s*table\s*start\s*\)$/i.test(String(line || '').trim());
  }

  function isTableEndMarker(line) {
    return /^\(\s*table\s*ends?\s*\)$/i.test(String(line || '').trim());
  }

  function splitTableCells(line) {
    var raw = String(line == null ? '' : line).replace(/\r/g, '');
    if (!raw.trim()) return [];
    var parts;
    if (raw.indexOf('\t') !== -1) {
      parts = raw.split('\t');
    } else if (raw.indexOf('|') !== -1) {
      parts = raw.split('|');
      // Allow leading/trailing pipes: | a | b | → ["", "a", "b", ""] then trim empties at ends only
      if (parts.length && !String(parts[0]).trim()) parts = parts.slice(1);
      if (parts.length && !String(parts[parts.length - 1]).trim()) parts = parts.slice(0, -1);
    } else if (/\s{2,}/.test(raw)) {
      parts = raw.split(/\s{2,}/);
    } else {
      parts = [raw];
    }
    return parts.map(function (c) {
      return String(c == null ? '' : c).trim();
    });
  }

  function isTableLine(line) {
    var cells = splitTableCells(line);
    return cells.length >= 2;
  }

  function isBulletLine(line) {
    return /^[•\-\*]\s+/.test(line) || /^\d+\.\s+\S/.test(line);
  }

  function isHeadingLine(line, next) {
    if (!line || line.length > 110) return false;
    if (isTableStartMarker(line) || isTableEndMarker(line)) return false;
    if (/^[•\-\*]/.test(line)) return false;
    if (isTableLine(line)) return false;
    if (/^Deadline check:/i.test(line)) return false;
    if (/^Exam details are based/i.test(line)) return false;
    if (/^Sources:/i.test(line)) return false;
    if (/^Ready to start/i.test(line)) return false;
    var lower = line.toLowerCase();
    if (lower === 'frequently asked questions' || lower.indexOf('frequently asked questions') === 0) {
      return true;
    }
    if (/^[A-Z0-9]/.test(line) && !/[.!?]$/.test(line) && line.split(' ').length <= 14) {
      if (next && (isTableLine(next) || isBulletLine(next) || !next.trim())) return true;
      if (!/[a-z]{20,}/.test(line) && line.length < 80) return true;
    }
    return false;
  }

  function parseBlogText(raw) {
    var lines = splitLines(raw);
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();

    var title = lines.length ? lines[0].trim() : 'Blog post';
    var subtitle = '';
    var bodyLines = lines.slice(1);
    if (
      bodyLines.length &&
      bodyLines[0].trim() &&
      !isTableLine(bodyLines[0]) &&
      !isTableStartMarker(bodyLines[0]) &&
      bodyLines[0].length < 120
    ) {
      subtitle = bodyLines[0].trim();
      bodyLines = bodyLines.slice(1);
    }

    var excerpt = subtitle;
    if (!excerpt) {
      for (var i = 0; i < bodyLines.length; i++) {
        var t = bodyLines[i].trim();
        if (
          t &&
          !isTableStartMarker(t) &&
          !isTableEndMarker(t) &&
          !isTableLine(t) &&
          !isBulletLine(t) &&
          !isHeadingLine(t, bodyLines[i + 1])
        ) {
          excerpt = t.length > 180 ? t.slice(0, 177) + '…' : t;
          break;
        }
      }
    }

    return {
      title: title,
      subtitle: subtitle,
      excerpt: excerpt || title,
      bodyLines: bodyLines,
    };
  }

  function renderTable(rows) {
    if (!rows.length) return '';
    // Pad short rows to header width so mobile data-labels stay aligned
    var colCount = 0;
    rows.forEach(function (row) {
      if (row.length > colCount) colCount = row.length;
    });
    var normalized = rows.map(function (row) {
      var copy = row.slice();
      while (copy.length < colCount) copy.push('');
      return copy;
    });
    var headers = normalized[0];
    var html =
      '<div class="blog-table-wrap" role="region" aria-label="Comparison table" tabindex="0">' +
      '<table class="blog-table"><thead><tr>';
    headers.forEach(function (cell) {
      html += '<th scope="col">' + linkify(escapeHtml(cell || '')) + '</th>';
    });
    html += '</tr></thead><tbody>';
    for (var r = 1; r < normalized.length; r++) {
      html += '<tr>';
      normalized[r].forEach(function (cell, idx) {
        var label = headers[idx] || 'Column ' + (idx + 1);
        if (idx === 0) {
          html +=
            '<th scope="row" data-label="' +
            escapeHtml(label) +
            '">' +
            linkify(escapeHtml(cell || '')) +
            '</th>';
        } else {
          html +=
            '<td data-label="' +
            escapeHtml(label) +
            '">' +
            linkify(escapeHtml(cell || '')) +
            '</td>';
        }
      });
      html += '</tr>';
    }
    html += '</tbody></table></div>';
    return html;
  }

  function renderBodyHtml(parsed) {
    var lines = parsed.bodyLines || [];
    var html = '';
    var i = 0;
    var inFaq = false;

    if (parsed.subtitle) {
      html += '<h2>' + escapeHtml(parsed.subtitle) + '</h2>';
    }

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Explicit Word-friendly table block: (Table Start) … (Table Ends)
      if (isTableStartMarker(trimmed)) {
        var markedRows = [];
        i += 1;
        while (i < lines.length) {
          var blockLine = lines[i];
          var blockTrim = blockLine.trim();
          if (isTableEndMarker(blockTrim)) {
            i += 1;
            break;
          }
          if (!blockTrim) {
            i += 1;
            continue;
          }
          var blockCells = splitTableCells(blockLine);
          if (blockCells.length) markedRows.push(blockCells);
          i += 1;
        }
        if (markedRows.length) html += renderTable(markedRows);
        continue;
      }

      // Stray end marker — never show it
      if (isTableEndMarker(trimmed)) {
        i += 1;
        continue;
      }

      if (/^Exam details are based/i.test(trimmed)) {
        html +=
          '<p class="blog-article__disclaimer">' + linkify(escapeHtml(trimmed)) + '</p>';
        i += 1;
        continue;
      }

      if (/^Deadline check:/i.test(trimmed)) {
        html +=
          '<p class="blog-article__note"><strong>Deadline check:</strong> ' +
          linkify(escapeHtml(trimmed.replace(/^Deadline check:\s*/i, ''))) +
          '</p>';
        i += 1;
        continue;
      }

      if (trimmed.toLowerCase().indexOf('frequently asked questions') === 0) {
        html += '<h2>Frequently asked questions</h2>';
        inFaq = true;
        i += 1;
        continue;
      }

      if (inFaq) {
        var qMatch = trimmed.match(/^(.+\?)\s+(.+)$/);
        if (qMatch) {
          html +=
            '<div class="blog-faq"><p class="blog-faq__q">' +
            escapeHtml(qMatch[1]) +
            '</p><p class="blog-faq__a">' +
            linkify(escapeHtml(qMatch[2])) +
            '</p></div>';
          i += 1;
          continue;
        }
        if (/\?$/.test(trimmed) && i + 1 < lines.length && lines[i + 1].trim()) {
          html +=
            '<div class="blog-faq"><p class="blog-faq__q">' +
            escapeHtml(trimmed) +
            '</p><p class="blog-faq__a">' +
            linkify(escapeHtml(lines[i + 1].trim())) +
            '</p></div>';
          i += 2;
          continue;
        }
      }

      if (isTableLine(line)) {
        var rows = [];
        while (i < lines.length && isTableLine(lines[i]) && !isTableStartMarker(lines[i].trim())) {
          rows.push(splitTableCells(lines[i]));
          i += 1;
        }
        html += renderTable(rows);
        continue;
      }

      if (isBulletLine(trimmed)) {
        html += '<ul>';
        while (i < lines.length && isBulletLine(lines[i].trim())) {
          var item = lines[i]
            .trim()
            .replace(/^[•\-\*]\s+/, '')
            .replace(/^\d+\.\s+/, '');
          html += '<li>' + linkify(escapeHtml(item)) + '</li>';
          i += 1;
        }
        html += '</ul>';
        continue;
      }

      var next = i + 1 < lines.length ? lines[i + 1].trim() : '';
      if (isHeadingLine(trimmed, next)) {
        html += '<h2>' + escapeHtml(trimmed) + '</h2>';
        inFaq = false;
        i += 1;
        continue;
      }

      if (/^\d+\.\t/.test(line)) {
        var parts = line.split('\t');
        var label = (parts[0] || '').replace(/\.$/, '');
        var rest = parts.slice(1).join(' ').trim();
        html +=
          '<p><strong>' +
          escapeHtml(label + '.') +
          '</strong> ' +
          linkify(escapeHtml(rest)) +
          '</p>';
        i += 1;
        continue;
      }

      html += '<p>' + linkify(escapeHtml(trimmed)) + '</p>';
      i += 1;
    }

    return html;
  }

  function sortRowsNewestFirst(rows) {
    return (rows || []).slice().sort(function (a, b) {
      var idA = parseInt(a && a.id, 10) || 0;
      var idB = parseInt(b && b.id, 10) || 0;
      if (idB !== idA) return idB - idA;
      var tA = a && a.created_at ? new Date(a.created_at).getTime() : 0;
      var tB = b && b.created_at ? new Date(b.created_at).getTime() : 0;
      return tB - tA;
    });
  }

  function pickLatestRow(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    return sortRowsNewestFirst(rows)[0] || null;
  }

  /** Newest post that actually has images (used to keep visuals when a text-only Save is newest). */
  function pickNewestImages(rows) {
    var sorted = sortRowsNewestFirst(rows);
    var i;
    for (i = 0; i < sorted.length; i++) {
      var imgs = normalizeImgUrl(sorted[i] && sorted[i].img_url);
      if (imgs.length) return imgs;
    }
    return [];
  }

  /**
   * Keep article text from the absolute newest post, but if it has no images,
   * reuse images from the newest older post that still has them.
   */
  function withInheritedImages(row, rows) {
    if (!row) return null;
    if (normalizeImgUrl(row.img_url).length) return row;
    var inherited = pickNewestImages(rows);
    if (!inherited.length) return row;
    var copy = {};
    Object.keys(row).forEach(function (k) {
      copy[k] = row[k];
    });
    copy.img_url = inherited.slice();
    return copy;
  }

  /**
   * Hub feature = absolute newest post (same as pickLatestRow), with image inheritance.
   */
  function pickFeaturedRow(rows) {
    return withInheritedImages(pickLatestRow(rows), rows);
  }

  function fetchBlogRows() {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('BLOG_API is not configured'));
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    var freshUrl = url + sep + '_=' + Date.now();
    return fetch(freshUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }).then(function (res) {
      return res.json().then(function (j) {
        if (!res.ok) {
          throw new Error((j && j.message) || 'Failed to load blog');
        }
        return Array.isArray(j) ? j : [];
      });
    });
  }

  function fetchLatestBlog() {
    return fetchBlogRows().then(function (rows) {
      return withInheritedImages(pickLatestRow(rows), rows);
    });
  }

  function fetchFeaturedBlog() {
    return fetchBlogRows().then(pickFeaturedRow);
  }

  /**
   * Pull table HTML from a raw blog post (for hub previews).
   * options.explicitOnly — only (Table Start)…(Table Ends) blocks (recommended on hub).
   */
  function extractTablesHtml(rawBlog, maxTables, options) {
    var explicitOnly = !!(options && options.explicitOnly);
    var parsed = parseBlogText(rawBlog);
    var lines = parsed.bodyLines || [];
    var html = '';
    var found = 0;
    var limit = maxTables == null ? 2 : maxTables;
    var i = 0;
    while (i < lines.length && found < limit) {
      var trimmed = String(lines[i] || '').trim();
      if (isTableStartMarker(trimmed)) {
        var markedRows = [];
        i += 1;
        while (i < lines.length) {
          var blockTrim = String(lines[i] || '').trim();
          if (isTableEndMarker(blockTrim)) {
            i += 1;
            break;
          }
          if (blockTrim) {
            var cells = splitTableCells(lines[i]);
            if (cells.length) markedRows.push(cells);
          }
          i += 1;
        }
        if (markedRows.length) {
          html += renderTable(markedRows);
          found += 1;
        }
        continue;
      }
      if (!explicitOnly && isTableLine(lines[i])) {
        var rows = [];
        while (i < lines.length && isTableLine(lines[i]) && !isTableStartMarker(String(lines[i] || '').trim())) {
          rows.push(splitTableCells(lines[i]));
          i += 1;
        }
        if (rows.length >= 2) {
          html += renderTable(rows);
          found += 1;
        }
        continue;
      }
      i += 1;
    }
    return html;
  }

  global.BlogContent = {
    apiUrl: apiUrl,
    escapeHtml: escapeHtml,
    formatDisplayDate: formatDisplayDate,
    formatIsoDate: formatIsoDate,
    parseBlogText: parseBlogText,
    renderBodyHtml: renderBodyHtml,
    fetchLatestBlog: fetchLatestBlog,
    fetchFeaturedBlog: fetchFeaturedBlog,
    normalizeImgUrl: normalizeImgUrl,
    resolveBlogImageUrl: resolveBlogImageUrl,
    renderImagesHtml: renderImagesHtml,
    renderFirstImageHtml: renderFirstImageHtml,
    renderRestImagesHtml: renderRestImagesHtml,
    extractTablesHtml: extractTablesHtml,
  };
})(window);

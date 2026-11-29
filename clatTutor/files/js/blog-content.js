/**
 * Shared blog helpers — fetch latest CRM post + turn pasted text into HTML.
 * Paste format (CRM Blog box):
 *   line 1 = title
 *   line 2 = subtitle / deck
 *   then body (paragraphs, tab tables, • bullets, FAQ)
 */
(function (global) {
  'use strict';

  function apiUrl() {
    var c = global.APP_CONFIG || {};
    return c.BLOG_API ? String(c.BLOG_API).trim() : '';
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

  function isTableLine(line) {
    return line.indexOf('\t') !== -1 && line.split('\t').length >= 2;
  }

  function isBulletLine(line) {
    return /^[•\-\*]\s+/.test(line) || /^\d+\.\s+\S/.test(line);
  }

  function isHeadingLine(line, next) {
    if (!line || line.length > 110) return false;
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
    if (bodyLines.length && bodyLines[0].trim() && !isTableLine(bodyLines[0]) && bodyLines[0].length < 120) {
      subtitle = bodyLines[0].trim();
      bodyLines = bodyLines.slice(1);
    }

    var excerpt = subtitle;
    if (!excerpt) {
      for (var i = 0; i < bodyLines.length; i++) {
        var t = bodyLines[i].trim();
        if (t && !isTableLine(t) && !isBulletLine(t) && !isHeadingLine(t, bodyLines[i + 1])) {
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
    var html = '<div class="blog-table-wrap"><table class="blog-table"><thead><tr>';
    rows[0].forEach(function (cell) {
      html += '<th>' + linkify(escapeHtml(cell)) + '</th>';
    });
    html += '</tr></thead><tbody>';
    for (var r = 1; r < rows.length; r++) {
      html += '<tr>';
      rows[r].forEach(function (cell, idx) {
        var tag = idx === 0 ? 'th' : 'td';
        html += '<' + tag + '>' + linkify(escapeHtml(cell)) + '</' + tag + '>';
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
        while (i < lines.length && isTableLine(lines[i])) {
          rows.push(
            lines[i].split('\t').map(function (c) {
              return c.trim();
            })
          );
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

  function fetchLatestBlog() {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('BLOG_API is not configured'));
    return fetch(url, { method: 'GET', headers: { Accept: 'application/json' } }).then(
      function (res) {
        return res.json().then(function (j) {
          if (!res.ok) {
            throw new Error((j && j.message) || 'Failed to load blog');
          }
          var rows = Array.isArray(j) ? j : [];
          return rows.length ? rows[0] : null;
        });
      }
    );
  }

  global.BlogContent = {
    apiUrl: apiUrl,
    escapeHtml: escapeHtml,
    formatDisplayDate: formatDisplayDate,
    formatIsoDate: formatIsoDate,
    parseBlogText: parseBlogText,
    renderBodyHtml: renderBodyHtml,
    fetchLatestBlog: fetchLatestBlog,
  };
})(window);

/**
 * CRM dashboard — Blog popup (large text box + character count + save).
 */
(function () {
  'use strict';

  function apiUrl() {
    var c = window.APP_CONFIG || {};
    return c.BLOG_API ? String(c.BLOG_API).trim() : '';
  }

  function authHeaders(extra) {
    if (window.Auth && typeof window.Auth.authHeaders === 'function') {
      return window.Auth.authHeaders(Object.assign({ Accept: 'application/json' }, extra || {}));
    }
    return Object.assign({ Accept: 'application/json' }, extra || {});
  }

  function ensureCrmAuth() {
    if (window.Auth && typeof window.Auth.isCrmApiTokenValid === 'function' && !window.Auth.isCrmApiTokenValid()) {
      var err = new Error('Session expired. Please log out and log in again.');
      err.status = 401;
      err.needsLogin = true;
      return Promise.reject(err);
    }
    return Promise.resolve();
  }

  function handleAuthFailure(err) {
    if (err && (err.status === 401 || err.needsLogin)) {
      popup('error', err.message || 'Session expired. Please log in again.');
      setTimeout(function () {
        if (window.Auth && typeof window.Auth.logout === 'function') window.Auth.logout();
        else window.location.replace('../login.html');
      }, 1200);
    }
  }

  function parseApiError(res, j, fallback) {
    var msg = (j && j.message) || fallback;
    var err = new Error(msg);
    err.status = res.status;
    err.needsLogin = res.status === 401;
    return err;
  }

  function popup(type, message) {
    if (typeof window.showFriendlyPopup === 'function') {
      window.showFriendlyPopup({ type: type, message: message, durationMs: 4000 });
      return;
    }
    alert(message);
  }

  function formatCharCount(n) {
    var count = Number(n) || 0;
    return count === 1 ? '1 character' : count.toLocaleString('en-IN') + ' characters';
  }

  function updateCharCount(textarea, countEl) {
    if (!countEl) return;
    var len = textarea && textarea.value != null ? String(textarea.value).length : 0;
    countEl.textContent = formatCharCount(len);
  }

  function fetchLatest() {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('BLOG_API is not configured'));
    return fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }).then(function (res) {
      return res.json().then(function (j) {
        if (!res.ok) throw parseApiError(res, j, 'Failed to load blog');
        var rows = Array.isArray(j) ? j : [];
        return rows.length ? rows[0] : null;
      });
    });
  }

  function saveBlog(payload) {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('BLOG_API is not configured'));
    // Always POST a new row so each Save gets a fresh created_at (public hub takes latest).
    return ensureCrmAuth().then(function () {
      return fetch(url, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ blog: payload.blog }),
      }).then(function (res) {
        return res.json().then(function (j) {
          if (!res.ok) throw parseApiError(res, j, 'Failed to save blog');
          return j;
        });
      });
    });
  }

  function initCrmBlogPanel() {
    var openBtn = document.getElementById('crm-blog-btn');
    var modal = document.getElementById('crm-blog-modal');
    if (!openBtn || !modal) return;

    var form = document.getElementById('crm-blog-form');
    var idEl = document.getElementById('crm-blog-id');
    var contentEl = document.getElementById('crm-blog-content');
    var countEl = document.getElementById('crm-blog-char-count');
    var submitBtn = document.getElementById('crm-blog-submit');
    var errEl = document.getElementById('crm-blog-error');

    function setError(msg) {
      if (!errEl) return;
      if (!msg) {
        errEl.hidden = true;
        errEl.textContent = '';
        return;
      }
      errEl.hidden = false;
      errEl.textContent = msg;
    }

    function fillForm(row) {
      if (idEl) idEl.value = row && row.id != null ? String(row.id) : '';
      if (contentEl) contentEl.value = row && row.blog != null ? String(row.blog) : '';
      updateCharCount(contentEl, countEl);
    }

    function open() {
      setError('');
      fillForm(null);
      modal.hidden = false;
      openBtn.setAttribute('aria-expanded', 'true');
      document.body.classList.add('crm-batch-modal-open');
      if (contentEl) {
        try {
          contentEl.focus();
        } catch (_) {}
      }
      fetchLatest()
        .then(function (row) {
          if (row) fillForm(row);
        })
        .catch(function (err) {
          setError(err.message || 'Could not load saved blog');
        });
    }

    function close() {
      modal.hidden = true;
      openBtn.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('crm-batch-modal-open');
    }

    openBtn.addEventListener('click', open);

    modal.querySelectorAll('[data-crm-blog-close]').forEach(function (el) {
      el.addEventListener('click', close);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) close();
    });

    if (contentEl) {
      contentEl.addEventListener('input', function () {
        updateCharCount(contentEl, countEl);
      });
    }

    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        setError('');
        var text = contentEl ? String(contentEl.value || '') : '';
        if (!text.trim()) {
          setError('Blog content is required');
          return;
        }
        var payload = { blog: text };
        if (submitBtn) submitBtn.disabled = true;
        saveBlog(payload)
          .then(function (res) {
            var saved = res && res.post ? res.post : null;
            if (saved) fillForm(saved);
            else updateCharCount(contentEl, countEl);
            var when =
              saved && saved.created_at
                ? ' · ' +
                  (function () {
                    try {
                      return new Date(saved.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      });
                    } catch (_) {
                      return '';
                    }
                  })()
                : '';
            popup(
              'success',
              (res && res.message ? res.message : 'Blog published') +
                ' · ' +
                formatCharCount(text.length) +
                when +
                ' · live on Blog page'
            );
            close();
          })
          .catch(function (err) {
            handleAuthFailure(err);
            setError(err.message || 'Could not save blog');
          })
          .then(function () {
            if (submitBtn) submitBtn.disabled = false;
          });
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCrmBlogPanel);
  } else {
    initCrmBlogPanel();
  }
})();

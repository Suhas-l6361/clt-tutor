/**
 * CRM dashboard — Blog popup (text + multi-image upload with Replace / Additional).
 */
(function () {
  'use strict';

  function apiUrl() {
    var c = window.APP_CONFIG || {};
    return c.BLOG_API ? String(c.BLOG_API).trim() : '';
  }

  function blogBucket() {
    var c = window.APP_CONFIG || {};
    return c.BLOG_S3_BUCKET ? String(c.BLOG_S3_BUCKET).trim() : 'blog-image-clatutor';
  }

  function blogRegion() {
    var c = window.APP_CONFIG || {};
    return c.BLOG_S3_REGION ? String(c.BLOG_S3_REGION).trim() : 'ap-south-1';
  }

  function publicImageUrl(keyOrUrl) {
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

  function normalizeImgList(value) {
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

  function pickLatestRow(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    var best = rows[0];
    var bestId = parseInt(best && best.id, 10) || 0;
    for (var i = 1; i < rows.length; i++) {
      var id = parseInt(rows[i] && rows[i].id, 10) || 0;
      if (id > bestId) {
        best = rows[i];
        bestId = id;
      }
    }
    return best;
  }

  /** Prefer images from newest post that still has them (keep visuals after text-only Save). */
  function pickNewestImages(rows) {
    if (!Array.isArray(rows) || !rows.length) return [];
    var sorted = rows.slice().sort(function (a, b) {
      return (parseInt(b && b.id, 10) || 0) - (parseInt(a && a.id, 10) || 0);
    });
    for (var i = 0; i < sorted.length; i++) {
      var imgs = normalizeImgList(sorted[i] && sorted[i].img_url);
      if (imgs.length) return imgs;
    }
    return [];
  }

  function withInheritedImages(row, rows) {
    if (!row) return null;
    if (normalizeImgList(row.img_url).length) return row;
    var inherited = pickNewestImages(rows);
    if (!inherited.length) return row;
    return Object.assign({}, row, { img_url: inherited.slice() });
  }

  function fetchLatest() {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('BLOG_API is not configured'));
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    return fetch(url + sep + '_=' + Date.now(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }).then(function (res) {
      return res.json().then(function (j) {
        if (!res.ok) throw parseApiError(res, j, 'Failed to load blog');
        var rows = Array.isArray(j) ? j : [];
        return withInheritedImages(pickLatestRow(rows), rows);
      });
    });
  }

  function firstLineTitle(blog) {
    var line = String(blog || '')
      .replace(/\r\n/g, '\n')
      .split('\n')[0];
    return String(line || '').trim().slice(0, 90);
  }

  function saveBlog(payload) {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('BLOG_API is not configured'));
    // Always POST a new row so each Save gets a fresh created_at (public hub takes latest).
    return ensureCrmAuth().then(function () {
      return fetch(url, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          blog: payload.blog,
          img_url: payload.img_url || [],
          isReplace: !!payload.isReplace,
          isAdditional: !!payload.isAdditional,
        }),
      }).then(function (res) {
        return res.json().then(function (j) {
          if (!res.ok) throw parseApiError(res, j, 'Failed to save blog');
          return j;
        });
      });
    });
  }

  function uploadOneFile(file) {
    var fileName = file.name || 'image.jpg';
    var fileType = file.type || 'image/jpeg';
    return ensureCrmAuth().then(function () {
      return fetch(apiUrl() + '?action=uploadUrl', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ fileName: fileName, fileType: fileType }),
      }).then(function (signRes) {
        return signRes.json().then(function (signData) {
          if (!signRes.ok || !signData.uploadUrl) {
            throw parseApiError(signRes, signData, 'Failed to get upload URL for ' + fileName);
          }
          return fetch(signData.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': fileType },
            body: file,
          }).then(function (putRes) {
            if (!putRes.ok) {
              var err = new Error('S3 upload failed for ' + fileName);
              err.status = putRes.status;
              throw err;
            }
            return signData.fileUrl || signData.url || publicImageUrl(signData.key);
          });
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
    var fileInput = document.getElementById('crm-blog-image-input');
    var uploadBtn = document.getElementById('crm-blog-image-upload');
    var statusEl = document.getElementById('crm-blog-image-status');
    var pendingBox = document.getElementById('crm-blog-image-pending');
    var pendingPreviewEl = document.getElementById('crm-blog-image-pending-preview');
    var replaceBtn = document.getElementById('crm-blog-image-replace');
    var additionalBtn = document.getElementById('crm-blog-image-additional');
    var addMoreBtn = document.getElementById('crm-blog-image-add-more');
    var previewEl = document.getElementById('crm-blog-image-preview');
    var liveNoteEl = document.getElementById('crm-blog-live-note');

    /** Images currently on the latest published post (loaded on open). */
    var previousImages = [];
    /** Images that will be saved with this post. */
    var stagedImages = [];
    /** Freshly uploaded batch waiting for Replace / Additional. */
    var pendingImages = [];
    /** Last chosen mode for Save flags. */
    var imageMode = null; // 'replace' | 'additional' | null
    /** After first Replace/Additional choice, more uploads append automatically. */
    var modeChosen = false;
    /** Latest live post from API (for Load live post). */
    var liveRow = null;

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

    function setStatus(msg) {
      if (statusEl) statusEl.textContent = msg || '';
    }

    function setLiveNote(row) {
      if (!liveNoteEl) return;
      liveRow = row || null;
      if (!row || !row.blog) {
        liveNoteEl.hidden = true;
        liveNoteEl.textContent = '';
        return;
      }
      var title = firstLineTitle(row.blog) || 'Untitled';
      liveNoteEl.hidden = false;
      liveNoteEl.innerHTML =
        'Currently live on Blog: <strong></strong> · <button type="button" id="crm-blog-load-live">Load live post</button>';
      var strong = liveNoteEl.querySelector('strong');
      if (strong) strong.textContent = title;
      var loadBtn = document.getElementById('crm-blog-load-live');
      if (loadBtn) {
        loadBtn.addEventListener('click', function () {
          fillForm(liveRow);
          setStatus('Loaded the live post into the editor. Save will publish it again as a new latest post.');
        });
      }
    }

    function renderThumbList(targetEl, urls, opts) {
      if (!targetEl) return;
      targetEl.innerHTML = '';
      (urls || []).forEach(function (url, idx) {
        var wrap = document.createElement('div');
        wrap.className = 'crm-blog-images__thumb';
        var badge = document.createElement('span');
        badge.className = 'crm-blog-images__thumb-badge';
        badge.textContent = opts && opts.pending ? 'New' : idx === 0 ? 'Hero' : String(idx + 1);
        var img = document.createElement('img');
        img.src = publicImageUrl(url);
        img.alt = 'Blog image ' + (idx + 1);
        img.loading = 'lazy';
        wrap.appendChild(badge);
        wrap.appendChild(img);
        if (opts && typeof opts.onRemove === 'function') {
          var removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'crm-blog-images__thumb-remove';
          removeBtn.setAttribute('aria-label', 'Remove image');
          removeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
          removeBtn.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            opts.onRemove(url, idx);
          });
          wrap.appendChild(removeBtn);
        }
        targetEl.appendChild(wrap);
      });
    }

    function removePendingImage(url) {
      pendingImages = pendingImages.filter(function (u) {
        return u !== url;
      });
      if (!pendingImages.length) {
        showPending(false);
        setStatus('Removed pending image. Choose files again to upload.');
      } else {
        showPending(true);
        setStatus(pendingImages.length + ' pending image(s). Choose Replace or Additional, or remove more with ×.');
      }
    }

    function removeStagedImage(url) {
      stagedImages = stagedImages.filter(function (u) {
        return u !== url;
      });
      previousImages = stagedImages.slice();
      if (!stagedImages.length) {
        imageMode = null;
        modeChosen = false;
      }
      renderPreview();
      setStatus('Removed 1 image. ' + stagedImages.length + ' left.');
    }

    function renderPendingPreview() {
      renderThumbList(pendingPreviewEl, pendingImages, {
        pending: true,
        onRemove: removePendingImage,
      });
    }

    function renderPreview() {
      if (!previewEl) return;
      previewEl.innerHTML = '';
      if (!stagedImages.length) {
        var empty = document.createElement('p');
        empty.className = 'crm-blog-images__mode';
        if (previousImages.length) {
          empty.textContent =
            'No new images uploaded — Save will keep the ' +
            previousImages.length +
            ' live image(s) below. Upload + Replace to change them, or Additional to add more.';
          previewEl.appendChild(empty);
          var keepGrid = document.createElement('div');
          keepGrid.className = 'crm-blog-images__preview';
          previewEl.appendChild(keepGrid);
          renderThumbList(keepGrid, previousImages);
        } else {
          empty.textContent =
            'No images staged yet — use Upload or Add another image. Click × on a thumbnail to delete it.';
          previewEl.appendChild(empty);
        }
        return;
      }
      var modeNote = document.createElement('p');
      modeNote.className = 'crm-blog-images__mode';
      modeNote.textContent =
        stagedImages.length +
        ' image(s) ready · first is Hero. Use Add another image for more, or × to delete.';
      previewEl.appendChild(modeNote);
      var grid = document.createElement('div');
      grid.className = 'crm-blog-images__preview';
      previewEl.appendChild(grid);
      renderThumbList(grid, stagedImages, { onRemove: removeStagedImage });
    }

    function showPending(show) {
      if (!pendingBox) return;
      pendingBox.hidden = !show;
      if (show) renderPendingPreview();
      else if (pendingPreviewEl) pendingPreviewEl.innerHTML = '';
    }

    function fillForm(row) {
      if (idEl) idEl.value = row && row.id != null ? String(row.id) : '';
      if (contentEl) contentEl.value = row && row.blog != null ? String(row.blog) : '';
      updateCharCount(contentEl, countEl);
      previousImages = normalizeImgList(row && row.img_url);
      stagedImages = previousImages.slice();
      pendingImages = [];
      imageMode = null;
      modeChosen = false;
      showPending(false);
      setStatus('');
      if (fileInput) fileInput.value = '';
      renderPreview();
    }

    function open() {
      setError('');
      // Always start blank so a 2nd / new blog is typed fresh (not the old post).
      fillForm(null);
      setLiveNote(null);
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
          // Remember live images; leave staged empty so Save keeps them unless user uploads.
          previousImages = normalizeImgList(row && row.img_url);
          stagedImages = [];
          modeChosen = false;
          imageMode = null;
          renderPreview();
          setLiveNote(row);
        })
        .catch(function (err) {
          setError(err.message || 'Could not load live blog status');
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

    function appendUrls(urls) {
      var seen = {};
      stagedImages = stagedImages.concat(urls).filter(function (u) {
        var k = String(u);
        if (seen[k]) return false;
        seen[k] = true;
        return true;
      });
      previousImages = stagedImages.slice();
    }

    function applyPending(mode) {
      if (!pendingImages.length) {
        setStatus('Upload image(s) first');
        return;
      }
      if (mode === 'replace') {
        stagedImages = pendingImages.slice();
        imageMode = 'replace';
        setStatus(
          'Replaced with ' +
            pendingImages.length +
            ' image(s). Click Add another image to upload more.'
        );
      } else {
        appendUrls(pendingImages);
        imageMode = imageMode === 'replace' ? 'replace' : 'additional';
        if (!modeChosen) imageMode = 'additional';
        setStatus(
          'Added ' +
            pendingImages.length +
            ' image(s). Total now ' +
            stagedImages.length +
            '. Click Add another image for more.'
        );
      }
      previousImages = stagedImages.slice();
      pendingImages = [];
      modeChosen = true;
      showPending(false);
      if (fileInput) fileInput.value = '';
      renderPreview();
    }

    if (replaceBtn) {
      replaceBtn.addEventListener('click', function () {
        applyPending('replace');
      });
    }
    if (additionalBtn) {
      additionalBtn.addEventListener('click', function () {
        applyPending('additional');
      });
    }

    function runUpload() {
      if (!fileInput || !fileInput.files || !fileInput.files.length) {
        setStatus('Choose one or more image files first (Ctrl+click for multiple)');
        return;
      }
      var files = Array.prototype.slice.call(fileInput.files);
      setError('');
      setStatus('Uploading ' + files.length + ' image(s)…');
      if (uploadBtn) uploadBtn.disabled = true;
      if (addMoreBtn) addMoreBtn.disabled = true;
      if (submitBtn) submitBtn.disabled = true;

      var chain = Promise.resolve([]);
      files.forEach(function (file) {
        chain = chain.then(function (acc) {
          return uploadOneFile(file).then(function (url) {
            acc.push(url);
            setStatus('Uploaded ' + acc.length + ' / ' + files.length + '…');
            return acc;
          });
        });
      });

      chain
        .then(function (urls) {
          if (fileInput) fileInput.value = '';

          // Already decided Replace/Additional (or already have staged list) → append straight away.
          if (modeChosen || stagedImages.length) {
            appendUrls(urls);
            if (!imageMode) imageMode = 'additional';
            else if (imageMode !== 'replace') imageMode = 'additional';
            modeChosen = true;
            pendingImages = [];
            showPending(false);
            renderPreview();
            setStatus(
              'Added ' + urls.length + ' more image(s). Total ' + stagedImages.length + '. Click × to delete any.'
            );
            return;
          }

          // Still waiting on first Replace/Additional → keep growing the pending batch.
          if (pendingImages.length) {
            pendingImages = pendingImages.concat(urls);
            showPending(true);
            setStatus(
              'Added ' +
                urls.length +
                ' more. ' +
                pendingImages.length +
                ' pending — choose Replace or Additional (or × to delete).'
            );
            return;
          }

          pendingImages = urls.slice();
          showPending(true);
          setStatus(
            urls.length +
              ' image(s) uploaded. Choose Replace or Additional — or Add another image / × to adjust.'
          );
        })
        .catch(function (err) {
          handleAuthFailure(err);
          setError(err.message || 'Image upload failed');
          setStatus('');
        })
        .then(function () {
          if (uploadBtn) uploadBtn.disabled = false;
          if (addMoreBtn) addMoreBtn.disabled = false;
          if (submitBtn) submitBtn.disabled = false;
        });
    }

    function openFilePicker() {
      setError('');
      if (!fileInput) {
        setStatus('Image picker not available');
        return;
      }
      try {
        fileInput.value = '';
      } catch (_) {}
      // Some browsers need a direct user-gesture click on the input.
      fileInput.click();
    }

    if (uploadBtn) {
      uploadBtn.addEventListener('click', function () {
        if (fileInput && fileInput.files && fileInput.files.length) {
          runUpload();
          return;
        }
        openFilePicker();
      });
    }

    if (addMoreBtn) {
      addMoreBtn.addEventListener('click', function () {
        openFilePicker();
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files.length) runUpload();
      });
    }

    function resolveImagesForSave() {
      if (stagedImages.length) {
        return Promise.resolve({ images: stagedImages.slice(), kept: false });
      }
      if (previousImages.length) {
        return Promise.resolve({ images: previousImages.slice(), kept: true });
      }
      // Last resort: re-read live posts so a missed load cannot wipe images.
      return fetchLatest()
        .then(function (row) {
          var imgs = normalizeImgList(row && row.img_url);
          previousImages = imgs.slice();
          return { images: imgs, kept: imgs.length > 0 };
        })
        .catch(function () {
          return { images: [], kept: false };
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
        if (pendingImages.length) {
          setError('Choose Replace this image or Additional image for the uploaded files before Save.');
          showPending(true);
          return;
        }
        if (submitBtn) submitBtn.disabled = true;
        resolveImagesForSave()
          .then(function (resolved) {
            var payload = {
              blog: text,
              img_url: resolved.images,
              isReplace: imageMode === 'replace',
              isAdditional: imageMode === 'additional' || !!resolved.kept,
            };
            return saveBlog(payload).then(function (res) {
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
            });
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

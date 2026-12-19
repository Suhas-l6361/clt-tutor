(function () {
  'use strict';

  var modalOpen = false;
  var rows = [];

  function apiUrl() {
    var config = window.APP_CONFIG || {};
    return config.COUNSELLING_SESSION_API ? String(config.COUNSELLING_SESSION_API).trim() : '';
  }

  function escapeHtml(value) {
    var element = document.createElement('div');
    element.textContent = value == null ? '' : String(value);
    return element.innerHTML;
  }

  function display(value) {
    return value == null || value === '' ? '—' : escapeHtml(value);
  }

  function formatDate(value) {
    if (value == null || value === '') return '—';
    var timestamp = Date.parse(value);
    if (isNaN(timestamp)) return escapeHtml(value);
    return new Date(timestamp).toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function isResponded(row) {
    return !!(
      row &&
      (row.isResponded === true ||
        row.isResponded === 1 ||
        row.isResponded === '1' ||
        row.is_responded === true ||
        row.is_responded === 1)
    );
  }

  function phoneCell(row) {
    var phone = row.number == null ? '' : String(row.number);
    if (!phone) return '—';
    return (
      '<span class="crm-scholorship-phone crm-counselling-phone">' +
      '<a href="https://wa.me/91' +
      escapeHtml(phone) +
      '" target="_blank" rel="noopener noreferrer" title="Open WhatsApp">' +
      escapeHtml(phone) +
      '</a>' +
      '<a class="crm-scholorship-wa crm-counselling-wa" href="https://wa.me/91' +
      escapeHtml(phone) +
      '" target="_blank" rel="noopener noreferrer" title="Open WhatsApp" aria-label="Open WhatsApp for ' +
      escapeHtml(phone) +
      '"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></a>' +
      '</span>'
    );
  }

  function responseCell(row) {
    var id = String(row.id);
    var checked = isResponded(row);
    return (
      '<td class="enrollment-table__td-response">' +
      '<div class="enrollment-table__response-row crm-counselling-respond">' +
      '<label class="crm-counselling-check">' +
      '<input type="checkbox" data-action="cs-responded" data-id="' +
      escapeHtml(id) +
      '"' +
      (checked ? ' checked' : '') +
      ' aria-label="Mark request #' +
      escapeHtml(id) +
      ' as responded" />' +
      '<span>Responded</span>' +
      '</label>' +
      '<button type="button" class="enrollment-table__save-response" data-action="cs-save-response" data-id="' +
      escapeHtml(id) +
      '">Save</button>' +
      '</div>' +
      '<span class="enrollment-table__response-status" data-cs-response-status-for="' +
      escapeHtml(id) +
      '" hidden></span>' +
      '</td>'
    );
  }

  function renderRows(list) {
    var target = document.getElementById('crm-counselling-list');
    if (!target) return;
    if (!list.length) {
      target.innerHTML = '<p class="enrollment-empty">No counselling session requests yet.</p>';
      return;
    }

    var body = list
      .map(function (row) {
        return (
          '<tr>' +
          '<td>' +
          display(row.id) +
          '</td>' +
          '<td><strong>' +
          display(row.name) +
          '</strong></td>' +
          '<td>' +
          (row.email
            ? '<a href="mailto:' +
              escapeHtml(row.email) +
              '">' +
              escapeHtml(row.email) +
              '</a>'
            : '—') +
          '</td>' +
          '<td>' +
          phoneCell(row) +
          '</td>' +
          '<td>' +
          formatDate(row.created_at) +
          '</td>' +
          responseCell(row) +
          '</tr>'
        );
      })
      .join('');

    target.innerHTML =
      '<div class="enrollment-table-wrap">' +
      '<table class="enrollment-table crm-scholorship-table crm-counselling-table">' +
      '<thead><tr>' +
      '<th scope="col">ID</th>' +
      '<th scope="col">Name</th>' +
      '<th scope="col">Email</th>' +
      '<th scope="col">Number</th>' +
      '<th scope="col">Submitted</th>' +
      '<th scope="col" class="enrollment-table__th-response">Responded</th>' +
      '</tr></thead>' +
      '<tbody>' +
      body +
      '</tbody></table></div>';
  }

  function setLoading(loading) {
    var element = document.getElementById('crm-counselling-loading');
    if (element) element.hidden = !loading;
  }

  function setError(message) {
    var element = document.getElementById('crm-counselling-error');
    if (!element) return;
    element.hidden = !message;
    element.textContent = message || '';
  }

  function setRowStatus(id, msg, isError) {
    var statusEl = document.querySelector(
      '[data-cs-response-status-for="' + String(id) + '"]',
    );
    if (!statusEl) return;
    if (!msg) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      statusEl.classList.remove('is-error', 'is-success');
      return;
    }
    statusEl.hidden = false;
    statusEl.textContent = msg;
    statusEl.classList.toggle('is-error', !!isError);
    statusEl.classList.toggle('is-success', !isError);
  }

  function updateRowInMemory(id, responded) {
    var target = rows.find(function (x) {
      return String(x.id) === String(id);
    });
    if (!target) return;
    target.isResponded = !!responded;
  }

  function saveResponse(id, responded) {
    var url = apiUrl();
    if (!url) return Promise.reject(new Error('API not configured'));
    return fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        id: Number(id),
        isResponded: !!responded,
      }),
    }).then(function (res) {
      return res.json().then(function (j) {
        if (!res.ok) throw new Error((j && j.message) || 'Unable to save');
        return j;
      });
    });
  }

  function saveRow(id) {
    var field = document.querySelector(
      'input[data-action="cs-responded"][data-id="' + String(id) + '"]',
    );
    var saveBtn = document.querySelector(
      'button[data-action="cs-save-response"][data-id="' + String(id) + '"]',
    );
    var responded = !!(field && field.checked);

    if (saveBtn) saveBtn.disabled = true;
    if (field) field.disabled = true;
    setRowStatus(id, 'Saving…');

    return saveResponse(id, responded)
      .then(function () {
        updateRowInMemory(id, responded);
        setRowStatus(id, 'Saved', false);
      })
      .catch(function (err) {
        setRowStatus(id, err && err.message ? err.message : 'Save failed', true);
      })
      .finally(function () {
        if (saveBtn) saveBtn.disabled = false;
        if (field) field.disabled = false;
      });
  }

  function loadRows() {
    var url = apiUrl();
    if (!url) {
      setError('COUNSELLING_SESSION_API is not configured.');
      return;
    }
    setLoading(true);
    setError('');
    var list = document.getElementById('crm-counselling-list');
    if (list) list.innerHTML = '';

    fetch(url, { method: 'GET', headers: { Accept: 'application/json' } })
      .then(function (response) {
        return response.text().then(function (text) {
          var data;
          try {
            data = text ? JSON.parse(text) : [];
          } catch (_) {
            data = null;
          }
          if (!response.ok || !Array.isArray(data)) {
            throw new Error(
              (data && (data.message || data.error)) ||
                'Unable to load counselling session requests.',
            );
          }
          return data;
        });
      })
      .then(function (data) {
        setLoading(false);
        rows = data;
        renderRows(rows);
      })
      .catch(function (err) {
        setLoading(false);
        rows = [];
        setError(
          err && err.message ? err.message : 'Unable to load counselling session requests.',
        );
      });
  }

  function openModal() {
    var modal = document.getElementById('crm-counselling-modal');
    var btn = document.getElementById('crm-counselling-btn');
    if (!modal || modalOpen) return;
    modalOpen = true;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    if (btn) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-expanded', 'true');
    }
    var closeBtn = modal.querySelector('.crm-workshop-modal__close');
    if (closeBtn) closeBtn.focus();
    loadRows();
  }

  function closeModal() {
    var modal = document.getElementById('crm-counselling-modal');
    var btn = document.getElementById('crm-counselling-btn');
    if (!modal || !modalOpen) return;
    modalOpen = false;
    modal.hidden = true;
    document.body.style.overflow = '';
    if (btn) {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-expanded', 'false');
      btn.focus();
    }
  }

  function bindEvents() {
    var btn = document.getElementById('crm-counselling-btn');
    if (btn) btn.addEventListener('click', openModal);

    var modal = document.getElementById('crm-counselling-modal');
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target.closest('[data-crm-counselling-close]')) closeModal();
      });

      modal.addEventListener('click', function (e) {
        var saveBtn = e.target.closest('[data-action="cs-save-response"]');
        if (!saveBtn) return;
        var id = saveBtn.getAttribute('data-id');
        if (id) saveRow(id);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalOpen) closeModal();
    });
  }

  function init() {
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

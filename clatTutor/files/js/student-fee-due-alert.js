/**
 * Student portal lock — if installment due date is past, block ALL student pages.
 * Only action: Back to login. No Continue. No dismiss.
 */
(function () {
  'use strict';

  var FEES_API_FALLBACK =
    'https://6cyvuzbwl2.execute-api.ap-south-1.amazonaws.com/dev/fees';
  var LOCKED = false;

  function feesApi() {
    try {
      var u = window.APP_CONFIG && window.APP_CONFIG.FEES_API;
      if (u && String(u).trim()) return String(u).trim();
    } catch (_) {}
    return FEES_API_FALLBACK;
  }

  function digits(value) {
    return String(value == null ? '' : value).replace(/\D/g, '');
  }

  function normName(value) {
    return String(value == null ? '' : value)
      .trim()
      .toLowerCase()
      .replace(/\./g, '')
      .replace(/\s+/g, ' ');
  }

  function parseAmount(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function parseDueDate(raw) {
    if (raw == null || raw === '') return null;
    var s = String(raw).trim();
    var iso = s.slice(0, 10);
    var m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return isNaN(d.getTime()) ? null : d;
    }
    m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (m) {
      var d2 = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
      return isNaN(d2.getTime()) ? null : d2;
    }
    var d3 = new Date(raw);
    return isNaN(d3.getTime()) ? null : d3;
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function formatInr(n) {
    if (!isFinite(n)) return '—';
    return '₹ ' + Math.round(n).toLocaleString('en-IN');
  }

  function formatDisplayDate(d) {
    if (!d) return '—';
    var months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    var day = String(d.getDate()).padStart(2, '0');
    return day + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
  }

  function sessionUser() {
    try {
      var s = window.Auth && Auth.getSession ? Auth.getSession() : null;
      return s && s.role === 'student' ? s.user || null : null;
    } catch (_) {
      return null;
    }
  }

  function studentKeys(user) {
    if (!user) return { studentId: '', email: '', phone: '', name: '' };
    var sid = '';
    if (user.student_id != null && String(user.student_id).trim() !== '') {
      sid = String(user.student_id).trim();
    } else if (user.id != null && String(user.id).trim() !== '') {
      sid = String(user.id).trim();
    }
    return {
      studentId: sid,
      email: String(user.email || user.login || '')
        .trim()
        .toLowerCase(),
      phone: digits(user.phone || user.parents_number || ''),
      name: String(user.name || '').trim(),
    };
  }

  function parseFeeRows(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.fees)) return data.fees;
    if (data && Array.isArray(data.rows)) return data.rows;
    return [];
  }

  function parsePlan(plan) {
    if (plan == null) return [];
    if (typeof plan === 'string') {
      try {
        plan = JSON.parse(plan);
      } catch (e) {
        return [];
      }
    }
    return Array.isArray(plan) ? plan : [];
  }

  function getTuition(receipt) {
    if (!receipt) return 0;
    var raw =
      receipt.tution_fess != null && receipt.tution_fess !== ''
        ? receipt.tution_fess
        : receipt.base_fees != null && receipt.base_fees !== ''
          ? receipt.base_fees
          : receipt.netPayable;
    return parseAmount(raw);
  }

  function getPaid(receipt) {
    if (!receipt) return 0;
    var hist = receipt.payment_history;
    if (typeof hist === 'string') {
      try {
        hist = JSON.parse(hist);
      } catch (e) {
        hist = null;
      }
    }
    if (Array.isArray(hist) && hist.length) {
      var sum = 0;
      for (var i = 0; i < hist.length; i++) {
        var row = hist[i];
        if (!row) continue;
        sum += parseAmount(row.amount != null ? row.amount : row.amt);
      }
      return sum;
    }
    return parseAmount(receipt.amount_paid);
  }

  function rowMatchesStudent(row, keys) {
    if (!row || !keys) return false;
    var rowSid = String(row.student_id != null ? row.student_id : row.studentId || '').trim();
    var rowEmail = String(row.email || '')
      .trim()
      .toLowerCase();
    var rowPhone = digits(row.phone);
    var rowName = normName(row.name);

    if (keys.studentId && rowSid && rowSid === keys.studentId) return true;
    if (keys.phone && rowPhone && rowPhone === keys.phone) return true;
    if (keys.email && rowEmail && rowEmail === keys.email) return true;
    if (keys.name && rowName) {
      var want = normName(keys.name);
      if (want && (rowName === want || rowName.indexOf(want) === 0 || want.indexOf(rowName) === 0)) {
        return true;
      }
    }
    return false;
  }

  function fetchJson(url) {
    return fetch(url, { method: 'GET', headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.json().then(
          function (data) {
            return { ok: res.ok, data: data };
          },
          function () {
            return { ok: false, data: null };
          }
        );
      })
      .catch(function () {
        return { ok: false, data: null };
      });
  }

  function fetchStudentFees(user) {
    var api = feesApi();
    var keys = studentKeys(user);
    if (!api) return Promise.resolve([]);

    var urls = [];
    if (keys.studentId) {
      urls.push(api + (api.indexOf('?') >= 0 ? '&' : '?') + 'student_id=' + encodeURIComponent(keys.studentId));
    }
    if (keys.phone) {
      urls.push(api + (api.indexOf('?') >= 0 ? '&' : '?') + 'phone=' + encodeURIComponent(keys.phone));
    }
    if (keys.email) {
      urls.push(api + (api.indexOf('?') >= 0 ? '&' : '?') + 'email=' + encodeURIComponent(keys.email));
    }

    function step(i) {
      if (i >= urls.length) {
        return fetchJson(api).then(function (result) {
          var rows = result.ok ? parseFeeRows(result.data) : [];
          return rows.filter(function (row) {
            return rowMatchesStudent(row, keys);
          });
        });
      }
      return fetchJson(urls[i]).then(function (result) {
        var rows = result.ok ? parseFeeRows(result.data) : [];
        if (!rows.length) return step(i + 1);
        var matched = rows.filter(function (row) {
          return rowMatchesStudent(row, keys);
        });
        return matched.length ? matched : rows;
      });
    }

    return step(0);
  }

  function findOverdueItem(rows) {
    if (!rows || !rows.length) return null;
    var today = startOfDay(new Date());
    var best = null;

    for (var r = 0; r < rows.length; r++) {
      var receipt = rows[r];
      if (!receipt || receipt.request_delete) continue;

      var tuition = getTuition(receipt);
      var paid = getPaid(receipt);
      var balance = tuition - paid;
      if (balance <= 0.5 && tuition > 0) continue;

      var plan = parsePlan(receipt.installment_plan);
      for (var i = 0; i < plan.length; i++) {
        var item = plan[i];
        if (!item) continue;
        var dueRaw = item.due_date != null ? item.due_date : item.dueDate;
        var due = parseDueDate(dueRaw);
        if (!due) continue;
        var dueDay = startOfDay(due);
        if (dueDay.getTime() >= today.getTime()) continue;

        var amt = parseAmount(item.amount);
        if (amt <= 0 && balance > 0) amt = balance;
        if (amt <= 0) continue;

        var daysOverdue = Math.round((today.getTime() - dueDay.getTime()) / 86400000);
        var entry = {
          kind: 'overdue',
          label: 'installment',
          amount: amt,
          balance: balance > 0 ? balance : amt,
          dueDate: due,
          daysOverdue: daysOverdue,
        };
        if (!best || entry.daysOverdue > best.daysOverdue) best = entry;
      }
    }

    return best;
  }

  function goToLogin() {
    try {
      window.removeEventListener('popstate', onBrowserBack);
      window.removeEventListener('keydown', trapKeys, true);
    } catch (_) {}
    LOCKED = false;
    if (window.Auth && typeof window.Auth.logout === 'function') {
      window.Auth.logout();
      return;
    }
    window.location.replace('../login.html');
  }

  function onBrowserBack() {
    goToLogin();
  }

  function trapKeys(e) {
    if (!LOCKED) return;
    var key = e.key || e.code;
    if (key === 'Escape' || key === 'Esc' || key === 'F5') {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function trapBrowserBack() {
    try {
      window.history.pushState({ studentFeeDue: 1 }, '', window.location.href);
      window.addEventListener('popstate', onBrowserBack);
    } catch (_) {}
  }

  function ensureStyles() {
    if (document.getElementById('sd-fee-due-style')) return;
    var style = document.createElement('style');
    style.id = 'sd-fee-due-style';
    style.textContent =
      '#sd-fee-due-modal{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:1.25rem;box-sizing:border-box;}' +
      'body.sd-fee-due-lock{overflow:hidden!important;}' +
      'body.sd-fee-due-lock .sidebar,body.sd-fee-due-lock .topbar,body.sd-fee-due-lock .app-shell,body.sd-fee-due-lock #stock,body.sd-fee-due-lock #app-root{pointer-events:none!important;user-select:none!important;filter:blur(2px);}' +
      '.sd-fee-due__backdrop{position:absolute;inset:0;background:rgba(15,23,42,.82);}' +
      '.sd-fee-due__card{position:relative;z-index:1;width:min(96vw,560px);background:#fff;border-radius:20px;border:3px solid #dc2626;box-shadow:0 28px 80px rgba(0,0,0,.45);padding:1.75rem 1.5rem 1.4rem;font-family:inherit;text-align:center;}' +
      '.sd-fee-due__badge{display:inline-block;padding:.35rem .85rem;border-radius:999px;background:#fef2f2;color:#b91c1c;font-weight:800;font-size:.78rem;letter-spacing:.04em;text-transform:uppercase;margin-bottom:1rem;}' +
      '.sd-fee-due__title{margin:0 0 .65rem;font-size:clamp(1.45rem,4vw,1.85rem);font-weight:900;color:#991b1b;line-height:1.2;}' +
      '.sd-fee-due__amount{margin:.35rem 0 1rem;font-size:clamp(2rem,6vw,2.75rem);font-weight:900;color:#dc2626;line-height:1;}' +
      '.sd-fee-due__msg{margin:0 auto;max-width:34rem;font-size:1.05rem;line-height:1.55;color:#374151;}' +
      '.sd-fee-due__meta{margin:1.15rem 0 0;padding:1rem 1.1rem;border-radius:14px;background:#fff7f7;border:1px solid #fecaca;text-align:left;}' +
      '.sd-fee-due__meta div{font-size:.95rem;color:#4b5563;margin:.2rem 0;}' +
      '.sd-fee-due__meta strong{color:#111827;}' +
      '.sd-fee-due__actions{display:flex;margin-top:1.4rem;}' +
      '.sd-fee-due__btn{width:100%;border-radius:12px;border:2px solid #e6b800;padding:1.05rem 1.1rem;font-weight:800;font-size:1.05rem;cursor:pointer;font-family:inherit;background:#ffcc00;color:#111827;}' +
      '@media (max-width:480px){.sd-fee-due__card{padding:1.35rem 1.1rem 1.15rem;}}';
    document.head.appendChild(style);
  }

  function showLockModal(item, user) {
    ensureStyles();
    LOCKED = true;

    var existing = document.getElementById('sd-fee-due-modal');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var name = user && user.name ? String(user.name).trim() : 'Student';
    var first = name.split(/\s+/)[0] || 'Student';
    var amt = formatInr(item.amount || item.balance);
    var dueLabel = formatDisplayDate(item.dueDate);
    var days = Number(item.daysOverdue) || 0;
    var lateText = days === 1 ? '1 day overdue' : days > 1 ? days + ' days overdue' : 'overdue';

    var modal = document.createElement('div');
    modal.id = 'sd-fee-due-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'sd-fee-due-title');
    modal.innerHTML =
      '<div class="sd-fee-due__backdrop"></div>' +
      '<section class="sd-fee-due__card">' +
      '<div class="sd-fee-due__badge">Access blocked</div>' +
      '<h2 class="sd-fee-due__title" id="sd-fee-due-title">Fee payment overdue</h2>' +
      '<div class="sd-fee-due__amount">' +
      amt +
      '</div>' +
      '<p class="sd-fee-due__msg" id="sd-fee-due-msg"></p>' +
      '<div class="sd-fee-due__meta">' +
      '<div><strong>Student:</strong> ' +
      name.replace(/</g, '&lt;') +
      '</div>' +
      '<div><strong>Due date:</strong> ' +
      dueLabel +
      ' · ' +
      lateText +
      '</div>' +
      '<div><strong>Contact centre:</strong> 8150884422</div>' +
      '</div>' +
      '<div class="sd-fee-due__actions">' +
      '<button type="button" class="sd-fee-due__btn" id="sd-fee-due-back">Back to login</button>' +
      '</div></section>';

    document.body.appendChild(modal);
    document.body.classList.add('sd-fee-due-lock');
    document.body.style.overflow = 'hidden';

    var msgEl = document.getElementById('sd-fee-due-msg');
    if (msgEl) {
      msgEl.textContent =
        'Hi ' +
        first +
        ', your fee installment due date is over. Student portal access is locked until fees are cleared at the centre. Call 8150884422, then use Back to login.';
    }

    var backBtn = document.getElementById('sd-fee-due-back');
    if (backBtn) {
      backBtn.addEventListener('click', goToLogin);
      backBtn.focus();
    }

    window.addEventListener('keydown', trapKeys, true);
    trapBrowserBack();
  }

  function runCheck(explicitUser) {
    if (LOCKED && document.getElementById('sd-fee-due-modal')) {
      return Promise.resolve(true);
    }

    var user = explicitUser || sessionUser();
    if (!user) return Promise.resolve(false);

    return fetchStudentFees(user)
      .then(function (rows) {
        if (!rows || !rows.length) return false;
        var item = findOverdueItem(rows);
        if (!item) return false;
        showLockModal(item, user);
        return true;
      })
      .catch(function () {
        return false;
      });
  }

  window.StudentFeeDueAlert = {
    run: runCheck,
  };

  function boot() {
    var tries = 0;
    function attempt() {
      tries += 1;
      var user = sessionUser();
      if (!user && tries < 25) {
        setTimeout(attempt, 200);
        return;
      }
      if (user) runCheck(user);
    }
    setTimeout(attempt, 80);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

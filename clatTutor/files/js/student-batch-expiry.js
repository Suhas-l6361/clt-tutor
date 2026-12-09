/**
 * Student batch expiry from Retrieve Data `targetYear`.
 * After the target month/year + 3 full months, portal content is blanked.
 * Change Password + Log out stay visible and usable.
 * Does not touch overdue-fees lock.
 */
(function (global) {
  'use strict';

  if (global.__CLATUTOR_BATCH_EXPIRY_BOOTED__) return;
  global.__CLATUTOR_BATCH_EXPIRY_BOOTED__ = true;

  var INFO_API =
    (global.APP_CONFIG && global.APP_CONFIG.STUDENT_GENERAL_INFO_API) ||
    'https://qxzcr95mqb.execute-api.ap-south-1.amazonaws.com/dev/student_general_info';

  var MONTHS = {
    jan: 0,
    january: 0,
    feb: 1,
    february: 1,
    mar: 2,
    march: 2,
    apr: 3,
    april: 3,
    may: 4,
    jun: 5,
    june: 5,
    jul: 6,
    july: 6,
    aug: 7,
    august: 7,
    sep: 8,
    sept: 8,
    september: 8,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    dec: 11,
    december: 11,
  };

  function sessionUser() {
    try {
      var s = global.Auth && Auth.getSession ? Auth.getSession() : null;
      if (!s || !s.user) return null;
      var role = String(s.role || '').toLowerCase();
      if (role === 'student') return s.user;
      if (s.user.student_id != null || s.user.id != null) return s.user;
    } catch (e) {}
    return null;
  }

  function expandYear(y) {
    var n = Number(y);
    if (!isFinite(n)) return null;
    if (n < 100) n = 2000 + n;
    if (n < 2000 || n > 2100) return null;
    return n;
  }

  /**
   * Parse "Dec 26", "Dec 27", "2026", "26", "December 2026", "DEC-26".
   * Year-only values use December of that year (CLAT Dec batch convention).
   * @returns {{ year: number, month: number } | null} month is 0–11
   */
  function parseTargetYear(raw) {
    if (raw == null) return null;
    var s = String(raw).trim();
    if (!s) return null;

    var m;

    // "Dec 26", "Dec 2026", "December-27"
    m = s.match(/^([A-Za-z]+)\s*[-\/]?\s*(\d{2,4})$/);
    if (m) {
      var mon = MONTHS[m[1].toLowerCase()];
      var yr = expandYear(m[2]);
      if (mon != null && yr != null) return { year: yr, month: mon };
    }

    // "2026 Dec", "26 Dec"
    m = s.match(/^(\d{2,4})\s*[-\/]?\s*([A-Za-z]+)$/);
    if (m) {
      var yr2 = expandYear(m[1]);
      var mon2 = MONTHS[m[2].toLowerCase()];
      if (mon2 != null && yr2 != null) return { year: yr2, month: mon2 };
    }

    // Bare year "2026" or "26" → December of that year
    m = s.match(/^(\d{2,4})$/);
    if (m) {
      var yr3 = expandYear(m[1]);
      if (yr3 != null) return { year: yr3, month: 11 };
    }

    return null;
  }

  /**
   * Target Dec 2026 → wait Jan–Mar 2027 (3 months) → deactivate from April 2027 (no specific day).
   */
  function deactivationStart(parsed) {
    if (!parsed) return null;
    // First day of the month after (target month + 3 months)
    return new Date(parsed.year, parsed.month + 4, 1);
  }

  function isBatchExpired(targetYearRaw, now) {
    var parsed = parseTargetYear(targetYearRaw);
    if (!parsed) return false;
    var start = deactivationStart(parsed);
    if (!start) return false;
    var today = now || new Date();
    var a = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return a.getTime() >= start.getTime();
  }

  function ensureStyles() {
    if (document.getElementById('clat-batch-expiry-css')) return;
    var style = document.createElement('style');
    style.id = 'clat-batch-expiry-css';
    style.textContent =
      'body.clat-batch-expired .sidebar-nav{pointer-events:none;opacity:.38;}' +
      'body.clat-batch-expired .sidebar-nav a{pointer-events:none!important;cursor:not-allowed!important;}' +
      'body.clat-batch-expired .user-card a[href*="changePassword"],body.clat-batch-expired #btn-logout,body.clat-batch-expired a[href="changePassword.html"]{pointer-events:auto!important;opacity:1!important;cursor:pointer!important;}' +
      '#clat-batch-expiry{min-height:52vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;}' +
      '#clat-batch-expiry .card{width:min(92vw,520px);background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:1.6rem 1.4rem;text-align:center;box-shadow:0 12px 36px rgba(15,23,42,.08);}' +
      '#clat-batch-expiry h2{margin:0 0 .55rem;font-size:1.25rem;font-weight:800;color:#111827;}' +
      '#clat-batch-expiry p{margin:0;color:#4b5563;line-height:1.55;font-size:.98rem;}' +
      '#clat-batch-expiry .contact{margin-top:.85rem;font-weight:700;color:#111827;}';
    (document.head || document.documentElement).appendChild(style);
  }

  function currentPage() {
    return String(global.location.pathname || '')
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      .split('?')[0]
      .toLowerCase();
  }

  function paintMessage() {
    ensureStyles();
    document.body.classList.add('clat-batch-expired');

    var page = currentPage();
    // Change Password page keeps its form; only nav is restricted
    if (page === 'changepassword.html') return;

    var root =
      document.querySelector('.app-shell .content') ||
      document.querySelector('.content') ||
      document.getElementById('app-root') ||
      document.body;

    if (!root) return;
    if (document.getElementById('clat-batch-expiry')) return;

    root.innerHTML =
      '<div id="clat-batch-expiry">' +
      '<div class="card">' +
      '<h2>Your batch access has ended</h2>' +
      '<p>Your target year period is over (including the 3‑month window after it). Dashboard, courses, and other student options are no longer available.</p>' +
      '<p class="contact">Contact CLATutor — 8150884422</p>' +
      '</div></div>';
  }

  function disableSidebarNav() {
    ensureStyles();
    document.body.classList.add('clat-batch-expired');
    var nav = document.querySelector('.sidebar-nav');
    if (!nav) return;
    Array.prototype.forEach.call(nav.querySelectorAll('a'), function (a) {
      a.setAttribute('aria-disabled', 'true');
      a.addEventListener(
        'click',
        function (e) {
          e.preventDefault();
          e.stopPropagation();
        },
        true
      );
    });
  }

  function applyExpiredUi() {
    disableSidebarNav();
    paintMessage();
  }

  function readTargetYear(user) {
    if (!user) return '';
    return user.targetYear != null
      ? String(user.targetYear)
      : user.target_year != null
        ? String(user.target_year)
        : '';
  }

  function fetchTargetYear(user) {
    var existing = readTargetYear(user);
    if (existing && parseTargetYear(existing)) {
      return Promise.resolve(existing);
    }
    var sid =
      user.student_id != null && String(user.student_id).trim() !== ''
        ? String(user.student_id).trim()
        : user.id != null
          ? String(user.id).trim()
          : '';
    var email = String(user.email || user.login || '').trim();
    if (!sid && !email) return Promise.resolve(existing);

    var url =
      INFO_API +
      '?' +
      (sid ? 'student_id=' + encodeURIComponent(sid) : 'email=' + encodeURIComponent(email));

    return fetch(url, { method: 'GET', headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.json().then(function (data) {
          var row = Array.isArray(data) ? data[0] : data;
          var ty =
            row && (row.targetYear != null ? row.targetYear : row.target_year != null ? row.target_year : '');
          if (ty && user) {
            try {
              user.targetYear = ty;
              var s = global.Auth && Auth.getSession ? Auth.getSession() : null;
              if (s && s.user) {
                s.user.targetYear = ty;
                if (global.Auth.keys && Auth.keys.user) {
                  localStorage.setItem(Auth.keys.user, JSON.stringify(s.user));
                }
              }
            } catch (e) {}
          }
          return ty ? String(ty) : existing;
        });
      })
      .catch(function () {
        return existing;
      });
  }

  function run(explicitUser) {
    var user = explicitUser || sessionUser();
    if (!user) return Promise.resolve(false);

    return fetchTargetYear(user).then(function (ty) {
      if (!isBatchExpired(ty)) return false;
      applyExpiredUi();
      // Re-apply after chrome finishes painting sidebar
      setTimeout(applyExpiredUi, 200);
      setTimeout(applyExpiredUi, 800);
      return true;
    });
  }

  global.StudentBatchExpiry = {
    run: run,
    parseTargetYear: parseTargetYear,
    isBatchExpired: isBatchExpired,
    deactivationStart: deactivationStart,
  };

  function boot() {
    var tries = 0;
    function tick() {
      tries += 1;
      var user = sessionUser();
      if (user) {
        run(user);
        return;
      }
      if (tries < 40) setTimeout(tick, 150);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', tick);
    } else {
      tick();
    }
  }

  boot();
})(window);

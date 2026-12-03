/**
 * CRM dashboard — remind staff when attendance is missing for weekdays
 * Mon–Sun except Tuesday (holiday). Top popup with OK / Open Attendance.
 */
(function () {
  'use strict';

  var TUESDAY = 2;

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function isoDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function sessionUser() {
    var session = window.Auth && Auth.getSession ? Auth.getSession() : null;
    if (!session || session.role !== 'crm' || !session.user) return null;
    return session.user;
  }

  function storageKey() {
    var user = sessionUser();
    var who = user ? String(user.email || user.login || user.id || 'crm') : 'crm';
    return 'clatutor.attendanceMissingDismiss.' + who.toLowerCase();
  }

  function authHeaders() {
    var extra = { Accept: 'application/json' };
    if (window.Auth && typeof Auth.authHeaders === 'function') return Auth.authHeaders(extra);
    return extra;
  }

  function attendanceApi() {
    var cfg = window.APP_CONFIG || {};
    return cfg.ATTENDANCE_API
      ? String(cfg.ATTENDANCE_API).trim()
      : 'https://9d0v8dli3c.execute-api.ap-south-1.amazonaws.com/dev/attendance';
  }

  /** Monday of current week through today (local). */
  function weekRangeThroughToday() {
    var end = new Date();
    end = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    var start = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    var day = start.getDay();
    var back = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - back);
    return { from: isoDate(start), to: isoDate(end), start: start, end: end };
  }

  /**
   * Expected attendance days this week so far: Mon–Sun except Tuesday,
   * and only dates on/before today.
   */
  function expectedDays(range) {
    var out = [];
    var cursor = new Date(range.start.getFullYear(), range.start.getMonth(), range.start.getDate());
    var end = range.end;
    while (cursor.getTime() <= end.getTime()) {
      if (cursor.getDay() !== TUESDAY) {
        out.push({
          iso: isoDate(cursor),
          label: cursor.toLocaleDateString('en-IN', {
            weekday: 'long',
            day: 'numeric',
            month: 'short',
          }),
          weekday: cursor.toLocaleDateString('en-IN', { weekday: 'long' }),
        });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return out;
  }

  function markedDateSet(rows) {
    var set = {};
    (rows || []).forEach(function (row) {
      var day = String((row && row.attendance_date) || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) set[day] = true;
    });
    return set;
  }

  function findMissing(expected, marked) {
    return expected.filter(function (d) {
      return !marked[d.iso];
    });
  }

  function wasDismissed(missing) {
    try {
      var raw = localStorage.getItem(storageKey());
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.at !== isoDate(new Date())) return false;
      var saved = Array.isArray(parsed.days) ? parsed.days.slice().sort().join('|') : '';
      var now = missing
        .map(function (d) {
          return d.iso;
        })
        .sort()
        .join('|');
      return saved === now;
    } catch (e) {
      return false;
    }
  }

  function markDismissed(missing) {
    try {
      localStorage.setItem(
        storageKey(),
        JSON.stringify({
          at: isoDate(new Date()),
          days: missing.map(function (d) {
            return d.iso;
          }),
        })
      );
    } catch (e) {}
  }

  function loadAttendance(from, to) {
    var api = attendanceApi();
    if (!api) return Promise.resolve([]);
    var url =
      api +
      (api.indexOf('?') >= 0 ? '&' : '?') +
      'from_date=' +
      encodeURIComponent(from) +
      '&to_date=' +
      encodeURIComponent(to);
    return fetch(url, { method: 'GET', headers: authHeaders() }).then(function (res) {
      return res.json().then(
        function (data) {
          if (!res.ok) return [];
          return Array.isArray(data) ? data : [];
        },
        function () {
          return [];
        }
      );
    });
  }

  function showReminder(missing) {
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'att-miss';
      var chips = missing
        .map(function (d) {
          return (
            '<li class="att-miss__day">' +
            '<i class="fa-solid fa-calendar-xmark" aria-hidden="true"></i>' +
            '<span>' +
            String(d.label).replace(/</g, '&lt;') +
            '</span>' +
            '</li>'
          );
        })
        .join('');

      overlay.innerHTML =
        '<div class="att-miss__backdrop" data-att-miss-close></div>' +
        '<section class="att-miss__card" role="dialog" aria-modal="true" aria-labelledby="att-miss-title">' +
        '<button type="button" class="att-miss__close" data-att-miss-close aria-label="Close">' +
        '<i class="fa-solid fa-xmark" aria-hidden="true"></i></button>' +
        '<p class="att-miss__badge"><i class="fa-solid fa-clipboard-user" aria-hidden="true"></i> Attendance check</p>' +
        '<h2 class="att-miss__title" id="att-miss-title">Attendance not marked</h2>' +
        '<p class="att-miss__lead">These days this week still need attendance (Tuesday is skipped as the holiday).</p>' +
        '<ul class="att-miss__days">' +
        chips +
        '</ul>' +
        '<div class="att-miss__actions">' +
        '<button type="button" class="att-miss__ok" data-att-miss-close>OK</button>' +
        '<a class="att-miss__open" href="attendance.html">' +
        '<i class="fa-solid fa-arrow-right" aria-hidden="true"></i>' +
        '<span>Open Attendance</span></a>' +
        '</div></section>';

      var finished = false;

      function close() {
        if (finished) return;
        finished = true;
        markDismissed(missing);
        document.removeEventListener('keydown', onKey);
        overlay.classList.remove('is-visible');
        setTimeout(function () {
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          resolve();
        }, 180);
      }

      function onKey(event) {
        if (event.key === 'Escape') close();
      }

      overlay.addEventListener('click', function (event) {
        if (event.target.closest('[data-att-miss-close]')) close();
      });

      var openBtn = overlay.querySelector('.att-miss__open');
      if (openBtn) {
        openBtn.addEventListener('click', function () {
          markDismissed(missing);
        });
      }

      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      requestAnimationFrame(function () {
        overlay.classList.add('is-visible');
        var ok = overlay.querySelector('.att-miss__ok');
        if (ok) ok.focus();
      });
    });
  }

  function run() {
    if (!sessionUser()) return;
    var range = weekRangeThroughToday();
    var expected = expectedDays(range);
    if (!expected.length) return;

    loadAttendance(range.from, range.to)
      .then(function (rows) {
        var missing = findMissing(expected, markedDateSet(rows));
        if (!missing.length) return;
        if (wasDismissed(missing)) return;
        return showReminder(missing);
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      window.setTimeout(run, 700);
    });
  } else {
    window.setTimeout(run, 700);
  }
})();

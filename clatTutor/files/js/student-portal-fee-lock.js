/**
 * HARD LOCK — student portal blocked when installment due_date is past.
 * Only button: Back to login. No Continue. No dismiss.
 */
(function (global) {
  'use strict';

  if (global.__CLATUTOR_FEE_LOCK_BOOTED__) return;
  global.__CLATUTOR_FEE_LOCK_BOOTED__ = true;

  var FEES_URL =
    (global.APP_CONFIG && global.APP_CONFIG.FEES_API) ||
    'https://6cyvuzbwl2.execute-api.ap-south-1.amazonaws.com/dev/fees';
  var FLAG = 'edportal_student_fee_lock';
  var running = false;

  function digits(v) {
    return String(v == null ? '' : v).replace(/\D/g, '');
  }

  function money(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '').replace(/[^\d.-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function day(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function parseDue(raw) {
    if (raw == null || raw === '') return null;
    var s = String(raw).trim().slice(0, 10);
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return isNaN(d.getTime()) ? null : d;
  }

  function inr(n) {
    return '₹ ' + Math.round(n).toLocaleString('en-IN');
  }

  function niceDate(d) {
    var mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return String(d.getDate()).padStart(2, '0') + ' ' + mo[d.getMonth()] + ' ' + d.getFullYear();
  }

  function getUser() {
    try {
      var s = global.Auth && Auth.getSession ? Auth.getSession() : null;
      if (!s || !s.user) return null;
      var role = String(s.role || '').toLowerCase();
      if (role === 'student') return s.user;
      // CRM handoff / odd role strings — still lock if this looks like a student user
      if (s.user.student_id != null || s.user.id != null) return s.user;
    } catch (e) {}
    return null;
  }

  function keys(user) {
    var sid =
      user.student_id != null && String(user.student_id).trim() !== ''
        ? String(user.student_id).trim()
        : user.id != null
          ? String(user.id).trim()
          : '';
    return {
      sid: sid,
      phone: digits(user.phone || user.parents_number || ''),
      email: String(user.email || user.login || '')
        .trim()
        .toLowerCase(),
      name: String(user.name || '')
        .trim()
        .toLowerCase()
        .replace(/\./g, '')
        .replace(/\s+/g, ' '),
    };
  }

  function match(row, k) {
    if (!row || !k) return false;
    var sid = String(row.student_id != null ? row.student_id : '').trim();
    var phone = digits(row.phone);
    var email = String(row.email || '')
      .trim()
      .toLowerCase();
    var name = String(row.name || '')
      .trim()
      .toLowerCase()
      .replace(/\./g, '')
      .replace(/\s+/g, ' ');
    if (k.sid && sid && k.sid === sid) return true;
    if (k.phone && phone && k.phone === phone) return true;
    if (k.email && email && k.email === email) return true;
    if (k.name && name && (name === k.name || name.indexOf(k.name) === 0 || k.name.indexOf(name) === 0)) {
      return true;
    }
    return false;
  }

  function tuition(r) {
    return money(r.tution_fess != null ? r.tution_fess : r.base_fees);
  }

  function paid(r) {
    var h = r.payment_history;
    if (typeof h === 'string') {
      try {
        h = JSON.parse(h);
      } catch (e) {
        h = null;
      }
    }
    if (Array.isArray(h) && h.length) {
      var s = 0;
      for (var i = 0; i < h.length; i++) {
        if (!h[i]) continue;
        s += money(h[i].amount != null ? h[i].amount : h[i].amt);
      }
      return s;
    }
    return money(r.amount_paid);
  }

  function planOf(r) {
    var p = r.installment_plan;
    if (typeof p === 'string') {
      try {
        p = JSON.parse(p);
      } catch (e) {
        return [];
      }
    }
    return Array.isArray(p) ? p : [];
  }

  function findOverdue(rows) {
    var today = day(new Date());
    var best = null;
    for (var i = 0; i < (rows || []).length; i++) {
      var r = rows[i];
      if (!r || r.request_delete === true) continue;
      var bal = tuition(r) - paid(r);
      if (!(bal > 0.5)) continue;
      var plan = planOf(r);
      for (var j = 0; j < plan.length; j++) {
        var it = plan[j];
        if (!it) continue;
        var due = parseDue(it.due_date != null ? it.due_date : it.dueDate);
        if (!due) continue;
        if (day(due).getTime() >= today.getTime()) continue;
        var amt = money(it.amount) || bal;
        var days = Math.round((today.getTime() - day(due).getTime()) / 86400000);
        if (!best || days > best.days) best = { amount: amt, due: due, days: days };
      }
    }
    return best;
  }

  function logout() {
    try {
      sessionStorage.removeItem(FLAG);
    } catch (e) {}
    if (global.Auth && typeof Auth.logout === 'function') {
      Auth.logout();
      return;
    }
    location.replace('../login.html');
  }

  function paintLock(user, item) {
    if (document.getElementById('clat-fee-lock')) return;

    try {
      sessionStorage.setItem(FLAG, '1');
    } catch (e) {}

    if (!document.getElementById('clat-fee-lock-css')) {
      var css = document.createElement('style');
      css.id = 'clat-fee-lock-css';
      css.textContent =
        '#clat-fee-lock{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:1.25rem;background:rgba(15,23,42,.88);font-family:system-ui,Segoe UI,sans-serif;}' +
        '#clat-fee-lock *{box-sizing:border-box;}' +
        '#clat-fee-lock .card{width:min(96vw,560px);background:#fff;border:3px solid #dc2626;border-radius:20px;padding:1.75rem 1.5rem 1.4rem;text-align:center;box-shadow:0 28px 80px rgba(0,0,0,.5);}' +
        '#clat-fee-lock .badge{display:inline-block;background:#fef2f2;color:#b91c1c;font-weight:800;font-size:.75rem;letter-spacing:.04em;text-transform:uppercase;padding:.35rem .85rem;border-radius:999px;margin-bottom:1rem;}' +
        '#clat-fee-lock h2{margin:0 0 .5rem;color:#991b1b;font-size:clamp(1.4rem,4vw,1.85rem);font-weight:900;}' +
        '#clat-fee-lock .amt{margin:.4rem 0 1rem;color:#dc2626;font-size:clamp(2rem,6vw,2.8rem);font-weight:900;}' +
        '#clat-fee-lock p{margin:0 auto;max-width:34rem;color:#374151;font-size:1.05rem;line-height:1.55;}' +
        '#clat-fee-lock .meta{margin:1.1rem 0 0;padding:1rem;border-radius:14px;background:#fff7f7;border:1px solid #fecaca;text-align:left;color:#4b5563;font-size:.95rem;}' +
        '#clat-fee-lock .meta div{margin:.2rem 0;}' +
        '#clat-fee-lock .meta strong{color:#111;}' +
        '#clat-fee-lock button{margin-top:1.35rem;width:100%;border:2px solid #e6b800;background:#ffcc00;color:#111;font-weight:800;font-size:1.05rem;padding:1.05rem 1rem;border-radius:12px;cursor:pointer;}' +
        'body.clat-fee-locked{overflow:hidden!important;}' +
        'body.clat-fee-locked .sidebar,body.clat-fee-locked .topbar,body.clat-fee-locked .app-shell,body.clat-fee-locked #stock,body.clat-fee-locked #app-root{pointer-events:none!important;filter:blur(2px);}';
      (document.head || document.documentElement).appendChild(css);
    }

    var name = (user && user.name) || 'Student';
    var first = String(name).trim().split(/\s+/)[0] || 'Student';
    var late = item.days === 1 ? '1 day overdue' : item.days + ' days overdue';
    var el = document.createElement('div');
    el.id = 'clat-fee-lock';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML =
      '<div class="card">' +
      '<div class="badge">Access blocked</div>' +
      '<h2>Fee payment overdue</h2>' +
      '<div class="amt">' +
      inr(item.amount) +
      '</div>' +
      '<p>Hi ' +
      first +
      ', your fee due date is over. You cannot use the student portal until fees are cleared at the centre (8150884422).</p>' +
      '<div class="meta">' +
      '<div><strong>Student:</strong> ' +
      String(name).replace(/</g, '&lt;') +
      '</div>' +
      '<div><strong>Due date:</strong> ' +
      niceDate(item.due) +
      ' · ' +
      late +
      '</div>' +
      '<div><strong>Contact:</strong> 8150884422</div>' +
      '</div>' +
      '<button type="button" id="clat-fee-lock-back">Back to login</button>' +
      '</div>';

    (document.body || document.documentElement).appendChild(el);
    document.body.classList.add('clat-fee-locked');
    document.body.style.overflow = 'hidden';

    var btn = document.getElementById('clat-fee-lock-back');
    if (btn) {
      btn.onclick = logout;
      try {
        btn.focus();
      } catch (e) {}
    }

    try {
      history.pushState({ clatFeeLock: 1 }, '', location.href);
      global.addEventListener('popstate', logout);
      global.addEventListener(
        'keydown',
        function (e) {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
          }
        },
        true
      );
    } catch (e) {}
  }

  function rowsFrom(data) {
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.fees)) return data.fees;
    if (data && Array.isArray(data.rows)) return data.rows;
    return [];
  }

  function getJson(url) {
    return fetch(url, { method: 'GET', headers: { Accept: 'application/json' } }).then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    });
  }

  function loadFees(user) {
    var k = keys(user);
    var urls = [];
    var q = FEES_URL.indexOf('?') >= 0 ? '&' : '?';
    if (k.sid) urls.push(FEES_URL + q + 'student_id=' + encodeURIComponent(k.sid));
    if (k.phone) urls.push(FEES_URL + q + 'phone=' + encodeURIComponent(k.phone));
    if (k.email) urls.push(FEES_URL + q + 'email=' + encodeURIComponent(k.email));
    urls.push(FEES_URL);

    function next(i) {
      if (i >= urls.length) return Promise.resolve([]);
      return getJson(urls[i])
        .then(function (data) {
          var rows = rowsFrom(data);
          if (!rows.length) return next(i + 1);
          var mine = rows.filter(function (r) {
            return match(r, k);
          });
          if (mine.length) return mine;
          if (i === urls.length - 1) return [];
          return next(i + 1);
        })
        .catch(function () {
          return next(i + 1);
        });
    }

    return next(0);
  }

  function run(explicitUser) {
    if (running) return Promise.resolve(false);
    if (document.getElementById('clat-fee-lock')) return Promise.resolve(true);

    var user = explicitUser || getUser();
    if (!user) return Promise.resolve(false);

    running = true;
    return loadFees(user)
      .then(function (rows) {
        running = false;
        var item = findOverdue(rows);
        if (!item) {
          try {
            sessionStorage.removeItem(FLAG);
          } catch (e) {}
          return false;
        }
        paintLock(user, item);
        return true;
      })
      .catch(function () {
        running = false;
        return false;
      });
  }

  global.StudentPortalFeeLock = { run: run };

  // Also keep old name working
  global.StudentFeeDueAlert = {
    run: run,
  };

  function boot() {
    var tries = 0;
    function tick() {
      tries += 1;
      var user = getUser();
      if (user) {
        run(user);
        return;
      }
      if (tries < 40) setTimeout(tick, 150);
    }
    tick();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);

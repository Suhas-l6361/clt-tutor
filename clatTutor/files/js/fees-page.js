  /**
   * fees.html — receipt meta, totals, Flatpickr dates, installments, payment mode.
   */
(function () {
  'use strict';

  var feesStudentsCache = [];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function cleanPhone(v) {
    var s = v == null ? '' : String(v).trim();
    if (!s || s === '0' || s === 'null' || s === 'undefined' || s === '—') return '';
    return s;
  }

  function preferredContactPhone(student, fallback) {
    var parent = cleanPhone(student && (student.parents_number || student.parentsNumber));
    if (parent) return parent;
    var own = cleanPhone(student && student.phone);
    if (own) return own;
    return cleanPhone(fallback) || '—';
  }

  function findCachedStudent(row) {
    if (!row || !feesStudentsCache.length) return null;
    var sid = row.student_id != null ? String(row.student_id).trim() : '';
    if (sid) {
      for (var i = 0; i < feesStudentsCache.length; i++) {
        var s = feesStudentsCache[i];
        if (s && String(s.student_id != null ? s.student_id : '').trim() === sid) return s;
      }
    }
    return null;
  }

  function firstStoredKey(val) {
    if (val == null || val === '') return '';
    if (typeof val === 'object' && !Array.isArray(val) && val.key) return String(val.key);
    if (typeof val === 'string') {
      try {
        var p = JSON.parse(val);
        if (Array.isArray(p) && p.length) {
          var x = p[0];
          if (typeof x === 'string') return x;
          if (x && x.key) return String(x.key);
          if (x && x.url) return String(x.url);
        }
        if (typeof p === 'string') return p;
      } catch (e) {
        return val;
      }
    }
    if (Array.isArray(val) && val.length) {
      var y = val[0];
      if (typeof y === 'string') return y;
      if (y && y.key) return String(y.key);
    }
    return '';
  }

  function studentImgKey(student) {
    if (!student) return '';
    return firstStoredKey(student.img_url) || (student.img_url ? String(student.img_url).trim() : '');
  }

  var feesPhotoSeq = 0;

  function hideFeesStudentPhoto() {
    var wrap = document.getElementById('fees-disp-photo');
    var img = document.getElementById('fees-disp-photo-img');
    if (wrap) wrap.hidden = true;
    if (img) {
      img.onload = null;
      img.onerror = null;
      img.removeAttribute('src');
      img.alt = '';
    }
  }

  function resolveStudentPhotoUrl(imgKey) {
    var key = String(imgKey || '').trim();
    if (!key) return Promise.resolve('');
    if (typeof window.resolveStudentPhotoDisplayUrl === 'function') {
      return window.resolveStudentPhotoDisplayUrl(key);
    }
    if (/^https?:\/\//i.test(key)) return Promise.resolve(key);
    return Promise.resolve('');
  }

  function showFeesStudentPhoto(student) {
    var wrap = document.getElementById('fees-disp-photo');
    var img = document.getElementById('fees-disp-photo-img');
    if (!wrap || !img) return;
    var key = studentImgKey(student);
    if (!key) {
      feesPhotoSeq += 1;
      hideFeesStudentPhoto();
      return;
    }
    var seq = ++feesPhotoSeq;
    resolveStudentPhotoUrl(key).then(function (url) {
      if (seq !== feesPhotoSeq) return;
      if (!url) {
        hideFeesStudentPhoto();
        return;
      }
      img.onload = function () {
        if (seq !== feesPhotoSeq) return;
        wrap.hidden = false;
      };
      img.onerror = function () {
        if (seq !== feesPhotoSeq) return;
        hideFeesStudentPhoto();
      };
      img.alt = student && student.name ? String(student.name) : 'Student photo';
      img.src = url;
    });
  }

  function currentStudentImgKey() {
    var sidEl = document.getElementById('fees-student-id');
    var sid = sidEl ? String(sidEl.value || '').trim() : '';
    return studentImgKey(findCachedStudent({ student_id: sid }));
  }

  function formatReceiptDate(d) {
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return pad2(d.getDate()) + '-' + months[d.getMonth()] + '-' + d.getFullYear();
  }

  function nextReceiptId() {
    var key = 'feesReceiptSeq';
    var day = new Date();
    var y = day.getFullYear();
    var m = pad2(day.getMonth() + 1);
    var da = pad2(day.getDate());
    var part = y + m + da;
    try {
      var raw = window.sessionStorage.getItem(key);
      var parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || parsed.day !== part) {
        parsed = { day: part, n: 0 };
      }
      parsed.n = (parsed.n || 0) + 1;
      window.sessionStorage.setItem(key, JSON.stringify(parsed));
      return 'REC-' + part + '-' + pad2(parsed.n % 100);
    } catch (e) {
      return 'REC-' + part + '-' + pad2(Math.floor(Math.random() * 99) + 1);
    }
  }

  function parseAmount(el) {
    if (!el) return 0;
    var v = String(el.value || '').replace(/,/g, '').trim();
    var n = parseFloat(v);
    return isFinite(n) ? n : 0;
  }

  function sanitizeNumericInputValue(v) {
    var s = String(v == null ? '' : v);
    s = s.replace(/[^\d.]/g, '');
    var firstDot = s.indexOf('.');
    if (firstDot >= 0) {
      s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
    }
    return s;
  }

  function enforceNumericInput(el) {
    if (!el) return;
    el.addEventListener('input', function () {
      var cleaned = sanitizeNumericInputValue(el.value);
      if (el.value !== cleaned) el.value = cleaned;
    });
  }

  function inrToWords(num) {
    var n = Math.floor(Math.abs(Number(num)) || 0);
    if (n === 0) return 'Zero';

    var ones = [
      '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
      'Seventeen', 'Eighteen', 'Nineteen'
    ];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    function twoDigits(x) {
      if (x < 20) return ones[x];
      var t = Math.floor(x / 10);
      var o = x % 10;
      return tens[t] + (o ? ' ' + ones[o] : '');
    }

    function threeDigits(x) {
      var h = Math.floor(x / 100);
      var rest = x % 100;
      var s = '';
      if (h) s += ones[h] + ' Hundred';
      if (rest) s += (s ? ' ' : '') + twoDigits(rest);
      return s || '';
    }

    var parts = [];
    var crore = Math.floor(n / 10000000);
    n %= 10000000;
    var lakh = Math.floor(n / 100000);
    n %= 100000;
    var thousand = Math.floor(n / 1000);
    n %= 1000;
    var hundred = n;

    if (crore) parts.push(threeDigits(crore) + ' Crore');
    if (lakh) parts.push(threeDigits(lakh) + ' Lakh');
    if (thousand) parts.push(threeDigits(thousand) + ' Thousand');
    if (hundred) parts.push(threeDigits(hundred));

    return 'INR ' + parts.join(' ').replace(/\s+/g, ' ').trim() + ' Only';
  }

  function destroyFp(el) {
    if (el && el._flatpickr) {
      el._flatpickr.destroy();
    }
  }

  function fpDateOpts() {
    return {
      dateFormat: 'Y-m-d',
      altInput: true,
      altFormat: 'd-m-Y',
      allowInput: false,
      clickOpens: true,
      appendTo: document.body,
      onReady: function (_d, _s, instance) {
        if (instance.altInput) {
          instance.altInput.placeholder = 'dd-mm-yyyy';
          instance.altInput.classList.add('fees-fp-alt');
        }
      },
    };
  }

  function bindDateInput(el) {
    if (!el || typeof window.flatpickr === 'undefined') return;
    if (el._flatpickr) return;
    window.flatpickr(el, fpDateOpts());
  }

  /* ------------------------------------------------------------------ *
   * Simple Day / Month / Year date selector (replaces the calendar).
   * Each group = 3 <select>s + a hidden input that holds the ISO value
   * (YYYY-MM-DD) so the rest of the code can keep reading `.value`.
   * ------------------------------------------------------------------ */
  var DATESEL_MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];

  function makeOption(value, label) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    return o;
  }

  function dateselYearRange() {
    var now = new Date().getFullYear();
    return { start: now - 5, end: now + 6 };
  }

  function daysInMonth(year, month) {
    var y = Number(year);
    var m = Number(month);
    if (!y || !m) return 31;
    return new Date(y, m, 0).getDate();
  }

  function selectHasOption(sel, value) {
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value === String(value)) return true;
    }
    return false;
  }

  function fillDateSelectOptions(group) {
    var day = group.querySelector('.fees-datesel__day');
    var month = group.querySelector('.fees-datesel__month');
    var year = group.querySelector('.fees-datesel__year');
    if (day && !day.dataset.filled) {
      day.appendChild(makeOption('', 'Day'));
      for (var d = 1; d <= 31; d++) day.appendChild(makeOption(String(d), String(d)));
      day.dataset.filled = '1';
    }
    if (month && !month.dataset.filled) {
      month.appendChild(makeOption('', 'Month'));
      for (var m = 0; m < 12; m++) month.appendChild(makeOption(String(m + 1), DATESEL_MONTHS[m]));
      month.dataset.filled = '1';
    }
    if (year && !year.dataset.filled) {
      year.appendChild(makeOption('', 'Year'));
      var r = dateselYearRange();
      for (var y = r.start; y <= r.end; y++) year.appendChild(makeOption(String(y), String(y)));
      year.dataset.filled = '1';
    }
  }

  function dateselGetIso(group) {
    var d = group.querySelector('.fees-datesel__day');
    var m = group.querySelector('.fees-datesel__month');
    var y = group.querySelector('.fees-datesel__year');
    var dv = d ? d.value : '';
    var mv = m ? m.value : '';
    var yv = y ? y.value : '';
    if (!dv || !mv || !yv) return '';
    return yv + '-' + pad2(Number(mv)) + '-' + pad2(Number(dv));
  }

  function dateselSyncHidden(group) {
    var hidden = group.querySelector('input[type="hidden"]');
    if (hidden) hidden.value = dateselGetIso(group);
  }

  function dateselClampDay(group) {
    var d = group.querySelector('.fees-datesel__day');
    var m = group.querySelector('.fees-datesel__month');
    var y = group.querySelector('.fees-datesel__year');
    if (!d) return;
    var max = daysInMonth(y && y.value, m && m.value);
    for (var i = 0; i < d.options.length; i++) {
      var opt = d.options[i];
      if (!opt.value) continue;
      opt.disabled = Number(opt.value) > max;
    }
    if (d.value && Number(d.value) > max) {
      d.value = '';
      dateselSyncHidden(group);
    }
  }

  function dateselSetIso(group, iso) {
    var d = group.querySelector('.fees-datesel__day');
    var m = group.querySelector('.fees-datesel__month');
    var y = group.querySelector('.fees-datesel__year');
    fillDateSelectOptions(group);
    var parts = iso ? String(iso).slice(0, 10).split('-') : [];
    var yy = parts[0] || '';
    var mm = parts[1] ? String(Number(parts[1])) : '';
    var dd = parts[2] ? String(Number(parts[2])) : '';
    if (yy && y && !selectHasOption(y, yy)) y.appendChild(makeOption(yy, yy));
    if (m) m.value = mm;
    if (y) y.value = yy;
    dateselClampDay(group);
    if (d) d.value = dd;
    dateselSyncHidden(group);
  }

  function wireDateSelGroup(group) {
    if (!group || group.dataset.wired) return;
    fillDateSelectOptions(group);
    group.dataset.wired = '1';
    group.addEventListener('change', function () {
      dateselClampDay(group);
      dateselSyncHidden(group);
    });
  }

  function wireAllDateSelGroups(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-datesel]').forEach(function (g) {
      wireDateSelGroup(g);
    });
  }

  function getStudentApiUrl() {
    var c = window.APP_CONFIG || {};
    return (
      c.STUDENT_GENERAL_INFO_API ||
      'https://qxzcr95mqb.execute-api.ap-south-1.amazonaws.com/dev/student_general_info'
    );
  }

  /** CRM fee receipts Lambda — `FEES_API` in config.js; empty string = local save only */
  function getFeesApiUrl() {
    var c = window.APP_CONFIG || {};
    var u = c.FEES_API;
    if (u === '') return '';
    if (u) return String(u).trim();
    return 'https://6cyvuzbwl2.execute-api.ap-south-1.amazonaws.com/dev/fees';
  }

  var FEE_DELETE_EMAILS = {
    'pranab.mehta@gmail.com': true,
    'niraj.clatutor@gmai.com': true,
    'niraj.clatutor@gmail.com': true,
    'biplavmehta@gmail.com': true,
  };

  function currentLoginEmail() {
    var session = typeof Auth !== 'undefined' && Auth.getSession ? Auth.getSession() : null;
    var user = session && session.user ? session.user : null;
    return String((user && (user.email || user.login)) || '')
      .trim()
      .toLowerCase();
  }

  function canDeleteFeeRows() {
    return !!FEE_DELETE_EMAILS[currentLoginEmail()];
  }

  function feesNotify(type, message) {
    if (typeof window.showFriendlyPopup === 'function') {
      window.showFriendlyPopup({
        type: type === 'success' ? 'success' : 'error',
        message: message,
        durationMs: 4000,
      });
      return;
    }
    window.alert(message);
  }

  function hasSavedStudentReceipt() {
    var sid = document.getElementById('fees-student-id');
    var studentId = sid ? String(sid.value || '').trim() : '';
    return !!(studentId && studentId !== '—' && feesEditState && feesEditState.id != null);
  }

  function applyFeeDeleteControls(root) {
    var allow = canDeleteFeeRows();
    var canRequest = !allow && hasSavedStudentReceipt();
    var scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('.fees-row-remove').forEach(function (btn) {
      btn.hidden = !allow;
    });
    scope.querySelectorAll('.fees-request-delete').forEach(function (btn) {
      btn.hidden = !canRequest;
    });
    document.querySelectorAll('.fees-th-action').forEach(function (th) {
      th.textContent = allow ? 'Remove' : canRequest ? 'Request' : '';
    });
    var hint = document.getElementById('fees-install-remove-hint');
    if (hint) {
      if (allow) {
        hint.hidden = false;
        hint.innerHTML =
          'Use <i class="fa-solid fa-trash-can" aria-hidden="true"></i> on a row to remove it when editing.';
      } else if (canRequest) {
        hint.hidden = false;
        hint.textContent = 'Request delete is for this student’s saved receipt.';
      } else {
        hint.hidden = true;
        hint.textContent = '';
      }
    }
  }

  function formatDobDisplay(dob) {
    if (dob == null || dob === '') return '—';
    var d = new Date(dob);
    if (isNaN(d.getTime())) return '—';
    return pad2(d.getDate()) + '-' + pad2(d.getMonth() + 1) + '-' + d.getFullYear();
  }

  function isFeesFormComplete() {
    var sid = document.getElementById('fees-student-id');
    var mode = document.getElementById('fees-pay-mode');
    var amt = document.getElementById('fees-amount-paid');
    return (
      sid &&
      String(sid.value || '').trim() !== '' &&
      mode &&
      String(mode.value || '').trim() !== '' &&
      amt &&
      String(amt.value || '').trim() !== ''
    );
  }

  function updateFeesActionsBar() {
    var bar = document.getElementById('fees-actions');
    if (!bar) return;
    bar.hidden = !isFeesFormComplete();
  }

  /** Build installment JSON for API — reads live DOM (not only FormData) */
  function collectInstallmentPlanFromDom() {
    var rows = document.querySelectorAll('#fees-installment-tbody tr.fees-install-row');
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var group = row.querySelector('[data-datesel]');
      if (group) dateselSyncHidden(group);
      var dIn = row.querySelector('.fees-install-date');
      var aIn = row.querySelector('.fees-install-amt');
      var due = dIn && dIn.value ? String(dIn.value).trim() : '';
      if (!due && group) due = dateselGetIso(group) || '';
      var amtRaw = aIn && aIn.value ? String(aIn.value).replace(/,/g, '').trim() : '';
      if (!due && !amtRaw) continue;
      out.push({ due_date: due, amount: amtRaw });
    }
    return out.length ? out : null;
  }

  /* ------------------------------------------------------------------ *
   * Payments received ledger — keeps a full history of every payment so
   * updating a receipt never erases the previous payment. The hidden
   * #fees-amount-paid (total) and #fees-pay-date (latest) mirrors keep
   * all the existing save / print code working unchanged.
   * ------------------------------------------------------------------ */
  function groupInr(n) {
    var v = Number(n);
    if (!Number.isFinite(v)) v = 0;
    try {
      return v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
    } catch (e) {
      return String(v);
    }
  }

  function snapshotPaymentModeFromForm() {
    var mode = String(valById('fees-pay-mode') || '').toLowerCase();
    var details = {};
    if (mode === 'cheque') {
      details.cheque_no = valById('fees-cheque-no');
      details.drawee_bank = valById('fees-cheque-bank');
      details.bank_branch = valById('fees-cheque-branch');
    } else if (mode === 'online') {
      details.transaction_id = valById('fees-online-txn');
      details.bank = valById('fees-online-bank');
    } else if (mode === 'card') {
      details.card_last4 = valById('fees-card-last4');
      details.network = selectLabel('fees-card-network') || valById('fees-card-network');
    } else if (mode === 'upi') {
      details.transaction_id = valById('fees-upi-txn');
    } else if (mode === 'other') {
      details.notes = valById('fees-other-detail');
    }
    return { mode: mode, details: details };
  }

  function normalizePaymentEntryMeta(meta) {
    if (!meta || typeof meta !== 'object') return { mode: '', details: {} };
    var mode = String(meta.mode || meta.payment_mode || meta.paymentMode || '').toLowerCase();
    var details = meta.details && typeof meta.details === 'object' ? meta.details : {};
    if (!Object.keys(details).length) {
      if (meta.cheque_no || meta.chequeNo) details.cheque_no = meta.cheque_no || meta.chequeNo;
      if (meta.drawee_bank || meta.DraweeBank || meta.chequeBank) {
        details.drawee_bank = meta.drawee_bank || meta.DraweeBank || meta.chequeBank;
      }
      if (meta.bank_branch || meta.bankBranch || meta.chequeBranch) {
        details.bank_branch = meta.bank_branch || meta.bankBranch || meta.chequeBranch;
      }
      if (meta.transaction_id || meta.transation_id || meta.onlineTxnId || meta.upiTransation_id || meta.upiTransactionId) {
        details.transaction_id =
          meta.transaction_id || meta.transation_id || meta.onlineTxnId || meta.upiTransation_id || meta.upiTransactionId;
      }
      if (meta.bank || meta.onlineBank) details.bank = meta.bank || meta.onlineBank;
      if (meta.card_last4 || meta.cardNum || meta.cardLast4) details.card_last4 = meta.card_last4 || meta.cardNum || meta.cardLast4;
      if (meta.network || meta.cardNetwork) details.network = meta.network || meta.cardNetwork;
      if (meta.notes || meta.paymentDetails || meta.otherPaymentDetail) {
        details.notes = meta.notes || meta.paymentDetails || meta.otherPaymentDetail;
      }
    }
    return { mode: mode, details: details };
  }

  function formatPaymentDetailsText(mode, details) {
    var d = details && typeof details === 'object' ? details : {};
    var m = String(mode || '').toLowerCase();
    var parts = [];
    if (m === 'cheque') {
      if (d.cheque_no) parts.push('Cheque ' + d.cheque_no);
      if (d.drawee_bank) parts.push(d.drawee_bank);
      if (d.bank_branch) parts.push(d.bank_branch);
    } else if (m === 'online') {
      if (d.transaction_id) parts.push('UTR ' + d.transaction_id);
      if (d.bank) parts.push(d.bank);
    } else if (m === 'card') {
      if (d.card_last4) parts.push('Card ****' + d.card_last4);
      if (d.network) parts.push(d.network);
    } else if (m === 'upi') {
      if (d.transaction_id) parts.push('Txn ' + d.transaction_id);
    } else if (m === 'other') {
      if (d.notes) parts.push(d.notes);
    } else if (m === 'cash') {
      parts.push('Cash');
    }
    return parts.length ? parts.join(' · ') : '—';
  }

  function paymentDetailsToInput(mode, details) {
    var d = details && typeof details === 'object' ? details : {};
    var m = String(mode || '').toLowerCase();
    if (m === 'cheque') {
      var parts = [];
      if (d.cheque_no) parts.push(d.cheque_no);
      if (d.drawee_bank) parts.push(d.drawee_bank);
      if (d.bank_branch) parts.push(d.bank_branch);
      return parts.join(' · ');
    }
    if (m === 'online' || m === 'upi') return d.transaction_id ? String(d.transaction_id) : '';
    if (m === 'card') {
      var card = d.card_last4 ? '****' + d.card_last4 : '';
      return [card, d.network].filter(Boolean).join(' · ');
    }
    if (m === 'other') return d.notes ? String(d.notes) : '';
    return '';
  }

  function paymentDetailsFromInput(mode, text) {
    var m = String(mode || '').toLowerCase();
    var t = String(text || '').trim();
    if (!t) return {};
    if (m === 'cheque') return { cheque_no: t };
    if (m === 'online' || m === 'upi') return { transaction_id: t };
    if (m === 'card') {
      var digits = t.replace(/\D/g, '');
      var last4 = digits.length >= 4 ? digits.slice(-4) : digits;
      return last4 ? { card_last4: last4, network: t.replace(/[*0-9\s]/g, '').trim() || undefined } : {};
    }
    if (m === 'other') return { notes: t };
    return {};
  }

  function readPaymentRowMeta(row) {
    if (!row) return { mode: '', details: {} };
    var modeSel = row.querySelector('.fees-payment-mode-select');
    var detailsIn = row.querySelector('.fees-payment-details-input');
    var mode = modeSel ? String(modeSel.value || '').toLowerCase() : '';
    var details = paymentDetailsFromInput(mode, detailsIn ? detailsIn.value : '');
    if (!mode) {
      var input = row.querySelector('.fees-payment-meta');
      if (input && input.value) {
        try {
          return normalizePaymentEntryMeta(JSON.parse(input.value));
        } catch (e) {}
      }
    }
    return { mode: mode, details: details };
  }

  function writePaymentRowMeta(row, meta) {
    if (!row) return;
    var normalized = normalizePaymentEntryMeta(meta);
    var modeSel = row.querySelector('.fees-payment-mode-select');
    var detailsIn = row.querySelector('.fees-payment-details-input');
    var input = row.querySelector('.fees-payment-meta');
    if (modeSel) modeSel.value = normalized.mode || '';
    if (detailsIn) detailsIn.value = paymentDetailsToInput(normalized.mode, normalized.details);
    if (input) input.value = JSON.stringify(normalized);
  }

  function syncPaymentRowMetaFromInputs(row) {
    if (!row) return;
    var meta = readPaymentRowMeta(row);
    writePaymentRowMeta(row, meta);
  }

  function applyReceiptLevelModeFromHistory(history) {
    var items = normalizePaymentHistory(history);
    if (!items.length) return;
    var last = items[items.length - 1];
    var meta = normalizePaymentEntryMeta(last);
    if (!meta.mode) return;
    setInputVal('fees-pay-mode', meta.mode);
    var modeEl = document.getElementById('fees-pay-mode');
    if (modeEl) modeEl.dispatchEvent(new Event('change', { bubbles: true }));
    var d = meta.details || {};
    setInputVal('fees-cheque-no', d.cheque_no || '');
    setInputVal('fees-cheque-bank', d.drawee_bank || '');
    setInputVal('fees-cheque-branch', d.bank_branch || '');
    setInputVal('fees-online-txn', d.transaction_id || '');
    setInputVal('fees-online-bank', d.bank || '');
    setInputVal('fees-card-last4', d.card_last4 || '');
    setInputVal('fees-card-network', d.network ? String(d.network).toLowerCase() : '');
    setInputVal('fees-upi-txn', d.transaction_id || '');
    setInputVal('fees-other-detail', d.notes || '');
  }

  function collectPaymentHistoryFromDom() {
    var rows = document.querySelectorAll('#fees-payment-tbody tr.fees-payment-row');
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var g = row.querySelector('[data-datesel]');
      if (g) dateselSyncHidden(g);
      var dIn = row.querySelector('.fees-payment-date');
      var aIn = row.querySelector('.fees-payment-amt');
      var date = dIn && dIn.value ? String(dIn.value).trim() : '';
      if (!date && g) date = dateselGetIso(g);
      var amt = aIn && aIn.value ? String(aIn.value).replace(/,/g, '').trim() : '';
      if (!date && !amt) continue;
      var meta = readPaymentRowMeta(row);
      out.push({
        date: date,
        amount: amt,
        mode: meta.mode || '',
        details: meta.details || {},
      });
    }
    return out.length ? out : null;
  }

  function getPaymentTotals() {
    var rows = document.querySelectorAll('#fees-payment-tbody tr.fees-payment-row');
    var total = 0;
    var latestIso = '';
    var count = 0;
    for (var i = 0; i < rows.length; i++) {
      var dIn = rows[i].querySelector('.fees-payment-date');
      var aIn = rows[i].querySelector('.fees-payment-amt');
      var date = dIn && dIn.value ? String(dIn.value).slice(0, 10) : '';
      var amtRaw = aIn ? String(aIn.value || '').replace(/,/g, '').trim() : '';
      var amt = parseFloat(amtRaw);
      if (amtRaw !== '' && Number.isFinite(amt)) {
        total += amt;
        count += 1;
      }
      if (date && (!latestIso || date > latestIso)) latestIso = date;
    }
    return { total: total, latestIso: latestIso, count: count };
  }

  var settlementAnchor = { installments: [], paid: 0 };
  var settlementLock = false;

  function roundMoney(n) {
    var v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.round(v * 100) / 100;
  }

  function readInstallmentModels() {
    var out = [];
    document.querySelectorAll('#fees-installment-tbody tr.fees-install-row').forEach(function (row) {
      var group = row.querySelector('[data-datesel]');
      if (group) dateselSyncHidden(group);
      var dateIn = row.querySelector('.fees-install-date');
      var amtIn = row.querySelector('.fees-install-amt');
      var due = dateIn && dateIn.value ? String(dateIn.value).slice(0, 10) : '';
      if (!due && group) due = dateselGetIso(group) || '';
      var amt = amtIn ? parseFloat(String(amtIn.value || '').replace(/,/g, '').trim()) : NaN;
      if (!(Number.isFinite(amt) && amt > 0.004)) return;
      out.push({ due: due, amount: roundMoney(amt) });
    });
    return out;
  }

  function captureSettlementAnchor() {
    if (settlementLock) return;
    settlementAnchor = {
      installments: readInstallmentModels(),
      paid: roundMoney(getPaymentTotals().total),
    };
  }

  function settleInstallmentModels(baseline, extraPaid) {
    var rows = (baseline || []).map(function (row) {
      return { due: row.due || '', amount: roundMoney(row.amount) };
    });
    var extra = roundMoney(extraPaid);
    if (extra > 0.004) {
      var order = rows.map(function (row, index) {
        return { index: index, due: row.due || '9999-99-99' };
      });
      order.sort(function (a, b) {
        if (a.due !== b.due) return a.due < b.due ? -1 : 1;
        return a.index - b.index;
      });
      var left = extra;
      for (var i = 0; i < order.length && left > 0.004; i++) {
        var row = rows[order[i].index];
        if (row.amount <= 0.004) continue;
        if (row.amount <= left + 0.004) {
          left = roundMoney(left - row.amount);
          row.amount = 0;
        } else {
          row.amount = roundMoney(row.amount - left);
          left = 0;
        }
      }
    } else if (extra < -0.004) {
      var give = roundMoney(-extra);
      var target = null;
      rows.forEach(function (row) {
        if (!target || (row.due && (!target.due || row.due < target.due))) target = row;
      });
      if (target) target.amount = roundMoney(target.amount + give);
      else {
        var due = '';
        (baseline || []).forEach(function (row) {
          if (row.due && (!due || row.due < due)) due = row.due;
        });
        rows.push({ due: due, amount: give });
      }
    }
    return rows.filter(function (row) {
      return row.amount > 0.004;
    });
  }

  function writeInstallmentModels(models) {
    var current = readInstallmentModels();
    var same =
      current.length === models.length &&
      current.every(function (row, index) {
        return row.due === models[index].due && row.amount === models[index].amount;
      });
    if (same) return;
    settlementLock = true;
    populateInstallmentsFromPlan(
      models.map(function (row) {
        return { due_date: row.due, amount: String(row.amount) };
      })
    );
    settlementLock = false;
    updateTally();
  }

  function applyPaymentToInstallments() {
    if (settlementLock) return;
    var extra = roundMoney(getPaymentTotals().total - settlementAnchor.paid);
    writeInstallmentModels(settleInstallmentModels(settlementAnchor.installments, extra));
  }

  function recomputePaymentTotals() {
    var totals = getPaymentTotals();
    var hiddenAmt = document.getElementById('fees-amount-paid');
    var hiddenDate = document.getElementById('fees-pay-date');
    var display = document.getElementById('fees-amount-paid-display');
    if (hiddenAmt) hiddenAmt.value = totals.total > 0 ? String(totals.total) : '';
    if (hiddenDate) hiddenDate.value = totals.latestIso || '';
    if (display) display.value = totals.total > 0 ? groupInr(totals.total) : '';
    var words = document.getElementById('fees-amount-words');
    if (words && document.activeElement !== words && !words.dataset.touched) {
      words.value = totals.total ? inrToWords(totals.total) : '';
    }
    updateFeesActionsBar();
    updateTally();
  }

  function syncPaymentRows(tbody) {
    if (!tbody) tbody = document.getElementById('fees-payment-tbody');
    if (!tbody) return;
    var rows = tbody.querySelectorAll('.fees-payment-row');
    var emptyHint = document.getElementById('fees-payment-empty');
    if (emptyHint) emptyHint.hidden = rows.length > 0;
    rows.forEach(function (row, i) {
      var num = row.querySelector('.fees-payment-num');
      if (num) num.textContent = String(i + 1);
      var g = row.querySelector('[data-datesel]');
      if (g) wireDateSelGroup(g);
      var meta = readPaymentRowMeta(row);
      writePaymentRowMeta(row, meta);
      var modeSel = row.querySelector('.fees-payment-mode-select');
      var detailsIn = row.querySelector('.fees-payment-details-input');
      if (modeSel && !modeSel.dataset.wired) {
        modeSel.dataset.wired = '1';
        modeSel.addEventListener('change', function () {
          syncPaymentRowMetaFromInputs(row);
        });
      }
      if (detailsIn && !detailsIn.dataset.wired) {
        detailsIn.dataset.wired = '1';
        detailsIn.addEventListener('input', function () {
          syncPaymentRowMetaFromInputs(row);
        });
        detailsIn.addEventListener('change', function () {
          syncPaymentRowMetaFromInputs(row);
        });
      }
      var rm = row.querySelector('.fees-row-remove');
      if (rm) {
        var label = rows.length > 1 ? 'Remove payment ' + (i + 1) : 'Remove this payment';
        rm.setAttribute('aria-label', label);
        rm.title = label;
      }
    });
    applyFeeDeleteControls(tbody);
  }

  function addPaymentRow(iso, amount, meta) {
    var tpl = document.getElementById('fees-payment-row-tpl');
    var tbody = document.getElementById('fees-payment-tbody');
    if (!tpl || !tbody) return;
    var node = tpl.content.firstElementChild.cloneNode(true);
    tbody.appendChild(node);
    var group = node.querySelector('[data-datesel]');
    if (group) {
      wireDateSelGroup(group);
      dateselSetIso(group, iso ? String(iso).slice(0, 10) : '');
    }
    var amtIn = node.querySelector('.fees-payment-amt');
    if (amtIn) amtIn.value = amount != null && String(amount).trim() !== '' ? String(amount) : '';
    enforceNumericInput(amtIn);
    writePaymentRowMeta(node, meta || snapshotPaymentModeFromForm());
    syncPaymentRows(tbody);
    recomputePaymentTotals();
  }

  function ensureDefaultPaymentRow() {
    var tbody = document.getElementById('fees-payment-tbody');
    if (!tbody || tbody.querySelector('.fees-payment-row')) return;
    addPaymentRow('', '');
  }

  function normalizePaymentHistory(hist) {
    if (hist == null) return [];
    if (typeof hist === 'string') {
      try {
        hist = JSON.parse(hist);
      } catch (e) {
        return [];
      }
    }
    if (!Array.isArray(hist)) return [];
    return hist
      .map(function (it) {
        if (!it || typeof it !== 'object') return null;
        var date =
          it.date != null ? it.date : it.payment_date != null ? it.payment_date : it.paymentDate;
        var amount = it.amount != null ? it.amount : it.amt;
        var meta = normalizePaymentEntryMeta(it);
        return {
          date: date ? String(date).slice(0, 10) : '',
          amount: amount != null ? String(amount).trim() : '',
          mode: meta.mode,
          details: meta.details,
        };
      })
      .filter(function (x) {
        return x && (x.date || x.amount);
      });
  }

  function populatePaymentsFromHistory(list) {
    var tbody = document.getElementById('fees-payment-tbody');
    if (!tbody) return;
    tbody.querySelectorAll('.fees-payment-row').forEach(function (r) {
      r.remove();
    });
    var items = normalizePaymentHistory(list);
    items.forEach(function (it) {
      addPaymentRow(it.date, it.amount, { mode: it.mode, details: it.details });
    });
    syncPaymentRows(tbody);
    recomputePaymentTotals();
  }

  /** Populate the payments ledger from a GET /fees row, falling back to the
   * legacy single amount_paid / payment_date columns when there is no history. */
  function populatePaymentsFromRecord(row) {
    var hist = normalizePaymentHistory(row.payment_history);
    if (!hist.length) {
      var d = row.payment_date ? String(row.payment_date).slice(0, 10) : '';
      var a = row.amount_paid != null && row.amount_paid !== '' ? String(row.amount_paid) : '';
      if (d || a) {
        hist = [{
          date: d,
          amount: a,
          mode: String(row.payement_mode || '').toLowerCase(),
          details: {
            cheque_no: row.cheque_no,
            drawee_bank: row.DraweeBank,
            bank_branch: row.bank_branch,
            transaction_id: row.transation_id || row.upiTransation_id,
            bank: row.bank,
            card_last4: row.cardNum,
            network: row.network,
            notes: row.paymentDetails,
          },
        }];
      }
    } else {
      hist.forEach(function (item, idx) {
        if (item.mode) return;
        if (hist.length === 1 && row.payement_mode) {
          item.mode = String(row.payement_mode).toLowerCase();
          item.details = {
            cheque_no: row.cheque_no,
            drawee_bank: row.DraweeBank,
            bank_branch: row.bank_branch,
            transaction_id: row.transation_id || row.upiTransation_id,
            bank: row.bank,
            card_last4: row.cardNum,
            network: row.network,
            notes: row.paymentDetails,
          };
        } else if (idx === hist.length - 1 && row.payement_mode) {
          item.mode = String(row.payement_mode).toLowerCase();
          item.details = {
            cheque_no: row.cheque_no,
            drawee_bank: row.DraweeBank,
            bank_branch: row.bank_branch,
            transaction_id: row.transation_id || row.upiTransation_id,
            bank: row.bank,
            card_last4: row.cardNum,
            network: row.network,
            notes: row.paymentDetails,
          };
        }
      });
    }
    populatePaymentsFromHistory(hist);
    applyReceiptLevelModeFromHistory(hist);
  }

  function buildPaymentRowsHtml(rows) {
    var html = '';
    var count = 0;
    (rows || []).forEach(function (it) {
      var dv = it && (it.date != null ? it.date : it.payment_date != null ? it.payment_date : it.paymentDate);
      var av = it && (it.amount != null ? it.amount : it.amt);
      dv = dv ? String(dv).slice(0, 10) : '';
      av = av != null ? String(av).trim() : '';
      if (!dv && !av) return;
      var meta = normalizePaymentEntryMeta(it);
      count += 1;
      html +=
        '<tr><td>' +
        escHtml(String(count)) +
        '</td><td>' +
        escHtml(fmtIsoDateInput(dv)) +
        '</td><td>' +
        escHtml(meta.mode ? payModeLabel(meta.mode) : '—') +
        '</td><td>' +
        escHtml(formatPaymentDetailsText(meta.mode, meta.details)) +
        '</td><td class="fees-print__num">' +
        escHtml(av ? '₹ ' + av : '—') +
        '</td></tr>';
    });
    return { html: html, count: count };
  }

  /* ------------------------------------------------------------------ *
   * Tally: tuition fee must equal (total paid + all installments).
   * Amounts are rounded to paise so display/save don't false-mismatch.
   * ------------------------------------------------------------------ */
  function computeTallyState() {
    var tuition = roundMoney(parseAmount(document.getElementById('fees-base')));
    var totalPaid = roundMoney(getPaymentTotals().total);
    var installTotal = 0;
    document.querySelectorAll('#fees-installment-tbody tr.fees-install-row').forEach(function (r) {
      var aIn = r.querySelector('.fees-install-amt');
      var v = aIn ? parseFloat(String(aIn.value || '').replace(/,/g, '').trim()) : NaN;
      /* Ignore blank/zero placeholder rows — same rule as settlement. */
      if (Number.isFinite(v) && v > 0.004) installTotal += v;
    });
    installTotal = roundMoney(installTotal);
    var accounted = roundMoney(totalPaid + installTotal);
    var diff = roundMoney(accounted - tuition);
    var hasTuition = tuition > 0;
    return {
      tuition: tuition,
      totalPaid: totalPaid,
      installTotal: installTotal,
      accounted: accounted,
      diff: diff,
      hasTuition: hasTuition,
      matched: hasTuition ? Math.abs(diff) <= 0.5 : null,
    };
  }

  function updateTally() {
    var el = document.getElementById('fees-tally');
    if (!el) return;
    var s = computeTallyState();
    if (!s.hasTuition) {
      el.hidden = true;
      el.className = 'fees-tally';
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    if (s.matched) {
      el.className = 'fees-tally fees-tally--ok';
      el.innerHTML =
        '<span>Totals match — paid <strong class="fees-tally__num">₹' +
        groupInr(s.totalPaid) +
        '</strong> + installments <strong class="fees-tally__num">₹' +
        groupInr(s.installTotal) +
        '</strong> = tuition <strong class="fees-tally__num">₹' +
        groupInr(s.tuition) +
        '</strong>.</span>';
    } else {
      el.className = 'fees-tally fees-tally--warn';
      var diff = s.accounted - s.tuition;
      var diffTxt =
        diff > 0
          ? 'over by ₹' + groupInr(Math.abs(diff))
          : 'short by ₹' + groupInr(Math.abs(diff));
      el.innerHTML =
        '<span>Does not tally — paid <strong class="fees-tally__num">₹' +
        groupInr(s.totalPaid) +
        '</strong> + installments <strong class="fees-tally__num">₹' +
        groupInr(s.installTotal) +
        '</strong> = <strong class="fees-tally__num">₹' +
        groupInr(s.accounted) +
        '</strong>, but tuition fee is <strong class="fees-tally__num">₹' +
        groupInr(s.tuition) +
        '</strong> (' +
        diffTxt +
        ').</span>';
    }
  }

  function wirePayments() {
    var tbody = document.getElementById('fees-payment-tbody');
    var btnAdd = document.getElementById('fees-payment-add');
    if (!tbody || !btnAdd) return;

    btnAdd.addEventListener('click', function () {
      addPaymentRow('', '', snapshotPaymentModeFromForm());
    });

    tbody.addEventListener('click', function (e) {
      var btn = e.target.closest('.fees-row-remove');
      if (!btn || btn.hidden) return;
      var row = btn.closest('.fees-payment-row');
      if (!row) return;
      row.remove();
      syncPaymentRows(tbody);
      recomputePaymentTotals();
      applyPaymentToInstallments();
    });

    tbody.addEventListener('input', function (e) {
      if (e.target.classList.contains('fees-payment-amt')) {
        recomputePaymentTotals();
        applyPaymentToInstallments();
      }
    });
    tbody.addEventListener('change', function (e) {
      if (e.target.classList.contains('fees-payment-date') || e.target.closest('[data-datesel]')) {
        recomputePaymentTotals();
      }
    });

    ensureDefaultPaymentRow();
    applyFeeDeleteControls(tbody);
    recomputePaymentTotals();
    captureSettlementAnchor();
  }

  function escHtml(s) {
    var d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function escAttr(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;');
  }

  /** Resolve img src so we never need <base href="fees.html"> in the print HTML (Chrome often prints that URL in the footer). */
  function absolutizeImgSrcInHtml(fragmentHtml) {
    var wrap = document.createElement('div');
    wrap.innerHTML = fragmentHtml;
    var imgs = wrap.querySelectorAll('img[src]');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      var s = img.getAttribute('src');
      if (!s) continue;
      if (/^(https?:|data:|blob:)/i.test(s)) continue;
      try {
        img.setAttribute('src', new URL(s, document.baseURI).href);
      } catch (e) {}
    }
    return wrap.innerHTML;
  }

  function isPrintablePhotoSrc(s) {
    return /^(https?:|data:|blob:)/i.test(String(s || '').trim());
  }

  function liveStudentPhotoSrc() {
    var wrap = document.getElementById('fees-disp-photo');
    var img = document.getElementById('fees-disp-photo-img');
    if (!wrap || wrap.hidden || !img) return '';
    if (img.naturalWidth > 0 && img.currentSrc) return img.currentSrc;
    if (img.naturalWidth > 0 && img.src) return img.src;
    return '';
  }

  function photoSrcToDataUrl(url) {
    return new Promise(function (resolve) {
      if (!url) {
        resolve('');
        return;
      }
      if (/^data:/i.test(url)) {
        resolve(url);
        return;
      }
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var settled = false;
      function done(src) {
        if (settled) return;
        settled = true;
        resolve(src || '');
      }
      img.onload = function () {
        try {
          var canvas = document.createElement('canvas');
          var w = img.naturalWidth || 240;
          var h = img.naturalHeight || 300;
          var max = 520;
          if (w > max || h > max) {
            var scale = max / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          done(canvas.toDataURL('image/jpeg', 0.86));
        } catch (e) {
          done(url);
        }
      };
      img.onerror = function () {
        done(url);
      };
      window.setTimeout(function () {
        done(url);
      }, 3500);
      img.src = url;
    });
  }

  /** Shared iframe print path (same as “Print receipt” / Ctrl+P). */
  function printFeesSheetDom() {
    var sheet = document.getElementById('fees-print-sheet');
    if (!sheet) return;

    var iframe = document.getElementById('fees-print-iframe');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'fees-print-iframe';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.setAttribute('title', 'Print');
      iframe.style.cssText =
        'position:fixed;left:-1200px;top:0;width:794px;height:1123px;border:0;opacity:0;pointer-events:none;';
      document.body.appendChild(iframe);
    }

    var baseHref = document.baseURI || String(window.location.href);
    var feesCssUrl = new URL('../css/fees.css?v=20260815print4', baseHref).href;
    var fontCss =
      'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&family=Shrikhand&display=swap';

    var sheetHtml = absolutizeImgSrcInHtml(sheet.outerHTML);

    var docHtml =
      '<!DOCTYPE html><html lang="en" class="fees-page"><head><meta charset="utf-8">' +
      '<title></title>' +
      '<link rel="stylesheet" href="' +
      escAttr(feesCssUrl) +
      '" />' +
      '<link rel="stylesheet" href="' +
      escAttr(fontCss) +
      '" />' +
      '<style>.fees-receipt-scope .fees-print-sheet{display:flex!important;flex-direction:column;}</style>' +
      '</head><body class="app-body fees-page">' +
      '<div class="fees-receipt-scope">' +
      sheetHtml +
      '</div></body></html>';

    iframe.onload = function () {
      iframe.onload = null;
      var doc = iframe.contentDocument;
      var imgs = doc ? doc.querySelectorAll('img') : [];
      var waits = [];
      for (var i = 0; i < imgs.length; i++) {
        if (imgs[i].complete) continue;
        waits.push(
          new Promise(function (resolve) {
            imgs[i].addEventListener('load', resolve, { once: true });
            imgs[i].addEventListener('error', resolve, { once: true });
          })
        );
      }
      var ready = waits.length ? Promise.all(waits) : Promise.resolve();
      var timeout = new Promise(function (resolve) {
        window.setTimeout(resolve, 3500);
      });
      Promise.race([ready, timeout]).then(function () {
        window.setTimeout(function () {
          try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
          } catch (e) {}
        }, 80);
      });
    };

    iframe.srcdoc = docHtml;
  }

  /**
   * Prints only the iframe srcdoc (URL ≈ about:srcdoc).
   * No <base href> to the CRM page. If a URL still appears, disable “Headers and footers” in the print dialog.
   */
  function printFeesReceipt() {
    prepareAndPrintPayload(buildPrintPayloadFromForm());
  }

  function valById(id) {
    var e = document.getElementById(id);
    return e && e.value != null ? String(e.value).trim() : '';
  }

  function txtById(id) {
    var e = document.getElementById(id);
    return e ? String(e.textContent || '').trim() : '';
  }

  function fmtIsoDateInput(v) {
    if (!v) return '—';
    var p = String(v).split('-');
    if (p.length !== 3) return v;
    return pad2(parseInt(p[2], 10)) + '-' + pad2(parseInt(p[1], 10)) + '-' + p[0];
  }

  function selectLabel(id) {
    var s = document.getElementById(id);
    if (!s || !s.options || s.selectedIndex < 0) return '—';
    return String(s.options[s.selectedIndex].text || '').trim() || '—';
  }

  function printLineHtml(k, v) {
    return (
      '<div class="fees-print__line">' +
      '<span class="fees-print__k">' +
      escHtml(k) +
      '</span>' +
      '<span class="fees-print__v">' +
      escHtml(v || '—') +
      '</span></div>'
    );
  }

  var FEES_ORG_NAME = 'MindTree Education';
  var FEES_GSTIN = '29 ABCFM 3112 C1ZT';
  var FEES_BRANCH_ADDRESSES = {
    MALLESHWARM:
      'CLATutor, 1st Floor #92, 15th Cross Margosa Road, Malleshwaram, Bangalore-560003',
    JAYANAGAR:
      'CLATutor, Opp. Cosmopolitan Club, No. 295, 4th Floor, Sri Krishna Complex, 22nd Cross, 10th Main Rd, Jayanagar, Bengaluru-560011',
    YALAHANKA:
      'CLATutor, Next to Seshadripuram Public School, Mother Dairy Road, Yelahanka New Town, Bengaluru-560064',
  };

  function normalizeBranchKey(branch) {
    var s = String(branch || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
    if (!s) return 'MALLESHWARM';
    if (s.indexOf('MALLE') >= 0) return 'MALLESHWARM';
    if (s.indexOf('JAYA') >= 0) return 'JAYANAGAR';
    if (s.indexOf('YALA') >= 0 || s.indexOf('YELAH') >= 0) return 'YALAHANKA';
    return s;
  }

  function getBranchOfficeAddress(branch) {
    var key = normalizeBranchKey(branch);
    return FEES_BRANCH_ADDRESSES[key] || FEES_BRANCH_ADDRESSES.MALLESHWARM;
  }

  function buildInstallRowsHtml(rows) {
    var html = '';
    var count = 0;
    (rows || []).forEach(function (item) {
      var dv = item.due != null ? item.due : '';
      var av = item.amt != null ? item.amt : '';
      if (!dv && !av) return;
      count += 1;
      html +=
        '<tr><td>' +
        escHtml(String(count)) +
        '</td><td>' +
        escHtml(fmtIsoDateInput(dv)) +
        '</td><td class="fees-print__num">' +
        escHtml(av || '—') +
        '</td></tr>';
    });
    return { html: html, count: count };
  }

  function ensurePrintCopiesInDom() {
    var duplex = document.getElementById('fees-print-duplex');
    var tpl = document.getElementById('fees-print-copy-tpl');
    if (!duplex || !tpl) return;
    var existing = duplex.querySelector('.fees-print__copy');
    var payWrapExisting = existing && existing.querySelector('.js-print-payments-wrap');
    var paymentsOk = !!(payWrapExisting && payWrapExisting.parentNode === existing);
    if (
      existing &&
      paymentsOk &&
      existing.querySelector('.fees-print__copy-foot') &&
      existing.querySelector('.js-print-org-address') &&
      existing.querySelector('.fees-print__signs') &&
      existing.querySelector('.fees-print__doc-title')
    ) {
      return;
    }
    duplex.innerHTML = '';

    var labels = ['Parent copy', 'Office copy'];
    labels.forEach(function (label, idx) {
      if (idx === 1) {
        var tear = document.createElement('div');
        tear.className = 'fees-print__tear';
        tear.innerHTML = '<span>Cut along this line</span>';
        duplex.appendChild(tear);
      }
      var node = tpl.content.firstElementChild.cloneNode(true);
      var labelEl = node.querySelector('.fees-print__copy-label');
      if (labelEl) labelEl.textContent = label;
      node.classList.add(idx === 0 ? 'fees-print__copy--parent' : 'fees-print__copy--office');
      duplex.appendChild(node);
    });
  }

  function renderPrintCopies(payload) {
    ensurePrintCopiesInDom();
    document.querySelectorAll('#fees-print-sheet .fees-print__copy').forEach(function (copy) {
      var rid = copy.querySelector('.js-print-receipt-id');
      var rdate = copy.querySelector('.js-print-receipt-date');
      if (rid) rid.textContent = payload.receiptId || '—';
      if (rdate) rdate.textContent = payload.receiptDate || '—';

      var orgAddr = copy.querySelector('.js-print-org-address');
      if (orgAddr) orgAddr.textContent = payload.branchAddress || getBranchOfficeAddress('');

      var legalName = copy.querySelector('.js-print-legal-name');
      if (legalName) legalName.textContent = FEES_ORG_NAME;

      var gstin = copy.querySelector('.js-print-gstin');
      if (gstin) gstin.textContent = 'GSTIN: ' + FEES_GSTIN;

      var stu = copy.querySelector('.js-print-student-lines');
      if (stu) stu.innerHTML = payload.studentHtml || '';

      var photoWrap = copy.querySelector('.js-print-student-photo');
      if (!photoWrap && stu && stu.parentNode) {
        photoWrap = document.createElement('div');
        photoWrap.className = 'fees-print__student-photo js-print-student-photo';
        photoWrap.hidden = true;
        photoWrap.innerHTML = '<img alt="" />';
        var head = stu.parentNode.querySelector('.fees-print__student-head');
        if (head) head.appendChild(photoWrap);
        else stu.parentNode.insertBefore(photoWrap, stu);
      }
      if (photoWrap) {
        var pimg = photoWrap.querySelector('img');
        if (isPrintablePhotoSrc(payload.studentPhotoUrl)) {
          photoWrap.hidden = false;
          if (pimg) {
            pimg.removeAttribute('alt');
            pimg.alt = '';
            pimg.src = payload.studentPhotoUrl;
          }
        } else {
          photoWrap.hidden = true;
          if (pimg) {
            pimg.removeAttribute('src');
            pimg.alt = '';
          }
        }
      }

      var payLines = copy.querySelector('.js-print-payment-lines');
      if (payLines) payLines.innerHTML = payload.paymentHtml || '';

      var payX = copy.querySelector('.js-print-payment-extra');
      if (payX) {
        payX.innerHTML = payload.paymentExtraHtml || '';
        payX.hidden = !payload.paymentExtraHtml;
      }

      var payWrap = copy.querySelector('.js-print-payments-wrap');
      var payBody = copy.querySelector('.js-print-payments-tbody');
      if (payBody) payBody.innerHTML = payload.paymentsRowsHtml || '';
      if (payWrap) {
        payWrap.hidden = !payload.showPayments;
        payWrap.style.removeProperty('display');
      }

      var feeGrid = copy.querySelector('.js-print-fee-grid');
      if (feeGrid) feeGrid.innerHTML = payload.feeGridHtml || '';

      var pnet = copy.querySelector('.js-print-net-inr');
      var pnw = copy.querySelector('.js-print-net-words');
      if (pnet) pnet.textContent = payload.netInr || '—';
      if (pnw) pnw.textContent = payload.netWords || '—';

      var instWrap = copy.querySelector('.js-print-install-wrap');
      var instBody = copy.querySelector('.js-print-install-tbody');
      if (instBody) instBody.innerHTML = payload.installRowsHtml || '';
      if (instWrap) instWrap.style.display = payload.showInstall ? '' : 'none';
    });
  }

  function buildPrintPayloadFromForm() {
    var rid = document.getElementById('fees-receipt-id');
    var rdate = document.getElementById('fees-receipt-date');

    var studentHtml = [
      ['Name', txtById('fees-disp-name')],
      ['Student ID', txtById('fees-disp-student-id')],
      ['Phone', txtById('fees-disp-phone')],
      ['DOB', txtById('fees-disp-dob')],
      ['Batch', txtById('fees-disp-batch')],
      ['Branch', txtById('fees-disp-branch')],
      ['Address', txtById('fees-disp-address')],
    ]
      .map(function (row) {
        return printLineHtml(row[0], row[1]);
      })
      .join('');

    var payMode = valById('fees-pay-mode');
    var payModeLabel = selectLabel('fees-pay-mode');
    var payDate = fmtIsoDateInput(valById('fees-pay-date'));
    var amtPaid = valById('fees-amount-paid');
    var amtWords = valById('fees-amount-words');

    var paymentHtml =
      printLineHtml('Payment mode', payModeLabel) +
      printLineHtml('Payment date', payDate) +
      printLineHtml('Amount paid', amtPaid ? '₹ ' + amtPaid : '—') +
      printLineHtml('Amount in words', amtWords || '—');

    var extraParts = [];
    if (payMode === 'cheque') {
      extraParts.push(
        printLineHtml('Cheque no.', valById('fees-cheque-no')),
        printLineHtml('Drawee bank', valById('fees-cheque-bank')),
        printLineHtml('Branch', valById('fees-cheque-branch'))
      );
    } else if (payMode === 'online') {
      extraParts.push(
        printLineHtml('Transaction ID / UTR', valById('fees-online-txn')),
        printLineHtml('Bank', valById('fees-online-bank'))
      );
    } else if (payMode === 'card') {
      extraParts.push(
        printLineHtml('Card (last 4)', valById('fees-card-last4')),
        printLineHtml('Network', selectLabel('fees-card-network'))
      );
    } else if (payMode === 'upi') {
      extraParts.push(printLineHtml('Transaction ID', valById('fees-upi-txn')));
    } else if (payMode === 'other') {
      extraParts.push(printLineHtml('Details', valById('fees-other-detail')));
    }

    var nv = valById('fees-base');
    var installRows = [];
    document.querySelectorAll('#fees-installment-tbody tr.fees-install-row').forEach(function (row) {
      var dIn = row.querySelector('.fees-install-date');
      var aIn = row.querySelector('.fees-install-amt');
      installRows.push({
        due: dIn ? String(dIn.value || '').trim() : '',
        amt: aIn ? String(aIn.value || '').trim() : '',
      });
    });
    var installBuilt = buildInstallRowsHtml(installRows);
    var branchRaw = txtById('fees-disp-branch');
    var payBuilt = buildPaymentRowsHtml(collectPaymentHistoryFromDom() || []);
    if (payBuilt.count > 0) {
      extraParts = [];
    }

    return {
      receiptId: rid ? rid.textContent.trim() : '—',
      receiptDate: rdate ? rdate.textContent.trim() : '—',
      branchAddress: getBranchOfficeAddress(branchRaw),
      studentHtml: studentHtml,
      studentImgKey: currentStudentImgKey(),
      studentPhotoUrl: '',
      paymentHtml: paymentHtml,
      paymentExtraHtml: extraParts.length ? extraParts.join('') : '',
      paymentsRowsHtml: payBuilt.html,
      showPayments: payBuilt.count > 0,
      feeGridHtml: printLineHtml('Tuition fee', valById('fees-base')),
      netInr: nv ? '₹ ' + nv : '—',
      netWords: valById('fees-net-words') || '—',
      installRowsHtml: installBuilt.html,
      showInstall: installBuilt.count > 0,
    };
  }

  function buildPrintPayloadFromRecord(row) {
    if (!row || typeof row !== 'object') return null;

    var dobRaw = row.dob;
    var dobDisp = '—';
    if (dobRaw) {
      var ds = String(dobRaw).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(ds)) dobDisp = fmtIsoDateInput(ds);
      else dobDisp = formatDobDisplay(dobRaw);
    }

    var studentHtml = [
      ['Name', rstr(row.name)],
      ['Student ID', rstr(row.student_id)],
      ['Phone', preferredContactPhone(findCachedStudent(row), row.phone)],
      ['DOB', dobDisp],
      ['Batch', rstr(row.batch)],
      ['Branch', rstr(row.branch)],
      ['Address', rstr(row.address)],
    ]
      .map(function (pair) {
        return printLineHtml(pair[0], pair[1]);
      })
      .join('');

    var payMode = String(row.payement_mode || '').toLowerCase();
    var pdate = '—';
    if (row.payment_date) {
      var ps = String(row.payment_date).slice(0, 10);
      pdate = /^\d{4}-\d{2}-\d{2}$/.test(ps) ? fmtIsoDateInput(ps) : rstr(row.payment_date);
    }
    var ap = row.amount_paid;
    var amtStr = ap != null && rstr(ap) !== '' ? '₹ ' + rstr(ap) : '—';
    var paymentHtml =
      printLineHtml('Payment mode', payModeLabel(row.payement_mode)) +
      printLineHtml('Payment date', pdate) +
      printLineHtml('Amount paid', amtStr) +
      printLineHtml('Amount in words', rstr(row.amount_in_words));

    var extraParts = [];
    if (payMode === 'cheque') {
      extraParts.push(
        printLineHtml('Cheque no.', rstr(row.cheque_no)),
        printLineHtml('Drawee bank', rstr(row.DraweeBank)),
        printLineHtml('Branch', rstr(row.bank_branch))
      );
    } else if (payMode === 'online') {
      extraParts.push(
        printLineHtml('Transaction ID / UTR', rstr(row.transation_id)),
        printLineHtml('Bank', rstr(row.bank))
      );
    } else if (payMode === 'card') {
      extraParts.push(
        printLineHtml('Card (last 4)', rstr(row.cardNum)),
        printLineHtml('Network', rstr(row.network))
      );
    } else if (payMode === 'upi') {
      extraParts.push(printLineHtml('Transaction ID', rstr(row.upiTransation_id)));
    } else if (payMode === 'other') {
      extraParts.push(printLineHtml('Details', rstr(row.paymentDetails)));
    }

    var nv =
      row.tution_fess != null && row.tution_fess !== ''
        ? row.tution_fess
        : row.base_fees != null && row.base_fees !== ''
          ? row.base_fees
          : row.netPayable;

    var plan = row.installment_plan;
    if (typeof plan === 'string') {
      try {
        plan = JSON.parse(plan);
      } catch (e) {
        plan = null;
      }
    }
    var installRows = [];
    if (Array.isArray(plan)) {
      plan.forEach(function (item) {
        var dv = item && (item.due_date != null ? item.due_date : item.dueDate);
        var av = item && item.amount;
        installRows.push({
          due: dv ? String(dv).slice(0, 10) : '',
          amt: av != null ? String(av).trim() : '',
        });
      });
    }
    var installBuilt = buildInstallRowsHtml(installRows);

    var payHist = normalizePaymentHistory(row.payment_history);
    if (!payHist.length) {
      var pd = row.payment_date ? String(row.payment_date).slice(0, 10) : '';
      var pa = row.amount_paid != null && row.amount_paid !== '' ? String(row.amount_paid) : '';
      if (pd || pa) {
        payHist = [{
          date: pd,
          amount: pa,
          mode: String(row.payement_mode || '').toLowerCase(),
          details: {
            cheque_no: row.cheque_no,
            drawee_bank: row.DraweeBank,
            bank_branch: row.bank_branch,
            transaction_id: row.transation_id || row.upiTransation_id,
            bank: row.bank,
            card_last4: row.cardNum,
            network: row.network,
            notes: row.paymentDetails,
          },
        }];
      }
    }
    var payBuilt = buildPaymentRowsHtml(payHist);
    if (payBuilt.count > 0) extraParts = [];

    return {
      receiptId: rstr(row.receipt_id) || '—',
      receiptDate: formatReceiptDateFromApi(row.receipt_date),
      branchAddress: getBranchOfficeAddress(row.branch),
      studentHtml: studentHtml,
      studentImgKey: studentImgKey(findCachedStudent(row) || row),
      studentPhotoUrl: '',
      paymentHtml: paymentHtml,
      paymentExtraHtml: extraParts.length ? extraParts.join('') : '',
      paymentsRowsHtml: payBuilt.html,
      showPayments: payBuilt.count > 0,
      feeGridHtml: printLineHtml('Tuition fee', rstr(nv)),
      netInr: nv != null && rstr(nv) !== '' ? '₹ ' + rstr(nv) : '—',
      netWords: rstr(row.amount_in_words_total) || '—',
      installRowsHtml: installBuilt.html,
      showInstall: installBuilt.count > 0,
    };
  }

  function fillPrintSheet() {
    renderPrintCopies(buildPrintPayloadFromForm());
  }

  function prepareAndPrintPayload(payload) {
    if (!payload) return;
    renderPrintCopies(payload);
    var key = payload.studentImgKey || '';
    var startUrl = '';
    if (isPrintablePhotoSrc(payload.studentPhotoUrl)) startUrl = payload.studentPhotoUrl;
    if (!startUrl) startUrl = liveStudentPhotoSrc();
    var resolved = startUrl
      ? Promise.resolve(startUrl)
      : resolveStudentPhotoUrl(key);
    resolved
      .then(function (url) {
        if (!isPrintablePhotoSrc(url)) return '';
        return photoSrcToDataUrl(url);
      })
      .then(function (src) {
        payload.studentPhotoUrl = isPrintablePhotoSrc(src) ? src : '';
        renderPrintCopies(payload);
        printFeesSheetDom();
      });
  }

  function rstr(v) {
    if (v == null || v === '') return '';
    return String(v);
  }

  function formatReceiptDateFromApi(raw) {
    if (!raw) return '—';
    var d = new Date(raw);
    if (!isNaN(d.getTime())) return formatReceiptDate(d);
    return String(raw);
  }

  function payModeLabel(mode) {
    var m = String(mode || '').toLowerCase();
    var map = {
      cash: 'Cash',
      cheque: 'Cheque',
      online: 'Online / NEFT / IMPS',
      card: 'Card',
      upi: 'UPI',
      other: 'Other',
    };
    return map[m] || rstr(mode) || '—';
  }

  function historyRowDateIso(row) {
    if (!row) return '';
    var raw = row.payment_date || row.receipt_date || row.created_at;
    if (!raw) return '';
    var s = String(raw);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    var d = new Date(raw);
    if (!isNaN(d.getTime())) {
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
    return '';
  }

  function parseRecordAmountPaid(v) {
    if (v == null || v === '') return 0;
    var n = parseFloat(String(v).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : 0;
  }

  function formatInrAmount(n) {
    try {
      return (
        '₹ ' +
        Number(n).toLocaleString('en-IN', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        })
      );
    } catch (e) {
      return '₹ ' + String(n);
    }
  }

  /** Fill print sheet from a GET /fees row (for History → Print) without touching the main form. */
  function fillPrintSheetFromRecord(row) {
    var payload = buildPrintPayloadFromRecord(row);
    if (payload) renderPrintCopies(payload);
  }

  function printFeesReceiptFromRecord(row) {
    var payload = buildPrintPayloadFromRecord(row);
    if (payload) prepareAndPrintPayload(payload);
  }

  var feesEditState = { id: null, email: null };
  var feesExportRows = [];
  var feesLastSavedPrintPayload = null;

  function setInputVal(id, val) {
    var el = document.getElementById(id);
    if (!el) return;
    el.value = val == null || val === '' ? '' : String(val);
  }

  function setDispText(id, val) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = val == null || val === '' ? '—' : String(val);
  }

  function setDateInputVal(id, iso) {
    var el = document.getElementById(id);
    if (!el) return;
    var group = el.closest ? el.closest('[data-datesel]') : null;
    if (group) {
      dateselSetIso(group, iso);
      return;
    }
    var v = iso ? String(iso).slice(0, 10) : '';
    if (el._flatpickr) {
      el._flatpickr.setDate(v || null, false);
    } else {
      el.value = v;
    }
  }

  function parseInstallmentPlanList(plan) {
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

  function populateInstallmentsFromPlan(plan) {
    var tbody = document.getElementById('fees-installment-tbody');
    var tpl = document.getElementById('fees-install-row-tpl');
    if (!tbody || !tpl) return;

    tbody.querySelectorAll('.fees-install-row').forEach(function (row) {
      var dateIn = row.querySelector('.fees-install-date');
      destroyFp(dateIn);
      row.remove();
    });

    var items = parseInstallmentPlanList(plan);

    items.forEach(function (item) {
      var node = tpl.content.firstElementChild.cloneNode(true);
      tbody.appendChild(node);
      var group = node.querySelector('[data-datesel]');
      if (group) wireDateSelGroup(group);
      var amtIn = node.querySelector('.fees-install-amt');
      var due = item && (item.due_date != null ? item.due_date : item.dueDate);
      var amt = item && item.amount;
      if (group) dateselSetIso(group, due ? String(due).slice(0, 10) : '');
      if (amtIn) amtIn.value = amt != null && String(amt).trim() !== '' ? String(amt) : '';
      enforceNumericInput(amtIn);
    });

    syncInstallmentRows(tbody);
  }

  function addInstallmentRow() {
    var tpl = document.getElementById('fees-install-row-tpl');
    var tbody = document.getElementById('fees-installment-tbody');
    if (!tpl || !tbody) return;
    var node = tpl.content.firstElementChild.cloneNode(true);
    tbody.appendChild(node);
    var group = node.querySelector('[data-datesel]');
    if (group) wireDateSelGroup(group);
    var amtInput = node.querySelector('.fees-install-amt');
    enforceNumericInput(amtInput);
    syncInstallmentRows(tbody);
  }

  function ensureDefaultInstallmentRow() {
    var tbody = document.getElementById('fees-installment-tbody');
    if (!tbody || tbody.querySelector('.fees-install-row')) return;
    addInstallmentRow();
  }

  function populateFormFromRecord(row) {
    if (!row || typeof row !== 'object') return;

    setDispText('fees-receipt-id', row.receipt_id);
    setDispText('fees-receipt-date', formatReceiptDateFromApi(row.receipt_date));

    setInputVal('fees-student-search', row.name);
    setInputVal('fees-student-id', row.student_id);
    var studentDetail = document.getElementById('fees-student-detail');
    if (studentDetail) studentDetail.hidden = false;
    setDispText('fees-disp-name', row.name);
    setDispText('fees-disp-student-id', row.student_id);
    setDispText('fees-disp-phone', preferredContactPhone(findCachedStudent(row), row.phone));
    var dobDisp = '—';
    if (row.dob) {
      var ds = String(row.dob).slice(0, 10);
      dobDisp = /^\d{4}-\d{2}-\d{2}$/.test(ds) ? fmtIsoDateInput(ds) : formatDobDisplay(row.dob);
    }
    setDispText('fees-disp-dob', dobDisp);
    setDispText('fees-disp-batch', row.batch);
    setDispText('fees-disp-branch', row.branch);
    setDispText('fees-disp-address', row.address);
    showFeesStudentPhoto(findCachedStudent(row) || row);

    var payMode = String(row.payement_mode || '').toLowerCase();
    setInputVal('fees-pay-mode', payMode);
    var modeEl = document.getElementById('fees-pay-mode');
    if (modeEl) modeEl.dispatchEvent(new Event('change', { bubbles: true }));

    setInputVal('fees-amount-words', row.amount_in_words);
    var amtWords = document.getElementById('fees-amount-words');
    if (amtWords) amtWords.dataset.touched = row.amount_in_words ? '1' : '';
    populatePaymentsFromRecord(row);

    setInputVal('fees-cheque-no', row.cheque_no);
    setInputVal('fees-cheque-bank', row.DraweeBank);
    setInputVal('fees-cheque-branch', row.bank_branch);
    setInputVal('fees-online-txn', row.transation_id);
    setInputVal('fees-online-bank', row.bank);
    setInputVal('fees-card-last4', row.cardNum);
    setInputVal('fees-card-network', row.network ? String(row.network).toLowerCase() : '');
    setInputVal('fees-upi-txn', row.upiTransation_id);
    setInputVal('fees-other-detail', row.paymentDetails);

    var baseFee =
      row.tution_fess != null && row.tution_fess !== ''
        ? row.tution_fess
        : row.base_fees != null && row.base_fees !== ''
          ? row.base_fees
          : row.netPayable;
    setInputVal('fees-base', baseFee);
    setInputVal('fees-net-words', row.amount_in_words_total);
    var netWords = document.getElementById('fees-net-words');
    if (netWords) netWords.dataset.touched = row.amount_in_words_total ? '1' : '';

    populateInstallmentsFromPlan(row.installment_plan);
    captureSettlementAnchor();
    updateFeesActionsBar();
  }

  function setFeesEditUi(active, row) {
    var banner = document.getElementById('fees-edit-banner');
    var bannerText = document.getElementById('fees-edit-banner-text');
    var btnSave = document.getElementById('fees-btn-save');
    var note = document.getElementById('fees-actions-note');
    if (banner) banner.hidden = !active;
    if (bannerText && active && row) {
      bannerText.textContent =
        'Editing receipt ' + (row.receipt_id ? String(row.receipt_id) : '#' + row.id);
    }
    if (btnSave) {
      if (active) {
        btnSave.innerHTML = '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i><span>Update</span>';
        btnSave.setAttribute('aria-label', 'Update receipt');
      } else {
        btnSave.innerHTML = '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i><span>Save</span>';
        btnSave.setAttribute('aria-label', 'Save receipt');
      }
    }
    if (note) {
      note.textContent = active
        ? 'Update the fields below, then click Update to save changes to this receipt.'
        : 'Student, payment mode, and amount paid are set. Save your receipt — you can print right after a successful save.';
    }
    applyFeeDeleteControls(document);
  }

  function clearFeesEditMode() {
    feesEditState.id = null;
    feesEditState.email = null;
    setFeesEditUi(false);
  }

  function clearAllPaymentDetailFields() {
    [
      'fees-cheque-no',
      'fees-cheque-bank',
      'fees-cheque-branch',
      'fees-online-txn',
      'fees-online-bank',
      'fees-card-last4',
      'fees-upi-txn',
      'fees-other-detail',
    ].forEach(function (id) {
      setInputVal(id, '');
    });
    setInputVal('fees-card-network', '');
    var dyn = document.getElementById('fees-pay-dynamic');
    if (dyn) dyn.hidden = true;
    dyn &&
      dyn.querySelectorAll('.fees-pay-block').forEach(function (block) {
        block.hidden = true;
      });
  }

  /** Clear payment, tuition, and installments without touching the selected student. */
  function clearFeeEntryFields() {
    clearFeesEditMode();
    var idEl = document.getElementById('fees-receipt-id');
    var dateEl = document.getElementById('fees-receipt-date');
    if (idEl) idEl.textContent = '—';
    if (dateEl) dateEl.textContent = '—';

    setInputVal('fees-pay-mode', '');
    var modeEl = document.getElementById('fees-pay-mode');
    if (modeEl) modeEl.dispatchEvent(new Event('change', { bubbles: true }));
    clearAllPaymentDetailFields();
    setInputVal('fees-amount-words', '');
    populatePaymentsFromHistory([]);
    ensureDefaultPaymentRow();
    setInputVal('fees-base', '');
    setInputVal('fees-net-words', '');
    var amtWords = document.getElementById('fees-amount-words');
    var netWords = document.getElementById('fees-net-words');
    if (amtWords) delete amtWords.dataset.touched;
    if (netWords) delete netWords.dataset.touched;

    populateInstallmentsFromPlan([]);
    ensureDefaultInstallmentRow();
    captureSettlementAnchor();
    updateFeesActionsBar();
    if (typeof updateTally === 'function') updateTally();
  }

  function resetFeesFormForNewReceipt() {
    clearFeesEditMode();
    var idEl = document.getElementById('fees-receipt-id');
    var dateEl = document.getElementById('fees-receipt-date');
    if (idEl) idEl.textContent = nextReceiptId();
    if (dateEl) dateEl.textContent = formatReceiptDate(new Date());

    setInputVal('fees-student-search', '');
    setInputVal('fees-student-id', '');
    var studentDetail = document.getElementById('fees-student-detail');
    if (studentDetail) studentDetail.hidden = true;
    var studentStatus = document.getElementById('fees-student-status');
    if (studentStatus) {
      studentStatus.textContent = '';
      studentStatus.classList.remove('fees-student-status--err');
    }
    var studentListbox = document.getElementById('fees-student-listbox');
    var studentSearch = document.getElementById('fees-student-search');
    if (studentListbox) studentListbox.hidden = true;
    if (studentSearch) studentSearch.setAttribute('aria-expanded', 'false');
    ['fees-disp-name', 'fees-disp-student-id', 'fees-disp-phone', 'fees-disp-dob', 'fees-disp-batch', 'fees-disp-branch', 'fees-disp-address'].forEach(
      function (id) {
        setDispText(id, '—');
      }
    );
    hideFeesStudentPhoto();

    setInputVal('fees-pay-mode', '');
    var modeEl = document.getElementById('fees-pay-mode');
    if (modeEl) modeEl.dispatchEvent(new Event('change', { bubbles: true }));
    clearAllPaymentDetailFields();
    setInputVal('fees-amount-words', '');
    populatePaymentsFromHistory([]);
    ensureDefaultPaymentRow();
    setInputVal('fees-base', '');
    setInputVal('fees-net-words', '');
    var amtWords = document.getElementById('fees-amount-words');
    var netWords = document.getElementById('fees-net-words');
    if (amtWords) delete amtWords.dataset.touched;
    if (netWords) delete netWords.dataset.touched;

    populateInstallmentsFromPlan([]);
    ensureDefaultInstallmentRow();
    captureSettlementAnchor();
    updateFeesActionsBar();
  }

  function startFeesEditFromRecord(row) {
    if (!row || row.id == null) return;
    var listModal = document.getElementById('fees-history-modal');
    var detailModal = document.getElementById('fees-history-detail-modal');
    if (listModal) listModal.hidden = true;
    if (detailModal) detailModal.hidden = true;
    document.body.classList.remove('fees-history-modal-open');
    document.body.classList.remove('fees-history-detail-open');

    feesEditState.id = row.id;
    feesEditState.email = row.email != null ? row.email : null;
    populateFormFromRecord(row);
    setFeesEditUi(true, row);

    var form = document.getElementById('fees-receipt-form');
    if (form && form.scrollIntoView) {
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function tryOpenFeesEditFromQuery() {
    var params;
    try {
      params = new URLSearchParams(window.location.search || '');
    } catch (_) {
      return;
    }
    var editId = params.get('edit') || params.get('receipt') || '';
    if (!editId) return;

    var api = getFeesApiUrl();
    if (!api) {
      window.alert('Fees API is not configured.');
      return;
    }

    fetch(api, { method: 'GET', headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.json().then(function (j) {
          return { res: res, j: j };
        });
      })
      .then(function (x) {
        if (!x.res.ok) {
          throw new Error((x.j && x.j.message) || 'HTTP ' + x.res.status);
        }
        var list = Array.isArray(x.j) ? x.j : [];
        if (window.CrmBranchScope && CrmBranchScope.filterFeeReceipts) {
          var lookupEdit = CrmBranchScope.buildStudentLookup
            ? CrmBranchScope.buildStudentLookup(feesStudentsCache)
            : null;
          list = CrmBranchScope.filterFeeReceipts(list, lookupEdit);
        } else if (window.CrmBranchScope) {
          list = CrmBranchScope.filterList(list, function (r) {
            return r && r.branch;
          });
        }
        var want = String(editId).trim();
        var row = null;
        for (var i = 0; i < list.length; i++) {
          if (list[i] && String(list[i].id) === want) {
            row = list[i];
            break;
          }
        }
        if (!row) {
          window.alert('Could not find that fee record to edit.');
          return;
        }
        startFeesEditFromRecord(row);
        try {
          var url = window.location.pathname + window.location.hash;
          history.replaceState(null, '', url);
        } catch (_) {}
      })
      .catch(function (err) {
        window.alert(err && err.message ? err.message : 'Could not open fee record.');
      });
  }

  function excelDate(value) {
    if (value == null || value === '') return '';
    var text = String(value).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      var parts = text.split('-');
      return parts[2] + '-' + parts[1] + '-' + parts[0];
    }
    return formatReceiptDateFromApi(value) || text;
  }

  function excelPlan(plan) {
    return parseInstallmentPlanList(plan)
      .map(function (item, index) {
        var due = item && (item.due_date != null ? item.due_date : item.dueDate);
        var amount = item && item.amount != null ? String(item.amount).trim() : '';
        if (!due && !amount) return '';
        return index + 1 + '. ' + excelDate(due) + (amount ? ' — ' + amount : '');
      })
      .filter(Boolean)
      .join('; ');
  }

  function excelPayments(history) {
    return normalizePaymentHistory(history)
      .map(function (item, index) {
        var amount = item && item.amount != null ? String(item.amount).trim() : '';
        var mode = item && item.mode ? String(item.mode) : '';
        return (
          index +
          1 +
          '. ' +
          excelDate(item && item.date) +
          (amount ? ' — ' + amount : '') +
          (mode ? ' — ' + mode : '')
        );
      })
      .join('; ');
  }

  function excelAmount(value) {
    if (value == null || value === '') return '';
    var number = parseFloat(String(value).replace(/,/g, '').trim());
    return Number.isFinite(number) ? number : String(value);
  }

  function markWeeklyFeesBackup() {
    try {
      var session = window.Auth && Auth.getSession ? Auth.getSession() : null;
      var user = session && session.user;
      var who = user ? String(user.email || user.login || user.id || 'crm') : 'crm';
      var today = new Date();
      var d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      var day = d.getDay();
      d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
      var week =
        d.getFullYear() +
        '-' +
        String(d.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(d.getDate()).padStart(2, '0');
      localStorage.setItem('clatutor.feesBackupWeek.' + who.toLowerCase(), week);
    } catch (e) {}
  }

  function downloadFeesExcel() {
    var rows = (feesExportRows || []).slice().sort(function (a, b) {
      var branch = String((a && a.branch) || '').localeCompare(String((b && b.branch) || ''), undefined, {
        sensitivity: 'base',
      });
      if (branch) return branch;
      return String((b && b.receipt_date) || '').localeCompare(String((a && a.receipt_date) || ''));
    });
    if (!rows.length) {
      feesNotify('error', 'Open fee history first. There is no fee data to download.');
      return;
    }
    var data = rows.map(function (row) {
      return {
        'Receipt ID': row.receipt_id || '',
        'Receipt date': excelDate(row.receipt_date),
        'Student ID': row.student_id || '',
        'Student name': row.name || '',
        Phone: row.phone || '',
        Email: row.email || '',
        DOB: excelDate(row.dob),
        Batch: row.batch || '',
        Branch: row.branch || '',
        Address: row.address || '',
        'Payment mode': row.payement_mode || '',
        'Payment date': excelDate(row.payment_date),
        'Amount paid': excelAmount(row.amount_paid),
        'Tuition fee': excelAmount(row.tution_fess),
        'Amount in words': row.amount_in_words || '',
        'Total in words': row.amount_in_words_total || '',
        'Cheque no': row.cheque_no || '',
        Bank: row.bank || row.DraweeBank || '',
        'Transaction ID': row.transation_id || '',
        'UPI transaction ID': row.upiTransation_id || '',
        'Installment plan': excelPlan(row.installment_plan),
        'Payments received': excelPayments(row.payment_history),
        'Added by': row.added_by || '',
      };
    });
    var today = new Date();
    var stamp =
      today.getFullYear() +
      '-' +
      String(today.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(today.getDate()).padStart(2, '0');
    var filename = 'clatutor-fees-all-branches-' + stamp + '.xlsx';
    if (window.XLSX && XLSX.utils) {
      var worksheet = XLSX.utils.json_to_sheet(data);
      worksheet['!cols'] = [
        { wch: 22 },
        { wch: 14 },
        { wch: 12 },
        { wch: 24 },
        { wch: 14 },
        { wch: 28 },
        { wch: 12 },
        { wch: 16 },
        { wch: 16 },
        { wch: 28 },
        { wch: 16 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 28 },
        { wch: 28 },
        { wch: 14 },
        { wch: 18 },
        { wch: 20 },
        { wch: 20 },
        { wch: 36 },
        { wch: 36 },
        { wch: 28 },
      ];
      var workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'All branches');
      XLSX.writeFile(workbook, filename);
      markWeeklyFeesBackup();
      return;
    }
    feesNotify('error', 'Excel download is not available in this browser. Refresh and try again.');
  }

  function wireFeesHistory() {
    var btn = document.getElementById('fees-btn-history');
    var modal = document.getElementById('fees-history-modal');
    var detailModal = document.getElementById('fees-history-detail-modal');
    var tbody = document.getElementById('fees-history-tbody');
    var loading = document.getElementById('fees-history-loading');
    var errEl = document.getElementById('fees-history-error');
    var filtersEl = document.getElementById('fees-history-filters');
    var fromEl = document.getElementById('fees-history-from');
    var toEl = document.getElementById('fees-history-to');
    var applyBtn = document.getElementById('fees-history-apply');
    var resetBtn = document.getElementById('fees-history-reset');
    var searchEl = document.getElementById('fees-history-search');
    var searchClearBtn = document.getElementById('fees-history-search-clear');
    var summaryEl = document.getElementById('fees-history-summary');
    var tableWrap = document.getElementById('fees-history-table-wrap');
    var scrollTopBar = document.getElementById('fees-history-scrolltop');
    var scrollTopInner = document.getElementById('fees-history-scrolltop-inner');
    var closeBtn = document.getElementById('fees-history-close');
    var backdrop = modal ? modal.querySelector('[data-fees-history-close]') : null;
    var detailClose = document.getElementById('fees-history-detail-close');
    var detailClose2 = document.getElementById('fees-history-detail-close-2');
    var detailBackdrop = detailModal ? detailModal.querySelector('[data-fees-history-close]') : null;
    var detailPrint = document.getElementById('fees-history-detail-print');
    var detailEdit = document.getElementById('fees-history-detail-edit');
    var detailContent = document.getElementById('fees-history-detail-content');

    if (!btn || !modal || !tbody) return;

    var rowsById = {};
    var allHistoryRows = [];
    var detailRow = null;
    var histEsc = null;
    var detEsc = null;

    /* Keep a horizontal scrollbar mirrored at the top of the history table,
     * synced both ways with the table's own scroll. */
    var syncingHistScroll = false;
    function syncHistoryTopScroll() {
      if (!scrollTopBar || !scrollTopInner || !tableWrap) return;
      var table = tableWrap.querySelector('.fees-history-table');
      var contentWidth = table ? table.scrollWidth : tableWrap.scrollWidth;
      scrollTopInner.style.width = contentWidth + 'px';
      var overflowing = contentWidth > tableWrap.clientWidth + 1;
      scrollTopBar.hidden = !overflowing;
      if (overflowing) scrollTopBar.scrollLeft = tableWrap.scrollLeft;
    }
    function scheduleHistoryScrollSync() {
      if (window.requestAnimationFrame) window.requestAnimationFrame(syncHistoryTopScroll);
      else window.setTimeout(syncHistoryTopScroll, 0);
    }
    if (scrollTopBar && tableWrap) {
      scrollTopBar.addEventListener('scroll', function () {
        if (syncingHistScroll) return;
        syncingHistScroll = true;
        tableWrap.scrollLeft = scrollTopBar.scrollLeft;
        syncingHistScroll = false;
      });
      tableWrap.addEventListener('scroll', function () {
        if (syncingHistScroll) return;
        syncingHistScroll = true;
        scrollTopBar.scrollLeft = tableWrap.scrollLeft;
        syncingHistScroll = false;
      });
      window.addEventListener('resize', syncHistoryTopScroll);
    }

    function closeHistoryModal() {
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      document.body.classList.remove('fees-history-modal-open');
      if (histEsc) {
        document.removeEventListener('keydown', histEsc);
        histEsc = null;
      }
    }

    function closeDetailModal() {
      if (!detailModal || detailModal.hidden) return;
      detailModal.hidden = true;
      document.body.classList.remove('fees-history-detail-open');
      detailRow = null;
      if (detEsc) {
        document.removeEventListener('keydown', detEsc);
        detEsc = null;
      }
    }

    function kvRow(k, v) {
      return (
        '<div class="fees-history-detail__row">' +
        '<dt class="fees-history-detail__k">' +
        escHtml(k) +
        '</dt>' +
        '<dd class="fees-history-detail__v">' +
        escHtml(v == null || v === '' ? '—' : String(v)) +
        '</dd></div>'
      );
    }

    function section(title, inner) {
      return (
        '<section class="fees-history-detail__section">' +
        '<h3 class="fees-history-detail__h">' +
        escHtml(title) +
        '</h3>' +
        '<dl class="fees-history-detail__dl">' +
        inner +
        '</dl></section>'
      );
    }

    function renderDetail(row) {
      if (!detailContent || !row) return;
      var planStr = '—';
      if (row.installment_plan != null) {
        try {
          planStr =
            typeof row.installment_plan === 'string'
              ? row.installment_plan
              : JSON.stringify(row.installment_plan, null, 2);
        } catch (e) {
          planStr = String(row.installment_plan);
        }
      }

      var payHist = normalizePaymentHistory(row.payment_history);
      var paymentsSection = '';
      if (payHist.length) {
        var payRows = payHist
          .map(function (it, i) {
            var meta = normalizePaymentEntryMeta(it);
            var left =
              '#' +
              (i + 1) +
              ' · ' +
              fmtIsoDateInput(it.date) +
              (meta.mode ? ' · ' + payModeLabel(meta.mode) : '');
            var right =
              (it.amount ? '₹ ' + it.amount : '—') +
              (formatPaymentDetailsText(meta.mode, meta.details) !== '—'
                ? ' · ' + formatPaymentDetailsText(meta.mode, meta.details)
                : '');
            return kvRow(left, right);
          })
          .join('');
        paymentsSection = section('Payments received', payRows);
      }

      detailContent.innerHTML =
        section(
          'Receipt',
          kvRow('Receipt ID', row.receipt_id) +
            kvRow('Receipt date', formatReceiptDateFromApi(row.receipt_date)) +
            kvRow('Created', row.created_at ? formatReceiptDateFromApi(row.created_at) : '—') +
            kvRow('Added by', row.added_by)
        ) +
        section(
          'Student',
          kvRow('Student ID', row.student_id) +
            kvRow('Name', row.name) +
            kvRow('Email', row.email) +
            kvRow('Phone', preferredContactPhone(findCachedStudent(row), row.phone)) +
            kvRow('DOB', row.dob) +
            kvRow('Batch', row.batch) +
            kvRow('Branch', row.branch) +
            kvRow('Address', row.address)
        ) +
        section(
          'Payment',
          kvRow('Mode', payModeLabel(row.payement_mode)) +
            kvRow('Payment date', row.payment_date) +
            kvRow('Amount paid', row.amount_paid) +
            kvRow('Amount in words', row.amount_in_words) +
            kvRow('Cheque no.', row.cheque_no) +
            kvRow('Drawee bank', row.DraweeBank) +
            kvRow('Bank branch', row.bank_branch) +
            kvRow('Transaction ID', row.transation_id) +
            kvRow('Bank', row.bank) +
            kvRow('Card', row.cardNum) +
            kvRow('Network', row.network) +
            kvRow('UPI transaction ID', row.upiTransation_id) +
            kvRow('Payment details', row.paymentDetails)
        ) +
        paymentsSection +
        section(
          'Fee structure',
          kvRow(
            'Tuition fee',
            row.tution_fess != null && row.tution_fess !== ''
              ? row.tution_fess
              : row.base_fees != null && row.base_fees !== ''
                ? row.base_fees
                : row.netPayable
          ) +
            kvRow('Total in words', row.amount_in_words_total)
        ) +
        '<section class="fees-history-detail__section"><h3 class="fees-history-detail__h">Installment plan</h3><pre class="fees-history-detail__pre">' +
        escHtml(planStr) +
        '</pre></section>';
    }

    function openDetail(row) {
      if (!detailModal || !row) return;
      detailRow = row;
      renderDetail(row);
      detailModal.hidden = false;
      document.body.classList.add('fees-history-detail-open');
      detEsc = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeDetailModal();
        }
      };
      document.addEventListener('keydown', detEsc);
      if (detailClose) detailClose.focus();
    }

    function openList() {
      modal.hidden = false;
      document.body.classList.add('fees-history-modal-open');
      histEsc = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeHistoryModal();
        }
      };
      document.addEventListener('keydown', histEsc);
    }

    function filterHistoryRows(rows, fromStr, toStr) {
      var hasFrom = !!(fromStr && String(fromStr).trim());
      var hasTo = !!(toStr && String(toStr).trim());
      if (!hasFrom && !hasTo) return rows.slice();
      return rows.filter(function (r) {
        var dk = historyRowDateIso(r);
        if (!dk) return false;
        if (hasFrom && dk < fromStr) return false;
        if (hasTo && dk > toStr) return false;
        return true;
      });
    }

    function sumHistoryAmountPaid(rows) {
      var total = 0;
      rows.forEach(function (r) {
        total += parseRecordAmountPaid(r.amount_paid);
      });
      return total;
    }

    function formatHistoryDateLabel(iso) {
      if (!iso) return '';
      var parts = String(iso).split('-');
      if (parts.length !== 3) return iso;
      var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      if (isNaN(d.getTime())) return iso;
      return formatReceiptDate(d);
    }

    function hideHistorySummary() {
      if (!summaryEl) return;
      summaryEl.className = 'fees-history-summary';
      summaryEl.hidden = true;
      summaryEl.textContent = '';
    }

    function updateHistorySummary(rows, fromStr, toStr) {
      if (!summaryEl) return;
      var hasFrom = !!(fromStr && String(fromStr).trim());
      var hasTo = !!(toStr && String(toStr).trim());
      if (!hasFrom || !hasTo) {
        hideHistorySummary();
        return;
      }
      var count = rows.length;
      var total = sumHistoryAmountPaid(rows);
      summaryEl.className = 'fees-history-summary';
      summaryEl.innerHTML =
        escHtml(formatHistoryDateLabel(fromStr)) +
        ' to ' +
        escHtml(formatHistoryDateLabel(toStr)) +
        ' (inclusive) · <strong>' +
        count +
        '</strong> receipt' +
        (count === 1 ? '' : 's') +
        ' · Total collected: <strong>' +
        escHtml(formatInrAmount(total)) +
        '</strong>';
      summaryEl.hidden = false;
    }

    function renderInstallmentCell(receipt) {
      var FI = window.FeesInstallments;
      if (!FI || !FI.getNextInstallmentInfo) {
        return '<span class="fees-history-install-muted">—</span>';
      }
      var info = FI.getNextInstallmentInfo(receipt);
      if (!info) {
        if (FI.hasInstallmentPlan && FI.hasInstallmentPlan(receipt)) {
          return '<span class="fees-history-install-muted">No upcoming due</span>';
        }
        return '<span class="fees-history-install-muted">No plan</span>';
      }
      var badgeClass = 'fees-history-install-badge';
      if (info.isDueSoon || info.isDueThisMonth) badgeClass += ' fees-history-install-badge--soon';
      var daysHint = '';
      if (info.daysUntil === 0) daysHint = ' · Due today';
      else if (info.daysUntil === 1) daysHint = ' · Due tomorrow';
      else if (info.daysUntil > 1 && info.daysUntil <= 30) daysHint = ' · In ' + info.daysUntil + ' days';
      var amt = info.amount ? ' · ₹ ' + info.amount : '';
      return (
        '<div class="fees-history-install-cell">' +
        '<span class="' +
        badgeClass +
        '">' +
        escHtml(info.label) +
        '</span>' +
        '<span class="fees-history-install-date">' +
        escHtml(FI.formatDisplayDate(info.dueDate)) +
        escHtml(amt) +
        escHtml(daysHint) +
        '</span></div>'
      );
    }

    function rowInstallmentClass(receipt) {
      var FI = window.FeesInstallments;
      if (!FI || !FI.getNextInstallmentInfo) return '';
      var info = FI.getNextInstallmentInfo(receipt);
      if (!info) return '';
      if (info.isDueSoon || info.isDueThisMonth) return ' fees-history-table__row--install-soon';
      return '';
    }

    function prepareHistoryRowsForDisplay(rows) {
      var FI = window.FeesInstallments;
      if (FI && FI.sortReceiptsByNextInstallment) {
        return FI.sortReceiptsByNextInstallment(rows);
      }
      return (rows || []).slice();
    }

    function renderHistoryTable(rows, fromStr, toStr) {
      tbody.innerHTML = '';
      updateHistorySummary(rows, fromStr, toStr);
      if (tableWrap) tableWrap.hidden = false;
      scheduleHistoryScrollSync();

      var displayRows = prepareHistoryRowsForDisplay(rows);

      if (!displayRows.length) {
        var emptyTr = document.createElement('tr');
        emptyTr.className = 'fees-history-table__empty';
        var hasRange = !!(fromStr && String(fromStr).trim()) || !!(toStr && String(toStr).trim());
        var hasSearch = !!(searchEl && String(searchEl.value || '').trim());
        var emptyMsg = 'No receipts found.';
        if (hasSearch) {
          emptyMsg = 'No receipts match “' + String(searchEl.value).trim() + '”' +
            (hasRange ? ' in the selected date range.' : '.');
        } else if (hasRange) {
          emptyMsg = 'No receipts found for the selected date range.';
        }
        emptyTr.innerHTML = '<td colspan="7">' + escHtml(emptyMsg) + '</td>';
        tbody.appendChild(emptyTr);
        return;
      }

      displayRows.forEach(function (r) {
        var tr = document.createElement('tr');
        tr.className = 'fees-history-table__row' + rowInstallmentClass(r);
        tr.innerHTML =
          '<td>' +
          escHtml(rstr(r.student_id)) +
          '</td><td>' +
          escHtml(rstr(r.name)) +
          '</td><td>' +
          escHtml(rstr(r.branch)) +
          '</td><td>' +
          escHtml(formatReceiptDateFromApi(r.payment_date || r.receipt_date)) +
          '</td><td class="fees-history-table__install">' +
          renderInstallmentCell(r) +
          '</td><td class="fees-history-table__amount">' +
          escHtml(formatInrAmount(parseRecordAmountPaid(r.amount_paid))) +
          '</td><td class="fees-history-table__actions">' +
          '<button type="button" class="fees-btn fees-btn--ghost fees-btn--xs" data-action="show" data-id="' +
          escAttr(String(r.id)) +
          '">Show</button> ' +
          '<button type="button" class="fees-btn fees-btn--ghost fees-btn--xs" data-action="edit" data-id="' +
          escAttr(String(r.id)) +
          '">Edit</button> ' +
          '<button type="button" class="fees-btn fees-btn--ghost fees-btn--xs" data-action="print" data-id="' +
          escAttr(String(r.id)) +
          '">Print</button>' +
          '</td>';
        tbody.appendChild(tr);
      });
    }

    function rowMatchesQuery(row, q) {
      if (!q) return true;
      var hay = (
        rstr(row.name) + ' ' +
        rstr(row.student_id) + ' ' +
        rstr(row.branch) + ' ' +
        rstr(row.phone) + ' ' +
        rstr(row.parents_number) + ' ' +
        rstr(row.receipt_id) + ' ' +
        rstr(row.email)
      ).toLowerCase();
      var tokens = q.toLowerCase().split(/\s+/);
      for (var i = 0; i < tokens.length; i++) {
        if (tokens[i] && hay.indexOf(tokens[i]) < 0) return false;
      }
      return true;
    }

    function updateSearchClearBtn() {
      if (!searchClearBtn) return;
      searchClearBtn.hidden = !(searchEl && String(searchEl.value || '').trim());
    }

    /** Combined view: date range (only when both set) + live name/ID/branch search. */
    function computeAndRenderHistory() {
      var fromStr = fromEl ? String(fromEl.value || '').trim() : '';
      var toStr = toEl ? String(toEl.value || '').trim() : '';
      var q = searchEl ? String(searchEl.value || '').trim() : '';
      var dateActive = !!(fromStr && toStr && fromStr <= toStr);
      var rows = allHistoryRows.slice();
      if (dateActive) rows = filterHistoryRows(rows, fromStr, toStr);
      if (q) {
        rows = rows.filter(function (r) {
          return rowMatchesQuery(r, q);
        });
      }
      updateSearchClearBtn();
      renderHistoryTable(rows, dateActive ? fromStr : '', dateActive ? toStr : '');
    }

    function applyHistoryFilter() {
      var fromStr = fromEl ? String(fromEl.value || '').trim() : '';
      var toStr = toEl ? String(toEl.value || '').trim() : '';
      if ((fromStr || toStr) && (!fromStr || !toStr)) {
        if (errEl) {
          errEl.hidden = false;
          errEl.textContent = 'Please select both From date and To date.';
        }
        return;
      }
      if (fromStr && toStr && fromStr > toStr) {
        if (errEl) {
          errEl.hidden = false;
          errEl.textContent = 'From date cannot be after To date.';
        }
        return;
      }
      if (errEl) {
        errEl.hidden = true;
        errEl.textContent = '';
      }
      computeAndRenderHistory();
    }

    function resetHistoryFilter() {
      if (fromEl) fromEl.value = '';
      if (toEl) toEl.value = '';
      if (searchEl) searchEl.value = '';
      if (errEl) {
        errEl.hidden = true;
        errEl.textContent = '';
      }
      updateSearchClearBtn();
      renderHistoryTable(allHistoryRows, '', '');
    }

    btn.addEventListener('click', function () {
      var api = getFeesApiUrl();
      if (!api) {
        window.alert('Fees API is not configured.');
        return;
      }
      tbody.innerHTML = '';
      if (errEl) {
        errEl.hidden = true;
        errEl.textContent = '';
      }
      if (summaryEl) hideHistorySummary();
      if (tableWrap) tableWrap.hidden = false;
      if (filtersEl) filtersEl.hidden = true;
      if (fromEl) fromEl.value = '';
      if (toEl) toEl.value = '';
      if (searchEl) searchEl.value = '';
      updateSearchClearBtn();
      if (loading) loading.hidden = false;
      openList();

      fetch(api, { method: 'GET', headers: { Accept: 'application/json' } })
        .then(function (res) {
          return res.json().then(function (j) {
            return { res: res, j: j };
          });
        })
        .then(function (x) {
          if (loading) loading.hidden = true;
          if (!x.res.ok) {
            throw new Error((x.j && x.j.message) || 'HTTP ' + x.res.status);
          }
          var list = Array.isArray(x.j) ? x.j : [];
          feesExportRows = list.slice();
          if (window.CrmBranchScope && CrmBranchScope.filterFeeReceipts) {
            var lookupHist = CrmBranchScope.buildStudentLookup
              ? CrmBranchScope.buildStudentLookup(feesStudentsCache)
              : null;
            list = CrmBranchScope.filterFeeReceipts(list, lookupHist);
          } else if (window.CrmBranchScope) {
            list = CrmBranchScope.filterList(list, function (r) {
              return r.branch;
            });
          }
          allHistoryRows = list.slice();
          rowsById = {};
          list.forEach(function (r) {
            if (r && r.id != null) rowsById[r.id] = r;
          });
          if (filtersEl) filtersEl.hidden = false;
          renderHistoryTable(allHistoryRows, '', '');
        })
        .catch(function (err) {
          if (loading) loading.hidden = true;
          if (errEl) {
            errEl.hidden = false;
            errEl.textContent = err.message || String(err);
          }
        });
    });

    tbody.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-id]');
      if (!b) return;
      var id = b.getAttribute('data-id');
      var action = b.getAttribute('data-action');
      var row = rowsById[id];
      if (!row) return;
      if (action === 'show') {
        openDetail(row);
      } else if (action === 'edit') {
        closeDetailModal();
        closeHistoryModal();
        startFeesEditFromRecord(row);
      } else if (action === 'print') {
        printFeesReceiptFromRecord(row);
      }
    });

    if (closeBtn) closeBtn.addEventListener('click', closeHistoryModal);
    if (backdrop) backdrop.addEventListener('click', closeHistoryModal);
    if (applyBtn) applyBtn.addEventListener('click', applyHistoryFilter);
    if (resetBtn) resetBtn.addEventListener('click', resetHistoryFilter);
    var excelBtn = document.getElementById('fees-history-excel');
    if (excelBtn) excelBtn.addEventListener('click', downloadFeesExcel);
    if (searchEl) {
      searchEl.addEventListener('input', computeAndRenderHistory);
      searchEl.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && String(searchEl.value || '')) {
          e.preventDefault();
          searchEl.value = '';
          computeAndRenderHistory();
        }
      });
    }
    if (searchClearBtn) {
      searchClearBtn.addEventListener('click', function () {
        if (searchEl) {
          searchEl.value = '';
          searchEl.focus();
        }
        computeAndRenderHistory();
      });
    }
    if (fromEl) {
      fromEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyHistoryFilter();
        }
      });
    }
    if (toEl) {
      toEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyHistoryFilter();
        }
      });
    }
    if (detailClose) detailClose.addEventListener('click', closeDetailModal);
    if (detailClose2) detailClose2.addEventListener('click', closeDetailModal);
    if (detailBackdrop) detailBackdrop.addEventListener('click', closeDetailModal);
    if (detailPrint) {
      detailPrint.addEventListener('click', function () {
        if (detailRow) printFeesReceiptFromRecord(detailRow);
      });
    }
    if (detailEdit) {
      detailEdit.addEventListener('click', function () {
        if (detailRow) startFeesEditFromRecord(detailRow);
      });
    }
  }

  function wireFeesActions() {
    var form = document.getElementById('fees-receipt-form');
    var btnSave = document.getElementById('fees-btn-save');
    var printOfferModal = document.getElementById('fees-print-offer-modal');
    var printOfferDismiss = document.getElementById('fees-print-offer-dismiss');
    var printOfferPrint = document.getElementById('fees-print-offer-print');
    var printOfferBackdrop = printOfferModal
      ? printOfferModal.querySelector('[data-fees-print-offer-close]')
      : null;
    if (!form || !btnSave) return;

    var printOfferEscHandler = null;

    function closePrintOfferModal() {
      if (!printOfferModal || printOfferModal.hidden) return;
      printOfferModal.hidden = true;
      document.body.classList.remove('fees-print-offer-open');
      if (printOfferEscHandler) {
        document.removeEventListener('keydown', printOfferEscHandler);
        printOfferEscHandler = null;
      }
    }

    function openPrintOfferModal() {
      if (!printOfferModal) return;
      printOfferModal.hidden = false;
      document.body.classList.add('fees-print-offer-open');
      printOfferEscHandler = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closePrintOfferModal();
        }
      };
      document.addEventListener('keydown', printOfferEscHandler);
      if (printOfferDismiss) printOfferDismiss.focus();
    }

    function schedulePrintOfferModal() {
      window.setTimeout(function () {
        openPrintOfferModal();
      }, 450);
    }

    function formToObject(formEl) {
      var fd = new FormData(formEl);
      var out = {};
      fd.forEach(function (value, key) {
        if (out[key] !== undefined) {
          if (!Array.isArray(out[key])) out[key] = [out[key]];
          out[key].push(value);
        } else {
          out[key] = value;
        }
      });
      return out;
    }

    function textSnap(id) {
      var el = document.getElementById(id);
      return el ? String(el.textContent || '').trim() : '';
    }

    function cleanDisp(v) {
      var s = v == null ? '' : String(v).trim();
      if (!s || s === '—' || s === '-' || s === '–' || s === 'null' || s === 'undefined') return '';
      return s;
    }

    /** Real campus branch for save — never persist "—" (hides row from counsellor History). */
    function resolveBranchForSave() {
      var fromUi = cleanDisp(textSnap('fees-disp-branch'));
      if (fromUi) return fromUi;
      var sid = cleanDisp(textSnap('fees-disp-student-id'));
      if (sid) {
        for (var i = 0; i < feesStudentsCache.length; i++) {
          var st = feesStudentsCache[i];
          if (st && String(st.student_id != null ? st.student_id : '').trim() === sid) {
            var sb = cleanDisp(st.branch);
            if (sb) return sb;
            break;
          }
        }
      }
      try {
        var session = typeof Auth !== 'undefined' && Auth.getSession ? Auth.getSession() : null;
        var ub = session && session.user ? cleanDisp(session.user.branch) : '';
        if (ub) return ub;
      } catch (_) {}
      return '';
    }

    function collectSnapshot() {
      recomputePaymentTotals();
      var base = formToObject(form);
      var session = typeof Auth !== 'undefined' && Auth.getSession ? Auth.getSession() : null;
      var user = session && session.user ? session.user : null;
      var addedBy = user ? (user.email || user.login || user.name || '') : '';
      var branchSave = resolveBranchForSave();
      base.receiptIdDisplay = textSnap('fees-receipt-id');
      base.receiptDateDisplay = textSnap('fees-receipt-date');
      base.addedBy = String(addedBy || '').trim() || null;
      base.branch = branchSave || null;
      base.studentDetail = {
        name: cleanDisp(textSnap('fees-disp-name')) || textSnap('fees-disp-name'),
        studentId: cleanDisp(textSnap('fees-disp-student-id')) || textSnap('fees-disp-student-id'),
        phone: cleanDisp(textSnap('fees-disp-phone')) || textSnap('fees-disp-phone'),
        dob: cleanDisp(textSnap('fees-disp-dob')) || textSnap('fees-disp-dob'),
        batch: cleanDisp(textSnap('fees-disp-batch')) || textSnap('fees-disp-batch'),
        branch: branchSave || null,
        address: cleanDisp(textSnap('fees-disp-address')) || textSnap('fees-disp-address'),
      };
      base.installmentPlan = collectInstallmentPlanFromDom();
      base.paymentHistory = collectPaymentHistoryFromDom();
      var payHist = base.paymentHistory || [];
      if (payHist.length) {
        var lastPay = normalizePaymentEntryMeta(payHist[payHist.length - 1]);
        if (lastPay.mode) base.paymentMode = lastPay.mode;
        var pd = lastPay.details || {};
        if (lastPay.mode === 'cheque') {
          base.chequeNo = pd.cheque_no || '';
          base.chequeBank = pd.drawee_bank || '';
          base.chequeBranch = pd.bank_branch || '';
        } else if (lastPay.mode === 'online') {
          base.onlineTxnId = pd.transaction_id || '';
          base.onlineBank = pd.bank || '';
        } else if (lastPay.mode === 'card') {
          base.cardLast4 = pd.card_last4 || '';
          base.cardNetwork = pd.network || '';
        } else if (lastPay.mode === 'upi') {
          base.upiTransactionId = pd.transaction_id || '';
        } else if (lastPay.mode === 'other') {
          base.otherPaymentDetail = pd.notes || '';
        }
      }
      delete base.id;
      delete base.fee_id;
      return base;
    }

    function runSave() {
      if (!isFeesFormComplete()) return;

      /* Lock edit id first so a mid-save UI change cannot turn Update into Create. */
      var editId = feesEditState.id != null ? feesEditState.id : null;
      var editEmail = feesEditState.email;
      var isUpdate = editId != null;

      /* Sync payment totals/hidden fields before tally + persist. */
      recomputePaymentTotals();

      var tally = computeTallyState();
      if (tally.hasTuition && tally.matched === false) {
        var overShort =
          tally.diff > 0
            ? 'Over by ₹' + groupInr(Math.abs(tally.diff))
            : 'Short by ₹' + groupInr(Math.abs(tally.diff));
        var proceed = window.confirm(
          'The amounts do not tally with the tuition fee.\n\n' +
            'Total paid:    ₹' + groupInr(tally.totalPaid) + '\n' +
            'Installments:  ₹' + groupInr(tally.installTotal) + '\n' +
            '------------------------------\n' +
            'Sum:           ₹' + groupInr(tally.accounted) + '\n' +
            'Tuition fee:   ₹' + groupInr(tally.tuition) + '\n' +
            overShort + '\n\n' +
            'Save anyway?'
        );
        if (!proceed) return;
      }

      var prefix = (window.APP_CONFIG && window.APP_CONFIG.STORAGE_PREFIX) || 'edportal_';
      var payload = {
        savedAt: new Date().toISOString(),
        data: collectSnapshot(),
      };
      var api = getFeesApiUrl();
      var savedLabel = isUpdate ? 'Updated' : 'Saved';

      function applySavedUi() {
        btnSave.disabled = true;
        btnSave.innerHTML =
          '<i class="fa-solid fa-check" aria-hidden="true"></i><span>' + savedLabel + '</span>';
        window.setTimeout(function () {
          setFeesEditUi(
            feesEditState.id != null,
            feesEditState.id != null
              ? { id: feesEditState.id, receipt_id: textSnap('fees-receipt-id') }
              : null
          );
          btnSave.disabled = false;
        }, 2200);
      }

      function onSaveSucceeded() {
        var savedPayload = buildPrintPayloadFromForm();
        resolveStudentPhotoUrl(savedPayload.studentImgKey).then(function (url) {
          savedPayload.studentPhotoUrl = url || '';
          feesLastSavedPrintPayload = savedPayload;
        });
        feesLastSavedPrintPayload = savedPayload;
        /* Always fully reset after create OR update. Leaving the form filled
           after Update cleared editId, so the next click POSTed a duplicate. */
        resetFeesFormForNewReceipt();
        applySavedUi();
        schedulePrintOfferModal();
      }

      function persistLocal() {
        try {
          localStorage.setItem(prefix + 'fees_last_receipt', JSON.stringify(payload));
        } catch (err) {
          window.alert('Could not save: ' + (err.message || 'storage full'));
          return false;
        }
        return true;
      }

      if (api) {
        btnSave.disabled = true;

        if (isUpdate) {
          var updateBody = collectSnapshot();
          updateBody.id = editId;
          if (editEmail) updateBody.email = editEmail;
          fetch(api, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updateBody),
          })
            .then(function (res) {
              return res.json().then(function (j) {
                return { res: res, j: j };
              });
            })
            .then(function (x) {
              if (!x.res.ok) {
                throw new Error((x.j && x.j.message) || (x.j && x.j.error) || 'HTTP ' + x.res.status);
              }
              payload.savedAt = new Date().toISOString();
              payload.data = updateBody;
              if (!persistLocal()) return;
              onSaveSucceeded();
            })
            .catch(function (err) {
              window.alert('Update failed: ' + (err.message || String(err)));
              btnSave.disabled = false;
            });
          return;
        }

        fetch(api, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
          .then(function (res) {
            return res.json().then(function (j) {
              return { res: res, j: j };
            });
          })
          .then(function (x) {
            if (!x.res.ok) {
              throw new Error((x.j && x.j.message) || (x.j && x.j.error) || 'HTTP ' + x.res.status);
            }
            if (x.j && x.j.receipt_id) {
              var idEl = document.getElementById('fees-receipt-id');
              if (idEl) idEl.textContent = String(x.j.receipt_id);
            }
            payload.savedAt = new Date().toISOString();
            payload.data = collectSnapshot();
            if (!persistLocal()) return;
            onSaveSucceeded();
          })
          .catch(function (err) {
            window.alert(
              'Server save failed: ' +
                (err.message || String(err)) +
                '. Saving a copy on this device only.'
            );
            if (!persistLocal()) return;
            onSaveSucceeded();
          });
        return;
      }

      if (!persistLocal()) return;
      onSaveSucceeded();
    }

    function runPrint() {
      if (feesLastSavedPrintPayload) {
        prepareAndPrintPayload(feesLastSavedPrintPayload);
        return;
      }
      if (!isFeesFormComplete()) return;
      printFeesReceipt();
    }

    btnSave.addEventListener('click', runSave);

    var btnEditCancel = document.getElementById('fees-edit-cancel');
    if (btnEditCancel) {
      btnEditCancel.addEventListener('click', function () {
        if (feesEditState.id == null) return;
        if (!window.confirm('Discard changes and start a new receipt?')) return;
        resetFeesFormForNewReceipt();
      });
    }

    if (printOfferDismiss) {
      printOfferDismiss.addEventListener('click', closePrintOfferModal);
    }
    if (printOfferBackdrop) {
      printOfferBackdrop.addEventListener('click', closePrintOfferModal);
    }
    if (printOfferPrint) {
      printOfferPrint.addEventListener('click', function () {
        closePrintOfferModal();
        runPrint();
      });
    }

    form.addEventListener('input', function () {
      updateFeesActionsBar();
      updateTally();
    });
    form.addEventListener('change', function () {
      updateFeesActionsBar();
      updateTally();
    });
    updateFeesActionsBar();
    updateTally();
  }

  function wireStudentPicker() {
    var search = document.getElementById('fees-student-search');
    var hiddenId = document.getElementById('fees-student-id');
    var listbox = document.getElementById('fees-student-listbox');
    var statusEl = document.getElementById('fees-student-status');
    var detail = document.getElementById('fees-student-detail');
    if (!search || !hiddenId || !listbox) return;

    var students = [];
    var selectedLabel = '';
    var activeIndex = -1;
    var filtered = [];
    var isLoading = false;
    var hasLoaded = false;
    var feeLoadSeq = 0;

    var disp = {
      name: document.getElementById('fees-disp-name'),
      sid: document.getElementById('fees-disp-student-id'),
      phone: document.getElementById('fees-disp-phone'),
      dob: document.getElementById('fees-disp-dob'),
      batch: document.getElementById('fees-disp-batch'),
      branch: document.getElementById('fees-disp-branch'),
      address: document.getElementById('fees-disp-address'),
    };

    function setStatus(msg, isErr) {
      if (!statusEl) return;
      statusEl.textContent = msg || '';
      statusEl.classList.toggle('fees-student-status--err', Boolean(isErr));
    }

    function clearSelection() {
      selectedLabel = '';
      hiddenId.value = '';
      if (detail) detail.hidden = true;
      Object.keys(disp).forEach(function (k) {
        var el = disp[k];
        if (el) el.textContent = '—';
      });
      hideFeesStudentPhoto();
      updateFeesActionsBar();
    }

    function fillDetail(s) {
      if (!detail) return;
      detail.hidden = false;
      if (disp.name) disp.name.textContent = s.name || '—';
      if (disp.sid) disp.sid.textContent = s.student_id != null ? String(s.student_id) : '—';
      if (disp.phone) disp.phone.textContent = preferredContactPhone(s);
      if (disp.dob) disp.dob.textContent = formatDobDisplay(s.dob);
      if (disp.batch) disp.batch.textContent = s.batch || '—';
      if (disp.branch) disp.branch.textContent = s.branch || '—';
      if (disp.address) disp.address.textContent = s.address || '—';
      showFeesStudentPhoto(s);
    }

    function phoneDigits(value) {
      var digits = String(value == null ? '' : value).replace(/\D/g, '');
      if (digits.length > 10) digits = digits.slice(-10);
      return digits;
    }

    function normName(value) {
      return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
    }

    function pickStudentReceipt(rows, student) {
      var sid = student && student.student_id != null ? String(student.student_id).trim() : '';
      var phones = {};
      [student && student.phone, student && student.parents_number, student && student.parentsNumber].forEach(
        function (phone) {
          var digits = phoneDigits(phone);
          if (digits) phones[digits] = true;
        }
      );
      var name = normName(student && student.name);
      var byId = [];
      var byPhone = [];
      var byName = [];
      (rows || []).forEach(function (row) {
        if (!row) return;
        var rowId = row.student_id != null ? String(row.student_id).trim() : '';
        if (sid && rowId && rowId === sid) {
          byId.push(row);
          return;
        }
        var rowPhone = phoneDigits(row.phone);
        if (rowPhone && phones[rowPhone]) {
          byPhone.push(row);
          return;
        }
        if (name && normName(row.name) === name) byName.push(row);
      });
      var pool = byId.length ? byId : byPhone.length ? byPhone : byName;
      return { row: pool[0] || null, count: pool.length };
    }

    function loadFeeDetails(s) {
      var sid = s && s.student_id != null ? String(s.student_id).trim() : '';
      var seq = ++feeLoadSeq;
      clearFeeEntryFields();
      fillDetail(s);
      var api = getFeesApiUrl();
      if (!api) {
        setStatus('Fees API is not configured.', true);
        return;
      }
      setStatus('Loading fee details…');
      fetch(api, { method: 'GET', headers: { Accept: 'application/json' } })
        .then(function (res) {
          return res.json().then(function (data) {
            return { res: res, data: data };
          });
        })
        .then(function (x) {
          if (seq !== feeLoadSeq) return;
          if (sid && String(hiddenId.value || '').trim() !== sid) return;
          if (!x.res.ok || !Array.isArray(x.data)) {
            throw new Error((x.data && x.data.message) || 'Could not load fee details.');
          }
          var list = x.data;
          if (window.CrmBranchScope && CrmBranchScope.filterFeeReceipts) {
            var lookupLoad = CrmBranchScope.buildStudentLookup
              ? CrmBranchScope.buildStudentLookup(feesStudentsCache)
              : null;
            list = CrmBranchScope.filterFeeReceipts(list, lookupLoad);
          } else if (window.CrmBranchScope && CrmBranchScope.filterList) {
            list = CrmBranchScope.filterList(list, function (row) {
              return row && row.branch;
            });
          }
          var picked = pickStudentReceipt(list, s);
          if (!picked.row) {
            var idEl = document.getElementById('fees-receipt-id');
            var dateEl = document.getElementById('fees-receipt-date');
            if (idEl) idEl.textContent = nextReceiptId();
            if (dateEl) dateEl.textContent = formatReceiptDate(new Date());
            applyFeeDeleteControls(document);
            setStatus('No fee receipt for this student yet. You can create one below.');
            return;
          }
          var row = picked.row;
          feesEditState.id = row.id;
          feesEditState.email = row.email != null ? row.email : null;
          populateFormFromRecord(row);
          setFeesEditUi(true, row);
          selectedLabel = String(search.value || s.name || '').trim();
          fillDetail(s);
          setStatus(
            picked.count > 1
              ? 'Showing the latest receipt. ' + picked.count + ' receipts are on file.'
              : 'Fee details loaded.'
          );
        })
        .catch(function (err) {
          if (seq !== feeLoadSeq) return;
          setStatus(err && err.message ? err.message : 'Could not load fee details.', true);
        });
    }

    function selectStudent(s) {
      if (!s) return;
      selectedLabel = String(s.name || '').trim();
      hiddenId.value = s.student_id != null ? String(s.student_id) : '';
      search.value = selectedLabel;
      closeList();
      fillDetail(s);
      updateFeesActionsBar();
      loadFeeDetails(s);
    }

    function filterList(q) {
      var t = String(q || '').trim().toLowerCase();
      var base = students.filter(function (s) {
        if (!t) return true;
        var name = String(s.name || '').toLowerCase();
        var id = String(s.student_id != null ? s.student_id : '');
        var phone = String(s.phone != null ? s.phone : '');
        var parentPhone = String(s.parents_number != null ? s.parents_number : s.parentsNumber || '');
        return name.indexOf(t) >= 0 || id.indexOf(t) >= 0 || phone.indexOf(t) >= 0 || parentPhone.indexOf(t) >= 0;
      });
      return base.slice(0, 50);
    }

    function renderList() {
      listbox.innerHTML = '';
      filtered.forEach(function (s, i) {
        var li = document.createElement('li');
        li.className = 'fees-combo__item';
        li.setAttribute('role', 'option');
        li.id = 'fees-student-opt-' + i;
        li.dataset.index = String(i);
        var nameDiv = document.createElement('div');
        nameDiv.className = 'fees-combo__item-name';
        nameDiv.textContent = s.name || '(No name)';
        var meta = document.createElement('div');
        meta.className = 'fees-combo__item-meta';
        meta.textContent =
          'ID ' +
          (s.student_id != null ? s.student_id : '—') +
          ' · ' +
          preferredContactPhone(s);
        li.appendChild(nameDiv);
        li.appendChild(meta);
        li.addEventListener('mousedown', function (e) {
          e.preventDefault();
          selectStudent(s);
        });
        listbox.appendChild(li);
      });
      activeIndex = filtered.length ? 0 : -1;
      updateAriaSelected();
    }

    function updateAriaSelected() {
      var items = listbox.querySelectorAll('.fees-combo__item');
      items.forEach(function (el, i) {
        el.setAttribute('aria-selected', i === activeIndex ? 'true' : 'false');
      });
    }

    function openList() {
      if (!filtered.length) {
        listbox.hidden = true;
        search.setAttribute('aria-expanded', 'false');
        return;
      }
      listbox.hidden = false;
      search.setAttribute('aria-expanded', 'true');
    }

    function closeList() {
      listbox.hidden = true;
      search.setAttribute('aria-expanded', 'false');
      activeIndex = -1;
    }

    search.addEventListener('input', function () {
      var q = search.value;
      if (selectedLabel && String(q).trim() !== selectedLabel) {
        clearSelection();
      }
      filtered = filterList(q);
      renderList();
      if (filtered.length && document.activeElement === search) {
        openList();
      } else {
        closeList();
      }
    });

    search.addEventListener('blur', function () {
      setTimeout(function () {
        closeList();
      }, 200);
    });

    search.addEventListener('keydown', function (e) {
      if (listbox.hidden || !filtered.length) {
        if (e.key === 'ArrowDown' && students.length) {
          filtered = filterList(search.value);
          renderList();
          openList();
        }
        return;
      }
      var max = filtered.length - 1;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIndex = activeIndex < 0 ? 0 : Math.min(activeIndex + 1, max);
        updateAriaSelected();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIndex = activeIndex < 0 ? max : Math.max(activeIndex - 1, 0);
        updateAriaSelected();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (activeIndex >= 0 && filtered[activeIndex]) {
          selectStudent(filtered[activeIndex]);
        }
      } else if (e.key === 'Escape') {
        closeList();
      }
    });

    async function load() {
      if (isLoading) return;
      isLoading = true;
      setStatus('Loading students…');
      try {
        var res = await fetch(getStudentApiUrl(), { method: 'GET' });
        var data = await res.json();
        if (!res.ok) {
          throw new Error((data && data.message) || 'Request failed');
        }
        students = Array.isArray(data) ? data : [];
        if (window.CrmBranchScope) students = CrmBranchScope.filterStudents(students);
        feesStudentsCache = students;
        hasLoaded = true;
        var selectedId = hiddenId.value;
        if (selectedId) {
          var already = findCachedStudent({ student_id: selectedId });
          if (already) showFeesStudentPhoto(already);
        }
        setStatus(
          students.length
            ? students.length + ' students — type to filter and select.'
            : 'No students found.'
        );
      } catch (err) {
        setStatus(err.message || 'Could not load student list', true);
        students = [];
        feesStudentsCache = [];
      } finally {
        isLoading = false;
      }
    }

    function refreshAndOpenList() {
      filtered = filterList(search.value);
      renderList();
      if (filtered.length) {
        openList();
      } else {
        closeList();
      }
    }

    load();

    search.addEventListener('click', function () {
      if (isLoading) return;
      if (!hasLoaded || !students.length) {
        load().then(refreshAndOpenList);
        return;
      }
      refreshAndOpenList();
    });

    search.addEventListener('focus', function () {
      if (isLoading) return;
      if (!hasLoaded || !students.length) {
        load().then(refreshAndOpenList);
        return;
      }
      refreshAndOpenList();
    });
  }

  function wireTotals() {
    var base = document.getElementById('fees-base');
    var netWords = document.getElementById('fees-net-words');

    function recalcNet() {
      var sum = parseAmount(base);
      if (
        netWords &&
        document.activeElement !== netWords &&
        !netWords.dataset.touched
      ) {
        netWords.value = sum ? inrToWords(sum) : '';
      }
    }

    [base].forEach(function (el) {
      if (el) el.addEventListener('input', recalcNet);
    });
    if (netWords) {
      netWords.addEventListener('input', function () {
        netWords.dataset.touched = netWords.value.trim() ? '1' : '';
      });
      netWords.addEventListener('focus', function () {
        var sum = parseAmount(base);
        if (!netWords.value.trim() && sum) netWords.value = inrToWords(sum);
      });
    }
    recalcNet();
  }

  function wireBalance() {
    var dueTill = document.getElementById('fees-due-till');
    var received = document.getElementById('fees-received-total');
    var balance = document.getElementById('fees-balance');

    function recalc() {
      if (!balance) return;
      var d = parseAmount(dueTill);
      var r = parseAmount(received);
      var b = d - r;
      balance.value = isFinite(b) ? String(b) : '';
    }

    if (dueTill) dueTill.addEventListener('input', recalc);
    if (received) received.addEventListener('input', recalc);
    recalc();
  }

  function wirePaymentWords() {
    var words = document.getElementById('fees-amount-words');
    if (!words) return;
    words.addEventListener('input', function () {
      words.dataset.touched = words.value.trim() ? '1' : '';
    });
    words.addEventListener('focus', function () {
      var total = getPaymentTotals().total;
      if (!words.value.trim() && total) words.value = inrToWords(total);
    });
  }

  function wirePaymentMode() {
    var sel = document.getElementById('fees-pay-mode');
    var dyn = document.getElementById('fees-pay-dynamic');
    if (!sel || !dyn) return;

    var blocks = dyn.querySelectorAll('.fees-pay-block');

    function clearHiddenInputs() {
      blocks.forEach(function (block) {
        if (block.hidden) {
          block.querySelectorAll('input, textarea, select').forEach(function (field) {
            if (field.type === 'checkbox' || field.type === 'radio') {
              field.checked = false;
            } else {
              field.value = '';
            }
          });
        }
      });
    }

    function apply() {
      var mode = sel.value;
      var showDyn = Boolean(mode && mode !== 'cash');
      dyn.hidden = !showDyn;
      blocks.forEach(function (b) {
        b.hidden = b.getAttribute('data-pay') !== mode;
      });
      clearHiddenInputs();
    }

    sel.addEventListener('change', apply);
    apply();
  }

  function syncInstallmentRows(tbody) {
    if (!tbody) tbody = document.getElementById('fees-installment-tbody');
    if (!tbody) return;
    var rows = tbody.querySelectorAll('.fees-install-row');
    var emptyHint = document.getElementById('fees-install-empty');
    if (emptyHint) emptyHint.hidden = rows.length > 0;

    rows.forEach(function (row, i) {
      var num = row.querySelector('.fees-install-num');
      if (num) num.textContent = String(i + 1);
      var dateGroup = row.querySelector('[data-datesel]');
      if (dateGroup) wireDateSelGroup(dateGroup);
      var rm = row.querySelector('.fees-row-remove');
      if (rm) {
        var label =
          rows.length > 1
            ? 'Remove installment ' + (i + 1)
            : 'Remove this installment';
        rm.setAttribute('aria-label', label);
        rm.title = label;
      }
    });
    applyFeeDeleteControls(tbody);
  }

  function wireInstallments() {
    var tbody = document.getElementById('fees-installment-tbody');
    var btnAdd = document.getElementById('fees-install-add');
    if (!tbody || !btnAdd) return;

    btnAdd.addEventListener('click', function () {
      addInstallmentRow();
      captureSettlementAnchor();
    });

    tbody.addEventListener('click', function (e) {
      var btn = e.target.closest('.fees-row-remove');
      if (!btn || btn.hidden) return;
      var row = btn.closest('.fees-install-row');
      if (!row) return;
      var dateIn = row.querySelector('.fees-install-date');
      destroyFp(dateIn);
      row.remove();
      syncInstallmentRows(tbody);
      captureSettlementAnchor();
      updateTally();
    });

    tbody.addEventListener('input', function (e) {
      if (settlementLock) return;
      if (e.target.classList.contains('fees-install-amt')) captureSettlementAnchor();
    });
    tbody.addEventListener('change', function (e) {
      if (settlementLock) return;
      if (e.target.classList.contains('fees-install-date') || e.target.closest('[data-datesel]')) {
        captureSettlementAnchor();
      }
    });

    ensureDefaultInstallmentRow();
  }

  function wireRequestDelete() {
    var modal = document.getElementById('fees-request-delete-modal');
    var reasonEl = document.getElementById('fees-request-delete-reason');
    var submitBtn = document.getElementById('fees-request-delete-submit');
    var cancelBtn = document.getElementById('fees-request-delete-cancel');
    var backdrop = modal ? modal.querySelector('[data-fees-request-delete-close]') : null;
    var form = document.getElementById('fees-receipt-form');
    if (!modal || !form) return;
    var sending = false;
    var escHandler = null;

    function closeModal() {
      modal.hidden = true;
      document.body.classList.remove('fees-print-offer-open');
      if (escHandler) {
        document.removeEventListener('keydown', escHandler);
        escHandler = null;
      }
    }

    function openModal() {
      if (canDeleteFeeRows() || !hasSavedStudentReceipt()) {
        feesNotify('error', 'Select a student with a saved receipt before requesting delete.');
        return;
      }
      if (reasonEl) reasonEl.value = '';
      modal.hidden = false;
      document.body.classList.add('fees-print-offer-open');
      escHandler = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal();
        }
      };
      document.addEventListener('keydown', escHandler);
      if (reasonEl) reasonEl.focus();
    }

    form.addEventListener('click', function (e) {
      var btn = e.target.closest('.fees-request-delete');
      if (!btn || btn.hidden) return;
      e.preventDefault();
      openModal();
    });
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    if (backdrop) backdrop.addEventListener('click', closeModal);
    if (submitBtn) {
      submitBtn.addEventListener('click', function () {
        if (sending) return;
        var reason = reasonEl ? String(reasonEl.value || '').trim() : '';
        if (!reason) {
          feesNotify('error', 'Please enter a reason for delete.');
          if (reasonEl) reasonEl.focus();
          return;
        }
        if (feesEditState.id == null) {
          feesNotify('error', 'Open a saved receipt from History before requesting delete.');
          return;
        }
        var email = currentLoginEmail();
        if (!email) {
          feesNotify('error', 'Please sign in again before requesting delete.');
          return;
        }
        var api = getFeesApiUrl();
        if (!api) {
          feesNotify('error', 'Fees API is not configured.');
          return;
        }
        sending = true;
        submitBtn.disabled = true;
        fetch(api, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            action: 'request_delete',
            id: feesEditState.id,
            request_delete: true,
            reasonDeleted: reason.slice(0, 50),
            deleteFeebackBy: email.slice(0, 50),
          }),
        })
          .then(function (res) {
            return res.json().then(
              function (data) {
                return { ok: res.ok, data: data };
              },
              function () {
                return { ok: res.ok, data: {} };
              }
            );
          })
          .then(function (result) {
            if (!result.ok) {
              throw new Error((result.data && result.data.message) || 'Could not save the delete request.');
            }
            closeModal();
            feesNotify('success', 'Delete request saved.');
          })
          .catch(function (err) {
            feesNotify('error', (err && err.message) || 'Could not save the delete request.');
          })
          .then(function () {
            sending = false;
            submitBtn.disabled = false;
          });
      });
    }
  }

  function wireNumericOnlyAmounts() {
    enforceNumericInput(document.getElementById('fees-base'));
  }

  function init() {
    var idEl = document.getElementById('fees-receipt-id');
    var dateEl = document.getElementById('fees-receipt-date');
    if (idEl) idEl.textContent = nextReceiptId();
    if (dateEl) dateEl.textContent = formatReceiptDate(new Date());

    var form = document.getElementById('fees-receipt-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
      });
    }

    wireAllDateSelGroups(document);

    wireStudentPicker();
    wireInstallments();
    wirePayments();
    wireRequestDelete();
    applyFeeDeleteControls(document);
    wireNumericOnlyAmounts();
    wireTotals();
    wirePaymentWords();
    wirePaymentMode();
    wireFeesActions();
    wireFeesHistory();
    tryOpenFeesEditFromQuery();

    ensurePrintCopiesInDom();

    var origPrint = window.print;
    window.print = function () {
      if (document.getElementById('fees-print-sheet') && isFeesFormComplete()) {
        printFeesReceipt();
        return;
      }
      origPrint.call(window);
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

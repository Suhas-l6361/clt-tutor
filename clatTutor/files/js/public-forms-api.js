/**
 * Shared POST helpers for public marketing forms (request callback, PYQ, admission).
 * Uses APP_CONFIG URLs; see Backend/crm_files requestCallback.js, downloadAnswer.js, enrollrequest.js.
 */
(function () {
  'use strict';

  var C = window.APP_CONFIG || {};

  function postJson(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch (e) {
          data = { message: text || 'Invalid response' };
        }
        return { ok: res.ok, status: res.status, data: data };
      });
    });
  }

  var INDIAN_MOBILE_RE = /^\+91[6-9]\d{9}$/;

  function normalizeIndianPhone(str) {
    return String(str || '')
      .trim()
      .replace(/\s+/g, '');
  }

  function isValidIndianPhone(str) {
    return INDIAN_MOBILE_RE.test(normalizeIndianPhone(str));
  }

  function indianPhoneToNumber(str) {
    var normalized = normalizeIndianPhone(str);
    if (!INDIAN_MOBILE_RE.test(normalized)) return NaN;
    return Number(normalized.replace(/\D/g, ''));
  }

  var INDIAN_MOBILE_10_RE = /^[6-9]\d{9}$/;

  function normalizeIndianMobile10(str) {
    var d = String(str || '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
    return d;
  }

  function isValidIndianMobile10(str) {
    return INDIAN_MOBILE_10_RE.test(normalizeIndianMobile10(str));
  }

  function indianMobile10ToNumber(str) {
    var d = normalizeIndianMobile10(str);
    if (!INDIAN_MOBILE_10_RE.test(d)) return NaN;
    return Number(d);
  }

  function phoneToNumber(str) {
    var d = String(str || '').replace(/\D/g, '');
    if (!d) return NaN;
    return Number(d);
  }

  var GMAIL_EMAIL_RE = /^[a-z0-9](?:[a-z0-9._%+-]{0,22}[a-z0-9])?@gmail\.com$/i;
  var WORKSHOP_PHONE_RE = /^(?:\+91[6-9]\d{9}|[6-9]\d{9})$/;
  var WORKSHOP_NAME_RE = /^[A-Za-z][A-Za-z\s.'-]{1,28}$/;

  function normalizeWorkshopPhone(str) {
    return String(str || '')
      .trim()
      .replace(/\s+/g, '');
  }

  function isValidWorkshopGmailEmail(str) {
    var email = String(str || '').trim().toLowerCase();
    if (!email || email.length > 30) return false;
    return GMAIL_EMAIL_RE.test(email);
  }

  function isValidWorkshopPhone(str) {
    return WORKSHOP_PHONE_RE.test(normalizeWorkshopPhone(str));
  }

  function workshopPhoneToNumber(str) {
    var normalized = normalizeWorkshopPhone(str);
    if (!WORKSHOP_PHONE_RE.test(normalized)) return NaN;
    var digits = normalized.replace(/\D/g, '');
    if (digits.length === 12 && digits.indexOf('91') === 0) digits = digits.slice(2);
    return Number(digits);
  }

  function isValidWorkshopName(str) {
    var name = String(str || '').trim();
    if (!name || name.length < 2 || name.length > 30) return false;
    return WORKSHOP_NAME_RE.test(name);
  }

  function sanitizePlainText(str, maxLen) {
    return String(str || '')
      .replace(/<[^>]*>/g, '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, maxLen);
  }

  window.PublicFormsApi = {
    phoneToNumber: phoneToNumber,
    isValidIndianPhone: isValidIndianPhone,
    indianPhoneToNumber: indianPhoneToNumber,
    normalizeIndianPhone: normalizeIndianPhone,
    isValidIndianMobile10: isValidIndianMobile10,
    indianMobile10ToNumber: indianMobile10ToNumber,
    normalizeIndianMobile10: normalizeIndianMobile10,
    isValidWorkshopGmailEmail: isValidWorkshopGmailEmail,
    isValidWorkshopPhone: isValidWorkshopPhone,
    workshopPhoneToNumber: workshopPhoneToNumber,
    isValidWorkshopName: isValidWorkshopName,
    sanitizePlainText: sanitizePlainText,
    postRequestCallback: function (payload) {
      var u = C.REQUEST_CALLBACK_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'REQUEST_CALLBACK_API not configured' },
        });
      }
      return postJson(u, payload);
    },
    postEnrollRequest: function (payload) {
      var u = C.ENROLL_REQUEST_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'ENROLL_REQUEST_API not configured' },
        });
      }
      return postJson(u, payload);
    },
    postContactUs: function (payload) {
      var u = C.CONTACT_US_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'CONTACT_US_API not configured' },
        });
      }
      return postJson(u, payload);
    },
    postDownloadAnswer: function (payload) {
      var u = C.DOWNLOAD_ANSWER_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'DOWNLOAD_ANSWER_API not configured' },
        });
      }
      return postJson(u, payload);
    },
    postDemoClass: function (payload) {
      var u = C.DEMO_CLASS_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'DEMO_CLASS_API not configured' },
        });
      }
      return postJson(u, payload);
    },
    postMockRegSep: function (payload) {
      var u = C.MOCK_REG_SEP_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'MOCK_REG_SEP_API not configured' },
        });
      }
      var body = payload && typeof payload === 'object' ? Object.assign({}, payload) : {};
      var name = sanitizePlainText(body.name, 100);
      var email = String(body.email || '')
        .trim()
        .toLowerCase()
        .slice(0, 100);
      var studentClass = sanitizePlainText(body.class, 20);
      var location = sanitizePlainText(
        body.prefeered_location != null ? body.prefeered_location : body.preferred_location,
        50,
      );
      if (!name || name.length < 2) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter your full name (2–100 characters).' },
        });
      }
      if (!/^[a-z0-9](?:[a-z0-9._%+-]*[a-z0-9])?@gmail\.com$/i.test(email)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter a valid Gmail address ending with @gmail.com.' },
        });
      }
      var mobileDigits = normalizeIndianMobile10(body.mobile_number);
      if (!INDIAN_MOBILE_10_RE.test(mobileDigits)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter a valid 10-digit mobile starting with 6, 7, 8, or 9.' },
        });
      }
      var whatsappRaw = body.whatsapp_number;
      var whatsappNumber = null;
      if (whatsappRaw != null && String(whatsappRaw).trim() !== '') {
        var whatsappDigits = normalizeIndianMobile10(whatsappRaw);
        if (!INDIAN_MOBILE_10_RE.test(whatsappDigits)) {
          return Promise.resolve({
            ok: false,
            status: 400,
            data: { message: 'Enter a valid 10-digit WhatsApp number, or leave it blank.' },
          });
        }
        whatsappNumber = Number(whatsappDigits);
      }
      if (!studentClass) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Select your class.' },
        });
      }
      if (!location) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Select a preferred centre.' },
        });
      }
      return postJson(u, {
        name: name,
        email: email,
        mobile_number: Number(mobileDigits),
        whatsapp_number: whatsappNumber,
        class: studentClass,
        prefeered_location: location,
      });
    },
    postJulyWorkshop: function (payload) {
      var u = C.JULY_WORKSHOP_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'JULY_WORKSHOP_API not configured' },
        });
      }
      var body = payload && typeof payload === 'object' ? Object.assign({}, payload) : {};
      if (!isValidWorkshopName(body.fullName)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter your full name (letters only, 2–30 characters).' },
        });
      }
      if (!isValidWorkshopGmailEmail(body.email)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter a valid Gmail address ending with @gmail.com' },
        });
      }
      body.fullName = sanitizePlainText(body.fullName, 30);
      body.email = String(body.email).trim().toLowerCase().slice(0, 30);
      var phoneDigits =
        body.phoneNumber != null
          ? String(body.phoneNumber).replace(/\D/g, '')
          : '';
      if (phoneDigits.length === 12 && phoneDigits.indexOf('91') === 0) {
        phoneDigits = phoneDigits.slice(2);
      }
      if (!/^[6-9]\d{9}$/.test(phoneDigits)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter a valid 10-digit mobile starting with 6, 7, 8, or 9 (or +91).' },
        });
      }
      body.phoneNumber = Number(phoneDigits);
      body.message = body.message != null ? sanitizePlainText(body.message, 400) : null;
      body.branch = sanitizePlainText(body.branch, 20);
      var payKey =
        body.payment_image_url != null
          ? String(body.payment_image_url).trim()
          : body.paymentImageUrl != null
            ? String(body.paymentImageUrl).trim()
            : '';
      if (!payKey || payKey.indexOf('data:') === 0 || payKey.length > 1000) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Please upload a valid payment screenshot image.' },
        });
      }
      body.payment_image_url = payKey;
      delete body.paymentScreenshot;
      delete body.paymentImageUrl;
      return postJson(u, body);
    },
    postScholorship: function (payload) {
      var u = C.SCHOLORSHIP_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'SCHOLORSHIP_API not configured' },
        });
      }
      var body = payload && typeof payload === 'object' ? Object.assign({}, payload) : {};
      var name = sanitizePlainText(body.name, 100);
      var city = sanitizePlainText(body.city, 100);
      var studentClass = sanitizePlainText(
        body.class != null ? body.class : body.studentClass,
        100,
      );
      var otherClass = sanitizePlainText(
        body.other_class != null ? body.other_class : body.otherClass,
        100,
      );
      if (!name || name.length < 2) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter your full name (2–100 characters).' },
        });
      }
      if (!city) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter your city.' },
        });
      }
      var mobileDigits = normalizeIndianMobile10(body.phone);
      if (!INDIAN_MOBILE_10_RE.test(mobileDigits)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter a valid 10-digit mobile starting with 6, 7, 8, or 9.' },
        });
      }
      if (!studentClass) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Select your class.' },
        });
      }
      if (String(studentClass).toLowerCase() === 'other' && !otherClass) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Please specify your class.' },
        });
      }
      return postJson(u, {
        name: name,
        city: city,
        phone: Number(mobileDigits),
        class: studentClass,
        other_class: String(studentClass).toLowerCase() === 'other' ? otherClass : null,
      });
    },
    postCounsellingSession: function (payload) {
      var u = C.COUNSELLING_SESSION_API;
      if (!u) {
        return Promise.resolve({
          ok: false,
          status: 0,
          data: { message: 'COUNSELLING_SESSION_API not configured' },
        });
      }
      var body = payload && typeof payload === 'object' ? Object.assign({}, payload) : {};
      var name = sanitizePlainText(body.name, 100);
      var email = sanitizePlainText(body.email, 100).toLowerCase();
      if (!name || name.length < 2) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter your full name (2–100 characters).' },
        });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter a valid email address.' },
        });
      }
      var mobileDigits = normalizeIndianMobile10(body.number != null ? body.number : body.phone);
      if (!INDIAN_MOBILE_10_RE.test(mobileDigits)) {
        return Promise.resolve({
          ok: false,
          status: 400,
          data: { message: 'Enter a valid 10-digit mobile starting with 6, 7, 8, or 9.' },
        });
      }
      return postJson(u, {
        name: name,
        email: email,
        number: Number(mobileDigits),
      });
    },
  };
})();


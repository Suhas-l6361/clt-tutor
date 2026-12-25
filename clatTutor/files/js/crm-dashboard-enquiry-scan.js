/**
 * CRM dashboard — upload a paper enquiry form photo and review it in a popup.
 */
(function () {
  'use strict';

  var LOCAL_API = 'http://127.0.0.1:8787/api/extract-enquiry-form';
  var frontInput;
  var backInput;
  var frontCameraInput;
  var backCameraInput;
  var frontBtn;
  var backBtn;
  var frontCameraBtn;
  var backCameraBtn;
  var statusEl;
  var cameraStream = null;
  var cameraSide = 'front';
  var modal;
  var form;
  var saveStatus;
  var busy = false;
  var saving = false;
  var keepSession = false;
  var lastFrontImage = '';
  var lastBackImage = '';
  var savedEnquiryId = null;
  var savedHasFront = false;
  var savedHasBack = false;
  var SESSION_KEY = 'crmEnquiryFormSession';

  function remoteApi() {
    var config = window.APP_CONFIG || {};
    return config.ENQUIRY_FORM_SCAN_API ? String(config.ENQUIRY_FORM_SCAN_API).trim() : '';
  }

  function saveApi() {
    var config = window.APP_CONFIG || {};
    return config.ENQUIRY_FORM_API ? String(config.ENQUIRY_FORM_API).trim() : '';
  }

  function persistSession() {
    try {
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          id: savedEnquiryId,
          hasFront: savedHasFront,
          hasBack: savedHasBack,
        }),
      );
    } catch (_) {}
  }

  function restoreSession() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      var data = raw ? JSON.parse(raw) : null;
      var id = data && parseInt(data.id, 10);
      savedEnquiryId = id > 0 ? id : null;
      savedHasFront = !!(data && data.hasFront);
      savedHasBack = !!(data && data.hasBack);
    } catch (_) {
      savedEnquiryId = null;
      savedHasFront = false;
      savedHasBack = false;
    }
  }

  function resetSession() {
    lastFrontImage = '';
    lastBackImage = '';
    savedEnquiryId = null;
    savedHasFront = false;
    savedHasBack = false;
    persistSession();
  }

  function currentSide() {
    if (lastFrontImage && lastBackImage) return 'both';
    if (lastBackImage && !lastFrontImage) return 'back';
    return 'front';
  }

  function authHeaders() {
    if (window.Auth && typeof window.Auth.authHeaders === 'function') {
      return window.Auth.authHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' });
    }
    return { 'Content-Type': 'application/json', Accept: 'application/json' };
  }

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.className = 'crm-enquiry-scan__status' + (kind ? ' is-' + kind : '');
  }

  function setBusy(next, side) {
    busy = !!next;
    if (frontBtn) {
      frontBtn.disabled = busy;
      frontBtn.innerHTML =
        busy && side === 'front'
          ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Reading front...'
          : '<i class="fa-solid fa-camera" aria-hidden="true"></i> Upload front page';
    }
    if (backBtn) {
      backBtn.disabled = busy;
      backBtn.innerHTML =
        busy && side === 'back'
          ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Reading back...'
          : '<i class="fa-solid fa-clone" aria-hidden="true"></i> Upload back page';
    }
    if (frontCameraBtn) {
      frontCameraBtn.disabled = busy;
      frontCameraBtn.innerHTML =
        busy && side === 'front'
          ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Reading front...'
          : '<i class="fa-solid fa-camera" aria-hidden="true"></i> Scan front page';
    }
    if (backCameraBtn) {
      backCameraBtn.disabled = busy;
      backCameraBtn.innerHTML =
        busy && side === 'back'
          ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Reading back...'
          : '<i class="fa-solid fa-camera" aria-hidden="true"></i> Scan back page';
    }
    var popupBack = document.getElementById('crm-enquiry-upload-back');
    if (popupBack) popupBack.disabled = busy;
    var popupFront = document.getElementById('crm-enquiry-upload-front');
    if (popupFront) popupFront.disabled = busy;
    var popupScanFront = document.getElementById('crm-enquiry-scan-front-popup');
    if (popupScanFront) popupScanFront.disabled = busy;
    var popupScanBack = document.getElementById('crm-enquiry-scan-back-popup');
    if (popupScanBack) popupScanBack.disabled = busy;
  }

  function compressImage(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Could not read that photo.'));
      };
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var limit = maxSide || 2200;
          var scale = Math.min(1, limit / Math.max(img.width, img.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.9));
        };
        img.onerror = function () {
          reject(new Error('That file is not a readable image.'));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function fillText(name, value) {
    var input = form.elements[name];
    if (input) input.value = value || '';
  }

  function fillChecks(name, values, single) {
    var selected = single ? [values].filter(Boolean) : Array.isArray(values) ? values : [];
    form.querySelectorAll('input[name="' + name + '"]').forEach(function (box) {
      box.checked = selected.indexOf(box.value) !== -1;
    });
  }

  function fillForm(data) {
    data = data || {};
    fillText('studentName', data.studentName);
    fillText('school', data.school);
    fillText('className', data.className);
    fillText('areaComingFrom', data.areaComingFrom);
    fillText('studentMobile', data.studentMobile);
    fillText('parentMobile', data.parentMobile);
    if (form.studentMobile) {
      form.studentMobile.classList.toggle(
        'is-missing',
        !!lastFrontImage && !String(data.studentMobile || '').trim(),
      );
    }
    fillText('fatherProfession', data.fatherProfession);
    fillText('motherProfession', data.motherProfession);
    fillChecks('board', data.board, true);
    fillChecks('stream', data.stream, true);
    fillChecks('mathematics', data.mathematics, true);
    fillChecks('lawyerInFamily', data.lawyerInFamily, true);
    fillChecks('heardAbout', data.heardAbout, false);
    fillChecks('researchDone', data.researchDone, false);
    fillChecks('centres', data.centres, false);
    fillChecks('preferredBatch', data.preferredBatch, true);
    fillChecks('callTime', data.callTime, false);
    fillChecks('contactMode', data.contactMode, false);
    fillText('date', data.date);
    fillText('enquiryNo', data.enquiryNo);
    fillText('counselledBy', data.counselledBy);
    fillText('suggestions', data.suggestions);
    fillText('followUpDate', data.followUpDate);
    fillChecks('counsellingDuration', data.counsellingDuration, true);
    fillChecks('received', data.received, false);
    fillChecks('studyMaterial', data.studyMaterial, true);
    fillChecks('onlineSupport', data.onlineSupport, true);
    fillChecks('clatutorHistory', data.clatutorHistory, true);
    fillChecks('parentTeacherMeeting', data.parentTeacherMeeting, true);
    fillChecks('facultyTeam', data.facultyTeam, true);
    fillChecks('mockClat', data.mockClat, true);
    fillChecks('attendanceReport', data.attendanceReport, true);
    fillChecks('workshops', data.workshops, true);
    fillChecks('counsellingRating', data.counsellingRating, true);
    fillChecks('nextStepCallBack', data.nextStepCallBack === true || data.nextStepCallBack === 'Y' ? 'Y' : '', true);
    fillChecks('contactConsent', data.contactConsent === true || data.contactConsent === 'Y' ? 'Y' : '', true);
    fillChecks('studentSigned', data.studentSigned === true || data.studentSigned === 'Y' ? 'Y' : '', true);
    fillChecks('parentSigned', data.parentSigned === true || data.parentSigned === 'Y' ? 'Y' : '', true);
    fillChecks('counsellorSigned', data.counsellorSigned === true || data.counsellorSigned === 'Y' ? 'Y' : '', true);
  }

  function checkedValues(name) {
    return Array.prototype.map.call(form.querySelectorAll('input[name="' + name + '"]:checked'), function (box) {
      return box.value;
    });
  }

  function collectForm() {
    return {
      studentName: form.studentName.value.trim(),
      school: form.school.value.trim(),
      className: form.className.value.trim(),
      areaComingFrom: form.areaComingFrom.value.trim(),
      studentMobile: form.studentMobile.value.trim(),
      parentMobile: form.parentMobile.value.trim(),
      board: checkedValues('board')[0] || '',
      stream: checkedValues('stream')[0] || '',
      mathematics: checkedValues('mathematics')[0] || '',
      fatherProfession: form.fatherProfession.value.trim(),
      motherProfession: form.motherProfession.value.trim(),
      lawyerInFamily: checkedValues('lawyerInFamily')[0] || '',
      heardAbout: checkedValues('heardAbout'),
      researchDone: checkedValues('researchDone'),
      centres: checkedValues('centres'),
      preferredBatch: checkedValues('preferredBatch')[0] || '',
      callTime: checkedValues('callTime'),
      contactMode: checkedValues('contactMode'),
      date: form.date.value.trim(),
      enquiryNo: form.enquiryNo.value.trim(),
      counselledBy: form.counselledBy.value.trim(),
      counsellingDuration: checkedValues('counsellingDuration')[0] || '',
      received: checkedValues('received'),
      studyMaterial: checkedValues('studyMaterial')[0] || '',
      onlineSupport: checkedValues('onlineSupport')[0] || '',
      clatutorHistory: checkedValues('clatutorHistory')[0] || '',
      parentTeacherMeeting: checkedValues('parentTeacherMeeting')[0] || '',
      facultyTeam: checkedValues('facultyTeam')[0] || '',
      mockClat: checkedValues('mockClat')[0] || '',
      attendanceReport: checkedValues('attendanceReport')[0] || '',
      workshops: checkedValues('workshops')[0] || '',
      suggestions: form.suggestions.value.trim(),
      nextStepCallBack: checkedValues('nextStepCallBack')[0] === 'Y',
      followUpDate: form.followUpDate.value.trim(),
      counsellingRating: checkedValues('counsellingRating')[0] || '',
      contactConsent: checkedValues('contactConsent')[0] === 'Y',
      studentSigned: checkedValues('studentSigned')[0] === 'Y',
      parentSigned: checkedValues('parentSigned')[0] === 'Y',
      counsellorSigned: checkedValues('counsellorSigned')[0] === 'Y',
    };
  }

  function modalHtml() {
    return (
      '<div class="crm-enquiry-modal" id="crm-enquiry-modal" hidden>' +
      '<div class="crm-enquiry-modal__backdrop" data-enquiry-close></div>' +
      '<div class="crm-enquiry-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="crm-enquiry-modal-title">' +
      '<div class="crm-enquiry-sheet">' +
      '<div class="crm-enquiry-sheet__top">' +
      '<div><p class="crm-enquiry-sheet__kicker" id="crm-enquiry-kicker">Enquiry form</p>' +
      '<h2 id="crm-enquiry-modal-title">Review scanned details</h2>' +
      '<p>Edit any missed field, then save.</p></div>' +
      '<button type="button" class="crm-enquiry-modal__close" data-enquiry-close aria-label="Close popup"><i class="fa-solid fa-xmark"></i></button>' +
      '</div>' +
      '<form id="crm-enquiry-scan-form" class="crm-enquiry-form">' +
      '<div id="crm-enquiry-front-block">' +
      '<p class="crm-enquiry-page-label">Page 1 of 2 · Front</p>' +
      '<section><h3>1. Student details</h3>' +
      '<div class="crm-enquiry-grid">' +
      '<label>Student name<input name="studentName" type="text" /></label>' +
      '<label>School<input name="school" type="text" /></label>' +
      '<label>Class<input name="className" type="text" /></label>' +
      '<label>Area coming from<input name="areaComingFrom" type="text" /></label>' +
      '<label>Student mobile<input name="studentMobile" type="text" inputmode="tel" /></label>' +
      '<label>Parent mobile<input name="parentMobile" type="text" inputmode="tel" /></label>' +
      '</div>' +
      '<fieldset><legend>Board</legend>' +
      '<label><input type="checkbox" name="board" value="ICSE" /> ICSE</label>' +
      '<label><input type="checkbox" name="board" value="CBSE" /> CBSE</label>' +
      '<label><input type="checkbox" name="board" value="State" /> State</label>' +
      '<label><input type="checkbox" name="board" value="IB" /> IB</label>' +
      '<label><input type="checkbox" name="board" value="Other" /> Other</label>' +
      '</fieldset></section>' +
      '<section><h3>2. Academics</h3>' +
      '<fieldset><legend>Stream</legend>' +
      '<label><input type="checkbox" name="stream" value="Science" /> Science</label>' +
      '<label><input type="checkbox" name="stream" value="Commerce" /> Commerce</label>' +
      '<label><input type="checkbox" name="stream" value="Arts" /> Arts</label>' +
      '</fieldset>' +
      '<fieldset><legend>Mathematics</legend>' +
      '<label><input type="checkbox" name="mathematics" value="Y" /> Y</label>' +
      '<label><input type="checkbox" name="mathematics" value="N" /> N</label>' +
      '</fieldset></section>' +
      '<section><h3>3. Parents\' profession</h3>' +
      '<div class="crm-enquiry-grid">' +
      '<label>Father\'s profession<input name="fatherProfession" type="text" /></label>' +
      '<label>Mother\'s profession<input name="motherProfession" type="text" /></label>' +
      '</div>' +
      '<fieldset><legend>Lawyer in family?</legend>' +
      '<label><input type="checkbox" name="lawyerInFamily" value="Y" /> Y</label>' +
      '<label><input type="checkbox" name="lawyerInFamily" value="N" /> N</label>' +
      '</fieldset></section>' +
      '<section><h3>4. How did you hear about CLATutor?</h3><div class="crm-enquiry-checks">' +
      '<label><input type="checkbox" name="heardAbout" value="Friend" /> Friend</label>' +
      '<label><input type="checkbox" name="heardAbout" value="Google" /> Google</label>' +
      '<label><input type="checkbox" name="heardAbout" value="ChatGPT" /> ChatGPT</label>' +
      '<label><input type="checkbox" name="heardAbout" value="Front Board" /> Front Board</label>' +
      '<label><input type="checkbox" name="heardAbout" value="Instagram" /> Instagram</label>' +
      '<label><input type="checkbox" name="heardAbout" value="YouTube" /> YouTube</label>' +
      '<label><input type="checkbox" name="heardAbout" value="Seminar" /> Seminar</label>' +
      '<label><input type="checkbox" name="heardAbout" value="WhatsApp" /> WhatsApp</label>' +
      '<label><input type="checkbox" name="heardAbout" value="Flyer" /> Flyer</label>' +
      '<label><input type="checkbox" name="heardAbout" value="Others" /> Others</label>' +
      '</div></section>' +
      '<section><h3>5. CLAT research done so far</h3><div class="crm-enquiry-checks">' +
      '<label><input type="checkbox" name="researchDone" value="Paper Pattern" /> Paper Pattern</label>' +
      '<label><input type="checkbox" name="researchDone" value="NLUs" /> NLUs</label>' +
      '<label><input type="checkbox" name="researchDone" value="Exam Dates" /> Exam Dates</label>' +
      '<label><input type="checkbox" name="researchDone" value="Syllabus" /> Syllabus</label>' +
      '<label><input type="checkbox" name="researchDone" value="Previous Papers" /> Previous Papers</label>' +
      '<label><input type="checkbox" name="researchDone" value="Cut-offs & Ranks" /> Cut-offs &amp; Ranks</label>' +
      '<label><input type="checkbox" name="researchDone" value="AILET / SLAT etc." /> AILET / SLAT etc.</label>' +
      '<label><input type="checkbox" name="researchDone" value="Career Scope" /> Career Scope</label>' +
      '</div></section>' +
      '<section><h3>6. Centre &amp; batch preference</h3><div class="crm-enquiry-checks">' +
      '<label><input type="checkbox" name="centres" value="Malleswaram" /> Malleswaram</label>' +
      '<label><input type="checkbox" name="centres" value="Jayanagar" /> Jayanagar</label>' +
      '<label><input type="checkbox" name="centres" value="Yelahanka" /> Yelahanka</label>' +
      '<label><input type="checkbox" name="centres" value="Whitefield" /> Whitefield</label>' +
      '<label><input type="checkbox" name="centres" value="Indiranagar" /> Indiranagar</label>' +
      '<label><input type="checkbox" name="centres" value="Vijayanagar" /> Vijayanagar</label>' +
      '</div>' +
      '<fieldset><legend>Preferred batch</legend>' +
      '<label><input type="checkbox" name="preferredBatch" value="Weekdays Batch" /> Weekdays Batch</label>' +
      '<label><input type="checkbox" name="preferredBatch" value="Weekend Batch" /> Weekend Batch</label>' +
      '</fieldset></section>' +
      '<section><h3>7. Contact preference</h3>' +
      '<fieldset><legend>Convenient time to call</legend>' +
      '<label><input type="checkbox" name="callTime" value="Morning" /> Morning</label>' +
      '<label><input type="checkbox" name="callTime" value="Afternoon" /> Afternoon</label>' +
      '<label><input type="checkbox" name="callTime" value="Evening" /> Evening</label>' +
      '<label><input type="checkbox" name="callTime" value="Weekend" /> Weekend</label>' +
      '</fieldset>' +
      '<fieldset><legend>Preferred mode of contact</legend>' +
      '<label><input type="checkbox" name="contactMode" value="Phone Call" /> Phone Call</label>' +
      '<label><input type="checkbox" name="contactMode" value="WhatsApp" /> WhatsApp</label>' +
      '<label><input type="checkbox" name="contactMode" value="SMS" /> SMS</label>' +
      '</fieldset></section>' +
      '</div>' +
      '<div id="crm-enquiry-back-block">' +
      '<p class="crm-enquiry-page-label" id="crm-enquiry-page2">Page 2 of 2 · Back</p>' +
      '<section><h3>Back page details</h3>' +
      '<div class="crm-enquiry-grid">' +
      '<label>Date<input name="date" type="text" /></label>' +
      '<label>Enquiry no.<input name="enquiryNo" type="text" /></label>' +
      '<label>Counselled by<input name="counselledBy" type="text" /></label>' +
      '</div></section>' +
      '<section><h3>8. Counselling duration</h3><div class="crm-enquiry-checks">' +
      '<label><input type="checkbox" name="counsellingDuration" value="15 min" /> 15 min</label>' +
      '<label><input type="checkbox" name="counsellingDuration" value="30 min" /> 30 min</label>' +
      '<label><input type="checkbox" name="counsellingDuration" value="45 min" /> 45 min</label>' +
      '<label><input type="checkbox" name="counsellingDuration" value="60+ min" /> 60+ min</label>' +
      '</div></section>' +
      '<section><h3>9. Have you received?</h3><div class="crm-enquiry-checks">' +
      '<label><input type="checkbox" name="received" value="Brochure" /> Brochure</label>' +
      '<label><input type="checkbox" name="received" value="Fee Details" /> Fee Details</label>' +
      '<label><input type="checkbox" name="received" value="Batch Details" /> Batch Details</label>' +
      '<label><input type="checkbox" name="received" value="Course Write-up" /> Course Write-up</label>' +
      '</div></section>' +
      '<section><h3>10. During counselling, were you shown or told about...</h3>' +
      '<fieldset><legend>Study material</legend><label><input type="checkbox" name="studyMaterial" value="Y" /> Y</label><label><input type="checkbox" name="studyMaterial" value="N" /> N</label></fieldset>' +
      '<fieldset><legend>Online support</legend><label><input type="checkbox" name="onlineSupport" value="Y" /> Y</label><label><input type="checkbox" name="onlineSupport" value="N" /> N</label></fieldset>' +
      '<fieldset><legend>CLATutor history</legend><label><input type="checkbox" name="clatutorHistory" value="Y" /> Y</label><label><input type="checkbox" name="clatutorHistory" value="N" /> N</label></fieldset>' +
      '<fieldset><legend>Quarterly Parent-Teacher meeting</legend><label><input type="checkbox" name="parentTeacherMeeting" value="Y" /> Y</label><label><input type="checkbox" name="parentTeacherMeeting" value="N" /> N</label></fieldset>' +
      '<fieldset><legend>Our faculty team &amp; profiles</legend><label><input type="checkbox" name="facultyTeam" value="Y" /> Y</label><label><input type="checkbox" name="facultyTeam" value="N" /> N</label></fieldset>' +
      '<fieldset><legend>Mock CLAT, previous papers, SLAT, Christ</legend><label><input type="checkbox" name="mockClat" value="Y" /> Y</label><label><input type="checkbox" name="mockClat" value="N" /> N</label></fieldset>' +
      '<fieldset><legend>Attendance report to parents</legend><label><input type="checkbox" name="attendanceReport" value="Y" /> Y</label><label><input type="checkbox" name="attendanceReport" value="N" /> N</label></fieldset>' +
      '<fieldset><legend>GK, Legal &amp; CR workshops</legend><label><input type="checkbox" name="workshops" value="Y" /> Y</label><label><input type="checkbox" name="workshops" value="N" /> N</label></fieldset>' +
      '</section>' +
      '<section><h3>11. Suggestions</h3>' +
      '<label>Suggestions<textarea name="suggestions"></textarea></label>' +
      '</section>' +
      '<section><h3>12. Follow-up &amp; counselling feedback</h3>' +
      '<div class="crm-enquiry-checks">' +
      '<label><input type="checkbox" name="nextStepCallBack" value="Y" /> Call Back</label>' +
      '</div>' +
      '<div class="crm-enquiry-grid">' +
      '<label>Follow-up date<input name="followUpDate" type="text" /></label>' +
      '</div>' +
      '<fieldset><legend>Rate the counselling</legend>' +
      '<label><input type="checkbox" name="counsellingRating" value="Poor" /> Poor</label>' +
      '<label><input type="checkbox" name="counsellingRating" value="Fair" /> Fair</label>' +
      '<label><input type="checkbox" name="counsellingRating" value="Good" /> Good</label>' +
      '<label><input type="checkbox" name="counsellingRating" value="Very Good" /> Very Good</label>' +
      '<label><input type="checkbox" name="counsellingRating" value="Excellent" /> Excellent</label>' +
      '</fieldset>' +
      '<div class="crm-enquiry-checks">' +
      '<label><input type="checkbox" name="contactConsent" value="Y" /> Agreed to be contacted</label>' +
      '<label><input type="checkbox" name="studentSigned" value="Y" /> Student signed</label>' +
      '<label><input type="checkbox" name="parentSigned" value="Y" /> Parent signed</label>' +
      '<label><input type="checkbox" name="counsellorSigned" value="Y" /> Counsellor signed</label>' +
      '</div></section>' +
      '</div>' +
      '</form>' +
      '<div class="crm-enquiry-sheet__footer">' +
      '<p id="crm-enquiry-save-status"></p>' +
      '<div>' +
      '<button type="button" class="crm-enquiry-scan__btn" id="crm-enquiry-upload-front">Upload front page</button>' +
      '<button type="button" class="crm-enquiry-scan__btn crm-enquiry-scan__btn--back" id="crm-enquiry-upload-back">Upload back page</button>' +
      '<button type="button" class="crm-enquiry-scan__btn crm-enquiry-scan__btn--scan" id="crm-enquiry-scan-front-popup">Scan front page</button>' +
      '<button type="button" class="crm-enquiry-scan__btn crm-enquiry-scan__btn--scan crm-enquiry-scan__btn--back" id="crm-enquiry-scan-back-popup">Scan back page</button>' +
      '<button type="button" class="crm-enquiry-scan__btn crm-enquiry-scan__btn--ghost" data-enquiry-close>Close</button>' +
      '<button type="submit" form="crm-enquiry-scan-form" class="crm-enquiry-scan__btn" id="crm-enquiry-save-btn">Save</button>' +
      '</div></div></div></div></div>'
    );
  }

  function ensureModal() {
    modal = document.getElementById('crm-enquiry-modal');
    if (
      modal &&
      (!document.getElementById('crm-enquiry-page2') ||
        !document.getElementById('crm-enquiry-upload-back') ||
        !document.getElementById('crm-enquiry-front-block') ||
        !document.getElementById('crm-enquiry-back-block') ||
        !document.getElementById('crm-enquiry-save-btn') ||
        !document.getElementById('crm-enquiry-scan-front-popup'))
    ) {
      modal.remove();
      modal = null;
    }
    if (modal) {
      form = document.getElementById('crm-enquiry-scan-form');
      saveStatus = document.getElementById('crm-enquiry-save-status');
      return;
    }
    document.body.insertAdjacentHTML('beforeend', modalHtml());
    modal = document.getElementById('crm-enquiry-modal');
    form = document.getElementById('crm-enquiry-scan-form');
    saveStatus = document.getElementById('crm-enquiry-save-status');
    var popupBack = document.getElementById('crm-enquiry-upload-back');
    if (popupBack) {
      popupBack.addEventListener('click', function () {
        if (!busy && backInput) {
          keepSession = true;
          backInput.click();
        }
      });
    }
    var popupFront = document.getElementById('crm-enquiry-upload-front');
    if (popupFront) {
      popupFront.addEventListener('click', function () {
        if (!busy && frontInput) {
          keepSession = true;
          frontInput.click();
        }
      });
    }
    var popupScanFront = document.getElementById('crm-enquiry-scan-front-popup');
    if (popupScanFront) {
      popupScanFront.addEventListener('click', function () {
        if (!busy) startCamera('front', true);
      });
    }
    var popupScanBack = document.getElementById('crm-enquiry-scan-back-popup');
    if (popupScanBack) {
      popupScanBack.addEventListener('click', function () {
        if (!busy) startCamera('back', true);
      });
    }

    modal.querySelectorAll('[data-enquiry-close]').forEach(function (el) {
      el.addEventListener('click', closeModal);
    });
    form.addEventListener('change', function (event) {
      var target = event.target;
      if (!target || target.type !== 'checkbox' || !target.checked) return;
      var singles = [
        'board',
        'stream',
        'mathematics',
        'lawyerInFamily',
        'preferredBatch',
        'counsellingDuration',
        'studyMaterial',
        'onlineSupport',
        'clatutorHistory',
        'parentTeacherMeeting',
        'facultyTeam',
        'mockClat',
        'attendanceReport',
        'workshops',
        'counsellingRating',
      ];
      if (singles.indexOf(target.name) === -1) return;
      form.querySelectorAll('input[name="' + target.name + '"]').forEach(function (box) {
        if (box !== target) box.checked = false;
      });
    });
    form.addEventListener('input', function (event) {
      if (event.target && event.target.name === 'studentMobile') {
        event.target.classList.toggle('is-missing', !String(event.target.value || '').trim());
      }
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      saveEnquiry();
    });
  }

  function applyVisiblePages() {
    var frontBlock = document.getElementById('crm-enquiry-front-block');
    var backBlock = document.getElementById('crm-enquiry-back-block');
    var kicker = document.getElementById('crm-enquiry-kicker');
    var popupFront = document.getElementById('crm-enquiry-upload-front');
    var popupBack = document.getElementById('crm-enquiry-upload-back');
    var popupScanFront = document.getElementById('crm-enquiry-scan-front-popup');
    var popupScanBack = document.getElementById('crm-enquiry-scan-back-popup');
    var hasFront = !!lastFrontImage;
    var hasBack = !!lastBackImage;
    if (frontBlock) frontBlock.hidden = !hasFront;
    if (backBlock) backBlock.hidden = !hasBack;
    if (popupFront) popupFront.hidden = hasFront;
    if (popupBack) popupBack.hidden = hasBack;
    if (popupScanFront) popupScanFront.hidden = hasFront;
    if (popupScanBack) popupScanBack.hidden = hasBack;
    if (kicker) {
      kicker.textContent = hasFront && hasBack
        ? 'Enquiry form · Front and back'
        : hasBack
          ? 'Enquiry form · Back page'
          : 'Enquiry form · Front page';
    }
  }

  function loadingHtml() {
    return (
      '<div class="crm-enquiry-loading" id="crm-enquiry-loading" hidden>' +
      '<div class="crm-enquiry-loading__card" role="status" aria-live="polite">' +
      '<div class="crm-enquiry-loading__spinner" aria-hidden="true"></div>' +
      '<h3 id="crm-enquiry-loading-title">Reading enquiry form</h3>' +
      '<p id="crm-enquiry-loading-text">Please wait while the photo is scanned.</p>' +
      '</div></div>'
    );
  }

  function showLoading(side) {
    var box = document.getElementById('crm-enquiry-loading');
    if (!box) {
      document.body.insertAdjacentHTML('beforeend', loadingHtml());
      box = document.getElementById('crm-enquiry-loading');
    }
    var title = document.getElementById('crm-enquiry-loading-title');
    var text = document.getElementById('crm-enquiry-loading-text');
    if (title) title.textContent = side === 'back' ? 'Reading back page' : 'Reading front page';
    if (text) {
      text.textContent =
        side === 'back'
          ? 'Please wait. The back page details will open in a moment.'
          : 'Please wait. The front page details will open in a moment.';
    }
    box.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function hideLoading() {
    var box = document.getElementById('crm-enquiry-loading');
    if (box) box.hidden = true;
    if (!modal || modal.hidden) document.body.style.overflow = '';
  }

  function openModal() {
    ensureModal();
    applyVisiblePages();
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    saveStatus.className = '';
    if (lastFrontImage && form.studentMobile && !form.studentMobile.value) {
      saveStatus.textContent = 'Student mobile was not read clearly. Please type it, then save.';
    } else if (lastFrontImage && !lastBackImage) {
      saveStatus.textContent = 'Front page is ready. Save it now, or upload the back page first.';
    } else if (!lastFrontImage && lastBackImage) {
      saveStatus.textContent = 'Back page is ready. Save it now, or upload the front page first.';
    } else {
      saveStatus.textContent = 'Check every field. Edit anything that was missed, then save.';
    }
  }

  async function saveEnquiry() {
    if (!form || saving || busy) return;
    var saveBtn = document.getElementById('crm-enquiry-save-btn');
    var url = saveApi();
    var side = currentSide();
    var data = collectForm();
    if (!url) {
      saveStatus.textContent = 'Save is not connected yet. Please refresh and try again.';
      return;
    }
    saving = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
    }
    saveStatus.textContent =
      side === 'back'
        ? 'Saving back page...'
        : side === 'both'
          ? 'Saving front and back pages...'
          : 'Saving front page...';
    try {
      var res = await fetch(url, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(Object.assign({ id: savedEnquiryId, side: side }, data)),
      });
      var payload = {};
      try {
        payload = await res.json();
      } catch (_) {
        payload = {};
      }
      if (!res.ok || !payload.ok) {
        throw new Error(
          (payload && (payload.message || payload.error)) || 'Could not save the enquiry form.',
        );
      }
      if (payload.id) savedEnquiryId = payload.id;
      if (side === 'front' || side === 'both') savedHasFront = true;
      if (side === 'back' || side === 'both') savedHasBack = true;
      persistSession();
      var backSaved = side === 'back' || side === 'both' || !!lastBackImage;
      var successMessage = backSaved
        ? 'Back page saved successfully.'
        : 'Front page saved successfully.';
      saveStatus.textContent = successMessage;
      saveStatus.className = 'is-ok';
      setStatus(successMessage, 'ok');
      if (typeof window.showFriendlyPopup === 'function') {
        window.showFriendlyPopup({ type: 'success', message: successMessage, durationMs: 3500 });
      }
      if (backSaved) {
        setTimeout(closeModal, 800);
      }
    } catch (err) {
      var message = err && err.message ? err.message : 'Could not save the enquiry form.';
      if (/Failed to fetch|NetworkError/i.test(message)) {
        message = 'Could not reach the enquiry form save service. Please try again in a moment.';
      } else if (/missing authentication token|not found/i.test(message)) {
        message = 'Save is not live yet. Deploy the enquiryForm backend, then try again.';
      }
      saveStatus.textContent = message;
      saveStatus.className = 'is-error';
    } finally {
      saving = false;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save';
      }
    }
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  function shouldFallback(status, message) {
    if (!status) return true;
    if (status === 404) return true;
    return /missing authentication token|not found/i.test(String(message || ''));
  }

  async function postExtract(url, images, withAuth) {
    var list = Array.isArray(images) ? images : [images];
    var res = await fetch(url, {
      method: 'POST',
      headers: withAuth ? authHeaders() : { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: list[0], images: list }),
    });
    var payload = {};
    try {
      payload = await res.json();
    } catch (_) {
      payload = {};
    }
    return { res: res, payload: payload };
  }

  async function extractForm(images) {
    var remote = remoteApi();
    var lastError = 'Could not read the form photo.';
    var useLocal = !remote;

    if (remote) {
      try {
        var remoteResult = await postExtract(remote, images, true);
        if (remoteResult.res.ok && remoteResult.payload && remoteResult.payload.ok) {
          return remoteResult.payload.data || {};
        }
        lastError =
          (remoteResult.payload && (remoteResult.payload.message || remoteResult.payload.error)) ||
          lastError;
        useLocal = shouldFallback(remoteResult.res.status, lastError);
        if (!useLocal) throw new Error(lastError);
      } catch (err) {
        var remoteMessage = err && err.message ? err.message : lastError;
        if (!/Failed to fetch|NetworkError/i.test(remoteMessage) && remoteMessage !== lastError) {
          throw err;
        }
        if (!/Failed to fetch|NetworkError/i.test(remoteMessage) && !useLocal) {
          throw new Error(remoteMessage);
        }
        lastError = remoteMessage;
        useLocal = true;
      }
    }

    if (!useLocal) throw new Error(lastError);

    try {
      var localResult = await postExtract(LOCAL_API, images, false);
      if (localResult.res.ok && localResult.payload && localResult.payload.ok) {
        return localResult.payload.data || {};
      }
      throw new Error(
        (localResult.payload && (localResult.payload.error || localResult.payload.message)) || lastError,
      );
    } catch (err) {
      var message = err && err.message ? err.message : lastError;
      if (/Failed to fetch|NetworkError/i.test(message)) {
        throw new Error('Could not reach the enquiry form reader. Please try again in a moment.');
      }
      throw new Error(message);
    }
  }

  function mergePageData(base, extra, side) {
    var out = Object.assign({}, base || {}, extra || {});
    var keepKeys = [];
    if (side === 'back' && base) {
      keepKeys = [
        'studentName',
        'school',
        'className',
        'areaComingFrom',
        'studentMobile',
        'parentMobile',
        'board',
        'stream',
        'mathematics',
        'fatherProfession',
        'motherProfession',
        'lawyerInFamily',
        'heardAbout',
        'researchDone',
        'centres',
        'preferredBatch',
        'callTime',
        'contactMode',
      ];
    }
    if (side === 'front' && base) {
      keepKeys = [
        'date',
        'enquiryNo',
        'counselledBy',
        'counsellingDuration',
        'received',
        'studyMaterial',
        'onlineSupport',
        'clatutorHistory',
        'parentTeacherMeeting',
        'facultyTeam',
        'mockClat',
        'attendanceReport',
        'workshops',
        'suggestions',
        'nextStepCallBack',
        'followUpDate',
        'counsellingRating',
        'contactConsent',
        'studentSigned',
        'parentSigned',
        'counsellorSigned',
      ];
    }
    keepKeys.forEach(function (key) {
      if (base[key] != null && base[key] !== '' && !(Array.isArray(base[key]) && !base[key].length)) {
        out[key] = base[key];
      }
    });
    return out;
  }

  function cameraHtml() {
    return (
      '<div class="crm-enquiry-camera" id="crm-enquiry-camera" hidden>' +
      '<div class="crm-enquiry-camera__top">' +
      '<h3 id="crm-enquiry-camera-title">Scan enquiry form</h3>' +
      '<p>Hold the form steady, then tap Capture.</p></div>' +
      '<video id="crm-enquiry-camera-video" playsinline autoplay muted></video>' +
      '<div class="crm-enquiry-camera__bar">' +
      '<button type="button" id="crm-enquiry-camera-cancel">Cancel</button>' +
      '<button type="button" id="crm-enquiry-camera-shot" aria-label="Capture photo">Capture</button>' +
      '</div></div>'
    );
  }

  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach(function (track) {
        track.stop();
      });
      cameraStream = null;
    }
    var box = document.getElementById('crm-enquiry-camera');
    var video = document.getElementById('crm-enquiry-camera-video');
    if (video) video.srcObject = null;
    if (box) box.hidden = true;
    if ((!modal || modal.hidden) && !(document.getElementById('crm-enquiry-loading') && !document.getElementById('crm-enquiry-loading').hidden)) {
      document.body.style.overflow = '';
    }
  }

  function fallbackCameraInput(side) {
    var input = side === 'back' ? backCameraInput : frontCameraInput;
    if (input) input.click();
    else setStatus('Camera is not available on this device.', 'error');
  }

  async function startCamera(side, fromPopup) {
    cameraSide = side === 'back' ? 'back' : 'front';
    keepSession = !!fromPopup || (cameraSide === 'back' && !!(savedEnquiryId || lastFrontImage || lastBackImage));
    if (cameraSide === 'front' && !fromPopup) {
      keepSession = !lastFrontImage && !!(lastBackImage || (savedEnquiryId && savedHasBack && !savedHasFront));
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      fallbackCameraInput(cameraSide);
      return;
    }
    var box = document.getElementById('crm-enquiry-camera');
    if (!box) {
      document.body.insertAdjacentHTML('beforeend', cameraHtml());
      box = document.getElementById('crm-enquiry-camera');
      document.getElementById('crm-enquiry-camera-cancel').addEventListener('click', stopCamera);
      document.getElementById('crm-enquiry-camera-shot').addEventListener('click', captureCamera);
    }
    var title = document.getElementById('crm-enquiry-camera-title');
    if (title) title.textContent = cameraSide === 'back' ? 'Scan back page' : 'Scan front page';
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      var video = document.getElementById('crm-enquiry-camera-video');
      video.srcObject = cameraStream;
      await video.play();
      box.hidden = false;
      document.body.style.overflow = 'hidden';
    } catch (_) {
      stopCamera();
      fallbackCameraInput(cameraSide);
    }
  }

  function captureCamera() {
    var video = document.getElementById('crm-enquiry-camera-video');
    if (!video || !video.videoWidth) {
      setStatus('Camera is not ready yet. Please try again.', 'error');
      return;
    }
    var canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    canvas.toBlob(
      function (blob) {
        stopCamera();
        if (!blob) {
          setStatus('Could not capture that photo. Please try again.', 'error');
          return;
        }
        var file = new File([blob], 'enquiry-' + cameraSide + '.jpg', { type: 'image/jpeg' });
        handleSide(file, cameraSide);
      },
      'image/jpeg',
      0.92,
    );
  }

  async function handleSide(file, side) {
    if (!file || !String(file.type || '').startsWith('image/')) {
      setStatus('Please upload a photo of the ' + side + ' page.', 'error');
      return;
    }
    if (!keepSession) resetSession();
    keepSession = false;
    setBusy(true, side);
    showLoading(side);
    setStatus(side === 'back' ? 'Reading the back page...' : 'Reading the front page...');
    try {
      var image = await compressImage(file, 2000);
      if (side === 'front') lastFrontImage = image;
      else lastBackImage = image;
      var images = side === 'back' ? [image] : [image];
      if (side === 'front' && lastBackImage) images = [image, lastBackImage];
      if (side === 'back' && lastFrontImage) images = [lastFrontImage, image];
      var data = await extractForm(images);
      ensureModal();
      if (side === 'back' && lastFrontImage && form) data = mergePageData(collectForm(), data, 'back');
      if (side === 'front' && lastBackImage && form) data = mergePageData(collectForm(), data, 'front');
      fillForm(data);
      hideLoading();
      openModal();
      setStatus(
        side === 'back'
          ? 'Back page details are filled in the popup. Edit any missed field, then save.'
          : 'Front page is open. Now click Upload back page.',
        'ok',
      );
    } catch (err) {
      hideLoading();
      setStatus(err && err.message ? err.message : 'Could not read the form photo.', 'error');
    } finally {
      setBusy(false);
      if (frontInput) frontInput.value = '';
      if (backInput) backInput.value = '';
      if (frontCameraInput) frontCameraInput.value = '';
      if (backCameraInput) backCameraInput.value = '';
    }
  }

  function init() {
    frontInput = document.getElementById('crm-enquiry-scan-front');
    backInput = document.getElementById('crm-enquiry-scan-back');
    frontCameraInput = document.getElementById('crm-enquiry-camera-front');
    backCameraInput = document.getElementById('crm-enquiry-camera-back');
    frontBtn = document.getElementById('crm-enquiry-scan-front-btn');
    backBtn = document.getElementById('crm-enquiry-scan-back-btn');
    frontCameraBtn = document.getElementById('crm-enquiry-scan-front-camera-btn');
    backCameraBtn = document.getElementById('crm-enquiry-scan-back-camera-btn');
    statusEl = document.getElementById('crm-enquiry-scan-status');
    if (!frontInput || !backInput || !frontBtn || !backBtn) return;

    restoreSession();
    frontBtn.addEventListener('click', function () {
      if (!busy) {
        keepSession =
          !lastFrontImage &&
          !!(lastBackImage || (savedEnquiryId && savedHasBack && !savedHasFront));
        frontInput.click();
      }
    });
    backBtn.addEventListener('click', function () {
      if (!busy) {
        keepSession = !!(savedEnquiryId || lastFrontImage || lastBackImage);
        backInput.click();
      }
    });
    if (frontCameraBtn) {
      frontCameraBtn.addEventListener('click', function () {
        if (!busy) startCamera('front', false);
      });
    }
    if (backCameraBtn) {
      backCameraBtn.addEventListener('click', function () {
        if (!busy) startCamera('back', false);
      });
    }
    frontInput.addEventListener('change', function () {
      handleSide(frontInput.files && frontInput.files[0], 'front');
    });
    backInput.addEventListener('change', function () {
      handleSide(backInput.files && backInput.files[0], 'back');
    });
    if (frontCameraInput) {
      frontCameraInput.addEventListener('change', function () {
        handleSide(frontCameraInput.files && frontCameraInput.files[0], 'front');
      });
    }
    if (backCameraInput) {
      backCameraInput.addEventListener('change', function () {
        handleSide(backCameraInput.files && backCameraInput.files[0], 'back');
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      var cameraBox = document.getElementById('crm-enquiry-camera');
      if (cameraBox && !cameraBox.hidden) {
        stopCamera();
        return;
      }
      if (modal && !modal.hidden) closeModal();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

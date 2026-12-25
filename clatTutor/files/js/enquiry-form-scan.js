(function () {
  'use strict';

  var fileInput = document.getElementById('scan-file');
  var drop = document.getElementById('scan-drop');
  var preview = document.getElementById('scan-preview');
  var previewImg = document.getElementById('scan-preview-img');
  var fileName = document.getElementById('scan-file-name');
  var clearBtn = document.getElementById('scan-clear');
  var readBtn = document.getElementById('scan-read');
  var statusEl = document.getElementById('scan-status');
  var modal = document.getElementById('scan-modal');
  var form = document.getElementById('scan-form');
  var saveStatus = document.getElementById('scan-save-status');
  var savedJson = document.getElementById('scan-saved-json');

  var currentFile = null;
  var currentDataUrl = '';
  var lastSaved = null;

  function apiUrl() {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      if (location.port === '8787') return '/api/extract-enquiry-form';
    }
    return 'http://127.0.0.1:8787/api/extract-enquiry-form';
  }

  function setStatus(text, kind) {
    statusEl.textContent = text || '';
    statusEl.className = 'scan-status' + (kind ? ' is-' + kind : '');
  }

  function setBusy(busy) {
    readBtn.disabled = busy || !currentDataUrl;
    readBtn.innerHTML = busy
      ? '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Reading form...'
      : '<i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Read form and open popup';
  }

  function resetPreview() {
    currentFile = null;
    currentDataUrl = '';
    fileInput.value = '';
    preview.hidden = true;
    previewImg.removeAttribute('src');
    fileName.textContent = '';
    setBusy(false);
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Could not read that photo.'));
      };
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var maxSide = 1600;
          var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        };
        img.onerror = function () {
          reject(new Error('That file is not a readable image.'));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  async function useFile(file) {
    if (!file || !String(file.type || '').startsWith('image/')) {
      setStatus('Please upload a photo of the filled enquiry form.', 'error');
      return;
    }
    setStatus('Preparing photo...');
    currentFile = file;
    currentDataUrl = await compressImage(file);
    previewImg.src = currentDataUrl;
    fileName.textContent = file.name;
    preview.hidden = false;
    setBusy(false);
    setStatus('Photo ready. Click “Read form and open popup”.', 'ok');
  }

  function fillText(name, value) {
    var input = form.elements[name];
    if (input) input.value = value || '';
  }

  function fillChecks(name, values, single) {
    var selected = single ? [values].filter(Boolean) : Array.isArray(values) ? values : [];
    var boxes = form.querySelectorAll('input[name="' + name + '"]');
    boxes.forEach(function (box) {
      box.checked = selected.indexOf(box.value) !== -1;
    });
  }

  function fillForm(data) {
    fillText('studentName', data.studentName);
    fillText('school', data.school);
    fillText('className', data.className);
    fillText('areaComingFrom', data.areaComingFrom);
    fillText('studentMobile', data.studentMobile);
    fillText('parentMobile', data.parentMobile);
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
  }

  function checkedValues(name) {
    return Array.prototype.map
      .call(form.querySelectorAll('input[name="' + name + '"]:checked'), function (box) {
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
      board: (checkedValues('board')[0] || ''),
      stream: (checkedValues('stream')[0] || ''),
      mathematics: (checkedValues('mathematics')[0] || ''),
      fatherProfession: form.fatherProfession.value.trim(),
      motherProfession: form.motherProfession.value.trim(),
      lawyerInFamily: (checkedValues('lawyerInFamily')[0] || ''),
      heardAbout: checkedValues('heardAbout'),
      researchDone: checkedValues('researchDone'),
      centres: checkedValues('centres'),
      preferredBatch: (checkedValues('preferredBatch')[0] || ''),
      callTime: checkedValues('callTime'),
      contactMode: checkedValues('contactMode'),
    };
  }

  function openModal() {
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    saveStatus.textContent = 'Check every field. Edit anything that was missed, then save.';
  }

  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  function keepSingleChoice(event) {
    var target = event.target;
    if (!target || target.type !== 'checkbox') return;
    var singles = ['board', 'stream', 'mathematics', 'lawyerInFamily', 'preferredBatch'];
    if (singles.indexOf(target.name) === -1 || !target.checked) return;
    form.querySelectorAll('input[name="' + target.name + '"]').forEach(function (box) {
      if (box !== target) box.checked = false;
    });
  }

  fileInput.addEventListener('change', function () {
    useFile(fileInput.files && fileInput.files[0]).catch(function (err) {
      setStatus(err.message || 'Could not use that photo.', 'error');
    });
  });

  ['dragenter', 'dragover'].forEach(function (type) {
    drop.addEventListener(type, function (event) {
      event.preventDefault();
      drop.classList.add('is-over');
    });
  });
  ['dragleave', 'drop'].forEach(function (type) {
    drop.addEventListener(type, function (event) {
      event.preventDefault();
      drop.classList.remove('is-over');
    });
  });
  drop.addEventListener('drop', function (event) {
    var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    useFile(file).catch(function (err) {
      setStatus(err.message || 'Could not use that photo.', 'error');
    });
  });

  clearBtn.addEventListener('click', function () {
    resetPreview();
    setStatus('');
  });

  readBtn.addEventListener('click', async function () {
    if (!currentDataUrl) return;
    setBusy(true);
    setStatus('Reading the filled form. This can take a few seconds...');
    try {
      var res = await fetch(apiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: currentDataUrl }),
      });
      var payload = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || 'Could not read the form photo.');
      }
      fillForm(payload.data || {});
      savedJson.hidden = true;
      savedJson.textContent = '';
      openModal();
      setStatus('Form data loaded into the popup. Edit any missed field, then save.', 'ok');
    } catch (err) {
      var message = err && err.message ? err.message : 'Could not read the form photo.';
      if (/Failed to fetch|NetworkError/i.test(message)) {
        message = 'Start the local scan server first: node Backend/enquiry-form-scan/server.mjs';
      }
      setStatus(message, 'error');
    } finally {
      setBusy(false);
    }
  });

  form.addEventListener('change', keepSingleChoice);
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    lastSaved = collectForm();
    saveStatus.textContent = 'Saved for this check. You can keep editing if something is still wrong.';
    savedJson.hidden = false;
    savedJson.textContent = JSON.stringify(lastSaved, null, 2);
  });

  modal.querySelectorAll('[data-close-modal]').forEach(function (el) {
    el.addEventListener('click', closeModal);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !modal.hidden) closeModal();
  });
})();

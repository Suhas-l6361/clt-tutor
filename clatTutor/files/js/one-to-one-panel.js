/**
 * Shared HTML for CLATutor 1-to-1 Personalised Coaching panel.
 * Used by center pages, online courses, and the standalone page.
 */
(function () {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bodyHtml(opts) {
    opts = opts || {};
    var admissionHref = opts.admissionHref || 'html_files/admission.html';
    var whatsappHref = opts.whatsappHref || 'https://wa.me/918150884422?text=' + encodeURIComponent('Hi, I want to enquire about 1-to-1 Personalised Coaching.');
    var context = opts.contextLabel ? '<p class="oto__hour-note">' + esc(opts.contextLabel) + '</p>' : '';

    return (
      '<div class="oto">' +
      '<p class="oto__badge"><i class="fa-solid fa-lock" aria-hidden="true"></i> Limited Availability</p>' +
      '<h2 class="oto__title">CLATutor 1-to-1 Coaching</h2>' +
      '<p class="oto__tagline">Your Schedule. Your Learning Pace. Your Personal Mentor.</p>' +
      '<p class="oto__lead">' +
      'Personalised one-to-one classes with flexible timings, dedicated faculty attention and 40, 50 or 60-hour learning plans. ' +
      'A premium personalised learning programme built around individual attention — not a regular classroom batch.' +
      '</p>' +
      context +
      '<div class="oto__hours" aria-label="Teaching hour options">' +
      '<div class="oto__hour"><strong>40</strong><span>Hours</span></div>' +
      '<div class="oto__hour"><strong>50</strong><span>Hours</span></div>' +
      '<div class="oto__hour"><strong>60</strong><span>Hours</span></div>' +
      '</div>' +
      '<p class="oto__hour-note">Fees based on selected teaching hours. Limited slots available.</p>' +
      '<div class="oto__actions">' +
      '<a class="oto__btn oto__btn--primary" href="' +
      esc(whatsappHref) +
      '" target="_blank" rel="noopener noreferrer"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Enquire for Fees</a>' +
      '<a class="oto__btn oto__btn--ghost" href="' +
      esc(admissionHref) +
      '">Book counselling <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>' +
      '<a class="oto__btn oto__btn--ghost" href="tel:+918150884422"><i class="fa-solid fa-phone" aria-hidden="true"></i> Call 8150884422</a>' +
      '</div>' +
      '<section class="oto__section">' +
      '<h3>Individual Attention. Flexible Timings. Personalised Learning.</h3>' +
      '<p>' +
      'At CLATutor, every student has a different learning pace, academic requirement and schedule. ' +
      'Our <strong>1-to-1 Personalised Coaching Programme</strong> is designed for students who prefer individual guidance and dedicated attention from a faculty member. ' +
      'Unlike regular classroom batches, these sessions are scheduled exclusively for the student, based on their availability and convenience.' +
      '</p>' +
      '</section>' +
      '<section class="oto__section">' +
      '<h3>Why Choose Our 1-to-1 Programme?</h3>' +
      '<ul class="oto__why">' +
      '<li><i class="fa-solid fa-user" aria-hidden="true"></i><div><strong>Exclusive Personal Attention</strong><span>One student with one faculty member, ensuring focused teaching and individual attention.</span></div></li>' +
      '<li><i class="fa-solid fa-clock" aria-hidden="true"></i><div><strong>Flexible Scheduling</strong><span>Classes are scheduled according to the student\'s availability and convenience.</span></div></li>' +
      '<li><i class="fa-solid fa-sliders" aria-hidden="true"></i><div><strong>Tailored Learning</strong><span>Sessions can be planned around the student\'s learning needs, strengths and areas requiring improvement.</span></div></li>' +
      '<li><i class="fa-solid fa-comments" aria-hidden="true"></i><div><strong>Focused Doubt Resolution</strong><span>Clarify doubts and work on challenging concepts without the time constraints of a regular batch.</span></div></li>' +
      '<li><i class="fa-solid fa-gauge-high" aria-hidden="true"></i><div><strong>Learn at Your Own Pace</strong><span>Progress through concepts and practice sessions at a pace suited to your learning requirements.</span></div></li>' +
      '</ul>' +
      '</section>' +
      '<section class="oto__section">' +
      '<h3>Flexible Learning Hours</h3>' +
      '<p style="margin-bottom:0.75rem">Choose a programme based on the number of teaching hours you require:</p>' +
      '<div class="oto__table-wrap">' +
      '<table class="oto__table">' +
      '<thead><tr><th>Programme</th><th>Total Teaching Hours</th></tr></thead>' +
      '<tbody>' +
      '<tr><td>1-to-1 Essential</td><td>40 Hours</td></tr>' +
      '<tr><td>1-to-1 Advanced</td><td>50 Hours</td></tr>' +
      '<tr><td>1-to-1 Intensive</td><td>60 Hours</td></tr>' +
      '</tbody></table></div>' +
      '<p style="margin-top:0.75rem"><strong>Programme Fees:</strong> Fees are determined by the total number of teaching hours selected.</p>' +
      '</section>' +
      '<div class="oto__limited">' +
      '<strong>Limited Availability.</strong> ' +
      'To maintain the quality of individual attention and ensure dedicated faculty availability, CLATutor offers only a very limited number of 1-to-1 coaching slots. ' +
      'Enrolments are subject to faculty availability — enquire early to secure your preferred schedule.' +
      '</div>' +
      '<p class="oto__close">Experience learning that revolves around you.</p>' +
      '</div>'
    );
  }

  function panelHtml(opts) {
    opts = opts || {};
    var id = opts.id || 'panel-oto';
    var tabId = opts.tabId || 'tab-oto';
    var hidden = opts.hidden === false ? '' : ' hidden';
    var breadcrumb = opts.breadcrumbHtml || '';
    return (
      '<section class="courses-panel" role="tabpanel" id="' +
      esc(id) +
      '" aria-labelledby="' +
      esc(tabId) +
      '"' +
      hidden +
      '>' +
      breadcrumb +
      bodyHtml(opts) +
      '</section>'
    );
  }

  function tabHtml(opts) {
    opts = opts || {};
    var id = opts.id || 'tab-oto';
    var panelId = opts.panelId || 'panel-oto';
    var selected = opts.selected ? 'true' : 'false';
    var tabindex = opts.selected ? '0' : '-1';
    return (
      '<button type="button" class="courses-tab" role="tab" id="' +
      esc(id) +
      '" aria-selected="' +
      selected +
      '" aria-controls="' +
      esc(panelId) +
      '" tabindex="' +
      tabindex +
      '" data-panel="' +
      esc(panelId) +
      '">' +
      '<span class="courses-tab__icon-wrap" aria-hidden="true"><i class="fa-solid fa-user-graduate"></i></span>' +
      '<span class="courses-tab__text">' +
      '<span class="courses-tab__label">1-to-1 Coaching</span>' +
      '<span class="courses-tab__hint">Personalised · Flexible</span>' +
      '</span>' +
      '<span class="courses-tab__chevron" aria-hidden="true"><i class="fa-solid fa-chevron-right"></i></span>' +
      '</button>'
    );
  }

  window.ClatutorOneToOne = {
    bodyHtml: bodyHtml,
    panelHtml: panelHtml,
    tabHtml: tabHtml,
  };
})();

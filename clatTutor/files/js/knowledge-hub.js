/**
 * Knowledge Hub — simple tab groups.
 * Buttons: [data-kh-group][data-kh-target]; panels: [data-kh-panel="<group>"] (id = target).
 * Only one panel per group is open; clicking the active button closes it.
 */
(function () {
  'use strict';

  function buttonsFor(group) {
    return Array.prototype.slice.call(
      document.querySelectorAll('[data-kh-group="' + group + '"][data-kh-target]')
    );
  }

  function panelsFor(group) {
    return Array.prototype.slice.call(
      document.querySelectorAll('[data-kh-panel="' + group + '"]')
    );
  }

  function setActive(group, targetId) {
    buttonsFor(group).forEach(function (btn) {
      var on = !!targetId && btn.getAttribute('data-kh-target') === targetId;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    panelsFor(group).forEach(function (panel) {
      panel.hidden = !(targetId && panel.id === targetId);
    });
  }

  function isOpen(group, targetId) {
    var panel = document.getElementById(targetId);
    return !!panel && !panel.hidden;
  }

  function openFromHash() {
    var id = (window.location.hash || '').replace(/^#/, '');
    if (!id) return;
    var anchor = document.getElementById(id);
    var target = anchor && anchor.getAttribute('data-kh-open');
    if (!target) return;
    var btn = document.querySelector('[data-kh-target="' + target + '"]');
    if (btn) setActive(btn.getAttribute('data-kh-group'), target);
  }

  function init() {
    var all = document.querySelectorAll('[data-kh-group][data-kh-target]');
    if (!all.length) return;

    Array.prototype.forEach.call(all, function (btn) {
      btn.addEventListener('click', function () {
        var group = btn.getAttribute('data-kh-group');
        var target = btn.getAttribute('data-kh-target');
        setActive(group, isOpen(group, target) ? null : target);
      });

      btn.addEventListener('keydown', function (e) {
        var key = e.key;
        if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return;
        var group = btn.getAttribute('data-kh-group');
        var list = buttonsFor(group);
        var i = list.indexOf(btn);
        if (i < 0) return;
        if (key === 'ArrowRight') i = (i + 1) % list.length;
        else if (key === 'ArrowLeft') i = (i - 1 + list.length) % list.length;
        else if (key === 'Home') i = 0;
        else i = list.length - 1;
        e.preventDefault();
        list[i].focus();
        setActive(group, list[i].getAttribute('data-kh-target'));
      });
    });

    openFromHash();
    window.addEventListener('hashchange', openFromHash);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

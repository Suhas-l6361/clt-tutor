/**
 * Our Branches — local MP4 cards with play overlay (Whitefield, etc.).
 */
(function () {
  'use strict';

  function bindCard(wrap) {
    if (!wrap || wrap.getAttribute('data-bound') === '1') return;
    wrap.setAttribute('data-bound', '1');

    var video = wrap.querySelector('.branch-card__video');
    var playBtn = wrap.querySelector('.branch-card__play');
    if (!video || !playBtn) return;

    function showPlaying() {
      wrap.classList.add('is-playing');
    }

    function showIdle() {
      wrap.classList.remove('is-playing');
    }

    playBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      // Pause other branch local videos so only one plays
      document.querySelectorAll('[data-branch-video] .branch-card__video').forEach(function (other) {
        if (other !== video && !other.paused) {
          try {
            other.pause();
          } catch (_) {}
        }
      });
      showPlaying();
      var p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () {
          showIdle();
        });
      }
    });

    video.addEventListener('play', showPlaying);
    video.addEventListener('playing', showPlaying);
    video.addEventListener('pause', function () {
      if (video.ended) return;
      showIdle();
    });
    video.addEventListener('ended', function () {
      showIdle();
      try {
        video.currentTime = 0.5;
      } catch (_) {}
    });
  }

  function init() {
    document.querySelectorAll('[data-branch-video]').forEach(bindCard);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

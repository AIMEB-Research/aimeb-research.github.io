/* AIMEB — small progressive enhancements. Everything works without scripts:
   the menu is visible, every item is listed, and each profile sits under its
   card. Scripts add the accessibility panel, justified text, the figure viewer,
   profiles that open over the page, and the switch on Research outputs. */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  /* ---------- Accessibility panel ----------
     Text size, contrast, colour vision, and motion. Saved in this browser only
     (localStorage) and applied to <html> as data-size / data-contrast /
     data-cvd / data-motion. This script runs in <head>, so saved settings
     apply before first paint. */
  var A11Y_KEY = 'aimeb-a11y';
  var A11Y_KEYS = ['size', 'contrast', 'cvd', 'motion'];
  function a11yLoad() {
    try {
      var prefs = JSON.parse(localStorage.getItem(A11Y_KEY));
      if (prefs && typeof prefs === 'object' && !Array.isArray(prefs)) return prefs;
    } catch (e) {}
    return {};
  }
  function a11ySave(p) { try { localStorage.setItem(A11Y_KEY, JSON.stringify(p)); return true; } catch (e) { return false; } }
  function a11yApply(p) {
    var d = document.documentElement;
    A11Y_KEYS.forEach(function (k) {
      if (p[k]) d.setAttribute('data-' + k, p[k]); else d.removeAttribute('data-' + k);
    });
  }
  a11yApply(a11yLoad());
  document.documentElement.classList.remove('no-js');

  function setupA11y() {
    var panel = document.getElementById('a11y-panel');
    var form = panel && panel.querySelector('[data-a11y-form]');
    var toggles = document.querySelectorAll('.a11y-toggle');
    if (!panel || !form) return;
    var saved = panel.querySelector('.a11y-saved');
    var prefs = a11yLoad();
    function sync() {
      A11Y_KEYS.forEach(function (k) {
        var v = prefs[k] || '';
        form.querySelectorAll('input[name="' + k + '"]').forEach(function (i) { i.checked = i.value === v; });
      });
    }
    function open(btn) {
      panel.hidden = false;
      toggles.forEach(function (t) { t.setAttribute('aria-expanded', 'true'); });
      panel._opener = btn;
      var first = form.querySelector('input:checked') || form.querySelector('input');
      if (first) first.focus();
    }
    function close() {
      panel.hidden = true;
      toggles.forEach(function (t) { t.setAttribute('aria-expanded', 'false'); });
      if (panel._opener) panel._opener.focus();
    }
    toggles.forEach(function (t) {
      t.addEventListener('click', function (e) {
        e.stopPropagation();
        if (panel.hidden) open(t); else close();
      });
    });
    panel.querySelector('[data-a11y-close]').addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });
    document.addEventListener('click', function (e) {
      if (!panel.hidden && !panel.contains(e.target) && !e.target.closest('.a11y-toggle')) close();
    });
    form.addEventListener('change', function (e) {
      if (!e.target.name) return;
      prefs[e.target.name] = e.target.value;
      a11yApply(prefs);
      saved.textContent = a11ySave(prefs) ? 'Saved on this device.' : 'Applied (this browser blocks saving).';
      if (e.target.name === 'size') justifyText();
    });
    panel.querySelector('[data-a11y-reset]').addEventListener('click', function () {
      prefs = {};
      a11ySave(prefs); a11yApply(prefs); sync();
      saved.textContent = 'Back to defaults.';
      justifyText();
    });
    sync();
  }

  /* ---------- Justified text ----------
     A passage (a paragraph, list item, definition, or caption) that runs to
     three lines or more is justified and hyphenated. Shorter passages stay
     ragged, because two justified lines only show stretched gaps. So do
     passages in a narrow column, the introductions under page titles, lists of
     links, and lists of terms ("A · B · C"). Lines are counted with the passage
     unjustified, so the result does not depend on the previous one. */
  var JUSTIFY_LINES = 3;      /* fewest lines of a justified passage */
  var JUSTIFY_MEASURE = 24;   /* narrowest justified column, in em: about fifty characters to a line, so not on phones */
  var JUSTIFY_SEL = 'main p, main li, main dd, main figcaption';
  var JUSTIFY_SKIP = 'nav, form, button, label, summary, .lede, .hero-lede, .meta, .small, .more, .crumb, .row-label, .feature-links, .output-links, .members-links';
  var JUSTIFY_BLOCKS = 'p, ul, ol, dl, div, figure, table, pre, h2, h3, h4, details, code, .more, .btn';

  function justifyText(root) {
    var passages = [];
    (root || document).querySelectorAll(JUSTIFY_SEL).forEach(function (el) {
      el.classList.remove('jt');
      if (el.closest(JUSTIFY_SKIP) || el.querySelector(JUSTIFY_BLOCKS)) return;
      var text = el.textContent.replace(/\s+/g, ' ').trim();
      var linked = 0;
      el.querySelectorAll('a').forEach(function (a) { linked += a.textContent.trim().length; });
      if (linked > text.length * 0.6 || (text.match(/ · /g) || []).length >= 2) return;
      passages.push(el);
    });
    /* Measure every passage before marking any, so the page is laid out once. */
    passages.filter(function (el) {
      var cs = getComputedStyle(el);
      var size = parseFloat(cs.fontSize);
      var line = parseFloat(cs.lineHeight) || size * 1.5;
      var box = el.getBoundingClientRect();
      if (box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) < size * JUSTIFY_MEASURE) return false;
      var height = box.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      var credit = el.querySelector('.credit');   /* a figure's credit, on its own lines under the caption */
      if (credit) height -= credit.getBoundingClientRect().height;
      return height > line * (JUSTIFY_LINES - 0.5);
    }).forEach(function (el) { el.classList.add('jt'); });
  }
  window.justifyText = justifyText;

  function setupJustify() {
    justifyText();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { justifyText(); });
    var lastWidth = window.innerWidth, timer;
    window.addEventListener('resize', function () {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      clearTimeout(timer);
      timer = setTimeout(function () { justifyText(); }, 150);
    });
  }

  /* ---------- Figure viewer ----------
     Clicking a figure opens it over the page, as large as the window allows
     (up to its full height), with a close button at the top right. The figure
     grows out of its place on the page and shrinks back when closed. Escape,
     the close button, or a click outside the image closes it. Without
     JavaScript, the link still opens the image file. */
  function setupFigureViewer() {
    var figs = document.querySelectorAll('main figure:not(.crystal) img');
    if (!figs.length || typeof HTMLDialogElement !== 'function') return;

    var dlg = document.createElement('dialog');
    dlg.className = 'lightbox';
    dlg.setAttribute('aria-label', 'Figure');
    dlg.innerHTML = '<figure class="lightbox-bubble"><button type="button" class="lightbox-close" aria-label="Close figure">' +
      '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
      '</button><img alt=""><figcaption></figcaption></figure>';
    document.body.appendChild(dlg);
    var bubble = dlg.querySelector('.lightbox-bubble');
    var big = dlg.querySelector('img');
    var cap = dlg.querySelector('figcaption');
    var closeBtn = dlg.querySelector('.lightbox-close');
    var source = null, closing = false;

    function reduced() {
      return document.documentElement.getAttribute('data-motion') === 'reduce' ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    /* Transform that maps the large image back onto the thumbnail. */
    function fromThumb() {
      var a = source.getBoundingClientRect(), b = big.getBoundingClientRect();
      if (!a.width || !b.width) return null;
      var s = a.width / b.width;
      return 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + s + ')';
    }

    /* Scale the image to fill the window (height or width, whichever runs out
       first), leaving room for the close button and the caption. */
    function fit() {
      var natW = source.naturalWidth || source.width, natH = source.naturalHeight || source.height;
      if (!natW || !natH) return;
      var cs = getComputedStyle(bubble), ds = getComputedStyle(dlg);
      var padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(ds.paddingLeft) + parseFloat(ds.paddingRight);
      var padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(ds.paddingTop) + parseFloat(ds.paddingBottom);
      var availW = dlg.clientWidth - padX;
      var w = natW, h = natH;
      for (var i = 0; i < 3; i++) {
        cap.style.width = Math.floor(w) + 'px';
        var capH = cap.hidden ? 0 : cap.getBoundingClientRect().height + parseFloat(getComputedStyle(cap).marginTop);
        var availH = dlg.clientHeight - padY - capH;
        var s = Math.min(availW / natW, availH / natH);
        w = natW * s; h = natH * s;
      }
      big.style.width = Math.floor(w) + 'px';
      big.style.height = Math.floor(h) + 'px';
      cap.style.width = Math.floor(w) + 'px';
    }
    window.addEventListener('resize', function () { if (dlg.open && !closing) fit(); });

    function open(img) {
      source = img;
      big.src = img.currentSrc || img.src;
      big.alt = img.alt;
      big.width = img.naturalWidth || img.width;
      big.height = img.naturalHeight || img.height;
      var fc = img.closest('figure').querySelector('figcaption');
      cap.innerHTML = fc ? fc.innerHTML : '';
      cap.hidden = !fc;
      dlg.showModal();
      fit();
      closeBtn.focus({ preventScroll: true });
      if (reduced() || !big.animate) return;
      var t = fromThumb();
      var ease = 'cubic-bezier(.2, .8, .2, 1)';
      if (t) {
        big.style.transformOrigin = '0 0';
        big.animate([{ transform: t }, { transform: 'none' }], { duration: 320, easing: ease });
      }
      bubble.animate([{ backgroundColor: 'rgba(255,255,255,0)', boxShadow: 'none' }, {}], { duration: 320, easing: ease });
      [cap, closeBtn].forEach(function (el) {
        el.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], { duration: 320 });
      });
      dlg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, pseudoElement: '::backdrop' });
    }

    function close() {
      if (closing || !dlg.open) return;
      var done = function () {
        closing = false;
        dlg.close();
        big.style.transform = '';
        if (source) source.closest('a, [tabindex]').focus({ preventScroll: true });
      };
      if (reduced() || !big.animate) { done(); return; }
      closing = true;
      var t = fromThumb();
      var ease = 'cubic-bezier(.4, 0, .6, 1)';
      [cap, closeBtn].forEach(function (el) { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }); });
      bubble.animate([{}, { backgroundColor: 'rgba(255,255,255,0)', boxShadow: 'none' }], { duration: 260, easing: ease, fill: 'forwards' });
      try { dlg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, pseudoElement: '::backdrop', fill: 'forwards' }); } catch (e) {}
      var anim = big.animate([{ transform: 'none' }, { transform: t || 'scale(.96)', opacity: t ? 1 : 0 }], { duration: 260, easing: ease, fill: 'forwards' });
      anim.onfinish = function () {
        done();
        dlg.getAnimations({ subtree: true }).forEach(function (a) { a.cancel(); });
      };
    }

    closeBtn.addEventListener('click', close);
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target === bubble) close();
    });

    figs.forEach(function (img) {
      var link = img.closest('a');
      var trigger = link || img;
      if (!link) {
        img.setAttribute('tabindex', '0');
        img.setAttribute('role', 'button');
      }
      trigger.classList.add('zoomable');
      trigger.setAttribute('aria-label', 'Enlarge figure' + (img.alt ? ': ' + img.alt : ''));
      trigger.addEventListener('click', function (e) { e.preventDefault(); open(img); });
      if (!link) {
        img.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(img); }
        });
      }
    });
  }

  /* The footer's Members link goes straight to the members area when this browser is signed in. */
  function setupLoginLink() {
    var signedIn = false;
    try { signedIn = !!(sessionStorage.getItem('aimeb-members-key') || localStorage.getItem('aimeb-members-key')); } catch (e) {}
    if (!signedIn) return;
    document.querySelectorAll('[data-login-link]').forEach(function (a) {
      a.setAttribute('href', document.body.getAttribute('data-home') || a.getAttribute('href').replace(/\/?$/, '/') + 'home/');
    });
  }

  ready(function () {
    setupA11y();
    setupLoginLink();
    setupJustify();
    setupFigureViewer();

    /* Mobile navigation */
    var toggle = document.querySelector('.nav-toggle');
    var nav = document.getElementById('site-nav');
    if (toggle && nav) {
      toggle.addEventListener('click', function () {
        var open = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!open));
        nav.classList.toggle('open', !open);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && nav.classList.contains('open')) {
          nav.classList.remove('open');
          toggle.setAttribute('aria-expanded', 'false');
          toggle.focus();
        }
      });
    }

    /* People: a card opens that person's profile. The address keeps which one
       is open, so a link such as /people/#ma opens it directly. */
    var cards = document.querySelectorAll('.person-card');
    if (cards.length) {
      if (typeof HTMLDialogElement !== 'function') {
        document.documentElement.classList.add('no-dialog');
      } else {
        var showProfile = function (card) {
          var dialog = card.querySelector('dialog');
          if (!dialog || dialog.open) return;
          dialog.showModal();
          dialog.scrollTop = 0;
          justifyText(dialog);
        };
        cards.forEach(function (card) {
          var dialog = card.querySelector('dialog');
          var opener = card.querySelector('.person-open');
          if (!dialog || !opener) return;
          opener.addEventListener('click', function () {
            showProfile(card);
            history.replaceState(null, '', '#' + card.id);
          });
          dialog.addEventListener('click', function (event) {
            if (event.target === dialog || event.target.closest('[data-profile-close]')) dialog.close();
          });
          dialog.addEventListener('close', function () {
            if (location.hash === '#' + card.id) history.replaceState(null, '', location.pathname + location.search);
            opener.focus({ preventScroll: true });
          });
        });
        var profileFromAddress = function () {
          var card = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
          if (card && card.classList.contains('person-card')) showProfile(card);
        };
        profileFromAddress();
        window.addEventListener('hashchange', profileFromAddress);
      }
    }

    /* Research outputs: All, or one type at a time. */
    var typeSwitch = document.querySelector('[data-type-switch]');
    if (typeSwitch) {
      var outputs = document.querySelectorAll('.output');
      typeSwitch.addEventListener('click', function (e) {
        var chosen = e.target.closest('button');
        if (!chosen) return;
        typeSwitch.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === chosen)); });
        outputs.forEach(function (o) { o.hidden = chosen.dataset.type !== 'all' && o.dataset.type !== chosen.dataset.type; });
      });
    }
  });
})();

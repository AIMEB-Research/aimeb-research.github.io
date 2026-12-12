/* AIMEB — small progressive enhancements. Everything works without JS:
   menus are visible and all items are listed; JS only adds filtering. */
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
  var A11Y_KEYS = ['theme', 'size', 'contrast', 'cvd', 'motion'];
  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function a11yLoad() {
    try {
      var prefs = JSON.parse(localStorage.getItem(A11Y_KEY));
      if (prefs && typeof prefs === 'object' && !Array.isArray(prefs)) {
        /* Settings saved by earlier versions of the panel. */
        if (prefs.theme === 'contrast' && !prefs.contrast) prefs.contrast = 'high';
        if (prefs.theme !== 'dark' && prefs.theme !== 'system') delete prefs.theme;
        return prefs;
      }
    } catch (e) {}
    return {};
  }
  function a11ySave(p) { try { localStorage.setItem(A11Y_KEY, JSON.stringify(p)); return true; } catch (e) { return false; } }
  function a11yApply(p) {
    var d = document.documentElement;
    A11Y_KEYS.forEach(function (k) {
      var v = p[k];
      /* Theme: "dark", or "system" resolved from the device setting; light has no attribute. */
      if (k === 'theme') v = (v === 'dark' || (v === 'system' && darkQuery && darkQuery.matches)) ? 'dark' : '';
      if (v) d.setAttribute('data-' + k, v); else d.removeAttribute('data-' + k);
    });
  }
  a11yApply(a11yLoad());
  if (darkQuery) {
    var onScheme = function () { var p = a11yLoad(); if (p.theme === 'system') a11yApply(p); };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', onScheme); else if (darkQuery.addListener) darkQuery.addListener(onScheme);
  }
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
      panel.classList.toggle('a11y-panel-top', !!(btn && btn.closest('.site-header')));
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
      if (e.target.name === 'size') fitJustify();
    });
    panel.querySelector('[data-a11y-reset]').addEventListener('click', function () {
      prefs = {};
      a11ySave(prefs); a11yApply(prefs); sync();
      saved.textContent = 'Back to defaults.';
      fitJustify();
    });
    sync();
  }

  /* ---------- Justified text ----------
     Longer passages (paragraphs, list items, definitions, and captions that
     wrap onto more than one line) are justified, with hyphenation. To keep
     the gaps between words small, each passage is tried at a few letter-spacing
     values too slight to notice (LS_STEPS, in em) and keeps the one whose
     widest-spaced line has the smallest gaps. */
  var JUSTIFY_MIN = 90;      /* shortest passage that is justified when it wraps */
  var JUSTIFY_LONG = 160;    /* passages this long are always justified */
  var JUSTIFY_SEL = 'main p, main li, main dd, main figcaption, .a11y-note';
  var JUSTIFY_SKIP = 'nav, .meta, .more, .crumb, .row-label, .filter-status, .feature-links, .output-links, .members-links, .badge, button, label, summary, form';
  var LS_STEPS = [0, -0.01, -0.02, 0.01, 0.02, 0.03, 0.04];

  function markJustify(root) {
    (root || document).querySelectorAll(JUSTIFY_SEL).forEach(function (el) {
      if (el.closest(JUSTIFY_SKIP)) { el.classList.remove('jt'); return; }
      if (el.querySelector('p, ul, ol, dl, div, figure, table, pre, h2, h3, h4, .more, .btn, code')) { el.classList.remove('jt'); return; }
      var text = (el.innerText || '').replace(/\s+/g, ' ').trim();
      /* Lists of links (paper titles, for example) and lists of terms ("A · B · C") stay ragged. */
      var linked = 0;
      el.querySelectorAll('a').forEach(function (a) { linked += (a.innerText || '').trim().length; });
      var terms = (text.match(/ · /g) || []).length >= 2;
      var ok = text.length >= JUSTIFY_MIN && linked < text.length * 0.6 && !terms;
      if (ok && text.length < JUSTIFY_LONG) {
        /* Shorter passages are justified only when they wrap onto a second line. */
        el.classList.remove('jt');
        var lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.5;
        ok = el.getBoundingClientRect().height > lh * 1.5;
      }
      el.classList.toggle('jt', ok);
    });
  }

  /* Widest gap between words on any line but the last, in px. */
  function worstGap(el, fs) {
    var cs = getComputedStyle(el);
    var box = el.getBoundingClientRect();
    var right = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    var lines = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var range = document.createRange();
    var node, m, re;
    while ((node = walker.nextNode())) {
      if (node.parentElement && node.parentElement.closest('.credit')) continue;
      re = /\S+/g;
      while ((m = re.exec(node.data))) {
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        var rects = range.getClientRects();
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i];
          if (!r.width) continue;
          var line = null;
          for (var j = 0; j < lines.length; j++) {
            if (Math.abs(lines[j].top - r.top) < fs * 0.6) { line = lines[j]; break; }
          }
          if (!line) { line = { top: r.top, right: r.right, words: 0 }; lines.push(line); }
          line.right = Math.max(line.right, r.right);
          line.words++;
        }
      }
    }
    lines.sort(function (a, b) { return a.top - b.top; });
    var worst = 0;
    for (var k = 0; k < lines.length - 1; k++) {
      var gaps = lines[k].words - 1;
      var gap = gaps > 0 ? (right - lines[k].right) / gaps : 1e9;
      if (gap > worst) worst = gap;
    }
    return worst;
  }

  function fitJustify(root) {
    markJustify(root);
    (root || document).querySelectorAll('.jt').forEach(function (el) {
      el.style.letterSpacing = '';
      if (!el.getClientRects().length) return;
      var fs = parseFloat(getComputedStyle(el).fontSize);
      el.classList.add('jt-measure');
      var best = null;
      for (var i = 0; i < LS_STEPS.length; i++) {
        el.style.letterSpacing = LS_STEPS[i] ? (LS_STEPS[i] * fs).toFixed(2) + 'px' : '';
        var gap = worstGap(el, fs);
        if (best === null || gap < best.gap - 0.25) best = { gap: gap, ls: LS_STEPS[i] };
        if (gap <= fs * 0.12) break;
      }
      el.style.letterSpacing = best && best.ls ? (best.ls * fs).toFixed(2) + 'px' : '';
      el.classList.remove('jt-measure');
    });
  }
  window.fitJustify = fitJustify;

  function setupJustify() {
    fitJustify();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitJustify(); });
    var lastWidth = window.innerWidth, timer;
    window.addEventListener('resize', function () {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      clearTimeout(timer);
      timer = setTimeout(function () { fitJustify(); }, 150);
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

    /* People and News: one row of category chips. Items carry data-chip-item and a
       space-separated list of categories in data-<attr>; the choice is kept in the URL. */
    document.querySelectorAll('[data-chip-filter]').forEach(function (box) {
      var attr = box.getAttribute('data-attr');
      var chips = box.querySelectorAll('.filter-chips button');
      var items = box.querySelectorAll('[data-chip-item]');
      var countEl = box.querySelector('[data-count]');
      var params = new URLSearchParams(location.search);
      var current = 'all';
      chips.forEach(function (b) { if (b.dataset.value === params.get('category')) current = b.dataset.value; });
      function apply(push) {
        var shown = 0;
        items.forEach(function (it) {
          var cats = (it.getAttribute('data-' + attr) || '').split(/\s+/);
          it.hidden = !(current === 'all' || cats.indexOf(current) !== -1);
          if (!it.hidden) shown++;
        });
        chips.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.value === current)); });
        if (countEl) countEl.textContent = shown;
        var emptyEl = box.querySelector('[data-chip-empty]');
        if (emptyEl) emptyEl.hidden = shown !== 0;
        if (push) {
          var q = new URLSearchParams(location.search);
          if (current === 'all') q.delete('category'); else q.set('category', current);
          var qs = q.toString();
          history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
        }
        fitJustify(box);
      }
      chips.forEach(function (b) {
        b.addEventListener('click', function () { current = b.dataset.value; apply(true); });
      });
      apply(false);
    });

    /* Research explorer: multi-facet filter (AND across facets, OR within a facet) */
    var explorer = document.querySelector('[data-explorer]');
    if (explorer) {
      var items = explorer.querySelectorAll('.pillar');
      var countEl = explorer.querySelector('[data-count]');
      var resetBtn = explorer.querySelector('[data-reset]');
      var emptyEl = explorer.querySelector('[data-empty]');
      var groups = explorer.querySelectorAll('[data-facet]');

      var apply = function () {
        var active = {};
        var any = false;
        groups.forEach(function (g) {
          var vals = [];
          g.querySelectorAll('button[aria-pressed="true"]').forEach(function (b) { vals.push(b.dataset.value); });
          if (vals.length) { active[g.dataset.facet] = vals; any = true; }
        });
        var shown = 0;
        items.forEach(function (it) {
          var ok = Object.keys(active).every(function (facet) {
            var have = (it.dataset[facet] || '').split(' ');
            return active[facet].some(function (v) { return have.indexOf(v) !== -1; });
          });
          it.hidden = !ok;
          if (ok) shown++;
        });
        if (countEl) countEl.textContent = shown;
        if (resetBtn) resetBtn.hidden = !any;
        if (emptyEl) emptyEl.hidden = shown !== 0;
      };

      groups.forEach(function (g) {
        g.addEventListener('click', function (e) {
          var b = e.target.closest('button');
          if (!b) return;
          b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
          apply();
        });
      });
      function clearPillarFilters() {
        explorer.querySelectorAll('[data-facet] button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        apply();
      }
      if (resetBtn) resetBtn.addEventListener('click', clearPillarFilters);
      document.addEventListener('click', function (event) {
        var link = event.target.closest('a[href^="#pillar-"]');
        var target = link && document.getElementById(link.hash.slice(1));
        if (target && target.hidden) clearPillarFilters();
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
          fitJustify(dialog);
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

    /* Outputs catalogue: search + type filter + date sort, state kept in the URL */
    var cat = document.querySelector('[data-catalogue]');
    if (cat) {
      var list = cat.querySelector('[data-list]');
      var items = list ? Array.prototype.slice.call(list.querySelectorAll('.output')) : [];
      var input = cat.querySelector('input[data-search]');
      var sortSel = cat.querySelector('[data-sort]');
      var typeBar = cat.querySelector('.output-filter');
      var countEl = cat.querySelector('[data-count]');
      var clearBtn = cat.querySelector('[data-clear]');
      var clearInline = cat.querySelector('[data-clear-inline]');
      var emptyEl = cat.querySelector('[data-empty]');
      var type = 'all';
      var themeBox = cat.querySelector('[data-theme-filter]');
      var themeChips = themeBox ? Array.prototype.slice.call(themeBox.querySelectorAll('button[data-theme]')) : [];
      var themes = [];

      var params = new URLSearchParams(location.search);
      if (params.get('q')) input.value = params.get('q');
      params.getAll('theme').forEach(function (t) {
        if (themeChips.some(function (b) { return b.dataset.theme === t; }) && themes.indexOf(t) === -1) themes.push(t);
      });
      if (themes.length && themeBox) themeBox.open = true;
      if (params.get('sort') === 'asc') sortSel.value = 'asc';
      typeBar.querySelectorAll('button').forEach(function (button) {
        if (button.dataset.type === params.get('type')) type = button.dataset.type;
      });

      var norm = function (t) {
        return (t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
          .replace(/₂/g, '2').replace(/₄/g, '4');
      };
      items.forEach(function (it) {
        it._search = norm(it.dataset.search);
        it._themes = (it.dataset.themes || '').split('|').filter(Boolean);
      });

      var render = function () {
        var terms = norm(input.value).split(/\s+/).filter(Boolean);
        var dir = sortSel.value === 'asc' ? 1 : -1;
        items.sort(function (a, b) {
          var da = a.dataset.date || '', db = b.dataset.date || '';
          return da < db ? -dir : da > db ? dir : 0;
        });
        var shown = 0;
        items.forEach(function (it) {
          list.appendChild(it);
          var okType = type === 'all' || it.dataset.type === type;
          var okText = terms.every(function (t) { return it._search.indexOf(t) !== -1; });
          var okTheme = !themes.length || it._themes.some(function (t) { return themes.indexOf(t) !== -1; });
          it.hidden = !(okType && okText && okTheme);
          if (!it.hidden) shown++;
        });
        typeBar.querySelectorAll('button').forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.dataset.type === type));
        });
        themeChips.forEach(function (b) { b.setAttribute('aria-pressed', String(themes.indexOf(b.dataset.theme) !== -1)); });
        cat.querySelectorAll('a[data-output-theme]').forEach(function (a) {
          a.setAttribute('aria-current', String(themes.indexOf(a.dataset.outputTheme) !== -1));
        });
        countEl.textContent = shown;
        emptyEl.hidden = shown !== 0;
        clearBtn.hidden = !(terms.length || themes.length || type !== 'all' || sortSel.value !== 'desc');
        var p = new URLSearchParams();
        if (input.value.trim()) p.set('q', input.value.trim());
        if (sortSel.value === 'asc') p.set('sort', 'asc');
        if (type !== 'all') p.set('type', type);
        themes.forEach(function (t) { p.append('theme', t); });
        var qs = p.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
      };

      if (list) {
        input.addEventListener('input', render);
        sortSel.addEventListener('change', render);
        typeBar.addEventListener('click', function (e) {
          var b = e.target.closest('button');
          if (!b) return;
          type = b.dataset.type;
          render();
        });
        var toggleTheme = function (t) {
          var i = themes.indexOf(t);
          if (i === -1) themes.push(t); else themes.splice(i, 1);
          render();
        };
        themeChips.forEach(function (b) {
          b.addEventListener('click', function () { toggleTheme(b.dataset.theme); });
        });
        /* A theme tag on an output selects that theme in the filter above. */
        cat.addEventListener('click', function (e) {
          var a = e.target.closest('a[data-output-theme]');
          if (!a) return;
          e.preventDefault();
          if (themeBox) themeBox.open = true;
          toggleTheme(a.dataset.outputTheme);
          if (themeBox) {
            window.scrollTo({ top: themeBox.getBoundingClientRect().top + window.scrollY - 90 });
            var chip = themeChips.filter(function (b) { return b.dataset.theme === a.dataset.outputTheme; })[0];
            if (chip) chip.focus({ preventScroll: true });
          }
        });
        var reset = function () { input.value = ''; type = 'all'; themes = []; sortSel.value = 'desc'; render(); input.focus(); };
        clearBtn.addEventListener('click', reset);
        if (clearInline) clearInline.addEventListener('click', reset);
        render();
      }
    }
  });
})();

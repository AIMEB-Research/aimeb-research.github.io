/* AIMEB — small progressive enhancements. Everything works without JS:
   menus are visible and all items are listed; JS only adds filtering. */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  /* Justify all longer text, with the smallest possible gaps between words.
     CSS justifies every longer passage (at all screen widths). Here each of
     those paragraphs is measured with a few barely visible letter-spacing
     values (LS_STEPS, in em). Slightly tighter letters can pull the next word
     back onto a line; slightly looser letters let part of the spare space sit
     between letters instead of only between words. The value that gives the
     smallest worst word gap is kept. Text is never switched back to
     left alignment. Re-checked when fonts load and when the window is resized. */
  var LS_STEPS = [0, -0.01, -0.02, 0.01, 0.02, 0.03, 0.04];

  function measureLines(el, fs) {
    var cs = getComputedStyle(el);
    var box = el.getBoundingClientRect();
    var right = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    var lines = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var range = document.createRange();
    var node, m, re;
    while ((node = walker.nextNode())) {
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
          if (!line) { line = { top: r.top, right: r.right, words: 0, chars: 0 }; lines.push(line); }
          line.right = Math.max(line.right, r.right);
          line.words++;
          line.chars += m[0].length / rects.length;
        }
      }
    }
    lines.sort(function (a, b) { return a.top - b.top; });
    var worst = { gap: 0, slack: 0, gaps: 1, chars: 1 };
    for (var k = 0; k < lines.length - 1; k++) {
      var L = lines[k];
      var gaps = L.words - 1;
      var slack = right - L.right;
      var gap = gaps > 0 ? slack / gaps : Infinity;
      if (gap > worst.gap) worst = { gap: gap, slack: slack, gaps: gaps, chars: L.chars };
    }
    return worst;
  }

  function fitJustify() {
    var els = document.querySelectorAll('main p, main li');
    els.forEach(function (el) {
      el.classList.remove('unjustify');
      el.style.letterSpacing = '';
    });
    els.forEach(function (el) {
      var cs = getComputedStyle(el);
      if (cs.textAlign !== 'justify') return;
      var fs = parseFloat(cs.fontSize);
      el.classList.add('measuring');
      var best = null;
      for (var i = 0; i < LS_STEPS.length; i++) {
        el.style.letterSpacing = LS_STEPS[i] ? (LS_STEPS[i] * fs).toFixed(2) + 'px' : '';
        var gap = measureLines(el, fs).gap;
        if (!isFinite(gap)) gap = 1e9;
        if (best === null || gap < best.gap - 0.25) best = { gap: gap, ls: LS_STEPS[i] };
        if (gap <= fs * 0.12) break;
      }
      el.style.letterSpacing = best && best.ls ? (best.ls * fs).toFixed(2) + 'px' : '';
      el.classList.remove('measuring');
    });
  }

  /* ---------- Accessibility panel ----------
     Text size, theme, colour vision, and motion. Saved in this browser only
     (localStorage); applied to <html> as data-size / data-theme / data-cvd /
     data-motion. The <head> script applies saved settings before first paint. */
  var A11Y_KEY = 'aimeb-a11y';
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
    var t = p.theme || 'light';
    if (t === 'system') t = (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    d.setAttribute('data-theme', t);
    ['size', 'cvd', 'motion'].forEach(function (k) {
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
      ['size', 'theme', 'cvd', 'motion'].forEach(function (k) {
        var v = prefs[k] || (k === 'theme' ? 'light' : '');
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
      if (typeof fitJustify === 'function') setTimeout(fitJustify, 50);
    });
    panel.querySelector('[data-a11y-reset]').addEventListener('click', function () {
      prefs = {};
      a11ySave(prefs); a11yApply(prefs); sync();
      saved.textContent = 'Back to defaults.';
      if (typeof fitJustify === 'function') setTimeout(fitJustify, 50);
    });
    if (window.matchMedia) {
      var mq = matchMedia('(prefers-color-scheme: dark)');
      var onChange = function () { if ((prefs.theme || 'light') === 'system') a11yApply(prefs); };
      if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
    }
    sync();
  }

  /* "Log in" reads "Members" when this browser is signed in to the members area. */
  function setupLoginLink() {
    var signedIn = false;
    try { signedIn = !!(sessionStorage.getItem('aimeb-members-key') || localStorage.getItem('aimeb-members-key')); } catch (e) {}
    if (!signedIn) return;
    document.querySelectorAll('[data-login-link]').forEach(function (a) {
      a.textContent = 'Members';
      a.setAttribute('href', document.body.getAttribute('data-home') || a.getAttribute('href').replace(/\/?$/, '/') + 'home/');
    });
  }

  function setupBannerLight() {
    var hero = document.querySelector('.hero');
    if (!hero) return;
    var pointer = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    var frame = 0, x, y;

    hero.addEventListener('pointermove', function (event) {
      var settings = document.documentElement.dataset;
      if (!pointer.matches || event.pointerType === 'touch' || settings.motion === 'reduce' || settings.theme === 'contrast') return;
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        var box = hero.getBoundingClientRect();
        hero.style.setProperty('--light-x', (x - box.left) + 'px');
        hero.style.setProperty('--light-y', (y - box.top) + 'px');
        hero.classList.add('has-pointer');
      });
    });
    function fadeOut() {
      cancelAnimationFrame(frame);
      frame = 0;
      hero.classList.remove('has-pointer');
    }
    hero.addEventListener('pointerleave', fadeOut);
    hero.addEventListener('pointercancel', fadeOut);
  }

  window.fitJustify = fitJustify;

  ready(function () {
    setupA11y();
    setupLoginLink();
    setupBannerLight();
    fitJustify();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitJustify);
    var fitTimer;
    window.addEventListener('resize', function () {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(fitJustify, 150);
    });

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

    /* Single-choice filters (people, outputs) */
    function singleFilter(barSel, itemSel, attr) {
      var bar = document.querySelector(barSel);
      if (!bar) return;
      var items = document.querySelectorAll(itemSel);
      var empty = document.querySelector('[data-empty]');
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        bar.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        var v = b.dataset[attr];
        var shown = 0;
        items.forEach(function (it) {
          var have = (it.dataset[attr] || it.dataset[attr + 's'] || '').split(' ');
          var ok = v === 'all' || have.indexOf(v) !== -1;
          it.hidden = !ok;
          if (ok) shown++;
        });
        if (empty) empty.hidden = shown !== 0;
      });
    }
    singleFilter('.people-filter', '.person', 'group');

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

      var params = new URLSearchParams(location.search);
      if (params.get('q')) input.value = params.get('q');
      if (params.get('sort') === 'asc') sortSel.value = 'asc';
      typeBar.querySelectorAll('button').forEach(function (button) {
        if (button.dataset.type === params.get('type')) type = button.dataset.type;
      });

      var norm = function (t) {
        return (t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
          .replace(/₂/g, '2').replace(/₄/g, '4');
      };
      items.forEach(function (it) { it._search = norm(it.dataset.search); });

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
          it.hidden = !(okType && okText);
          if (!it.hidden) shown++;
        });
        typeBar.querySelectorAll('button').forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.dataset.type === type));
        });
        cat.querySelectorAll('a[data-output-theme]').forEach(function (a) {
          a.setAttribute('aria-current', String(norm(a.dataset.outputTheme) === norm(input.value.trim())));
        });
        countEl.textContent = shown;
        emptyEl.hidden = shown !== 0;
        clearBtn.hidden = !(terms.length || type !== 'all' || sortSel.value !== 'desc');
        var p = new URLSearchParams();
        if (input.value.trim()) p.set('q', input.value.trim());
        if (sortSel.value === 'asc') p.set('sort', 'asc');
        if (type !== 'all') p.set('type', type);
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
        cat.addEventListener('click', function (e) {
          var a = e.target.closest('a[data-output-theme]');
          if (!a) return;
          e.preventDefault();
          input.value = a.dataset.outputTheme;
          render();
          input.focus();
          window.scrollTo({ top: cat.getBoundingClientRect().top + window.scrollY - 90 });
        });
        var reset = function () { input.value = ''; type = 'all'; sortSel.value = 'desc'; render(); input.focus(); };
        clearBtn.addEventListener('click', reset);
        if (clearInline) clearInline.addEventListener('click', reset);
        render();
      }
    }
  });
})();

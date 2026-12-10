/* AIMEB — small progressive enhancements. Everything works without JS:
   menus are visible and all items are listed; JS only adds filtering. */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  /* Justify with the smallest possible gaps between words.
     CSS justifies longer passages on wide screens. Here each of those
     paragraphs is measured (lines laid out as if left-aligned):
     1. If no line except the last needs its word gaps widened by more than
        GOOD (in em), the paragraph is justified as it is.
     2. Otherwise a tiny letter-spacing (at most MAX_LS em) is added, so part
        of the slack is taken up between letters instead of only between
        words, which keeps the word gaps small.
     3. Only if a line would still need more than MAX_GAP em per word gap
        (e.g. a line of two or three long words) does that paragraph stay
        left-aligned.
     Re-checked when fonts load and when the window is resized. */
  var GOOD = 0.3, MAX_LS = 0.03, MAX_GAP = 0.75;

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
      var w = measureLines(el, fs);
      if (w.gap > fs * GOOD && isFinite(w.gap)) {
        var ls = (w.slack - fs * GOOD * w.gaps) / Math.max(w.chars, 1);
        ls = Math.min(ls, fs * MAX_LS);
        el.style.letterSpacing = ls.toFixed(2) + 'px';
        var w2 = measureLines(el, fs);
        if (w2.gap > fs * MAX_GAP) {
          el.style.letterSpacing = '';
          w2 = measureLines(el, fs);
          if (w2.gap > fs * MAX_GAP) el.classList.add('unjustify');
        }
      }
      el.classList.remove('measuring');
    });
  }

  ready(function () {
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
      if (resetBtn) resetBtn.addEventListener('click', function () {
        explorer.querySelectorAll('[data-facet] button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        apply();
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
      var input = cat.querySelector('[data-search]');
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
      if (params.get('type')) type = params.get('type');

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
        cat.querySelectorAll('[data-theme]').forEach(function (a) {
          a.setAttribute('aria-current', String(norm(a.dataset.theme) === norm(input.value.trim())));
        });
        countEl.textContent = shown;
        emptyEl.hidden = shown !== 0;
        clearBtn.hidden = !(terms.length || type !== 'all' || sortSel.value !== 'desc');
        var p = new URLSearchParams();
        if (input.value.trim()) p.set('q', input.value.trim());
        if (sortSel.value === 'asc') p.set('sort', 'asc');
        if (type !== 'all') p.set('type', type);
        var qs = p.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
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
          var a = e.target.closest('[data-theme]');
          if (!a) return;
          e.preventDefault();
          input.value = a.dataset.theme;
          render();
          input.focus();
          window.scrollTo({ top: cat.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
        });
        var reset = function () { input.value = ''; type = 'all'; sortSel.value = 'desc'; render(); input.focus(); };
        clearBtn.addEventListener('click', reset);
        if (clearInline) clearInline.addEventListener('click', reset);
        render();
      }
    }
  });
})();

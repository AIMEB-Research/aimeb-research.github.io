/* AIMEB — small progressive enhancements. Everything works without JS:
   menus are visible and all items are listed; JS only adds filtering. */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  ready(function () {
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
          var ok = v === 'all' || it.dataset[attr] === v;
          it.hidden = !ok;
          if (ok) shown++;
        });
        if (empty) empty.hidden = shown !== 0;
      });
    }
    singleFilter('.people-filter', '.person', 'group');
    singleFilter('.output-filter', '.output', 'type');
  });
})();

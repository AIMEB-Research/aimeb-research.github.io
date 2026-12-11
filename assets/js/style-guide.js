/* Style guide (/style/): prints the values the stylesheet resolves to, so the
   page cannot drift from assets/css/main.css. Without this script the page
   still shows every token by name and every component. */
(function () {
  'use strict';

  var root = document.documentElement;
  var probe = document.createElement('span');
  probe.hidden = true;
  document.body.appendChild(probe);

  function rgb(token) {
    probe.style.color = '';
    probe.style.color = 'var(' + token + ')';
    var parts = getComputedStyle(probe).color.match(/[\d.]+/g);
    return parts ? parts.slice(0, 3).map(Number) : null;
  }
  function hex(c) {
    return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('');
  }
  function luminance(c) {
    var l = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  function contrast(a, b) {
    var x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function trim(n, places) { return String(parseFloat(n.toFixed(places))); }

  function update() {
    var rootPx = parseFloat(getComputedStyle(root).fontSize);

    document.querySelectorAll('[data-token]').forEach(function (el) {
      var token = el.dataset.token;
      if (el.dataset.kind === 'colour') {
        var c = rgb(token);
        el.textContent = c ? hex(c) : '';
      } else {
        var value = getComputedStyle(root).getPropertyValue(token).trim();
        var rem = /^[\d.]+rem$/.test(value) ? parseFloat(value) : null;
        el.textContent = value + (rem === null ? '' : ' (' + Math.round(rem * rootPx) + ' px)');
      }
    });

    document.querySelectorAll('[data-contrast]').forEach(function (el) {
      var fg = rgb(el.dataset.fg), bg = rgb(el.dataset.bg);
      if (!fg || !bg) return;
      var ratio = contrast(fg, bg);
      var verdict = ratio >= 4.5 ? 'text and graphics' : ratio >= 3 ? 'graphics and large text only' : 'decoration only';
      el.textContent = trim(ratio, 1) + ' : 1 on ' + hex(bg) + ', for ' + verdict;
    });

    document.querySelectorAll('[data-spec]').forEach(function (el) {
      var out = el.parentElement.querySelector('[data-spec-out]');
      if (!out) return;
      var cs = getComputedStyle(el);
      var px = parseFloat(cs.fontSize);
      var lead = parseFloat(cs.lineHeight);
      var track = parseFloat(cs.letterSpacing);
      var parts = [
        cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
        trim(px, 1) + ' px (' + trim(px / rootPx, 4) + ' rem)',
        'weight ' + cs.fontWeight
      ];
      if (!isNaN(lead)) parts.push('line height ' + trim(lead / px, 2));
      if (!isNaN(track) && track !== 0) parts.push('tracking ' + trim(track / px, 3) + ' em');
      out.textContent = parts.join(' · ');
    });
  }

  update();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(update);
  var timer;
  window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(update, 150); });
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-size', 'data-contrast', 'data-cvd'] });
})();

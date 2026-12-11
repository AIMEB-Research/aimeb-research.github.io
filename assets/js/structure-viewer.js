/* AIMEB – crystal structure in the homepage banner.
   Draws one fragment from assets/structures/<id>.json as a ball-and-stick
   model on a canvas and turns it slowly about the vertical. Each visit shows
   a different structure from _data/structures.yml. Without JavaScript, or if
   the data cannot be loaded, a still image is shown instead.
   Positions come from the published crystal structure. Each atom is drawn at
   half its covalent radius and there is no perspective, so equal bonds are
   drawn equal at any depth.
   scripts/structures/build.py writes the data files. */
(function () {
  'use strict';

  var figure = document.querySelector('[data-structure-viewer]');
  var stage = figure && figure.querySelector('.crystal-stage');
  var canvas = figure && figure.querySelector('canvas');
  var ctx = canvas && canvas.getContext && canvas.getContext('2d');
  if (!stage || !canvas) return;
  var captions = Array.prototype.slice.call(figure.querySelectorAll('[data-structure]'));
  var first = figure.querySelector('[data-structure][data-default]') || captions[0];   // goes with the still image

  var PERIOD = 160;                 // seconds for one full turn
  var TILT = 0.26;                  // radians: the view looks slightly down on the model
  var FRAME = 1000 / 30;            // the turn is slow, so 30 frames a second is enough
  var FADE = 0.62;                  // how far the back of the model fades into the banner
  var LEVELS = 14;                  // steps of that fade
  var HALO = 1.14;                  // dark rim around each atom, as a share of its radius
  var STICK = 0.115;                // bond radius in ångström
  var BALL = 0.5;                   // drawn atom radius, as a share of the covalent radius
  /* Each element: covalent radius in ångström (Cordero et al., 2008) and colour. The colours
     are the usual element colours (Jmol), with the red and blue softened for the dark banner. */
  var ELEMENT = {
    C: [0.76, '#93a4ad'], N: [0.71, '#5f7fe6'], O: [0.66, '#d9544d'],
    Cr: [1.39, '#8a99c7'], Cu: [1.32, '#c88033'], Zn: [1.22, '#7d80b0'], Zr: [1.75, '#94e0e0']
  };
  var OTHER = [0.76, '#909090'];    // an element missing from the table
  var BANNER = '#0f2b35';           // used if the stylesheet's --hero-bg cannot be read
  var STORE = 'aimeb-structure';

  /* ---------- which structure ---------- */
  function showCaption(id) {
    captions.forEach(function (c) { c.hidden = c.getAttribute('data-structure') !== id; });
  }
  function showStill() {
    if (first) showCaption(first.getAttribute('data-structure'));
    canvas.hidden = true;
    if (!stage.getAttribute('data-still') || stage.querySelector('img')) return;
    var img = document.createElement('img');
    img.src = stage.getAttribute('data-still');
    img.alt = stage.getAttribute('data-still-alt') || '';
    stage.insertBefore(img, canvas);
  }
  function choose() {
    var ids = captions.map(function (c) { return c.getAttribute('data-structure'); });
    var last = null;
    try { last = localStorage.getItem(STORE); } catch (e) {}
    var pool = ids.filter(function (id) { return id !== last; });
    if (!pool.length) pool = ids;
    var id = pool[Math.floor(Math.random() * pool.length)];
    try { localStorage.setItem(STORE, id); } catch (e) {}
    return id;
  }

  if (!ctx || !captions.length || !window.fetch || !window.requestAnimationFrame) { showStill(); return; }
  var id = choose();
  var chosen = captions.filter(function (c) { return c.getAttribute('data-structure') === id; })[0];
  showCaption(id);

  /* ---------- colours ---------- */
  var probe = document.createElement('canvas').getContext('2d');
  function rgb(value, fallback) {
    probe.fillStyle = fallback;
    if (value) probe.fillStyle = value.trim();          // an unreadable value leaves the fallback
    var s = probe.fillStyle, m = /^#(..)(..)(..)$/.exec(s);
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
    m = /^rgba?\((\d+), (\d+), (\d+)/.exec(s);
    return m ? [+m[1], +m[2], +m[3]] : rgb('', fallback);
  }
  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function css(c, alpha) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (alpha === undefined ? 1 : alpha) + ')';
  }
  var WHITE = [255, 255, 255], BLACK = [0, 0, 0];
  var palette = [], banner = [0, 0, 0];          // colour of each species, and of the banner behind
  function readPalette() {
    banner = rgb(getComputedStyle(figure).getPropertyValue('--hero-bg'), BANNER);
    palette = species.map(function (symbol) { return rgb('', (ELEMENT[symbol] || OTHER)[1]); });
  }

  /* ---------- model ---------- */
  var species = [], drawn = [];                  // element symbols in the data, and the radius drawn for each
  var count = 0, ax, ay, az, kind, radius;       // atoms: position (Å), species, drawn radius
  var bondA, bondB, bondFrom;                    // bonds: the two atoms, and where each half leaves its atom
  var reach = 1, spanX = 1, minY = -1, maxY = 1; // model radius, and its extent over a full turn
  var rx, ry, rz;                                // atom positions in the current view
  var depth, order;                              // drawing order, back to front

  function load(data) {
    var a = data.atoms, b = data.bonds, unit = data.unit;
    if (!a || !b || !unit || a.length % 4 || b.length % 2 || !a.length) throw new Error('structure data');
    count = a.length / 4;
    ax = new Float32Array(count); ay = new Float32Array(count); az = new Float32Array(count);
    rx = new Float32Array(count); ry = new Float32Array(count); rz = new Float32Array(count);
    kind = new Uint8Array(count); radius = new Float32Array(count);
    var i;
    species = data.species || [];
    drawn = species.map(function (symbol) { return BALL * (ELEMENT[symbol] || OTHER)[0]; });
    reach = 0;
    for (i = 0; i < count; i++) {
      if (a[4 * i] >= species.length) throw new Error('structure data');
      kind[i] = a[4 * i];
      radius[i] = drawn[kind[i]];
      ax[i] = a[4 * i + 1] * unit; ay[i] = a[4 * i + 2] * unit; az[i] = a[4 * i + 3] * unit;
      reach = Math.max(reach, Math.sqrt(ax[i] * ax[i] + ay[i] * ay[i] + az[i] * az[i]) + radius[i]);
    }
    var bonds = b.length / 2;
    bondA = new Uint16Array(bonds); bondB = new Uint16Array(bonds); bondFrom = new Float32Array(2 * bonds);
    for (i = 0; i < bonds; i++) {
      var p = b[2 * i], q = b[2 * i + 1];
      if (p >= count || q >= count) throw new Error('structure data');
      var length = Math.sqrt(Math.pow(ax[p] - ax[q], 2) + Math.pow(ay[p] - ay[q], 2) + Math.pow(az[p] - az[q], 2)) || 1;
      bondA[i] = p; bondB[i] = q;
      bondFrom[2 * i] = Math.min(0.45, 0.9 * radius[p] / length);
      bondFrom[2 * i + 1] = Math.min(0.45, 0.9 * radius[q] / length);
    }
    depth = new Float32Array(count + 2 * bonds);
    order = [];
    for (i = 0; i < depth.length; i++) order.push(i);

    /* Extent of the drawing over a full turn, so that it never leaves the stage. */
    spanX = 0; minY = Infinity; maxY = -Infinity;
    for (var step = 0; step < 180; step++) {
      place(step * Math.PI / 90);
      for (i = 0; i < count; i++) {
        var r = radius[i] * HALO;
        spanX = Math.max(spanX, Math.abs(rx[i]) + r);
        minY = Math.min(minY, ry[i] - r);
        maxY = Math.max(maxY, ry[i] + r);
      }
    }
  }

  /* Turn the model about the vertical, then tip its top towards the viewer. */
  var cosT = Math.cos(TILT), sinT = Math.sin(TILT);
  function place(angle) {
    var c = Math.cos(angle), s = Math.sin(angle);
    for (var i = 0; i < count; i++) {
      var x = ax[i] * c + az[i] * s, z = az[i] * c - ax[i] * s;
      rx[i] = x;
      ry[i] = ay[i] * cosT - z * sinT;
      rz[i] = ay[i] * sinT + z * cosT;
    }
  }

  /* ---------- drawing ---------- */
  var width = 0, height = 0, scale = 1, centreX = 0, centreY = 0;
  var balls = [], sticks = [], ballSize = [];

  function fit() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    var ratio = Math.min(window.devicePixelRatio || 1, 3);
    width = Math.round(w * ratio); height = Math.round(h * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    scale = Math.min(width / (2 * spanX), height / (maxY - minY)) * 0.985;
    centreX = width / 2;
    centreY = height / 2 + scale * (maxY + minY) / 2;

    /* One picture of each element at each depth. */
    readPalette();
    balls = []; sticks = []; ballSize = [];
    species.forEach(function (symbol, k) {
      var base = palette[k];
      var r = Math.max(2, drawn[k] * scale), size = Math.ceil(2 * r * HALO) + 2, mid = size / 2;
      ballSize[k] = size / (2 * r * HALO);
      balls[k] = []; sticks[k] = [];
      for (var level = 0; level < LEVELS; level++) {
        var far = FADE * level / (LEVELS - 1);
        var sprite = document.createElement('canvas');
        sprite.width = sprite.height = size;
        var g = sprite.getContext('2d');
        g.fillStyle = css(banner, 0.7);
        g.beginPath(); g.arc(mid, mid, r * HALO, 0, 2 * Math.PI); g.fill();
        var shade = g.createRadialGradient(mid - 0.34 * r, mid - 0.38 * r, 0.04 * r, mid, mid, r);
        shade.addColorStop(0, css(mix(mix(base, WHITE, 0.34), banner, far)));
        shade.addColorStop(0.5, css(mix(base, banner, far)));
        shade.addColorStop(1, css(mix(mix(base, BLACK, 0.4), banner, far)));
        g.fillStyle = shade;
        g.beginPath(); g.arc(mid, mid, r, 0, 2 * Math.PI); g.fill();
        balls[k][level] = sprite;
        sticks[k][level] = css(mix(mix(base, BLACK, 0.24), banner, far));
      }
    });
    return true;
  }

  var angle = 0;
  function draw() {
    if (!width) return;
    place(angle);
    var bonds = bondA.length, i, j;
    for (i = 0; i < count; i++) depth[i] = rz[i];
    for (i = 0; i < bonds; i++) {
      var za = rz[bondA[i]], zb = rz[bondB[i]];
      depth[count + 2 * i] = za + (zb - za) * (bondFrom[2 * i] + 0.5) / 2;
      depth[count + 2 * i + 1] = zb + (za - zb) * (bondFrom[2 * i + 1] + 0.5) / 2;
    }
    order.sort(function (p, q) { return depth[p] - depth[q]; });

    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(1, 2 * STICK * scale);
    for (j = 0; j < order.length; j++) {
      var item = order[j], z = depth[item];
      var level = Math.round((reach - z) / (2 * reach) * (LEVELS - 1));
      level = level < 0 ? 0 : level >= LEVELS ? LEVELS - 1 : level;
      if (item < count) {
        var half = radius[item] * HALO * scale * ballSize[kind[item]];
        ctx.drawImage(balls[kind[item]][level], centreX + rx[item] * scale - half, centreY - ry[item] * scale - half, 2 * half, 2 * half);
      } else {
        var bond = (item - count) >> 1, end = (item - count) & 1;
        var from = end ? bondB[bond] : bondA[bond], to = end ? bondA[bond] : bondB[bond];
        var f = bondFrom[2 * bond + end], g = 0.51;
        var x0 = rx[from] + (rx[to] - rx[from]) * f, y0 = ry[from] + (ry[to] - ry[from]) * f;
        var x1 = rx[from] + (rx[to] - rx[from]) * g, y1 = ry[from] + (ry[to] - ry[from]) * g;
        ctx.strokeStyle = sticks[kind[from]][level];
        ctx.beginPath();
        ctx.moveTo(centreX + x0 * scale, centreY - y0 * scale);
        ctx.lineTo(centreX + x1 * scale, centreY - y1 * scale);
        ctx.stroke();
      }
    }
  }

  /* ---------- motion ---------- */
  var ready = false, onScreen = true, frame = 0, before = 0;
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  function still() {
    return (calm && calm.matches) || document.documentElement.getAttribute('data-motion') === 'reduce';
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - before < FRAME - 2) return;
    angle = (angle + Math.min(now - before, 100) / 1000 * 2 * Math.PI / PERIOD) % (2 * Math.PI);
    before = now;
    draw();
  }
  function update() {
    var run = ready && onScreen && !document.hidden && !still();
    if (run && !frame) { before = performance.now(); frame = requestAnimationFrame(tick); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
  }
  function resize() {
    if (ready && fit()) draw();
  }

  var source = figure.getAttribute('data-src') + id + '.json';
  var version = figure.getAttribute('data-version');
  fetch(version ? source + '?v=' + version : source).then(function (response) {
    if (!response.ok) throw new Error('structure data');
    return response.json();
  }).then(function (data) {
    load(data);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', chosen.getAttribute('data-description') || chosen.textContent.trim());
    canvas.hidden = false;
    ready = true;
    resize();

    if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
    window.addEventListener('resize', resize);
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        onScreen = entries[entries.length - 1].isIntersecting;
        update();
      }).observe(figure);
    }
    document.addEventListener('visibilitychange', update);
    if (calm) {
      if (calm.addEventListener) calm.addEventListener('change', update); else if (calm.addListener) calm.addListener(update);
    }
    if (window.MutationObserver) {
      /* The accessibility panel can stop the motion and change the banner colour. */
      new MutationObserver(function () { resize(); update(); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-contrast'] });
    }
    update();
  }).catch(showStill);
})();

/* AIMEB – crystal structure in the homepage banner.
   Draws one fragment from assets/structures/<id>.json as a ball-and-stick
   model on a canvas and turns it slowly about the vertical. Each visit shows
   a different structure from _data/structures.yml. Without JavaScript, or if
   the data cannot be loaded, a still image is shown instead.
   Positions come from the published crystal structure. In the current style
   each atom is drawn at half its covalent radius and there is no perspective,
   so equal bonds are drawn equal at any depth.
   For now the banner shows the earlier style beside the current one, so that
   the two can be compared: each canvas names its style in data-style, and all
   of them turn in step.
   scripts/structures/build.py writes the data files. */
(function () {
  'use strict';

  var figure = document.querySelector('[data-structure-viewer]');
  if (!figure) return;
  var canvases = Array.prototype.slice.call(figure.querySelectorAll('canvas[data-style]'));
  var fallback = figure.querySelector('[data-still]');
  var captions = Array.prototype.slice.call(figure.querySelectorAll('[data-structure]'));
  var first = figure.querySelector('[data-structure][data-default]') || captions[0];   // goes with the still image
  if (!canvases.length) return;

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
  /* The earlier style, kept while the two are compared: radius drawn (Å) and colour. It used
     the site's colours, one size and colour for every metal, and a view with perspective. */
  var EARLIER = { C: [0.38, '#93a4ad'], N: [0.42, '#8697d8'], O: [0.42, '#cf7443'], metal: [0.68, '#58c1b0'] };
  var EARLIER_CAMERA = 6;           // its viewing distance, in model radii
  var BANNER = '#0f2b35';           // used if the stylesheet's --hero-bg cannot be read
  var STORE = 'aimeb-structure';

  /* ---------- which structure ---------- */
  function showCaption(id) {
    captions.forEach(function (c) { c.hidden = c.getAttribute('data-structure') !== id; });
  }
  function showStill() {
    if (first) showCaption(first.getAttribute('data-structure'));
    figure.classList.add('is-still');
    if (!fallback || fallback.querySelector('img')) return;
    var img = document.createElement('img');
    img.src = fallback.getAttribute('data-still');
    img.alt = fallback.getAttribute('data-still-alt') || '';
    fallback.appendChild(img);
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

  var able = canvases[0].getContext && canvases[0].getContext('2d');
  if (!able || !captions.length || !window.fetch || !window.requestAnimationFrame) { showStill(); return; }
  var id = choose();
  var chosen = captions.filter(function (c) { return c.getAttribute('data-structure') === id; })[0];
  showCaption(id);

  /* ---------- colours ---------- */
  var probe = document.createElement('canvas').getContext('2d');
  function rgb(value, fallbackColour) {
    probe.fillStyle = fallbackColour;
    if (value) probe.fillStyle = value.trim();          // an unreadable value leaves the fallback
    var s = probe.fillStyle, m = /^#(..)(..)(..)$/.exec(s);
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
    m = /^rgba?\((\d+), (\d+), (\d+)/.exec(s);
    return m ? [+m[1], +m[2], +m[3]] : rgb('', fallbackColour);
  }
  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function css(c, alpha) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (alpha === undefined ? 1 : alpha) + ')';
  }
  var WHITE = [255, 255, 255], BLACK = [0, 0, 0];
  var cosT = Math.cos(TILT), sinT = Math.sin(TILT);

  /* ---------- one drawing ---------- */
  function view(canvas, data) {
    var ctx = canvas.getContext('2d');
    var earlier = canvas.getAttribute('data-style') === 'before';
    var camera = earlier ? EARLIER_CAMERA : 0;       // 0 draws without perspective
    var species = data.species;
    var look = species.map(function (symbol) {       // radius drawn and colour of each species
      if (earlier) return EARLIER[symbol] || EARLIER.metal;
      var element = ELEMENT[symbol] || OTHER;
      return [BALL * element[0], element[1]];
    });

    /* Atoms: position (Å), species, drawn radius. Bonds: the two atoms, and where each half leaves its atom. */
    var a = data.atoms, b = data.bonds, unit = data.unit;
    var count = a.length / 4, bonds = b.length / 2, i;
    var ax = new Float32Array(count), ay = new Float32Array(count), az = new Float32Array(count);
    var rx = new Float32Array(count), ry = new Float32Array(count), rz = new Float32Array(count);   // in the current view
    var kind = new Uint8Array(count), radius = new Float32Array(count);
    var reach = 0;                                   // model radius
    for (i = 0; i < count; i++) {
      kind[i] = a[4 * i];
      radius[i] = look[kind[i]][0];
      ax[i] = a[4 * i + 1] * unit; ay[i] = a[4 * i + 2] * unit; az[i] = a[4 * i + 3] * unit;
      reach = Math.max(reach, Math.sqrt(ax[i] * ax[i] + ay[i] * ay[i] + az[i] * az[i]) + radius[i]);
    }
    var bondA = new Uint16Array(bonds), bondB = new Uint16Array(bonds), bondFrom = new Float32Array(2 * bonds);
    for (i = 0; i < bonds; i++) {
      var p = b[2 * i], q = b[2 * i + 1];
      var length = Math.sqrt(Math.pow(ax[p] - ax[q], 2) + Math.pow(ay[p] - ay[q], 2) + Math.pow(az[p] - az[q], 2)) || 1;
      bondA[i] = p; bondB[i] = q;
      bondFrom[2 * i] = Math.min(0.45, 0.9 * radius[p] / length);
      bondFrom[2 * i + 1] = Math.min(0.45, 0.9 * radius[q] / length);
    }
    var depth = new Float32Array(count + 2 * bonds), order = [];   // drawing order, back to front
    for (i = 0; i < depth.length; i++) order.push(i);

    /* How much larger something is drawn at depth z than at the centre of the model. */
    function near(z) {
      return camera ? reach * camera / (reach * camera - z) : 1;
    }
    /* Turn the model about the vertical, then tip its top towards the viewer. */
    function place(angle) {
      var c = Math.cos(angle), s = Math.sin(angle);
      for (var n = 0; n < count; n++) {
        var x = ax[n] * c + az[n] * s, z = az[n] * c - ax[n] * s;
        rx[n] = x;
        ry[n] = ay[n] * cosT - z * sinT;
        rz[n] = ay[n] * sinT + z * cosT;
      }
    }

    /* Extent of the drawing over a full turn, so that it never leaves the stage. */
    var spanX = 0, minY = Infinity, maxY = -Infinity;
    for (var step = 0; step < 180; step++) {
      place(step * Math.PI / 90);
      for (i = 0; i < count; i++) {
        var grow = near(rz[i]), r0 = radius[i] * HALO * grow;
        spanX = Math.max(spanX, Math.abs(rx[i] * grow) + r0);
        minY = Math.min(minY, ry[i] * grow - r0);
        maxY = Math.max(maxY, ry[i] * grow + r0);
      }
    }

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

      /* One picture of each element at each depth, scaled as it is drawn. */
      var banner = rgb(getComputedStyle(figure).getPropertyValue('--hero-bg'), BANNER);
      var nearest = near(reach);
      balls = []; sticks = []; ballSize = [];
      species.forEach(function (symbol, k) {
        var base = rgb('', look[k][1]);
        var r = Math.max(2, look[k][0] * scale * nearest), size = Math.ceil(2 * r * HALO) + 2, mid = size / 2;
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

    function draw(angle) {
      if (!width) return;
      place(angle);
      var n, j;
      for (n = 0; n < count; n++) depth[n] = rz[n];
      for (n = 0; n < bonds; n++) {
        var za = rz[bondA[n]], zb = rz[bondB[n]];
        depth[count + 2 * n] = za + (zb - za) * (bondFrom[2 * n] + 0.5) / 2;
        depth[count + 2 * n + 1] = zb + (za - zb) * (bondFrom[2 * n + 1] + 0.5) / 2;
      }
      order.sort(function (u, v) { return depth[u] - depth[v]; });

      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'butt';
      for (j = 0; j < order.length; j++) {
        var item = order[j], z = depth[item];
        var level = Math.round((reach - z) / (2 * reach) * (LEVELS - 1));
        level = level < 0 ? 0 : level >= LEVELS ? LEVELS - 1 : level;
        if (item < count) {
          var s = near(z), half = radius[item] * HALO * scale * s * ballSize[kind[item]];
          ctx.drawImage(balls[kind[item]][level], centreX + rx[item] * s * scale - half, centreY - ry[item] * s * scale - half, 2 * half, 2 * half);
        } else {
          var bond = (item - count) >> 1, end = (item - count) & 1;
          var from = end ? bondB[bond] : bondA[bond], to = end ? bondA[bond] : bondB[bond];
          var f = bondFrom[2 * bond + end], g = 0.51;
          var x0 = rx[from] + (rx[to] - rx[from]) * f, y0 = ry[from] + (ry[to] - ry[from]) * f, z0 = rz[from] + (rz[to] - rz[from]) * f;
          var x1 = rx[from] + (rx[to] - rx[from]) * g, y1 = ry[from] + (ry[to] - ry[from]) * g, z1 = rz[from] + (rz[to] - rz[from]) * g;
          var s0 = near(z0), s1 = near(z1);
          ctx.strokeStyle = sticks[kind[from]][level];
          ctx.lineWidth = Math.max(1, 2 * STICK * scale * (s0 + s1) / 2);
          ctx.beginPath();
          ctx.moveTo(centreX + x0 * s0 * scale, centreY - y0 * s0 * scale);
          ctx.lineTo(centreX + x1 * s1 * scale, centreY - y1 * s1 * scale);
          ctx.stroke();
        }
      }
    }

    return { fit: fit, draw: draw };
  }

  /* ---------- motion ---------- */
  var views = [], angle = 0, onScreen = true, frame = 0, before = 0;
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  function still() {
    return (calm && calm.matches) || document.documentElement.getAttribute('data-motion') === 'reduce';
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - before < FRAME - 2) return;
    angle = (angle + Math.min(now - before, 100) / 1000 * 2 * Math.PI / PERIOD) % (2 * Math.PI);
    before = now;
    views.forEach(function (v) { v.draw(angle); });
  }
  function update() {
    var run = views.length && onScreen && !document.hidden && !still();
    if (run && !frame) { before = performance.now(); frame = requestAnimationFrame(tick); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
  }
  function resize() {
    views.forEach(function (v) { if (v.fit()) v.draw(angle); });
  }

  var source = figure.getAttribute('data-src') + id + '.json';
  var version = figure.getAttribute('data-version');
  fetch(version ? source + '?v=' + version : source).then(function (response) {
    if (!response.ok) throw new Error('structure data');
    return response.json();
  }).then(function (data) {
    var a = data.atoms, b = data.bonds, species = data.species, i;
    if (!a || !b || !species || !data.unit || a.length % 4 || b.length % 2 || !a.length) throw new Error('structure data');
    for (i = 0; i < a.length; i += 4) if (a[i] >= species.length) throw new Error('structure data');
    for (i = 0; i < b.length; i++) if (b[i] >= a.length / 4) throw new Error('structure data');

    var description = chosen.getAttribute('data-description') || chosen.textContent.trim();
    views = canvases.map(function (canvas) {
      var earlier = canvas.getAttribute('data-style') === 'before';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', description + (earlier ? ' Earlier drawing style.' : ' Current drawing style.'));
      return view(canvas, data);
    });
    resize();

    if (window.ResizeObserver) {
      var watch = new ResizeObserver(resize);
      canvases.forEach(function (canvas) { watch.observe(canvas.parentNode); });
    }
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

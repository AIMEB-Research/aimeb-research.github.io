/* AIMEB – background of the homepage banner.
   A lattice of dots that bends round the pointer and is dragged a little as
   the pointer moves, with a soft light that follows it. It is drawn on a
   canvas so that the light can be dithered: a gradient this faint, left to
   the stylesheet, shows as bands. Without this script, the stylesheet draws
   a still lattice and a still glow. The lattice stays still for touch, for
   reduced motion and in the high-contrast setting. */
(function () {
  'use strict';

  var hero = document.querySelector('.hero');
  var canvas = document.createElement('canvas');
  var ctx = canvas.getContext && canvas.getContext('2d');
  if (!hero || !ctx || !window.requestAnimationFrame) return;

  var GRID = 26;                    // px between dots
  var DOT = 1;                      // dot radius, px
  var FAINT = 0.18;                 // opacity of a dot away from the pointer
  var REACH = 150;                  // px from the pointer at which a dot is pushed furthest
  var PUSH = 12;                    // px: that furthest push
  var DRAG = 0.55;                  // how much of the pointer's lead the nearby lattice follows
  var GLOW = [380, 240];            // half-axes of the light round the pointer, px
  var GLOW_ALPHA = 0.15;            // its strength at the pointer
  var AMBIENT = [0.76, 0.48, 0.10]; // the still glow: centre (share of width, height) and strength
  var EASE = 0.16;                  // share of the remaining distance covered each frame

  canvas.className = 'hero-field';
  canvas.setAttribute('aria-hidden', 'true');
  hero.insertBefore(canvas, hero.firstChild);
  hero.classList.add('has-field');

  var root = document.documentElement;
  var fine = window.matchMedia ? matchMedia('(hover: hover) and (pointer: fine)') : null;
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  function plain() { return root.getAttribute('data-contrast') === 'high'; }
  function live() {
    return !!fine && fine.matches && !(calm && calm.matches) && root.getAttribute('data-motion') !== 'reduce' && !plain();
  }

  /* ---------- colours ---------- */
  var probe = document.createElement('canvas').getContext('2d');
  function rgb(value, fallback) {
    probe.fillStyle = fallback;
    if (value) probe.fillStyle = value.trim();
    var m = /^#(..)(..)(..)$/.exec(probe.fillStyle);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [127, 209, 191];
  }

  /* A soft elliptical light, dithered: each pixel's opacity is rounded up or
     down at random in proportion, so the steps between levels do not line up
     into rings. */
  function light(w, h, cx, cy, rx, ry, strength, tint) {
    var layer = document.createElement('canvas');
    layer.width = w; layer.height = h;
    var g = layer.getContext('2d'), image = g.createImageData(w, h), d = image.data, i = 0;
    for (var y = 0; y < h; y++) {
      var dy = (y + 0.5 - cy) / ry, dy2 = dy * dy;
      for (var x = 0; x < w; x++, i += 4) {
        var dx = (x + 0.5 - cx) / rx, r2 = dx * dx + dy2;
        if (r2 >= 1) continue;
        var fall = 1 - r2;
        var a = strength * fall * fall * 255 + Math.random() + Math.random() - 1;
        if (a <= 0) continue;
        d[i] = tint[0]; d[i + 1] = tint[1]; d[i + 2] = tint[2]; d[i + 3] = a;
      }
    }
    g.putImageData(image, 0, 0);
    return layer;
  }

  /* ---------- the picture ---------- */
  var width = 0, height = 0, ratio = 1, accent = [127, 209, 191];
  var ambient = null, glow = null;

  function build() {
    var box = hero.getBoundingClientRect();
    width = Math.round(box.width); height = Math.round(box.height);
    if (!width || !height) return false;
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    accent = rgb(getComputedStyle(hero).getPropertyValue('--hero-accent'), '#7fd1bf');
    /* The still glow reaches 65% of the way to the farthest corner, as the stylesheet's does. */
    var cx = AMBIENT[0] * width, cy = AMBIENT[1] * height;
    var fx = Math.max(cx, width - cx), fy = Math.max(cy, height - cy);
    ambient = plain() ? null : light(width, height, cx, cy, 0.65 * Math.SQRT2 * fx, 0.65 * Math.SQRT2 * fy, AMBIENT[2], accent);
    glow = live() ? light(2 * GLOW[0], 2 * GLOW[1], GLOW[0], GLOW[1], GLOW[0], GLOW[1], GLOW_ALPHA, accent) : null;
    return true;
  }

  var px = 0, py = 0;               // where the light is
  var tx = 0, ty = 0;               // where the pointer is
  var power = 0, goal = 0;          // how strongly the lattice responds, and where that is heading

  function draw() {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    if (ambient) ctx.drawImage(ambient, 0, 0, width, height);
    if (glow && power > 0.004) {
      ctx.globalAlpha = power;
      ctx.drawImage(glow, px - GLOW[0], py - GLOW[1], 2 * GLOW[0], 2 * GLOW[1]);
    }
    ctx.fillStyle = 'rgb(' + accent[0] + ',' + accent[1] + ',' + accent[2] + ')';
    var leadX = (tx - px) * DRAG, leadY = (ty - py) * DRAG, wide = 2.2 * REACH * REACH;
    for (var gy = 1; gy < height; gy += GRID) {
      for (var gx = 1; gx < width; gx += GRID) {
        /* As in the stylesheet, the lattice fades in from 30% to 80% of the width. */
        var shown = (gx / width - 0.3) / 0.5;
        shown = shown < 0 ? 0 : shown > 1 ? 1 : shown;
        var x = gx, y = gy, alpha = FAINT * shown, size = DOT;
        if (power > 0.004) {
          var dx = gx - px, dy = gy - py, r2 = dx * dx + dy * dy;
          if (r2 < 9 * REACH * REACH) {
            var r = Math.sqrt(r2) || 1, u = r / REACH;
            var push = PUSH * power * u * Math.exp(0.5 * (1 - u * u));
            var near = power * Math.exp(-r2 / wide);
            x += dx / r * push + leadX * near;
            y += dy / r * push + leadY * near;
            alpha += 0.5 * near * (0.3 + 0.7 * shown);
            size += 0.55 * near;
          }
        }
        if (alpha < 0.012) continue;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, 6.2832);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- motion ---------- */
  var frame = 0;
  function tick() {
    frame = 0;
    px += (tx - px) * EASE; py += (ty - py) * EASE;
    power += (goal - power) * EASE;
    draw();
    var moving = Math.abs(tx - px) > 0.05 || Math.abs(ty - py) > 0.05 || Math.abs(goal - power) > 0.002;
    if (moving) frame = requestAnimationFrame(tick);
    else if (!goal) power = 0;
  }
  function wake() { if (!frame) frame = requestAnimationFrame(tick); }
  function rest() { goal = 0; if (power > 0) wake(); }

  hero.addEventListener('pointermove', function (event) {
    if (event.pointerType === 'touch' || !glow) return;
    var box = hero.getBoundingClientRect();
    tx = event.clientX - box.left; ty = event.clientY - box.top;
    if (power < 0.004 && !goal) { px = tx; py = ty; }       // arrive where the pointer enters
    goal = 1;
    wake();
  });
  hero.addEventListener('pointerleave', rest);
  hero.addEventListener('pointercancel', rest);

  var pending = 0;
  function rebuild() {
    clearTimeout(pending);
    pending = setTimeout(function () {
      if (!glow || !live()) { goal = 0; power = 0; }
      if (build()) draw();
    }, 60);
  }
  if (build()) draw();
  if (window.ResizeObserver) new ResizeObserver(rebuild).observe(hero); else window.addEventListener('resize', rebuild);
  [fine, calm].forEach(function (query) {
    if (query && query.addEventListener) query.addEventListener('change', rebuild);
  });
  if (window.MutationObserver) {
    new MutationObserver(rebuild).observe(root, { attributes: true, attributeFilter: ['data-motion', 'data-contrast'] });
  }
})();

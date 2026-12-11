/* AIMEB – crystal structure in the homepage banner.
   Draws one fragment from assets/structures/<id>.json as a ball-and-stick
   model on a canvas and turns it slowly about the vertical. Each visit shows
   a different structure from _data/structures.yml. Without JavaScript, or if
   the data cannot be loaded, a still image is shown instead.
   Atom positions come from the published crystal structure. Atom sizes and
   colours are schematic: the site's colours, with one size and colour for
   every metal.
   The model is drawn with WebGL as lit spheres and rods, so every overlap is
   resolved for each pixel. Where WebGL 2 is not available it is drawn on a 2D
   canvas instead, back to front; data-renderer="2d" on the figure asks for
   that drawing, for testing.
   scripts/structures/build.py writes the data files. */
(function () {
  'use strict';

  var figure = document.querySelector('[data-structure-viewer]');
  var stage = figure && figure.querySelector('.crystal-stage');
  var canvas = figure && figure.querySelector('canvas');
  if (!stage || !canvas) return;
  var captions = Array.prototype.slice.call(figure.querySelectorAll('[data-structure]'));
  var first = figure.querySelector('[data-structure][data-default]') || captions[0];   // goes with the still image

  var PERIOD = 160;                 // seconds for one full turn
  var TILT = 0.26;                  // radians: the view looks slightly down on the model
  var CAMERA = 6;                   // viewing distance, in model radii
  var FRAME = 1000 / 30;            // the turn is slow, so 30 frames a second is enough
  var FADE = 0.62;                  // how far the back of the model fades into the banner
  var LEVELS = 14;                  // steps of that fade (2D drawing only)
  var HALO = 1.14;                  // dark rim around each atom, as a share of its radius (2D drawing only)
  var STICK = 0.115;                // bond radius in ångström
  var CROWD = 4.2;                  // atoms with many neighbours within this distance (Å) are drawn darker,
  var SHADE = 0.2;                  // by at most this share
  var RADIUS = { metal: 0.68, O: 0.42, N: 0.42, C: 0.38 };   // drawn radius in ångström
  var COLOUR = {                    // defaults; the stylesheet can set --atom-… on the figure
    metal: '#58c1b0', O: '#cf7443', N: '#8697d8', C: '#93a4ad', bg: '#0f2b35'
  };
  var KINDS = ['metal', 'O', 'N', 'C'];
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

  if (!canvas.getContext || !captions.length || !window.fetch || !window.requestAnimationFrame) { showStill(); return; }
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
  var palette = {};
  function readPalette() {
    var style = getComputedStyle(figure);
    palette.bg = rgb(style.getPropertyValue('--hero-bg'), COLOUR.bg);
    palette.metal = rgb(style.getPropertyValue('--atom-metal'), COLOUR.metal);
    palette.O = rgb(style.getPropertyValue('--atom-oxygen'), COLOUR.O);
    palette.N = rgb(style.getPropertyValue('--atom-nitrogen'), COLOUR.N);
    palette.C = rgb(style.getPropertyValue('--atom-carbon'), COLOUR.C);
  }

  /* ---------- model ---------- */
  var count = 0, ax, ay, az, kind, radius;       // atoms: position (Å), kind, drawn radius
  var open;                                      // atoms: 1 in the open, lower where neighbours crowd round
  var bondA, bondB, bondFrom;                    // bonds: the two atoms, and where each half leaves its atom
  var reach = 1, spanX = 1, minY = -1, maxY = 1; // model radius, and its extent over a full turn
  var rx, ry, rz;                                // atom positions in the current view
  var depth, order;                              // drawing order, back to front (2D drawing only)

  function load(data) {
    var a = data.atoms, b = data.bonds, unit = data.unit;
    if (!a || !b || !unit || a.length % 4 || b.length % 2 || !a.length) throw new Error('structure data');
    count = a.length / 4;
    ax = new Float32Array(count); ay = new Float32Array(count); az = new Float32Array(count);
    rx = new Float32Array(count); ry = new Float32Array(count); rz = new Float32Array(count);
    kind = new Uint8Array(count); radius = new Float32Array(count); open = new Float32Array(count);
    var i, j, k;
    reach = 0;
    for (i = 0; i < count; i++) {
      var symbol = data.species[a[4 * i]];
      k = KINDS.indexOf(symbol);
      kind[i] = k < 0 ? 0 : k;
      radius[i] = RADIUS[KINDS[kind[i]]];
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

    /* How crowded each atom is: the inside of a cluster receives less light. */
    var near = new Uint16Array(count), most = 0, least = Infinity;
    for (i = 0; i < count; i++) {
      for (j = i + 1; j < count; j++) {
        var dx = ax[i] - ax[j], dy = ay[i] - ay[j], dz = az[i] - az[j];
        if (dx * dx + dy * dy + dz * dz < CROWD * CROWD) { near[i]++; near[j]++; }
      }
    }
    for (i = 0; i < count; i++) { most = Math.max(most, near[i]); least = Math.min(least, near[i]); }
    for (i = 0; i < count; i++) open[i] = 1 - SHADE * (most > least ? (near[i] - least) / (most - least) : 0);

    /* Extent of the drawing over a full turn, so that it never leaves the stage. */
    spanX = 0; minY = Infinity; maxY = -Infinity;
    for (var step = 0; step < 180; step++) {
      place(step * Math.PI / 90);
      for (i = 0; i < count; i++) {
        var s = reach * CAMERA / (reach * CAMERA - rz[i]), r = radius[i] * HALO * s;
        spanX = Math.max(spanX, Math.abs(rx[i] * s) + r);
        minY = Math.min(minY, ry[i] * s - r);
        maxY = Math.max(maxY, ry[i] * s + r);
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

  var width = 0, height = 0, scale = 1, centreX = 0, centreY = 0, angle = 0;
  function measure() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    var ratio = Math.min(window.devicePixelRatio || 1, 3);
    width = Math.round(w * ratio); height = Math.round(h * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    scale = Math.min(width / (2 * spanX), height / (maxY - minY)) * 0.985;
    centreX = width / 2;
    centreY = height / 2 + scale * (maxY + minY) / 2;
    readPalette();
    return true;
  }

  /* ---------- drawing with WebGL ----------
     Spheres and rods are real geometry with a depth buffer, lit from the
     upper left. The view is the same as in the 2D drawing: a perspective
     from CAMERA model radii away. */
  var VERTEX = [
    '#version 300 es',
    'precision highp float;',
    'layout(location = 0) in vec3 aPoint;',     // a point of the unit sphere, or of the unit rod (z from 0 to 1)
    'layout(location = 1) in vec4 aFrom;',      // centre of the atom or start of the rod; w is the radius
    'layout(location = 2) in vec3 aTo;',        // end of the rod
    'layout(location = 3) in vec4 aTint;',      // colour; a is how open the atom is
    'uniform mat3 uTurn;',                      // model to view
    'uniform vec4 uLens;',                      // x scale, y scale, y shift, eye distance
    'uniform vec2 uRange;',                     // nearest and farthest distance drawn
    'uniform float uRod;',
    'out vec3 vNormal;',
    'out vec3 vPlace;',
    'out vec4 vTint;',
    'void main() {',
    '  vec3 place;',
    '  vec3 normal;',
    '  if (uRod > 0.5) {',
    '    vec3 axis = aTo - aFrom.xyz;',
    '    vec3 dir = normalize(axis);',
    '    vec3 side = normalize(cross(abs(dir.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), dir));',
    '    vec3 up = cross(dir, side);',
    '    normal = side * aPoint.x + up * aPoint.y;',
    '    place = aFrom.xyz + axis * aPoint.z + normal * aFrom.w;',
    '  } else {',
    '    normal = aPoint;',
    '    place = aFrom.xyz + aPoint * aFrom.w;',
    '  }',
    '  vPlace = uTurn * place;',
    '  vNormal = uTurn * normal;',
    '  vTint = aTint;',
    '  float away = uLens.w - vPlace.z;',
    '  float w = away / uLens.w;',
    '  float z = ((uRange.y + uRange.x) * away - 2.0 * uRange.y * uRange.x) / ((uRange.y - uRange.x) * uLens.w);',
    '  gl_Position = vec4(vPlace.x * uLens.x, vPlace.y * uLens.y - uLens.z * w, z, w);',
    '}'
  ].join('\n');
  var FRAGMENT = [
    '#version 300 es',
    'precision highp float;',
    'in vec3 vNormal;',
    'in vec3 vPlace;',
    'in vec4 vTint;',
    'uniform vec4 uLens;',
    'uniform vec3 uGround;',                    // colour of the banner
    'uniform vec2 uFade;',                      // model radius, and how far the back fades
    'out vec4 colour;',
    'void main() {',
    '  vec3 n = normalize(vNormal);',
    '  vec3 eye = normalize(vec3(-vPlace.xy, uLens.w - vPlace.z));',
    '  vec3 key = normalize(vec3(-0.42, 0.62, 0.66));',
    '  float lit = max(dot(n, key), 0.0);',
    '  float fill = 0.5 + 0.5 * dot(n, normalize(vec3(0.62, -0.25, 0.5)));',
    '  float edge = 1.0 - max(dot(n, eye), 0.0);',
    '  vec3 c = vTint.rgb * (0.46 + 0.66 * lit + 0.12 * fill) * vTint.a;',
    '  c *= 1.0 - 0.4 * edge * edge;',
    '  c += vec3(0.24) * pow(max(dot(n, normalize(key + eye)), 0.0), 36.0) * vTint.a;',
    '  float back = clamp((uFade.x - vPlace.z) / (2.0 * uFade.x), 0.0, 1.0);',
    '  colour = vec4(mix(c, uGround, uFade.y * back), 1.0);',
    '}'
  ].join('\n');

  var gl = null, program = null, uniform = {}, ballArray = null, rodArray = null;
  var ballPoints = 0, rodPoints = 0, rods = 0, ballData = null, rodData = null, ballBuffer = null, rodBuffer = null;

  /* A unit sphere and a unit rod. The sphere's triangles wind anticlockwise seen from outside. */
  function sphereMesh(rings, slices) {
    var out = [], i, j;
    function at(ring, slice) {
      var polar = Math.PI * ring / rings, around = 2 * Math.PI * slice / slices;
      return [Math.sin(polar) * Math.cos(around), Math.cos(polar), Math.sin(polar) * Math.sin(around)];
    }
    function push(a, b, c) {
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-12) return;       // at a pole two corners coincide
      if (nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2]) < 0) { var t = b; b = c; c = t; }
      out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    }
    for (i = 0; i < rings; i++) {
      for (j = 0; j < slices; j++) {
        var p = at(i, j), q = at(i + 1, j), r = at(i + 1, j + 1), s = at(i, j + 1);
        push(p, q, r); push(p, r, s);
      }
    }
    return new Float32Array(out);
  }
  function rodMesh(sides) {
    var out = [];
    for (var j = 0; j < sides; j++) {
      var a = 2 * Math.PI * j / sides, b = 2 * Math.PI * (j + 1) / sides;
      var x0 = Math.cos(a), y0 = Math.sin(a), x1 = Math.cos(b), y1 = Math.sin(b);
      out.push(x0, y0, 0, x1, y1, 0, x1, y1, 1, x0, y0, 0, x1, y1, 1, x0, y0, 1);
    }
    return new Float32Array(out);
  }

  function shader(type, source) {
    var s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    return s;
  }
  function instanced(mesh, data) {
    var array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    var sizes = [4, 3, 4], offset = 0;                       // from, to, tint: eleven numbers an instance
    for (var i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, sizes[i], gl.FLOAT, false, 44, offset);
      gl.vertexAttribDivisor(i + 1, 1);
      offset += 4 * sizes[i];
    }
    gl.bindVertexArray(null);
    return { array: array, buffer: buffer };
  }

  /* Positions never change; colours follow the stylesheet. */
  function fillInstances() {
    var i, k, c, o;
    for (i = 0; i < count; i++) {
      c = palette[KINDS[kind[i]]]; o = 11 * i;
      ballData[o] = ax[i]; ballData[o + 1] = ay[i]; ballData[o + 2] = az[i]; ballData[o + 3] = radius[i];
      ballData[o + 7] = c[0] / 255; ballData[o + 8] = c[1] / 255; ballData[o + 9] = c[2] / 255; ballData[o + 10] = open[i];
    }
    for (i = 0; i < bondA.length; i++) {
      for (k = 0; k < 2; k++) {
        var from = k ? bondB[i] : bondA[i], to = k ? bondA[i] : bondB[i];
        c = mix(palette[KINDS[kind[from]]], BLACK, 0.24); o = 11 * (2 * i + k);
        rodData[o] = ax[from]; rodData[o + 1] = ay[from]; rodData[o + 2] = az[from]; rodData[o + 3] = STICK;
        rodData[o + 4] = (ax[from] + ax[to]) / 2; rodData[o + 5] = (ay[from] + ay[to]) / 2; rodData[o + 6] = (az[from] + az[to]) / 2;
        rodData[o + 7] = c[0] / 255; rodData[o + 8] = c[1] / 255; rodData[o + 9] = c[2] / 255; rodData[o + 10] = open[from];
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, ballBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ballData);
    gl.bindBuffer(gl.ARRAY_BUFFER, rodBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, rodData);
  }

  function startGL() {
    program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'program');
    ['uTurn', 'uLens', 'uRange', 'uRod', 'uGround', 'uFade'].forEach(function (name) {
      uniform[name] = gl.getUniformLocation(program, name);
    });
    var ball = sphereMesh(20, 32), rod = rodMesh(14);
    ballPoints = ball.length / 3; rodPoints = rod.length / 3; rods = 2 * bondA.length;
    ballData = new Float32Array(11 * count); rodData = new Float32Array(11 * rods);
    var made = instanced(ball, ballData); ballArray = made.array; ballBuffer = made.buffer;
    made = instanced(rod, rodData); rodArray = made.array; rodBuffer = made.buffer;
  }

  function fitGL() {
    if (!measure()) return false;
    fillInstances();
    return true;
  }

  function drawGL() {
    if (!width || gl.isContextLost()) return;
    var c = Math.cos(angle), s = Math.sin(angle), eye = reach * CAMERA;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniformMatrix3fv(uniform.uTurn, false, [c, s * sinT, -s * cosT, 0, cosT, sinT, s, -c * sinT, c * cosT]);
    gl.uniform4f(uniform.uLens, 2 * scale / width, 2 * scale / height, scale * (maxY + minY) / height, eye);
    gl.uniform2f(uniform.uRange, eye - 1.25 * reach, eye + 1.25 * reach);
    gl.uniform3f(uniform.uGround, palette.bg[0] / 255, palette.bg[1] / 255, palette.bg[2] / 255);
    gl.uniform2f(uniform.uFade, reach, FADE);

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.uniform1f(uniform.uRod, 0);
    gl.bindVertexArray(ballArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, ballPoints, count);
    gl.uniform1f(uniform.uRod, 1);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(rodArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, rodPoints, rods);

    gl.bindVertexArray(null);
  }

  /* ---------- drawing on a 2D canvas, back to front ---------- */
  var ctx = null, balls = [], sticks = [], ballSize = [];

  function fit2D() {
    if (!measure()) return false;
    /* One picture of each kind of atom at each depth, scaled as it is drawn. */
    var nearest = CAMERA / (CAMERA - 1);
    balls = []; sticks = []; ballSize = [];
    KINDS.forEach(function (name, k) {
      var base = palette[name];
      var r = Math.max(2, RADIUS[name] * scale * nearest), size = Math.ceil(2 * r * HALO) + 2, mid = size / 2;
      ballSize[k] = size / (2 * r * HALO);
      balls[k] = []; sticks[k] = [];
      for (var level = 0; level < LEVELS; level++) {
        var far = FADE * level / (LEVELS - 1);
        var sprite = document.createElement('canvas');
        sprite.width = sprite.height = size;
        var g = sprite.getContext('2d');
        g.fillStyle = css(palette.bg, 0.7);
        g.beginPath(); g.arc(mid, mid, r * HALO, 0, 2 * Math.PI); g.fill();
        var shade = g.createRadialGradient(mid - 0.34 * r, mid - 0.38 * r, 0.04 * r, mid, mid, r);
        shade.addColorStop(0, css(mix(mix(base, WHITE, 0.34), palette.bg, far)));
        shade.addColorStop(0.5, css(mix(base, palette.bg, far)));
        shade.addColorStop(1, css(mix(mix(base, BLACK, 0.4), palette.bg, far)));
        g.fillStyle = shade;
        g.beginPath(); g.arc(mid, mid, r, 0, 2 * Math.PI); g.fill();
        balls[k][level] = sprite;
        sticks[k][level] = css(mix(mix(base, BLACK, 0.24), palette.bg, far));
      }
    });
    return true;
  }

  function draw2D() {
    if (!width) return;
    place(angle);
    var eye = reach * CAMERA, bonds = bondA.length, i, j;
    for (i = 0; i < count; i++) depth[i] = rz[i];
    for (i = 0; i < bonds; i++) {
      var za = rz[bondA[i]], zb = rz[bondB[i]];
      depth[count + 2 * i] = za + (zb - za) * (bondFrom[2 * i] + 0.5) / 2;
      depth[count + 2 * i + 1] = zb + (za - zb) * (bondFrom[2 * i + 1] + 0.5) / 2;
    }
    order.sort(function (p, q) { return depth[p] - depth[q]; });

    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'butt';
    for (j = 0; j < order.length; j++) {
      var item = order[j], z = depth[item];
      var level = Math.round((reach - z) / (2 * reach) * (LEVELS - 1));
      level = level < 0 ? 0 : level >= LEVELS ? LEVELS - 1 : level;
      if (item < count) {
        var s = eye / (eye - z), half = radius[item] * HALO * scale * s * ballSize[kind[item]];
        ctx.drawImage(balls[kind[item]][level], centreX + rx[item] * s * scale - half, centreY - ry[item] * s * scale - half, 2 * half, 2 * half);
      } else {
        var bond = (item - count) >> 1, end = (item - count) & 1;
        var from = end ? bondB[bond] : bondA[bond], to = end ? bondA[bond] : bondB[bond];
        var f = bondFrom[2 * bond + end], g = 0.51;
        var x0 = rx[from] + (rx[to] - rx[from]) * f, y0 = ry[from] + (ry[to] - ry[from]) * f, z0 = rz[from] + (rz[to] - rz[from]) * f;
        var x1 = rx[from] + (rx[to] - rx[from]) * g, y1 = ry[from] + (ry[to] - ry[from]) * g, z1 = rz[from] + (rz[to] - rz[from]) * g;
        var s0 = eye / (eye - z0), s1 = eye / (eye - z1);
        ctx.strokeStyle = sticks[kind[from]][level];
        ctx.lineWidth = Math.max(1, 2 * STICK * scale * (s0 + s1) / 2);
        ctx.beginPath();
        ctx.moveTo(centreX + x0 * s0 * scale, centreY - y0 * s0 * scale);
        ctx.lineTo(centreX + x1 * s1 * scale, centreY - y1 * s1 * scale);
        ctx.stroke();
      }
    }
  }

  /* ---------- which way to draw ---------- */
  var fit = null, draw = null;
  function use2D() {
    if (gl) {                                   // a canvas keeps its first kind of context: start a new one
      var fresh = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(fresh, canvas);
      canvas = fresh;
      gl = null;
    }
    ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    canvas.setAttribute('data-renderer', '2d');
    fit = fit2D; draw = draw2D;
  }
  function start() {
    try {
      if (figure.getAttribute('data-renderer') === '2d') throw new Error('2d asked for');
      /* A browser that could only draw this without a graphics card gets the 2D drawing, which is lighter. */
      gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
      if (!gl) throw new Error('webgl2');
      startGL();
      canvas.setAttribute('data-renderer', 'webgl');
      fit = fitGL; draw = drawGL;
      canvas.addEventListener('webglcontextlost', function (event) { event.preventDefault(); });
      canvas.addEventListener('webglcontextrestored', function () {
        try { startGL(); resize(); } catch (e) { use2D(); resize(); }
      });
    } catch (e) {
      use2D();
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
    start();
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

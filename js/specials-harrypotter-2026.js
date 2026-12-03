(function () {
  'use strict';

  var root = document.querySelector('.l-hp26');
  if (!root) return;

  var START = new Date(root.getAttribute('data-hp26-start')).getTime();
  var END = new Date(root.getAttribute('data-hp26-end')).getTime();
  var API = root.getAttribute('data-hp26-api');
  var COUNTRY = root.getAttribute('data-hp26-country') || 'SG';
  var HOUR = 3600000;
  var DAY = 24 * HOUR;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Server time (SGT): offset from the Date header of a same-origin HEAD request ----------
  var clockOffset = 0;
  function now() { return Date.now() + clockOffset; }

  // local testing only: ?now=2026-12-10T12:00:00+08:00
  var isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var params = new URLSearchParams(location.search);
  var testNow = isLocal && params.get('now');

  function syncServerTime() {
    if (testNow && !isNaN(Date.parse(testNow))) { clockOffset = Date.parse(testNow) - Date.now(); return Promise.resolve(); }
    if (!window.fetch) return Promise.resolve();
    return fetch(location.href, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' })
      .then(function (res) {
        var d = Date.parse(res.headers.get('Date') || '');
        if (!isNaN(d)) clockOffset = d - Date.now();
      })
      .catch(function () { /* keep device clock */ });
  }

  function phase() {
    var t = now();
    if (t < START) return 'before';
    if (t > END) return 'closed';
    return 'open';
  }

  // ---------- Countdown: days left, hours when under 1 day ----------
  var lastPhase = null;

  function renderCountdown() {
    var p = phase();
    var left = END - now();
    var num, unit;
    if (left >= DAY) {
      num = Math.floor(left / DAY);
      unit = num === 1 ? 'day left to pre-order' : 'days left to pre-order';
    } else {
      num = Math.max(1, Math.ceil(left / HOUR));
      unit = num === 1 ? 'hour left to pre-order' : 'hours left to pre-order';
    }

    root.querySelectorAll('[data-hp26-countdown]').forEach(function (el) {
      var open = el.querySelector('[data-hp26-countdown-open]');
      var before = el.querySelector('[data-hp26-countdown-before]');
      var closed = el.querySelector('[data-hp26-countdown-closed]');
      if (open) open.hidden = p !== 'open';
      if (before) before.hidden = p !== 'before';
      if (closed) closed.hidden = p !== 'closed' || (closed.querySelector('[data-hp26-cup-winner]') && !closed.querySelector('[data-hp26-cup-winner]').textContent);
      if (p === 'open') {
        el.querySelector('[data-hp26-countdown-num]').textContent = num;
        el.querySelector('[data-hp26-countdown-unit]').textContent = unit;
      }
    });

    var badge = root.querySelector('[data-hp26-closed-badge]');
    if (badge) badge.hidden = p !== 'closed';
    root.classList.toggle('is-closed', p === 'closed');

    if (lastPhase && lastPhase !== p) loadCup();
    lastPhase = p;
  }

  // ---------- House Cup (SG API, separate from JP) ----------
  var cup = root.querySelector('[data-hp26-cup]');
  var houseCup = root.querySelector('[data-hp26-housecup]');
  // Plan B = no ranking (Figma 574:14401 / 580:329): forced by data-hp26-cup-plan="b" (or ?plan=b on localhost), or used when the first API load fails
  var planB = root.getAttribute('data-hp26-cup-plan') === 'b' || (isLocal && params.get('plan') === 'b');
  function usePlanB() {
    if (houseCup) houseCup.classList.add('is-planb');
    if (cup) cup.hidden = true;
    var frame = houseCup && houseCup.querySelector('[data-hp26-frame]');
    if (frame) drawFrame(frame);
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  }
  var cupLoaded = false;
  var cupTimer = null;
  var ORD = { 1: '1st', 2: '2nd', 3: '3rd' };
  function ordinal(n) { return ORD[n] || n + 'th'; }

  // % stays at 0 until the House Cup scrolls into view, then counts up (JP: 2.2s power2.out)
  var cupInView = reduceMotion || !('IntersectionObserver' in window);
  function countUp(el, to, dur) {
    el.setAttribute('data-to', to);
    if (!cupInView) return;
    var from = parseInt(el.textContent, 10) || 0;
    if (from === to || reduceMotion) { el.textContent = to; return; }
    var t0 = performance.now();
    dur = dur || 1200;
    (function step(t) {
      var k = Math.min(1, (t - t0) / dur);
      var e = 1 - Math.pow(1 - k, 2);
      el.textContent = Math.round(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  // Colour bar (same as JP OES-5954): each house's segment width = its % of the total (all 0 → 25% each).
  // It starts at 0 and grows with the count-up (2.2s) when the cup scrolls into view, then follows updates (1.2s).
  var cupBar = null;
  var cupSegs = cup ? Array.prototype.slice.call(cup.querySelectorAll('[data-hp26-cup-seg]')) : [];
  function setCupBar(dur) {
    if (!cupBar) return;
    cupSegs.forEach(function (seg) {
      seg.style.transition = dur && !reduceMotion ? 'width ' + dur + 'ms cubic-bezier(.25,.46,.45,.94)' : 'none';
      seg.style.width = (cupBar[seg.getAttribute('data-hp26-cup-seg')] || 0) + '%';
    });
  }
  if (!cupInView) cupSegs.forEach(function (seg) { seg.style.width = '0%'; });

  function renderCup(rankings) {
    var list = cup.querySelector('[data-hp26-cup-list]');
    var rows = Array.prototype.slice.call(list.querySelectorAll('[data-hp26-cup-row]'));
    var before = rows.map(function (r) { return r.getBoundingClientRect().top; });

    // Same as JP: rank is computed here from the raw percentage (the API's rank is not used),
    // dense ranking = ties share a rank and the next rank does not skip (50, 50, 0, 0 → 1, 1, 2, 2).
    // Ties keep the API order. SG spec: display the % as a whole number.
    var items = rankings.filter(function (r) { return list.querySelector('[data-hp26-cup-row="' + r.id + '"]'); })
      .map(function (r, i) {
        var raw = Number(r.percentage);
        raw = isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
        return { id: r.id, raw: raw, idx: i, pct: Math.round(raw) };
      })
      .sort(function (a, b) { return (b.raw - a.raw) || (a.idx - b.idx); });
    var dense = 0, prev = null;
    items.forEach(function (it) {
      if (it.raw !== prev) { dense++; prev = it.raw; }
      it.rank = dense;
    });

    var sum = items.reduce(function (a, it) { return a + it.raw; }, 0);
    cupBar = {};
    items.forEach(function (it) { cupBar[it.id] = sum > 0 ? it.raw / sum * 100 : 25; });
    if (cupInView) setCupBar(1200);

    items.forEach(function (it, i) {
      var row = list.querySelector('[data-hp26-cup-row="' + it.id + '"]');
      row.style.order = i + 1;
      row.querySelector('[data-hp26-cup-rank]').textContent = ordinal(it.rank);
      countUp(row.querySelector('[data-hp26-cup-value]'), it.pct);
      row.querySelector('[data-hp26-cup-pct]').classList.toggle('hp26-gold-text', it.rank === 1 && it.raw > 0);
    });

    // FLIP: slide rows from their old position to the new one
    if (!reduceMotion && rows[0] && rows[0].animate) {
      rows.forEach(function (r, i) {
        var dy = before[i] - r.getBoundingClientRect().top;
        if (Math.abs(dy) > 1) r.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.65,0,.35,1)' });
      });
    }

    // Winner (ties: all houses ranked 1st)
    var winners = items.filter(function (it) { return it.rank === 1 && it.raw > 0; }).map(function (it) {
      var row = list.querySelector('[data-hp26-cup-row="' + it.id + '"]');
      return row.querySelector('.flex-1').textContent;
    });
    var winEl = cup.querySelector('[data-hp26-cup-winner]');
    if (winEl) winEl.textContent = winners.join(' & ');
  }

  function scheduleCup(sec) {
    clearTimeout(cupTimer);
    if (phase() === 'closed' && cupLoaded) return; // result is final
    cupTimer = setTimeout(loadCup, Math.min(sec || 60, 60) * 1000);
  }

  function loadCup() {
    if (planB) return;
    if (!cup || !API || !window.fetch) { usePlanB(); return; }
    // SG campaign API: GET with X- headers (CORS preflight allowed for www.owndays.com), no cookies.
    // Response: { result: { phase, serverTime, startAt, endAt, ranking: [{ house, rank, percentage }], updatedAt }, status }
    fetch(API, {
      cache: 'no-store',
      headers: {
        'Accept': 'application/json',
        'X-Api-Client': 'desktop',
        'X-Client-Org': 'owndays',
        'X-Country-Code': COUNTRY
      }
    })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        var result = (json && json.result) || {};
        var ranking = Array.isArray(result.ranking) ? result.ranking : [];
        if (!ranking.length) throw new Error('no ranking');
        renderCup(ranking.map(function (r) {
          return { id: String(r.house || '').toLowerCase(), percentage: r.percentage };
        }));
        if (!cupLoaded) {
          cupLoaded = true;
          cup.setAttribute('data-state', 'ready');
          cup.removeAttribute('aria-busy');
        }
        renderCountdown();
        scheduleCup(60);
      })
      .catch(function (err) {
        console.warn('[hp26] House Cup load failed:', err.message);
        // first load failed → Plan B (no ranking); later failures keep the last values
        if (!cupLoaded) { usePlanB(); return; }
        scheduleCup(60);
      });
  }

  // ---------- Gold card frame (concave corners, drawn at the real size) ----------
  var frameId = 0;
  function drawFrame(el) {
    var w = el.clientWidth, h = el.clientHeight, r = 19.42;
    if (!w || !h) return;
    var id = el.getAttribute('data-hp26-frame-id') || ('hp26-frame-' + (++frameId));
    el.setAttribute('data-hp26-frame-id', id);
    var d = 'M' + (w - .5) + ' ' + (h - r) + 'V' + r + 'A' + r + ' ' + r + ' 0 0 1 ' + (w - r) + ' .5' +
      'H' + r + 'A' + r + ' ' + r + ' 0 0 1 .5 ' + r + 'V' + (h - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + (h - .5) +
      'H' + (w - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (w - .5) + ' ' + (h - r) + 'Z';
    el.innerHTML = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" fill="none" style="display:block;overflow:visible">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="' + w + '" y2="0" gradientUnits="userSpaceOnUse">' +
      '<stop stop-color="#E7C070"/><stop offset=".1346" stop-color="#B3812A"/><stop offset=".2788" stop-color="#D99E38"/><stop offset=".4087" stop-color="#E7C470"/>' +
      '<stop offset=".5673" stop-color="#F7E486"/><stop offset=".7212" stop-color="#B3812A"/><stop offset=".851" stop-color="#F7E486"/><stop offset="1" stop-color="#D09D43"/></linearGradient></defs>' +
      '<path d="' + d + '" stroke="url(#' + id + ')" stroke-miterlimit="10"/></svg>';
  }
  var frames = root.querySelectorAll('[data-hp26-frame]');
  frames.forEach(drawFrame);
  if ('ResizeObserver' in window) {
    var fro = new ResizeObserver(function (entries) { entries.forEach(function (e) { drawFrame(e.target); }); });
    frames.forEach(function (f) { fro.observe(f); });
  }

  if (cup && !cupInView) {
    var cupIO = new IntersectionObserver(function (en) {
      if (!en[0].isIntersecting) return;
      cupIO.disconnect();
      cupInView = true;
      setCupBar(2200);
      cup.querySelectorAll('[data-hp26-cup-value][data-to]').forEach(function (v) { countUp(v, parseInt(v.getAttribute('data-to'), 10) || 0, 2200); });
    }, { rootMargin: '0px 0px -20% 0px' });
    cupIO.observe(cup);
  }

  // ---------- Motion (same recipes and values as the JP page specials-harry-potter-3rd.js) ----------
  var gsap = window.gsap, ST = window.ScrollTrigger;
  var heroBg = root.querySelector('[data-hp26-hero-bg]');

  if (!gsap || !ST || reduceMotion) {
    root.classList.add('hp26-ready');
  } else {
    gsap.registerPlugin(ST);
    ST.config({ ignoreMobileResize: true });
    gsap.ticker.lagSmoothing(500, 33);
    var trig = function (el, start) { return { trigger: el, start: start || 'top 90%', once: true }; };
    var kids = function (el) { return el.hasAttribute('data-hp26-stagger') || el.getAttribute('data-hp26-anim') !== 'up' ? Array.prototype.slice.call(el.children) : [el]; };

    root.querySelectorAll('[data-hp26-anim]').forEach(function (el) {
      var type = el.getAttribute('data-hp26-anim');
      if (type === 'qp') {
        // prologue: opacity0 y20 blur4 → 2.6s expo.out, stagger .2
        gsap.fromTo(kids(el), { opacity: 0, y: 20, filter: 'blur(4px)' }, {
          opacity: 1, y: 0, filter: 'blur(0px)', duration: 2.6, ease: 'expo.out', stagger: 0.2, delay: 0.35,
          clearProps: 'opacity,filter,transform', scrollTrigger: trig(el, 'top 95%')
        });
      } else if (type === 'text') {
        gsap.fromTo(kids(el), { opacity: 0, y: 24 }, {
          opacity: 1, y: 0, duration: 1.4, ease: 'power3.out', force3D: true, stagger: 0.12, delay: 0.1,
          clearProps: 'opacity,transform', scrollTrigger: trig(el)
        });
      } else if (type === 'up') {
        gsap.fromTo(kids(el), { y: 46, opacity: 0 }, {
          y: 0, opacity: 1, duration: 1.15, ease: 'power3.out', stagger: 0.12,
          clearProps: 'opacity,transform', scrollTrigger: trig(el)
        });
      } else if (type === 'card') {
        // cards: opacity0 scale.9 y20 x±10 blur4 (origin toward the opposite side) → 2.6s expo.out; full-width card grows from the centre
        var parent = el.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect();
        var full = r.width > parent.width * 0.75;
        var col = full ? 0 : (r.left - parent.left > parent.width * 0.25 ? 1 : 0);
        gsap.fromTo(el, {
          opacity: 0, scale: 0.9, y: 20, x: full ? 0 : (col ? -10 : 10), filter: 'blur(4px)',
          transformOrigin: full ? 'center center' : (col ? 'left center' : 'right center')
        }, {
          opacity: 1, scale: 1, y: 0, x: 0, filter: 'blur(0px)', duration: 2.6, ease: 'expo.out',
          delay: 0.55 + col * 0.2, clearProps: 'opacity,filter,transform', scrollTrigger: trig(el, 'top 85%')
        });
      }
    });

    if (heroBg) {
      root.classList.add('hp26-ready');
      gsap.set(heroBg, { opacity: 0 });
      heroDissolve(heroBg, heroBg.querySelector('img'));
    }
    window.addEventListener('load', function () { ST.refresh(); });
  }

  // ---------- Hero: WebGL dissolve (JP hero shader: dark patches lift by noise + focus pull 4px → 0) ----------
  function heroFade() {
    gsap.fromTo(heroBg, { opacity: 0 }, { opacity: 1, duration: 1.7, ease: 'power1.out' });
  }

  function heroDissolve(wrap, img) {
    var noiseUrl = root.getAttribute('data-hp26-noise');
    var ready = function () {
      if (!window.fetch || !window.createImageBitmap) { heroFade(); return; }
      var r = img.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var tw = Math.max(1, Math.min(img.naturalWidth, Math.ceil(r.width * dpr)));
      Promise.all([
        createImageBitmap(img, { resizeWidth: tw, resizeHeight: Math.max(1, Math.round(tw * img.naturalHeight / img.naturalWidth)), resizeQuality: 'high', premultiplyAlpha: 'none' }),
        fetch(noiseUrl, { mode: 'cors' }).then(function (res) { return res.blob(); }).then(function (b) { return createImageBitmap(b); })
      ]).then(function (bmps) { play(bmps[0], bmps[1], r, dpr); }, function (e) { console.warn('[hp26] hero dissolve fallback:', e); heroFade(); });
    };

    function play(bmp, noise, rect, dpr) {
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      var gl = canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: false });
      if (!gl) { heroFade(); return; }
      var vs = 'attribute vec2 p;varying vec2 vUv;void main(){vUv=p*.5+.5;vUv.y=1.-vUv.y;gl_Position=vec4(p,0.,1.);}';
      var fs = [
        'precision mediump float;',
        'uniform sampler2D uTexture;uniform sampler2D uNoiseMap;uniform vec2 uTexel;',
        'uniform float uIntroProgress;uniform float uOpacity;uniform float uBlur;',
        'varying vec2 vUv;',
        'vec4 tp(vec2 p,float w){vec4 c=texture2D(uTexture,p);return vec4(c.rgb*c.a,c.a)*w;}',
        'vec4 tex(vec2 p){vec2 o=uTexel*uBlur;vec4 s=tp(p,4.)+tp(p+vec2(o.x,0.),2.)+tp(p-vec2(o.x,0.),2.)+tp(p+vec2(0.,o.y),2.)+tp(p-vec2(0.,o.y),2.)+tp(p+o,1.)+tp(p-o,1.)+tp(p+vec2(o.x,-o.y),1.)+tp(p+vec2(-o.x,o.y),1.);return vec4(s.rgb/max(s.a,1e-4),s.a/16.);}',
        'void main(){',
        '  float zoom = 0.96 + 0.04 * uIntroProgress;',
        '  vec2 uv = (vUv - .5) / zoom + .5;',
        '  vec4 image = tex(uv);',
        '  float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);',
        '  float n = texture2D(uNoiseMap, vUv * 0.8).r;',
        '  float w = mix(vUv.x * 0.55 + (1.0 - vUv.y) * 0.45, n, 0.78);',
        '  float shade = 1.0;',
        '  for (int i = 0; i < 3; i++) {',
        '    float fi = float(i);',
        '    float pi = clamp((uIntroProgress - fi * 0.14) / 0.72, 0.0, 1.0);',
        '    float front = pi * 1.35 - 0.15;',
        '    float cover = 1.0 - smoothstep(front - 0.12, front + 0.12, w);',
        '    shade *= 1.0 - (0.62 - fi * 0.08) * (1.0 - cover);',
        '  }',
        '  gl_FragColor = vec4(image.rgb * shade, inside) * uOpacity;',
        '}'
      ].join('\n');
      var sh = function (type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      var pg = gl.createProgram();
      gl.attachShader(pg, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(pg);
      if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) { heroFade(); return; }
      gl.useProgram(pg);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(pg, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      [bmp, noise].forEach(function (src, unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      });
      gl.uniform1i(gl.getUniformLocation(pg, 'uTexture'), 0);
      gl.uniform1i(gl.getUniformLocation(pg, 'uNoiseMap'), 1);
      gl.uniform2f(gl.getUniformLocation(pg, 'uTexel'), 1 / canvas.width, 1 / canvas.height);
      var uIntro = gl.getUniformLocation(pg, 'uIntroProgress'), uOp = gl.getUniformLocation(pg, 'uOpacity'), uBlur = gl.getUniformLocation(pg, 'uBlur');
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      var st = { intro: 0, op: 0, blur: 4 };
      var draw = function () {
        gl.uniform1f(uIntro, st.intro);
        gl.uniform1f(uOp, st.op);
        gl.uniform1f(uBlur, st.blur * dpr);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      draw();
      canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;';
      wrap.style.position = 'relative';
      wrap.appendChild(canvas);
      img.style.visibility = 'hidden';
      gsap.set(wrap, { opacity: 1 });
      gsap.timeline({ onUpdate: draw, onComplete: function () {
        // done → back to the sharp <img>
        canvas.remove();
        img.style.visibility = '';
        var ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
      } })
        .to(st, { op: 1, duration: 1.2, ease: 'power2.out' }, 0)
        .to(st, { intro: 1, duration: 2.2, ease: 'sine.out' }, 0.05)
        .to(st, { blur: 0, duration: 2.2, ease: 'power2.out' }, 0);
    }

    if (img.complete && img.naturalWidth) ready(); else img.addEventListener('load', ready, { once: true });
  }

  // ---------- Init ----------
  if (planB) usePlanB();
  renderCountdown();
  syncServerTime().then(function () {
    renderCountdown();
    loadCup();
  });
  setInterval(renderCountdown, 30000);
})();

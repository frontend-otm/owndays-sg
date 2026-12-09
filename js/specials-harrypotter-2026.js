(function () {
  'use strict';

  var root = document.querySelector('.l-hp26');
  if (!root) return;

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Model tabs (one tablist per house) ----------
  root.querySelectorAll('[role="tablist"]').forEach(function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[data-hp26-tab]'));
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if (panel) panel.hidden = !on;
      });
      if (focus) tab.focus();
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    }
    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { select(tab, false); });
      tab.addEventListener('keydown', function (e) {
        var k = e.key, n = null;
        if (k === 'ArrowRight' || k === 'ArrowDown') n = tabs[(i + 1) % tabs.length];
        else if (k === 'ArrowLeft' || k === 'ArrowUp') n = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (k === 'Home') n = tabs[0];
        else if (k === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); select(n, true); }
      });
    });
  });

  // ---------- Gallery: thumb → main image ----------
  root.querySelectorAll('[data-hp26-gallery]').forEach(function (gallery) {
    var main = gallery.querySelector('[data-hp26-gallery-main]');
    var thumbs = Array.prototype.slice.call(gallery.querySelectorAll('.hp26-gallery__thumb'));
    thumbs.forEach(function (thumb) {
      thumb.addEventListener('click', function () {
        var src = thumb.querySelector('img').getAttribute('src');
        thumbs.forEach(function (t) { t.setAttribute('aria-pressed', t === thumb ? 'true' : 'false'); });
        if (main.getAttribute('src') !== src) {
          main.removeAttribute('width');
          main.removeAttribute('height');
          main.setAttribute('src', src);
        }
      });
    });
  });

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

})();

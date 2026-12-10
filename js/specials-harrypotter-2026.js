(function () {
  'use strict';

  var root = document.querySelector('.l-hp26');
  if (!root) return;

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var EASE = 'cubic-bezier(.4, 0, .2, 1)';
  function animate(el, frames, ms) {
    if (reduceMotion || !el.animate) return Promise.resolve();
    return el.animate(frames, { duration: ms, easing: EASE }).finished.catch(function () {});
  }

  // ---------- Smooth anchor scroll (CMS header is fixed after scrolling) ----------
  // SG CMS header: .l-header (Blade) or #header (Next.js); fixed after scrolling

  function siteHeader() {
    var h = document.querySelector('.l-header, #header');
    if (h) return h;
    var els = document.elementsFromPoint ? document.elementsFromPoint(window.innerWidth / 2, 1) : [];
    var best = null, bestBottom = 0;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (root.contains(el)) continue;
      var pos = getComputedStyle(el).position;
      if (pos !== 'fixed' && pos !== 'sticky') continue;
      var r = el.getBoundingClientRect();
      if (r.top > 1 || r.height <= 0 || r.height > 200) continue; // skip full-screen overlays (menu drawer)
      if (r.bottom > bestBottom) { best = el; bestBottom = r.bottom; }
    }
    return best;
  }
  
  // Mobile / tablet (< 1024px): SG header is a fixed 58px bar
  var SP_HEADER_H = 58;
  var spMq = window.matchMedia('(max-width: 1023px)');
  function headerBottom() {
    if (spMq.matches) return SP_HEADER_H;
    var header = siteHeader();
    return header ? Math.max(0, Math.round(header.getBoundingClientRect().bottom)) : 0;
  }

  var stickyNav = root.querySelector('[data-hp26-sticky-nav]');
  function headerOffset(target) {
    var h = headerBottom();
    // target inside the house group -> the sticky house nav also covers it
    if (target && stickyNav && target !== stickyNav && stickyNav.parentElement.contains(target)) h += stickyNav.offsetHeight;
    return h;
  }
  function targetTop(target) {
    return Math.max(0, target.getBoundingClientRect().top + window.pageYOffset - headerOffset(target));
  }
  // Sticky house nav sits right under the site header (its height changes when it turns fixed)
  (function () {
    var last = -1, ticking = false;
    function sync() {
      ticking = false;
      var h = headerBottom();
      if (h !== last) { last = h; root.style.setProperty('--hp26-hh', h + 'px'); }
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(sync); } }, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  })();
  function scrollToTarget(target, smooth, noFocus) {
    var behavior = smooth && !reduceMotion ? 'smooth' : 'auto';
    window.scrollTo({ top: targetTop(target), behavior: behavior });
    // correct once scrolling stops (lazy images / header changing state)
    var settle = function () {
      window.removeEventListener('scrollend', settle);
      if (Math.abs(target.getBoundingClientRect().top - headerOffset(target)) > 2) {
        window.scrollTo({ top: targetTop(target), behavior: behavior });
      }
    };
    if ('onscrollend' in window) window.addEventListener('scrollend', settle);
    else setTimeout(settle, 1000);
    if (noFocus) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }
  root.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      var target = document.getElementById(link.getAttribute('href').slice(1));
      if (!target) return;
      e.preventDefault();
      // the nav is already pinned when stuck: jump to the start of the house group instead
      if (target === stickyNav) target = stickyNav.parentElement;
      scrollToTarget(target, true);
      history.replaceState(null, '', link.getAttribute('href'));
    });
  });
  if (location.hash) {
    var initial = document.getElementById(location.hash.slice(1));
    if (initial && root.contains(initial)) {
      window.addEventListener('load', function () { scrollToTarget(initial, false, true); });
    }
  }

  // ---------- Floating menu + TOP button: shown after the hero, floating hidden at the page end ----------
  (function () {
    var floating = root.querySelector('[data-hp26-floating]');
    var topBtn = root.querySelector('[data-hp26-top]');
    var hero = root.querySelector('section');
    if (topBtn) {
      topBtn.hidden = false;
      topBtn.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    }
    var ticking = false;
    function update() {
      ticking = false;
      var pastHero = hero ? hero.getBoundingClientRect().bottom < 0 : window.pageYOffset > 300;
      if (floating) {
        var atEnd = root.getBoundingClientRect().bottom - floating.offsetHeight < window.innerHeight;
        var show = pastHero && !atEnd;
        floating.classList.toggle('is-visible', show);
        if (show) floating.removeAttribute('inert'); else floating.setAttribute('inert', '');
      }
      if (topBtn) topBtn.classList.toggle('is-visible', window.pageYOffset > 300);
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener('resize', update);
    update();
  })();

  // ---------- Model tabs (one tablist per house): fade + slide, height eases ----------
  root.querySelectorAll('[role="tablist"]').forEach(function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[data-hp26-tab]'));
    var token = 0;
    function panelOf(t) { return document.getElementById(t.getAttribute('aria-controls')); }
    function select(tab, focus) {
      var current = tabs.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; })[0];
      if (focus) tab.focus();
      if (current === tab) return;
      // bring the tab bar up under the header first, then show the new panel
      if (Math.abs(list.getBoundingClientRect().top - headerOffset()) > 2) scrollToTarget(list, true, true);
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
      var from = panelOf(current), to = panelOf(tab), wrap = to.parentElement;
      var my = ++token, h0 = wrap.offsetHeight;
      animate(from, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-8px)' }], 180).then(function () {
        if (my !== token) return;
        tabs.forEach(function (t) { panelOf(t).hidden = t !== tab; });
        // anything in the new panel still waiting for its scroll reveal: show it now
        if (window.gsap) window.gsap.set(to.querySelectorAll('[data-hp26-anim], [data-hp26-anim] > *'), { clearProps: 'opacity,transform,filter' });
        var h1 = wrap.offsetHeight;
        wrap.style.overflow = 'hidden';
        Promise.all([
          animate(wrap, [{ height: h0 + 'px' }, { height: h1 + 'px' }], 360),
          animate(to, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], 360)
        ]).then(function () {
          if (my === token) wrap.style.overflow = '';
          if (window.ScrollTrigger) window.ScrollTrigger.refresh();
        });
      });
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

  // ---------- Gallery: decode the new image first, then crossfade ----------
  root.querySelectorAll('[data-hp26-gallery]').forEach(function (gallery) {
    var main = gallery.querySelector('[data-hp26-gallery-main]');
    var thumbs = Array.prototype.slice.call(gallery.querySelectorAll('.hp26-gallery__thumb'));
    var token = 0;
    thumbs.forEach(function (thumb) {
      thumb.addEventListener('click', function () {
        var src = thumb.querySelector('img').getAttribute('src');
        thumbs.forEach(function (t) { t.setAttribute('aria-pressed', t === thumb ? 'true' : 'false'); });
        if (main.getAttribute('src') === src) return;
        var my = ++token, img = new Image();
        img.src = src;
        var ready = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
        Promise.all([ready, animate(main, [{ opacity: 1 }, { opacity: 0 }], 150)]).then(function () {
          if (my !== token) return;
          main.removeAttribute('width');
          main.removeAttribute('height');
          main.setAttribute('src', src);
          animate(main, [{ opacity: 0 }, { opacity: 1 }], 300);
        });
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
    // column of an item within its row (PC 3 columns = 0,1,2 / SP stacked = 0) → left-to-right delay
    var colIndex = function (el) {
      var li = el.closest('li');
      if (!li || !li.parentElement) return 0;
      var sibs = Array.prototype.slice.call(li.parentElement.children);
      return sibs.filter(function (x) { return x.offsetTop === li.offsetTop; }).indexOf(li);
    };
    var kids = function (el) { return el.hasAttribute('data-hp26-stagger') || el.getAttribute('data-hp26-anim') !== 'up' ? Array.prototype.slice.call(el.children) : [el]; };

    root.querySelectorAll('[data-hp26-anim]').forEach(function (el) {
      var type = el.getAttribute('data-hp26-anim');
      if (type === 'qp') {
        // prologue: opacity0 y20 blur4 → 2.6s expo.out, stagger .2
        var qd = el.hasAttribute('data-hp26-delay') ? parseFloat(el.getAttribute('data-hp26-delay')) + colIndex(el) * 0.2 + 0.15 : 0.35;
        gsap.fromTo(kids(el), { opacity: 0, y: 20, filter: 'blur(4px)' }, {
          opacity: 1, y: 0, filter: 'blur(0px)', duration: 2.6, ease: 'expo.out', stagger: 0.2, delay: qd,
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
      } else if (type === 'stagger') {
        gsap.fromTo(kids(el), { y: 54, opacity: 0 }, {
          y: 0, opacity: 1, duration: 1.1, ease: 'power3.out', stagger: 0.12,
          clearProps: 'opacity,transform', scrollTrigger: trig(el, 'top 86%')
        });
      } else if (type === 'img') {
        // pouch image: fade only
        gsap.fromTo(el, { opacity: 0 }, {
          opacity: 1, duration: 1.2, ease: 'power2.out', clearProps: 'opacity', scrollTrigger: trig(el, 'top 85%')
        });
      } else if (type === 'dissolve') {
        // series images + house photos: same WebGL dissolve as the hero, once, when the image reaches the screen
        var img = el.querySelector('img');
        if (!img) return;
        var isSeries = el.hasAttribute('data-hp26-as');
        gsap.set(el, { opacity: 0 });
        ST.create({ trigger: el, start: 'top 250%', once: true, onEnter: function () { img.loading = 'eager'; } });
        ST.create({
          trigger: el, start: isSeries ? 'top 90%' : 'top 80%', once: true,
          onEnter: function () { dissolve(el, img, isSeries ? colIndex(el) * 0.2 : 0.05); }
        });
      }
    });

    if (heroBg) {
      root.classList.add('hp26-ready');
      gsap.set(heroBg, { opacity: 0 });
      dissolve(heroBg, heroBg.querySelector('img'), 0, 0.04);
    }
    window.addEventListener('load', function () { ST.refresh(); });
  }

  // ---------- Hero: WebGL dissolve (JP hero shader: dark patches lift by noise + focus pull 4px → 0) ----------
  // zoom: how far the image grows into place (hero 0.04). Images with a baked gold ring use 0
  // so the ring and the clipped edge never move or get cut while it plays.
  function dissolve(wrap, img, delay, zoom) {
    zoom = zoom || 0;
    var heroFade = function () {
      gsap.fromTo(wrap, { opacity: 0 }, { opacity: 1, duration: 1.7, ease: 'power1.out', delay: delay });
    };
    var noiseUrl = root.getAttribute('data-hp26-noise');
    var ready = function () {
      if (!window.fetch || !window.createImageBitmap) { heroFade(); return; }
      var r = img.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      // crop like object-fit: cover so the canvas matches what the <img> shows
      var nw = img.naturalWidth, nh = img.naturalHeight, sx = 0, sy = 0, sw = nw, sh = nh;
      if (getComputedStyle(img).objectFit === 'cover' && r.width && r.height) {
        var k = Math.max(r.width / nw, r.height / nh);
        sw = Math.min(nw, Math.round(r.width / k)); sh = Math.min(nh, Math.round(r.height / k));
        sx = Math.round((nw - sw) / 2); sy = Math.round((nh - sh) / 2);
      }
      var tw = Math.max(1, Math.min(sw, Math.ceil(r.width * dpr)));
      Promise.all([
        createImageBitmap(img, sx, sy, sw, sh, { resizeWidth: tw, resizeHeight: Math.max(1, Math.round(tw * sh / sw)), resizeQuality: 'high', premultiplyAlpha: 'none' }),
        fetch(noiseUrl, { mode: 'cors' }).then(function (res) { return res.blob(); }).then(function (b) { return createImageBitmap(b); })
      ]).then(function (bmps) {
        // any WebGL failure (e.g. an image served without CORS) → plain fade, never leave the image hidden
        try { play(bmps[0], bmps[1], r, dpr); } catch (e) { console.warn('[hp26] dissolve fallback:', e); heroFade(); }
      }, function (e) { console.warn('[hp26] dissolve fallback:', e); heroFade(); });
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
        'uniform float uIntroProgress;uniform float uOpacity;uniform float uBlur;uniform float uZoom;',
        'varying vec2 vUv;',
        'vec4 tp(vec2 p,float w){vec4 c=texture2D(uTexture,p);return vec4(c.rgb*c.a,c.a)*w;}',
        'vec4 tex(vec2 p){vec2 o=uTexel*uBlur;vec4 s=tp(p,4.)+tp(p+vec2(o.x,0.),2.)+tp(p-vec2(o.x,0.),2.)+tp(p+vec2(0.,o.y),2.)+tp(p-vec2(0.,o.y),2.)+tp(p+o,1.)+tp(p-o,1.)+tp(p+vec2(o.x,-o.y),1.)+tp(p+vec2(-o.x,o.y),1.);return vec4(s.rgb/max(s.a,1e-4),s.a/16.);}',
        'void main(){',
        '  float zoom = 1.0 - uZoom * (1.0 - uIntroProgress);',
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
      gl.uniform1f(gl.getUniformLocation(pg, 'uZoom'), zoom);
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
      // canvas sits exactly over the <img> and copies its rounded corners
      canvas.style.cssText = 'position:absolute;pointer-events:none;left:' + img.offsetLeft + 'px;top:' + img.offsetTop + 'px;width:' + img.offsetWidth + 'px;height:' + img.offsetHeight + 'px;border-radius:' + getComputedStyle(img).borderRadius + ';';
      if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
      wrap.appendChild(canvas);
      img.style.visibility = 'hidden';
      gsap.set(wrap, { opacity: 1 });
      gsap.timeline({ delay: delay, onUpdate: draw, onComplete: function () {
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

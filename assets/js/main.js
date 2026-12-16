/* =========================================================
   まこまないリトミック — interactions
   ========================================================= */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const isNarrow = () => innerWidth <= 900;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } }
  };

  /* -------------------------------------------------------
     Sound — tiny Web Audio "felt piano"
     ------------------------------------------------------- */
  const Sound = (() => {
    let ctx = null, bus = null, enabled = false, voices = 0;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

    function init() {
      if (ctx) return true;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      const master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20; comp.ratio.value = 4; comp.release.value = 0.4;
      master.connect(comp); comp.connect(ctx.destination);

      const conv = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 2.4);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4);
      }
      conv.buffer = ir;
      const wet = ctx.createGain(); wet.gain.value = 0.3;
      conv.connect(wet); wet.connect(master);

      bus = ctx.createGain();
      bus.connect(master); bus.connect(conv);
      return true;
    }

    function play(midi, vel = 0.7, opt = {}) {
      if (!enabled || !ctx || voices > 22) return;
      const t = ctx.currentTime + (opt.delay || 0);
      const f = mtof(midi);
      const dur = opt.dur || clamp(2.6 - (midi - 60) * 0.03, 1.1, 3);
      const out = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(9000, f * 9), t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.6, 500), t + 1.4);
      out.connect(lp); lp.connect(bus);
      const partials = [[1, 1], [2, 0.36], [3, 0.14], [4, 0.07], [6, 0.025]];
      partials.forEach(([h, a], i) => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * h * (1 + (i ? (Math.random() - 0.5) * 0.0025 : 0));
        const g = ctx.createGain();
        const peak = a * vel * 0.2;
        g.gain.setValueAtTime(0.00001, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.005);
        g.gain.exponentialRampToValueAtTime(peak * 0.32, t + 0.18 / h + 0.06);
        g.gain.exponentialRampToValueAtTime(0.00001, t + dur / (1 + i * 0.7));
        o.connect(g); g.connect(out);
        o.start(t); o.stop(t + dur + 0.1);
      });
      voices++;
      setTimeout(() => voices--, (dur + (opt.delay || 0)) * 1000);
    }

    function chord(notes, gap = 0.07, vel = 0.6) {
      notes.forEach((n, i) => play(n, vel, { delay: i * gap }));
    }

    function setEnabled(on) {
      if (on && !init()) return;
      enabled = on;
      if (on && ctx.state === 'suspended') ctx.resume();
      $$('.sound').forEach((b) => {
        b.setAttribute('aria-pressed', String(on));
        $('.sound__label b', b).textContent = on ? 'on' : 'off';
      });
      $$('[data-sound-on]').forEach((b) => { b.hidden = on; });
      store.set('mk-sound', on ? '1' : '0');
      if (on) {
        chord([60, 64, 67, 72], 0.09, 0.55);
        toast('♪ Sound ON — 五線や鍵盤にふれてみて');
      }
    }

    return { play, chord, setEnabled, get enabled() { return enabled; } };
  })();

  function toast(msg) {
    const t = $('.toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('is-show'), 2600);
  }

  $$('.sound').forEach((b) => b.addEventListener('click', () => Sound.setEnabled(!Sound.enabled)));
  $$('[data-sound-on]').forEach((b) => b.addEventListener('click', () => Sound.setEnabled(true)));
  // Browsers need a gesture before audio — restore the previous choice on the first one.
  if (store.get('mk-sound') === '1') {
    const resume = (e) => {
      if (e.target.closest && e.target.closest('.sound')) return;
      Sound.setEnabled(true);
    };
    addEventListener('pointerdown', resume, { once: true, capture: true });
  }

  /* -------------------------------------------------------
     Split text (hero)
     ------------------------------------------------------- */
  let charIndex = 0;
  // splits text into .char spans but keeps inner spans (colored / decorated words)
  const splitInto = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        [...child.textContent].forEach((ch) => {
          const s = document.createElement('span');
          s.className = 'char';
          s.textContent = ch;
          s.style.setProperty('--d', String(charIndex++ * 38));
          frag.appendChild(s);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === 1) {
        splitInto(child);
      }
    });
  };
  $$('[data-split]').forEach(splitInto);

  // Section headings: per-line masks, per-char rise
  $$('.sec-title, .contact__title').forEach((el) => {
    el.setAttribute('aria-label', el.textContent);
    const parts = el.innerHTML.split(/<br\s*\/?>/i);
    el.innerHTML = '';
    let n = 0;
    parts.forEach((part) => {
      const line = document.createElement('span');
      line.className = 'line';
      line.setAttribute('aria-hidden', 'true');
      [...part.replace(/<[^>]+>/g, '').trim()].forEach((ch) => {
        const s = document.createElement('span');
        s.className = 'char';
        s.textContent = ch;
        s.style.setProperty('--d', String(n++ * 32));
        line.appendChild(s);
      });
      el.appendChild(line);
    });
    el.classList.add('split-title');
  });

  /* -------------------------------------------------------
     Loader → intro
     ------------------------------------------------------- */
  const start = performance.now();
  const shot = new URLSearchParams(location.search).get('shot'); // dev: ?shot=#id&off=0 for screenshots
  let introDone = false;
  function finishLoading() {
    if (introDone) return;
    introDone = true;
    if (shot) {
      const el = shot === 'top' ? document.body : $(shot);
      const off = Number(new URLSearchParams(location.search).get('off')) || 0;
      if (el) scrollTo(0, el.getBoundingClientRect().top + scrollY + off);
    }
    const wait = reduce || shot ? 0 : Math.max(0, 1900 - (performance.now() - start));
    setTimeout(() => {
      document.body.classList.add('is-loaded');
      setTimeout(() => {
        document.body.classList.remove('is-loading');
        document.body.classList.add('is-ready');
        staff && staff.intro();
      }, reduce ? 0 : 450);
      setTimeout(() => { const l = $('.loader'); if (l) l.remove(); }, reduce ? 0 : 1300);
    }, wait);
  }
  if (shot) {
    document.documentElement.classList.add('is-shot');
    const hide = new URLSearchParams(location.search).get('hide');
    if (hide) $$(hide).forEach((el) => { el.style.display = 'none'; });
    $('.loader').style.display = 'none';
    document.body.classList.remove('is-loading');
    document.body.classList.add('is-loaded', 'is-ready');
    addEventListener('load', () => setTimeout(finishLoading, 300));
  } else if (document.readyState === 'complete') finishLoading();
  else addEventListener('load', finishLoading);
  setTimeout(finishLoading, 4500);

  /* -------------------------------------------------------
     Smooth scroll (Lenis, optional)
     ------------------------------------------------------- */
  let lenis = null;
  if (window.Lenis && !reduce) {
    lenis = new window.Lenis({ lerp: 0.095, smoothWheel: true, wheelMultiplier: 1 });
    window.__lenis = lenis;
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }
  // land with the section heading just under the header, so the section itself fills the screen
  function scrollToTarget(target) {
    let y = 0;
    if (target !== document.body) {
      // navy card sections show their rounded top edge; others line up on the heading
      const anchor = target;
      const head = document.querySelector('.header');
      const gap = Math.min(head ? head.offsetHeight : 64, 64) + 12;
      // start of the section's content (navy card sections keep their rounded top edge in view)
      const pad = target.matches('.contact, .steps') ? 0 : parseFloat(getComputedStyle(target).paddingTop) || 0;
      y = Math.max(0, anchor.getBoundingClientRect().top + scrollY + pad - gap);
      // trial lesson: when the whole navy card fits, show all of it with its bottom edge near the screen bottom
      if (target.matches('.contact')) {
        const r = target.getBoundingClientRect();
        if (r.height + gap + 12 <= innerHeight) y = Math.max(0, r.bottom + scrollY - innerHeight + 20);
      }
    }
    if (lenis) lenis.scrollTo(y, { duration: 1.4 });
    else scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  }
  $$('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      const target = id === '#top' ? document.body : $(id);
      if (!target) return;
      e.preventDefault();
      closeMenu();
      scrollToTarget(target);
    });
  });

  /* -------------------------------------------------------
     Header / progress / parallax (scroll loop)
     ------------------------------------------------------- */
  const header = $('.header');
  const progress = $('.progress');
  const heroImg = $('.hero__photo img');
  let lastY = scrollY, ticking = false, scrollVel = 0;
  function onScroll() {
    const y = scrollY;
    const dy = y - lastY;
    scrollVel = dy;
    header.classList.toggle('is-scrolled', y > 40);
    if (!document.body.classList.contains('menu-open')) {
      header.classList.toggle('is-hidden', dy > 4 && y > innerHeight * 0.8);
      if (dy < -4) header.classList.remove('is-hidden');
    }
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.setProperty('--p', String(max > 0 ? clamp(y / max, 0, 1) : 0));
    if (heroImg && y < innerHeight * 1.2 && !reduce) {
      heroImg.style.transform = `translate3d(0, ${y * 0.07}px, 0) scale(1.12)`;
    }
    lastY = y;
    ticking = false;
  }
  addEventListener('scroll', () => {
    if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
  }, { passive: true });
  onScroll();

  /* -------------------------------------------------------
     Reveal on view + section background
     ------------------------------------------------------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
    });
  }, { rootMargin: '0px 0px -12% 0px' });
  $$('[data-reveal]').forEach((el) => io.observe(el));

  const BG = { paper: '#F6F0E4', cream: '#FBF6EC', blush: '#F8E8E3' };
  const bgIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const c = BG[en.target.dataset.bg];
      if (c) document.body.style.backgroundColor = c;
    });
  }, { rootMargin: '-45% 0px -45% 0px' });
  $$('[data-bg]').forEach((s) => bgIO.observe(s));

  /* -------------------------------------------------------
     Hero staff — five strings you can pluck
     Lines are the treble staff: F5 D5 B4 G4 E4 (top → bottom)
     ------------------------------------------------------- */
  const staff = (() => {
    const cv = $('.hero__staff');
    if (!cv) return null;
    const ctx = cv.getContext('2d');
    const hero = $('.hero');
    const title = $('.hero__title');
    const PITCH = [77, 74, 71, 67, 64];
    const COLORS = ['#E2647D', '#E9B930', '#5FAEDB', '#6DB866', '#9C86D6'];
    const N = 140;
    let W = 0, H = 0, dpr = 1, lines = [], gap = 40, visible = true, running = false;
    let prev = null, lastInteract = 0;
    const notes = [];
    const pins = [];
    const NOTE_RATE = 0.7;
    let noteBudget = 0.5;

    function layout() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = hero.getBoundingClientRect();
      W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const tr = title.getBoundingClientRect();
      const t = tr.top - r.top, b = tr.bottom - r.top;
      gap = (b - t) / 4.4;
      const top = t + gap * 0.2;
      const old = lines;
      lines = PITCH.map((p, i) => ({
        y: top + i * gap, pitch: p, color: COLORS[i],
        d: old[i] ? old[i].d : new Float32Array(N),
        v: old[i] ? old[i].v : new Float32Array(N),
        last: 0, glow: 0
      }));
      // a short resting melody between the headline and the photo
      pins.length = 0;
      // sits on the top two lines, right of the (short) first headline row
      const lineRight = $('.hero__title [data-split]').getBoundingClientRect().right - r.left;
      const ph = $('.hero__photo').getBoundingClientRect();
      const photoLeft = getComputedStyle($('.hero__photo')).position === 'absolute' ? ph.left - r.left : W;
      const a = lineRight + gap * 0.5, b2 = photoLeft - gap * 0.9;
      if (b2 - a > gap * 1.6) {
        [[1, '#F2A7B4'], [0, '#F5D05E'], [1, '#8CC5E6']].forEach(([li, c], i) => {
          pins.push({ li, c, x: a + ((b2 - a) * (i + 0.5)) / 3, t: 9, last: 0 });
        });
      }
      if (!running) draw();
    }

    function pluck(L, x, strength, sound = true) {
      const idx = clamp(Math.round((x / W) * (N - 1)), 2, N - 3);
      const s = clamp(strength, -12, 12);
      for (let j = -7; j <= 7; j++) {
        const k = idx + j;
        if (k > 0 && k < N - 1) L.v[k] += s * Math.exp(-(j * j) / 10);
      }
      L.glow = Math.min(1, L.glow + Math.abs(s) / 18);
      if (sound) {
        Sound.play(L.pitch, clamp(0.35 + Math.abs(s) / 40, 0.35, 0.9));
        // draw a note for ~70% of plucks so a quick swipe doesn't flood the staff
        noteBudget += NOTE_RATE;
        if (noteBudget >= 1) {
          noteBudget -= 1;
          notes.push({ x, y: L.y, c: L.color, t: 0 });
          if (notes.length > 28) notes.shift();
        }
      }
      wake();
    }

    function local(e) {
      const r = hero.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientY >= r.top && e.clientY <= r.bottom };
    }

    function onMove(e) {
      const p = local(e);
      if (!p.inside) { prev = null; return; }
      const now = performance.now();
      if (prev) {
        const vy = p.y - prev.y;
        lines.forEach((L) => {
          if ((prev.y - L.y) * (p.y - L.y) < 0 && now - L.last > 60) {
            L.last = now;
            pluck(L, p.x, vy * 0.9);
          }
        });
      }
      pins.forEach((pin) => {
        const L = lines[pin.li];
        if (!L) return;
        if (Math.hypot(p.x - pin.x, p.y - L.y) < gap * 0.55 && now - pin.last > 350) {
          pin.last = now; pin.t = 0;
          pluck(L, pin.x, 10, false);
          Sound.play(L.pitch + 12, 0.6);
        }
      });
      prev = p;
      lastInteract = now;
    }
    function onDown(e) {
      const p = local(e);
      let best = null, bd = gap * 0.5;
      lines.forEach((L) => { const d = Math.abs(L.y - p.y); if (d < bd) { bd = d; best = L; } });
      if (best) pluck(best, p.x, 16);
    }

    addEventListener('pointermove', onMove, { passive: true });
    cv.addEventListener('pointerdown', onDown);

    function step() {
      for (const L of lines) {
        const d = L.d, v = L.v;
        for (let i = 1; i < N - 1; i++) {
          v[i] += (d[i - 1] + d[i + 1] - 2 * d[i]) * 0.2 - d[i] * 0.0025;
          v[i] *= 0.984;
        }
        const lim = gap * 0.45;
        for (let i = 1; i < N - 1; i++) d[i] = clamp(d[i] + v[i], -lim, lim);
        L.glow *= 0.965;
      }
    }

    function energy() {
      let e = 0;
      for (const L of lines) for (let i = 0; i < N; i += 6) e = Math.max(e, Math.abs(L.d[i]) + Math.abs(L.v[i]));
      return e;
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      const dx = W / (N - 1);
      for (const L of lines) {
        ctx.beginPath();
        ctx.moveTo(0, L.y + L.d[0]);
        for (let i = 1; i < N - 1; i++) {
          const x = i * dx, y = L.y + L.d[i];
          const nx = (i + 1) * dx, ny = L.y + L.d[i + 1];
          ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
        }
        ctx.lineTo(W, L.y);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = 'rgba(31,36,64,.22)';
        ctx.stroke();
        if (L.glow > 0.02) {
          ctx.globalAlpha = Math.min(0.95, L.glow);
          ctx.lineWidth = 2;
          ctx.strokeStyle = L.color;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      // resting melody
      const dxp = W / (N - 1);
      for (const pin of pins) {
        const L = lines[pin.li];
        if (!L) continue;
        pin.t += 1 / 60;
        const k = clamp(Math.round(pin.x / dxp), 0, N - 1);
        const bounce = pin.t < 0.8 ? 1 + Math.sin(pin.t * 18) * 0.35 * (1 - pin.t / 0.8) : 1;
        const s = Math.min(gap * 0.24, 20) * bounce;
        ctx.save();
        ctx.translate(pin.x, L.y + L.d[k]);
        ctx.strokeStyle = '#1F2440';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s * 1.15, -s * 0.2);
        ctx.lineTo(s * 1.15, -s * 3.6);
        ctx.stroke();
        ctx.rotate(-0.35);
        ctx.fillStyle = pin.c;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 1.3, s * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // notes written by the visitor
      for (let i = notes.length - 1; i >= 0; i--) {
        const n = notes[i];
        n.t += 1 / 60;
        const life = n.t / 2.6;
        if (life >= 1) { notes.splice(i, 1); continue; }
        const pop = n.t < 0.35 ? 1 - Math.pow(1 - n.t / 0.35, 3) * Math.cos(n.t * 14) : 1;
        const y = n.y - Math.pow(life, 1.6) * gap * 1.6;
        const s = gap * 0.32 * clamp(pop, 0, 1.3);
        ctx.save();
        ctx.globalAlpha = 1 - Math.pow(life, 2);
        ctx.translate(n.x, y);
        ctx.fillStyle = n.c;
        ctx.strokeStyle = n.c;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s * 1.1, 0);
        ctx.lineTo(s * 1.1, -s * 3.4);
        ctx.stroke();
        ctx.rotate(-0.35);
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 1.25, s * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    function loop() {
      if (!visible) { running = false; return; }
      step(); step();
      draw();
      // ambient: a soft, silent ripple now and then
      const now = performance.now();
      if (!reduce && now - lastInteract > 3200) {
        lastInteract = now;
        const L = lines[(Math.random() * lines.length) | 0];
        if (L) pluck(L, W * (0.15 + Math.random() * 0.7), (Math.random() > 0.5 ? 1 : -1) * 5, false);
      }
      if (energy() < 0.02 && notes.length === 0 && reduce) { running = false; return; }
      requestAnimationFrame(loop);
    }
    function wake() {
      if (!running && visible) { running = true; requestAnimationFrame(loop); }
    }

    new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible) wake();
    }).observe(hero);

    let rt;
    addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(layout, 120); });
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(layout);
    layout();

    return {
      intro() {
        if (reduce) return;
        lines.forEach((L, i) => setTimeout(() => pluck(L, W * (0.12 + i * 0.17), 14, false), 500 + i * 110));
        setTimeout(layout, 1600);
      }
    };
  })();

  /* -------------------------------------------------------
     Marquee — speed follows scroll velocity
     ------------------------------------------------------- */
  (() => {
    const track = $('.marquee__track');
    if (!track) return;
    track.innerHTML += track.innerHTML;
    let x = 0, dir = -1, speed = 0.6, w = track.scrollWidth / 2;
    addEventListener('resize', () => { w = track.scrollWidth / 2; });
    let vis = true;
    new IntersectionObserver(([en]) => { vis = en.isIntersecting; }).observe(track);
    function tick() {
      if (vis && !reduce) {
        if (scrollVel > 1) dir = -1; else if (scrollVel < -1) dir = 1;
        const boost = clamp(Math.abs(scrollVel) * 0.25, 0, 14);
        x += dir * (speed + boost);
        if (x <= -w) x += w;
        if (x > 0) x -= w;
        track.style.transform = `translate3d(${x}px,0,0)`;
      }
      scrollVel *= 0.9;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })();

  /* -------------------------------------------------------
     About — sticky photo follows the active verb
     ------------------------------------------------------- */
  (() => {
    const imgs = $$('.verbs__frame img');
    const count = $('.verbs__count b');
    const verbs = $$('.verb');
    let current = 0;
    const set = (i) => {
      if (i === current) return;
      imgs.forEach((im, k) => {
        im.classList.toggle('was-active', k === current);
        im.classList.toggle('is-active', k === i);
      });
      current = i;
      if (count) count.textContent = String(i + 1).padStart(2, '0');
    };
    const vio = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) set(verbs.indexOf(en.target)); });
    }, { rootMargin: '-50% 0px -50% 0px' });
    verbs.forEach((v) => vio.observe(v));
  })();

  /* -------------------------------------------------------
     Keys — a playable keyboard of classes
     ------------------------------------------------------- */
  (() => {
    const press = (el) => {
      el.classList.add('is-down');
      Sound.play(Number(el.dataset.note), 0.75);
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('is-down'), 170);
    };
    $$('.key, .black').forEach((el) => {
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') press(el); });
      el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') press(el); });
    });
    $$('.key').forEach((k) => {
      k.addEventListener('click', () => {
        if (fine && !isNarrow()) return;
        const open = !k.classList.contains('is-open');
        $$('.key').forEach((o) => o.classList.remove('is-open'));
        k.classList.toggle('is-open', open);
      });
      k.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          press(k);
          k.classList.toggle('is-open');
        }
      });
      k.addEventListener('focus', () => Sound.play(Number(k.dataset.note), 0.5));
    });
  })();

  /* -------------------------------------------------------
     Score — notes climb as you arrive
     ------------------------------------------------------- */
  (() => {
    const score = $('.score');
    if (!score) return;
    const items = $$('.score__notes li');
    const rect = $('#score-reveal rect');
    items.forEach((li) => {
      li.addEventListener('pointerenter', () => Sound.play(Number(li.dataset.note), 0.6));
      li.addEventListener('click', () => Sound.play(Number(li.dataset.note), 0.7));
    });
    const sio = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      sio.disconnect();
      const T = reduce ? 1 : 2600;
      const t0 = performance.now();
      const anim = (now) => {
        const p = clamp((now - t0) / T, 0, 1);
        const e = 1 - Math.pow(1 - p, 3);
        if (rect) rect.setAttribute('width', String(1200 * e));
        if (p < 1) requestAnimationFrame(anim);
      };
      requestAnimationFrame(anim);
      items.forEach((li, i) => setTimeout(() => {
        li.classList.add('is-in');
        Sound.play(Number(li.dataset.note), 0.5);
      }, reduce ? 0 : 250 + i * 480));
    }, { threshold: 0.45 });
    sio.observe(score);
  })();

  /* -------------------------------------------------------
     Board — throwable polaroids
     ------------------------------------------------------- */
  (() => {
    const board = $('.board');
    if (!board) return;
    let z = 10;
    const PENTA = [72, 74, 76, 79, 81, 84];
    $$('.polaroid', board).forEach((card) => {
      const baseR = parseFloat(getComputedStyle(card).getPropertyValue('--r')) || 0;
      const st = { x: 0, y: 0, r: baseR, vx: 0, vy: 0, drag: false, ox: 0, oy: 0, raf: 0 };
      const apply = () => { card.style.transform = `translate3d(${st.x}px,${st.y}px,0) rotate(${st.r}deg)`; };
      const bounds = () => {
        const b = board.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        return { b, c };
      };
      card.addEventListener('pointerdown', (e) => {
        if (isNarrow()) return;
        e.preventDefault();
        cancelAnimationFrame(st.raf);
        card.setPointerCapture(e.pointerId);
        st.drag = true;
        st.ox = e.clientX - st.x; st.oy = e.clientY - st.y;
        st.px = e.clientX; st.py = e.clientY;
        card.style.zIndex = String(++z);
        card.classList.add('is-drag');
        Sound.play(PENTA[(Math.random() * PENTA.length) | 0], 0.35, { dur: 1 });
      });
      card.addEventListener('pointermove', (e) => {
        if (!st.drag) return;
        st.vx = e.clientX - st.px; st.vy = e.clientY - st.py;
        st.px = e.clientX; st.py = e.clientY;
        st.x = e.clientX - st.ox; st.y = e.clientY - st.oy;
        st.r = baseR + clamp(st.vx * 0.6, -14, 14);
        apply();
      });
      const release = () => {
        if (!st.drag) return;
        st.drag = false;
        card.classList.remove('is-drag');
        st.vx = clamp(st.vx, -28, 28); st.vy = clamp(st.vy, -28, 28);
        // allowed translate range keeps the card on the board
        const { b, c } = bounds();
        const lim = {
          x0: st.x + (b.left - c.left) - c.width * 0.15, x1: st.x + (b.right - c.right) + c.width * 0.15,
          y0: st.y + (b.top - c.top) - c.height * 0.1, y1: st.y + (b.bottom - c.bottom) + c.height * 0.1
        };
        const glide = () => {
          st.vx *= 0.9; st.vy *= 0.9;
          st.x += st.vx; st.y += st.vy;
          if (st.x < lim.x0 || st.x > lim.x1) { st.x = clamp(st.x, lim.x0, lim.x1); st.vx *= -0.4; }
          if (st.y < lim.y0 || st.y > lim.y1) { st.y = clamp(st.y, lim.y0, lim.y1); st.vy *= -0.4; }
          st.r += (baseR - st.r) * 0.08;
          apply();
          if (Math.abs(st.vx) + Math.abs(st.vy) > 0.15 || Math.abs(st.r - baseR) > 0.1) st.raf = requestAnimationFrame(glide);
        };
        st.raf = requestAnimationFrame(glide);
      };
      card.addEventListener('pointerup', release);
      card.addEventListener('pointercancel', release);
      addEventListener('resize', () => { if (isNarrow()) { st.x = st.y = 0; st.r = baseR; card.style.transform = ''; } });
    });
  })();

  /* -------------------------------------------------------
     FAQ — animated details
     ------------------------------------------------------- */
  // each question has its own little phrase; closing plays it back down
  const FAQ_TUNES = [
    [72, 76, 79],       // ド・ミ・ソ
    [74, 77, 81],       // レ・ファ・ラ
    [76, 79, 83],       // ミ・ソ・シ
    [77, 81, 84],       // ファ・ラ・ド
    [79, 83, 86],       // ソ・シ・レ
    [81, 84, 88],       // ラ・ド・ミ
    [83, 86, 89]        // シ・レ・ファ
  ];
  $$('.faq details').forEach((d, qi) => {
    const s = $('summary', d), body = $('div', d);
    const tune = FAQ_TUNES[qi % FAQ_TUNES.length];
    s.addEventListener('click', () => {
      if (d.open) Sound.chord([...tune].reverse().map((n) => n - 12), 0.07, 0.4);
      else Sound.chord(tune, 0.08, 0.5);
    });
    s.addEventListener('click', (e) => {
      if (reduce || !body.animate) return;
      e.preventDefault();
      if (d.open) {
        const a = body.animate([{ height: body.offsetHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 420, easing: 'cubic-bezier(.65,0,.35,1)' });
        const done = () => { d.open = false; };
        a.onfinish = done;
        setTimeout(done, 460); // in case the animation is paused (background tab)
      } else {
        d.open = true;
        const h = body.offsetHeight;
        body.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    });
  });

  /* -------------------------------------------------------
     Contact button — a little fanfare
     ------------------------------------------------------- */
  $$('.bigbtn').forEach((big, i) => big.addEventListener('pointerenter', () => Sound.chord(i ? [62, 65, 69, 74, 77] : [60, 64, 67, 72, 76], 0.06, 0.5)));
  const badge = $('.badge');
  if (badge) badge.addEventListener('pointerenter', () => Sound.chord([67, 72], 0.08, 0.45));

  /* -------------------------------------------------------
     Menu
     ------------------------------------------------------- */
  const burger = $('.burger');
  const menu = $('#menu');
  function openMenu() {
    menu.classList.add('is-open');
    menu.setAttribute('aria-hidden', 'false');
    menu.inert = false;
    burger.setAttribute('aria-expanded', 'true');
    burger.setAttribute('aria-label', 'メニューを閉じる');
    document.body.classList.add('menu-open');
    lenis && lenis.stop();
    Sound.chord([72, 67, 64], 0.05, 0.4);
  }
  function closeMenu() {
    if (!menu || !menu.classList.contains('is-open')) return;
    menu.classList.remove('is-open');
    menu.setAttribute('aria-hidden', 'true');
    menu.inert = true;
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'メニューを開く');
    document.body.classList.remove('menu-open');
    lenis && lenis.start();
  }
  if (menu) menu.inert = true;
  burger && burger.addEventListener('click', () => (menu.classList.contains('is-open') ? closeMenu() : openMenu()));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  $$('.menu__list a, .nav a').forEach((a, i) => {
    a.addEventListener('pointerenter', () => Sound.play(Number(a.dataset.note) || [72, 74, 76, 79, 81][i % 5], 0.4, { dur: 1.2 }));
  });

  /* -------------------------------------------------------
     Cursor
     ------------------------------------------------------- */
  if (fine && !reduce) {
    const cur = $('.cursor');
    const label = $('.cursor__label');
    let mx = innerWidth / 2, my = innerHeight / 2, cx = mx, cy = my;
    addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; cur.classList.add('is-on'); }, { passive: true });
    document.addEventListener('pointerleave', () => cur.classList.remove('is-on'));
    // magnetic buttons
    $$('.btn, .bigbtn, .badge, .pill, .sound').forEach((b) => {
      b.addEventListener('pointermove', (e) => {
        const r = b.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.22;
        const y = (e.clientY - r.top - r.height / 2) * 0.22;
        b.style.translate = `${x}px ${y}px`;
      });
      b.addEventListener('pointerleave', () => { b.style.translate = ''; });
    });
    const tick = () => {
      cx += (mx - cx) * 0.2; cy += (my - cy) * 0.2;
      cur.style.transform = `translate3d(${cx}px,${cy}px,0)`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    document.addEventListener('pointerover', (e) => {
      const t = e.target;
      const drag = t.closest('.polaroid');
      const key = t.closest('.key');
      const link = t.closest('a, button, summary, .score__notes li');
      cur.classList.toggle('is-big', !!(drag || key));
      cur.classList.toggle('is-hover', !drag && !key && !!link);
      label.textContent = drag ? 'Drag' : key ? 'Play ♪' : '';
    });
  }
})();

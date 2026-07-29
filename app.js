// Tejaswini Nellikanti — portfolio interactions. No dependencies.
// ponytail: IntersectionObserver + CSS transitions cover the scroll work;
// two canvases carry the motion. No animation library.

(() => {
  'use strict';

  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = motionQuery.matches;
  motionQuery.addEventListener('change', e => { reduced = e.matches; });

  const TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = t => t * t * (3 - 2 * t);

  const onceInView = (el, fn, threshold = 0.25) => {
    if (!el) return;
    if (reduced) { fn(el); return; }
    new IntersectionObserver((entries, obs) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        fn(e.target);
        obs.unobserve(e.target);
      }
      // positive bottom margin: extend the root *below* the fold so content
      // has already faded in by the time it is scrolled to. A negative margin
      // here makes sections read as empty while you wait for them.
    }, { threshold, rootMargin: '0px 0px 10% 0px' }).observe(el);
  };

  // shared canvas setup: sizes to the element box at capped DPR
  const fitCanvas = canvas => {
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: rect.width, h: rect.height };
  };

  // runs a raf loop only while the canvas is on screen AND enabled.
  // isEnabled lets the projects panel keep two of its three canvases idle.
  const drive = (canvas, frame, isEnabled = () => true) => {
    let raf = null, onScreen = false;
    const loop = now => { frame(now); raf = requestAnimationFrame(loop); };
    const stop = () => { if (raf) { cancelAnimationFrame(raf); raf = null; } };
    const sync = () => {
      if (reduced) return;
      if (onScreen && isEnabled()) { if (!raf) raf = requestAnimationFrame(loop); }
      else stop();
    };
    if (reduced) { frame(0); return { sync, stop }; }
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); }).observe(canvas);
    return { sync, stop };
  };

  /* ---------- hero line-mask reveal ----------
     Wait for the webfont: firing on the first frame plays the slide in Georgia
     and then swaps metrics mid-animation, which jumps inside the mask. */
  Promise.race([
    document.fonts ? document.fonts.ready : Promise.resolve(),
    new Promise(r => setTimeout(r, 800))
  ]).then(() => requestAnimationFrame(() => document.body.classList.add('is-ready')));

  /* ---------- sticky nav hairline ---------- */
  const nav = document.getElementById('nav');
  const onScroll = () => nav.classList.toggle('is-stuck', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- mobile menu ---------- */
  const toggle = document.getElementById('navToggle');
  const menu = document.getElementById('navMobile');
  const main = document.getElementById('main');

  const setMenu = open => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.hidden = !open;
    if (main) main.inert = open;   // keep Tab inside the overlay
  };

  toggle.addEventListener('click', () =>
    setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      toggle.focus();
    }
  });

  /* ---------- scroll reveals ---------- */
  document.querySelectorAll('.reveal').forEach(el =>
    onceInView(el, t => t.classList.add('is-in'), 0.08));

  /* ---------- scroll scrub ----------
     Writes progress values onto a section as you move through it; CSS reads
     them and assembles the section. .scrub gets --p over its own height;
     .seq is a pinned sequence measured over its tall track. */

  const seg = (p, a, b) => Math.min(Math.max((p - a) / (b - a), 0), 1);

  const scrubbers = [];

  document.querySelectorAll('.scrub').forEach(section => {
    scrubbers.push(() => {
      const r = section.getBoundingClientRect();
      if (r.bottom < -200 || r.top > innerHeight + 200) return;
      // 0 when the top sits at 85% of the viewport, 1 once it has
      // travelled ~62% of its own height, so it finishes mid-section
      const p = seg((innerHeight * 0.85 - r.top) / (r.height * 0.62), 0, 1);
      section.style.setProperty('--p', p.toFixed(4));
    });
    if (reduced) section.style.setProperty('--p', '1');
  });

  document.querySelectorAll('.seq').forEach(section => {
    const track = section.querySelector('.seq__track');
    const cards = [...section.querySelectorAll('.seq__card')];
    if (!track) return;

    if (reduced) {
      section.style.setProperty('--tilt', '1');
      section.style.setProperty('--mid', '1');
      section.style.setProperty('--tools', '1');
      cards.forEach(c => c.classList.add('is-on'));
      return;
    }

    scrubbers.push(() => {
      const r = track.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      // the stage is pinned for (track height - one viewport) of scrolling
      const p = seg(-r.top / (r.height - innerHeight), 0, 1);

      // five stages: flat pair -> tilt up -> insert middles -> insert tools -> lie flat.
      // ease each stage: raw seg() is linear, so stages started and stopped dead
      const ss = (a, b) => smoothstep(seg(p, a, b));
      const tilt = ss(.08, .30) - ss(.84, 1);
      const active = seg(p, .28, .42) + seg(p, .62, .76);

      section.style.setProperty('--p', p.toFixed(4));
      section.style.setProperty('--tilt', tilt.toFixed(4));
      section.style.setProperty('--mid', ss(.34, .54).toFixed(4));
      section.style.setProperty('--tools', ss(.58, .76).toFixed(4));
      section.style.setProperty('--active', active.toFixed(4));

      const on = Math.round(active);
      cards.forEach((c, i) => c.classList.toggle('is-on', i === on));
    });
  });

  if (scrubbers.length && !reduced) {
    let queued = false;
    const draw = () => { queued = false; for (const fn of scrubbers) fn(); };
    const request = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
    addEventListener('scroll', request, { passive: true });
    addEventListener('resize', request);
    draw();
  }

  /* ---------- timeline progress rail ---------- */
  const timeline = document.getElementById('timeline');
  const progress = timeline?.querySelector('.tl__progress');

  if (progress && !reduced) {
    let queued = false;
    const draw = () => {
      queued = false;
      const r = timeline.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      const pct = (innerHeight * 0.55 - r.top) / r.height;
      progress.style.transform = `scaleY(${Math.min(Math.max(pct, 0), 1)})`;
    };
    const request = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
    addEventListener('scroll', request, { passive: true });
    addEventListener('resize', request);
    draw();
  } else if (progress) {
    progress.style.transform = 'scaleY(1)';
  }

  /* ---------- hero node network ----------
     One value drives everything: --morph. At 0 the field is an unstructured
     scatter and every node is ink; at 1 it has organised onto rays out of a
     centre and each node has resolved to its own colour. Positions live in
     unit space scaled by min(w,h), so resizing never re-randomises it. */
  const netCanvas = document.getElementById('net');
  if (netCanvas) {
    const INK = [26, 22, 20];
    // weighted so ink still dominates when structured, as in the reference
    const PALETTE = [
      INK, INK, INK, INK,
      [141, 143, 63],   // olive
      [141, 143, 63],
      [210, 160, 47],   // gold
      [217, 102, 61],   // orange
      [217, 102, 61]
    ];
    const COUNT = 62;
    let ctx, w = 0, h = 0, S = 0;

    const nodes = Array.from({ length: COUNT }, (_, i) => {
      const ray = (i / COUNT) * TAU + (Math.random() - 0.5) * 0.12;
      const sr = 0.13 + Math.pow(Math.random(), 0.75) * 0.36;   // radius along its ray
      const ua = Math.random() * TAU;
      const ur = 0.08 + Math.pow(Math.random(), 0.6) * 0.44;    // scattered position
      return {
        ray, sr,
        ux: Math.cos(ua) * ur * 1.05,
        uy: Math.sin(ua) * ur * 0.95,
        r: 1.2 + 9.5 * Math.pow(Math.random(), 3),
        col: PALETTE[(Math.random() * PALETTE.length) | 0],
        px: 0, py: 0, x: 0, y: 0
      };
    });

    const pointer = { x: -1e4, y: -1e4 };
    const size = () => { ({ ctx, w, h } = fitCanvas(netCanvas)); S = Math.min(w, h); };
    size();

    const frame = now => {
      ctx.clearRect(0, 0, w, h);

      // organises and dissolves on a ~17s cycle; full turn every ~150s.
      // reduced-motion paints one frame, so pin it to the resolved state
      // rather than whatever mid-morph value t=0 happens to land on
      const morph = reduced ? 1 : smoothstep((Math.sin(now * 0.00037) + 1) / 2);
      const ang = now * 0.000042;
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const cx = w * 0.5, cy = h * 0.48;

      for (const n of nodes) {
        const ux = lerp(n.ux, Math.cos(n.ray) * n.sr, morph);
        const uy = lerp(n.uy, Math.sin(n.ray) * n.sr, morph);
        n.px *= 0.94;
        n.py *= 0.94;
        n.x = cx + (ux * cos - uy * sin) * S + n.px;
        n.y = cy + (ux * sin + uy * cos) * S + n.py;

        const dx = n.x - pointer.x, dy = n.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 16000 && d2 > 1) {
          const f = (1 - d2 / 16000) * 0.9;
          const d = Math.sqrt(d2);
          n.px += (dx / d) * f;
          n.py += (dy / d) * f;
        }
      }

      // rays only exist once there is structure to draw them along
      if (morph > 0.02) {
        ctx.lineWidth = 0.6;
        ctx.strokeStyle = `rgba(26,22,20,${morph * 0.3})`;
        for (const n of nodes) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(n.x, n.y);
          ctx.stroke();
        }
      }

      for (const n of nodes) {
        // ink -> own colour as the field resolves
        const r = Math.round(lerp(INK[0], n.col[0], morph));
        const g = Math.round(lerp(INK[1], n.col[1], morph));
        const b = Math.round(lerp(INK[2], n.col[2], morph));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, TAU);
        ctx.fill();
      }
    };

    drive(netCanvas, frame);

    netCanvas.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;   // don't shove the field on touch-scroll
      const rect = netCanvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
    });
    netCanvas.addEventListener('pointerleave', () => { pointer.x = pointer.y = -1e4; });

    if (typeof ResizeObserver !== 'undefined') {
      let t;
      new ResizeObserver(() => {
        clearTimeout(t);
        t = setTimeout(() => { size(); if (reduced) frame(0); }, 120);
      }).observe(netCanvas.parentElement);
    }
  }

  /* ---------- project panel: three visuals, one per card ----------
     No labels are drawn, so each has to be separable by motion alone.
     They sit on three different axes: horizontal / radial / vertical. */

  const CREAM = '244,244,231';
  const RUST  = '189,74,40';

  /* A. Cold Outreach Agent — a left-to-right current that loses most of what
        enters it, and gets a thin counter-current of replies coming back. */
  const outreachViz = canvas => {
    const N = 150;
    const GATES = [0.28, 0.50, 0.72];
    let ctx, w = 0, h = 0;

    const seed = p => {
      p.x = Math.random();                       // scattered so frame 0 looks alive
      p.y = 0.12 + Math.random() * 0.76;
      p.vx = 0.0018 + Math.random() * 0.0016;
      p.vy = (Math.random() - 0.5) * 0.0005;
      p.score = Math.random();
      p.stage = p.x > GATES[1] ? 2 : p.x > GATES[0] ? 1 : 0;
      p.alive = true; p.reply = false; p.fade = 1;
      return p;
    };
    const parts = Array.from({ length: N }, () => seed({}));

    const size = () => { ({ ctx, w, h } = fitCanvas(canvas)); };

    const step = p => {
      p.x += p.vx; p.y += p.vy;

      if (p.reply) {                              // travelling back as a reply
        if (p.x < -0.05) seed(p);
        return;
      }
      if (!p.alive) {                             // culled: sink and fade out
        p.vy += 0.00004; p.fade -= 0.012;
        if (p.fade <= 0) seed(p);
        return;
      }
      if (p.stage === 0 && p.x > GATES[0]) {      // verify + suppression
        p.stage = 1;
        if (Math.random() < 0.30) { p.alive = false; p.vx *= 0.25; p.vy = 0.0006; }
      } else if (p.stage === 1 && p.x > GATES[1]) {
        p.stage = 2;                              // scored
      } else if (p.stage === 2 && p.x > GATES[2]) {
        p.stage = 3;                              // sent: speed up and fan out
        p.vx *= 1.7;
        p.vy += (p.y - 0.5) * 0.004;
      }
      if (p.x > 1.05) {
        if (Math.random() < 0.12) {               // a few come back
          p.reply = true; p.x = 1.04;
          p.vx = -(0.0032 + Math.random() * 0.002);
          p.vy = (Math.random() - 0.5) * 0.0006;
        } else seed(p);
      }
    };

    const frame = () => {
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = `rgba(${CREAM},.05)`;
      ctx.lineWidth = 1;
      for (const g of GATES) {
        ctx.beginPath();
        ctx.moveTo(g * w, h * 0.12);
        ctx.lineTo(g * w, h * 0.88);
        ctx.stroke();
      }

      for (const p of parts) {
        step(p);
        const r = p.stage >= 2 ? 0.9 + p.score * 2.4 : 1.1;
        const base = p.stage >= 2 ? 0.34 + p.score * 0.5 : 0.30;
        ctx.fillStyle = p.reply
          ? `rgba(${RUST},${0.85 * p.fade})`
          : `rgba(${CREAM},${base * p.fade})`;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.reply ? 1.9 : r, 0, TAU);
        ctx.fill();
      }
    };

    return { size, frame };
  };

  /* B. Weekly Competitor Brief — four sources converge inward, duplicates
        merge on the way, and every cycle the result collapses into one bar. */
  const briefViz = canvas => {
    const N = 132;
    const CYCLE = 9200;
    const CORNERS = [[-0.16, -0.16], [1.16, -0.16], [1.16, 1.16], [-0.16, 1.16]];
    const SLOTS = [[-0.13, -0.10], [0.13, -0.10], [-0.13, 0.10], [0.13, 0.10]];
    let ctx, w = 0, h = 0, S = 0;

    const parts = Array.from({ length: N }, (_, i) => {
      const src = i % 4, slot = (i * 3) % 4;
      return {
        src, slot,
        delay: Math.random() * 0.42,
        bow: (Math.random() - 0.5) * 0.30,
        jit: [(Math.random() - 0.5) * 0.055, (Math.random() - 0.5) * 0.045],
        r: 0.8 + Math.random() * 1.7,
        accent: Math.random() < 0.10,
        // ponytail: duplicates are paired at spawn, so dedupe is O(n).
        // True pairwise proximity merging is O(n^2)/frame and looks identical.
        dupe: i % 7 === 3
      };
    });

    const size = () => { ({ ctx, w, h } = fitCanvas(canvas)); S = Math.min(w, h); };

    const frame = now => {
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5, cy = h * 0.5;
      const cyc = ((now || 0) % CYCLE) / CYCLE;
      // converge -> collapse to a bar -> hold -> reset
      const collapse = smoothstep(seg(cyc, 0.74, 0.88));
      const clear = 1 - seg(cyc, 0.94, 1);

      for (const p of parts) {
        const t = smoothstep(seg(cyc, p.delay, p.delay + 0.5));
        if (t <= 0) continue;

        const [sx, sy] = CORNERS[p.src];
        const [tx, ty] = SLOTS[p.slot];
        // a duplicate is absorbed just before its partner reaches its slot
        const merged = p.dupe ? seg(t, 0.58, 0.78) : 0;
        if (p.dupe && merged >= 1) continue;

        let ux = lerp(sx - 0.5, tx + p.jit[0], t);
        let uy = lerp(sy - 0.5, ty + p.jit[1], t);
        const bow = Math.sin(t * Math.PI) * p.bow;   // arc rather than straight in
        ux += bow * 0.5; uy -= bow * 0.35;

        // the collapse pulls everything onto a thin horizontal bar
        ux = lerp(ux, ux * 0.42, collapse);
        uy = lerp(uy, 0, collapse);

        const a = (0.22 + t * 0.6) * (1 - merged) * clear;
        ctx.fillStyle = p.accent ? `rgba(${RUST},${a})` : `rgba(${CREAM},${a * 0.85})`;
        ctx.beginPath();
        ctx.arc(cx + ux * S, cy + uy * S, p.r * (1 + merged * 0.5), 0, TAU);
        ctx.fill();
      }
    };

    return { size, frame };
  };

  /* C. Lead-to-Revenue Diagnostic — a vertical cascade through narrowing
        bands, bleeding out the sides. The third boundary loses the most. */
  const cascadeViz = canvas => {
    const N = 165;
    const EDGE = [0.06, 0.26, 0.45, 0.64, 0.84];   // band boundaries, unit y
    const HALF = [0.44, 0.35, 0.26, 0.15, 0.07];   // half-width at each band
    const LEAK = [0.18, 0.24, 0.44, 0.20];         // 3rd is the SQL->opp leak
    let ctx, w = 0, h = 0;

    const seed = p => {
      p.y = Math.random();                          // scattered for frame 0
      p.band = EDGE.findIndex(e => p.y < e);
      if (p.band < 0) p.band = 4;
      p.x = (Math.random() - 0.5) * 2 * HALF[p.band];
      p.vy = 0.0016 + Math.random() * 0.0013;
      p.vx = 0; p.lost = false; p.fade = 1;
      p.score = Math.random();
      return p;
    };
    const parts = Array.from({ length: N }, () => seed({}));

    const size = () => { ({ ctx, w, h } = fitCanvas(canvas)); };

    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;

      for (const p of parts) {
        p.y += p.vy; p.x += p.vx;

        if (p.lost) {
          p.fade -= 0.011;
          p.vy *= 0.985;
          if (p.fade <= 0) seed(p);
        } else {
          const next = p.band + 1;
          if (next < EDGE.length && p.y > EDGE[next]) {
            if (Math.random() < LEAK[p.band]) {     // deflect out of frame
              p.lost = true;
              p.vx = (p.x >= 0 ? 1 : -1) * (0.0022 + Math.random() * 0.0026);
            } else {
              p.band = next;
              p.score = Math.min(1, p.score + 0.16);
              p.x *= HALF[next] / HALF[next - 1];   // squeeze toward centre
            }
          }
          if (p.y > 1.04) seed(p);
        }

        const a = (0.2 + p.score * 0.62) * p.fade;
        const won = !p.lost && p.band === 4;
        ctx.fillStyle = won ? `rgba(${RUST},${a})` : `rgba(${CREAM},${a * 0.9})`;
        ctx.beginPath();
        ctx.arc(cx + p.x * w, p.y * h, 0.9 + p.score * 1.9, 0, TAU);
        ctx.fill();
      }
    };

    return { size, frame };
  };

  /* ---------- pinned project sequence ----------
     One driver moves the card deck and swaps the panel visual together, so the
     card you are reading and the animation beside it can never disagree. */
  const panel = document.querySelector('.duo__panel');
  if (panel) {
    const section = document.getElementById('projects');
    const track = section && section.querySelector('.pin__track');
    const steps = [...document.querySelectorAll('.pin__steps button')];
    const canvases = [...panel.querySelectorAll('.viz')];
    const builders = [outreachViz, briefViz, cascadeViz];
    const LAST = builders.length - 1;

    // dwell centres of each card in track progress, matching the curve below
    const DWELL = [0.10, 0.48, 0.88];

    let active = 0;

    const mods = canvases.map((cv, i) => {
      const m = builders[i](cv);
      m.size();
      const handle = drive(cv, m.frame, () => i === active);
      if (typeof ResizeObserver !== 'undefined') {
        let t;
        new ResizeObserver(() => {
          clearTimeout(t);
          t = setTimeout(() => { m.size(); if (reduced) m.frame(0); }, 120);
        }).observe(panel);
      }
      return handle;
    });

    const setActive = i => {
      if (i === active) return;
      active = i;
      canvases.forEach((cv, n) => cv.classList.toggle('is-on', n === i));
      steps.forEach((s, n) => s.setAttribute('aria-current', String(n === i)));
      mods.forEach(m => m.sync());   // only the active canvas keeps a raf loop
    };

    if (track && !reduced) {
      scrubbers.push(() => {
        const r = track.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        const p = seg(-r.top / (r.height - innerHeight), 0, 1);
        // hold on each card, then slide: 0 .. 1 .. 2
        const a = seg(p, .22, .38) + seg(p, .58, .74);
        section.style.setProperty('--active', a.toFixed(4));
        setActive(Math.min(LAST, Math.round(a)));
      });

      // a step scrolls to that card's dwell point, so scroll stays the only
      // source of truth — no lock flag to fight the scrub
      steps.forEach((s, i) => s.addEventListener('click', () => {
        const top = track.offsetTop + DWELL[i] * (track.offsetHeight - innerHeight);
        scrollTo({ top, behavior: 'smooth' });
      }));
    } else if (reduced) {
      // no pinning to scrub: show the deck stacked and let the steps switch it
      section && section.style.setProperty('--active', '0');
      steps.forEach((s, i) => s.addEventListener('click', () => {
        section.style.setProperty('--active', String(i));
        setActive(i);
      }));
    }
  }

  /* ---------- FAQ: one open at a time ---------- */
  const faqItems = document.querySelectorAll('.faq__item');
  faqItems.forEach(item => {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      faqItems.forEach(other => { if (other !== item) other.open = false; });
    });
  });
})();

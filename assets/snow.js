/* ============================================================
   seasonal snow — December 1 → January 6
   Nothing at all outside that window, so this file can stay in
   place between seasons. Everything the season adds lives here —
   the falling layer, the snow that settles on the page's boxes,
   the drift along the bottom, the favicon and the footer switch —
   so it is one file to delete and one date to change.
   Canvas 2D + an injected stylesheet, no dependencies, and no
   edits to site.js or site.css. Classic script, works over file://.
   ============================================================ */
(function () {
  'use strict';

  var CONFIG = {
    /* one flake per ~14px of width, capped — the page is the subject,
       the weather is not. Past ~70 it reads as a screensaver. */
    perPx: 1 / 14,
    maxFlakes: 70,
    minR: 0.9,          /* px, before dpr */
    maxR: 2.6,
    fallMin: 0.018,     /* viewport heights per second: ~55s top to bottom */
    fallMax: 0.055,     /* ~18s */
    swayPx: 14,         /* horizontal drift amplitude */
    swayMin: 0.12,      /* sway cycles per second */
    swayMax: 0.3,
    opacity: 0.5,       /* ceiling; small flakes get proportionally less */
    dprCap: 1.5,
    /* the fall thickens the longer you stay. 3x over six minutes: about
       double by the three-minute mark, which is a long read on this
       site. Climbing faster stops reading as weather and starts reading
       as an effect being performed at you. */
    rampTo: 3,
    rampMs: 6 * 60 * 1000,
    /* pointer wind */
    windRadius: 130,    /* px of influence around the cursor */
    windPush: 260,      /* px per second at the centre, tapering to 0 at the edge */
    windMax: 70,        /* total displacement cap, so nothing is blown off-screen */
    windEase: 0.9       /* seconds to fall back once the cursor leaves */
  };

  /* Dec 1 – Jan 6, visitor's local clock. Pure, so it can be checked
     from the console: Snow.inSeason(new Date('2027-03-01')). */
  function inSeason(date) {
    var m = date.getMonth();
    return m === 11 || (m === 0 && date.getDate() <= 6);
  }

  /* What the snow settles on: anything that READS as a box — bordered
     on all four sides, and big enough to hold snow — rather than a list
     of class names that goes stale the next time a component is added.
     All four borders, because a one-sided border is a rule or a callout
     stripe, and a cap floating on a divider looks like a mistake. */
  var CAP_MIN_W = 260;
  var CAP_MIN_H = 60;
  /* aria-hidden covers decorative sheets: they are boxes, but their caps
     peek out from behind whatever they sit behind, and nothing a screen
     reader skips should be holding snow. */
  var CAP_SKIP = '.site-head, .mobile-bar, .jump-sticky, .snow-drift, [aria-hidden="true"]';
  var SIDES = ['Top', 'Right', 'Bottom', 'Left'];

  /* One wavy tile, repeated. Drawn once and used at two sizes: the caps,
     and (flipped) the drift. The vertical deltas along the bottom edge
     sum to zero, which is what makes it repeat seamlessly — keep that
     true if you reshape it. */
  var TILE =
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 14' preserveAspectRatio='none'%3E%3Cpath d='M0 0 H120 V7 q-7 6 -15 1 q-8 -5 -15 2 q-7 7 -15 0 q-8 -4 -15 3 q-7 6 -15 -1 q-8 -5 -15 -2 q-7 6 -15 -1 q-8 -4 -15 -2 Z' fill='%23f4f4f0' fill-opacity='0.93'/%3E%3C/svg%3E\")";

  /* The page's own stack: .page 1, .jump-sticky 5, .mobile-bar 40,
     .site-head 50, scroll progress 60, skip link 100. Snow falls in
     front of the page but behind every piece of chrome. */
  var Z = 35;

  var CSS =
    '.snow-canvas { z-index: ' + Z + '; }' +
    '.snow-cap { position: relative; }' +
    /* left/right -1px so the cap covers the box's own border corners
       instead of stopping just inside them */
    '.snow-cap::before {' +
      'content: ""; position: absolute; left: -1px; right: -1px; top: -9px;' +
      'height: 14px; z-index: 2; pointer-events: none;' +
      'background-image: ' + TILE + '; background-repeat: repeat-x;' +
      'background-size: 120px 14px;' +
    '}' +
    /* a box that clips its overflow would clip the cap away, so that one
       wears it on the inside of the rim — where frost sits on real glass */
    '.snow-cap-inside::before { top: 0; }' +
    '.snow-drift {' +
      'position: fixed; left: 0; right: 0; bottom: 0;' +
      'height: clamp(14px, 2.4vw, 22px); z-index: ' + Z + '; pointer-events: none;' +
      'background-image: ' + TILE + '; background-repeat: repeat-x;' +
      'background-size: 180px 100%;' +
      /* the tile is a cap: solid edge first, bumps after. Flipping it
         puts the bumps on top and the solid edge on the floor. */
      'transform: scaleY(-1);' +
    '}' +
    /* so the end of the page can still be read once it is scrolled to */
    'body.has-snow-drift { padding-bottom: 22px; }' +
    /* inherits the footer line's type and colour, whatever they become */
    '.snow-switch {' +
      'font: inherit; color: inherit; background: none; border: 0; padding: 0;' +
      'display: inline-flex; align-items: center; min-height: 44px;' +
      'cursor: pointer; text-decoration: underline; text-underline-offset: 3px;' +
    '}' +
    '.snow-switch:hover { color: var(--ink); }' +
    '@media (forced-colors: active) { .snow-cap::before, .snow-drift { display: none; } }' +
    '@media print { .snow-canvas, .snow-cap::before, .snow-drift, .snow-switch { display: none !important; } }';

  /* How long you have been on the SITE, not on this page: each page is a
     fresh document, so the start time lives in sessionStorage, which
     carries across navigations in this tab and clears with it. */
  var SINCE_KEY = 'snow:since';
  var since = (function () {
    var now = Date.now();
    try {
      var stored = parseInt(sessionStorage.getItem(SINCE_KEY), 10);
      /* a stored time in the future means the clock moved under us */
      if (stored > 0 && stored <= now) return stored;
      sessionStorage.setItem(SINCE_KEY, String(now));
    } catch (e) {}  /* storage blocked: the ramp just restarts per page */
    return now;
  })();

  var rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var state = null;      /* the falling layer */
  var dressing = null;   /* caps, drift, favicon */
  var switchEl = null;

  /* ---------- the falling layer ---------- */

  /* aloft: start the flakes just above the top edge instead of scattered
     down the page, so ones added mid-visit fall in rather than appear. */
  function seed(count, aloft) {
    var flakes = [];
    for (var i = 0; i < count; i++) {
      var r = CONFIG.minR + Math.random() * (CONFIG.maxR - CONFIG.minR);
      var depth = (r - CONFIG.minR) / (CONFIG.maxR - CONFIG.minR); /* 0 far → 1 near */
      flakes.push({
        /* x and y are fractions of the viewport, so a resize just
           re-reads them instead of re-seeding the field */
        x: Math.random(),
        y: aloft ? -0.02 - Math.random() * 0.3 : Math.random(),
        r: r,
        /* near flakes fall faster and sway wider — the only depth cue a
           flat 2d field gets, and enough to stop it looking printed */
        fall: CONFIG.fallMin + depth * (CONFIG.fallMax - CONFIG.fallMin),
        sway: CONFIG.swayMin + Math.random() * (CONFIG.swayMax - CONFIG.swayMin),
        phase: Math.random() * Math.PI * 2,
        alpha: CONFIG.opacity * (0.35 + depth * 0.65),
        wind: 0
      });
    }
    return flakes;
  }

  /* where a flake sits right now, in px. One definition, so the frame
     loop and a standalone still-frame draw can never disagree. */
  function placeX(s, f) {
    return f.x * s.w + Math.sin(s.t * f.sway * Math.PI * 2 + f.phase) * CONFIG.swayPx + f.wind;
  }

  function wantedCount(w) {
    var base = Math.max(12, Math.min(CONFIG.maxFlakes, Math.round(w * CONFIG.perPx)));
    var held = Math.min(1, (Date.now() - since) / CONFIG.rampMs);
    return Math.round(base * (1 + (CONFIG.rampTo - 1) * held));
  }

  /* Called every drawn frame: the target creeps up by one flake at a
     time, so the fall thickens without a visible step. */
  function fit() {
    var want = wantedCount(state.w);
    var have = state.flakes.length;
    if (want > have) state.flakes = state.flakes.concat(seed(want - have, true));
    else if (want < have) state.flakes.length = want;
  }

  function resize() {
    if (!state) return;
    var dpr = Math.min(window.devicePixelRatio || 1, CONFIG.dprCap);
    var w = state.canvas.clientWidth || window.innerWidth;
    var h = state.canvas.clientHeight || window.innerHeight;
    state.w = w;
    state.h = h;
    state.canvas.width = Math.round(w * dpr);
    state.canvas.height = Math.round(h * dpr);
    state.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fit();
  }

  function draw() {
    var s = state;
    var ctx = s.ctx;
    ctx.clearRect(0, 0, s.w, s.h);
    ctx.fillStyle = '#ffffff';
    for (var i = 0; i < s.flakes.length; i++) {
      var f = s.flakes[i];
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(placeX(s, f), f.y * s.h, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* Redraw budget, same as the ambient grid's: this is a full-viewport
     fixed layer, so the compositor re-blends the whole screen on every
     draw and that, not the arcs, is the cost. */
  var MIN_MS = 24;

  function frame(ts) {
    var s = state;
    if (!s) return;
    s.raf = requestAnimationFrame(frame);
    if (s.last && ts - s.last < MIN_MS) return;
    var dt = s.last ? Math.min((ts - s.last) / 1000, 0.1) : 0;
    s.last = ts;
    s.t += dt;
    fit();
    /* dt-correct, so the redraw cap above cannot change how fast the
       wind decays; 1-exp() stays in [0,1) so it can never overshoot */
    var settle = 1 - Math.exp(-dt / CONFIG.windEase);
    for (var i = 0; i < s.flakes.length; i++) {
      var f = s.flakes[i];
      f.y += f.fall * dt;
      if (f.y > 1.02) {           /* clear of the bottom edge, so no pop */
        f.y = -0.02;
        f.x = Math.random();      /* re-enter somewhere new, not in a column */
        f.wind = 0;
      }
      if (s.pointer) {
        var dx = placeX(s, f) - s.pointer[0];
        var dy = f.y * s.h - s.pointer[1];
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < CONFIG.windRadius) {
          /* push along x, away from the cursor, hardest at the centre.
             dist can be 0, so pick a side rather than dividing by it. */
          var dir = dx === 0 ? (Math.random() < 0.5 ? -1 : 1) : (dx > 0 ? 1 : -1);
          f.wind += dir * CONFIG.windPush * (1 - dist / CONFIG.windRadius) * dt;
          if (f.wind > CONFIG.windMax) f.wind = CONFIG.windMax;
          else if (f.wind < -CONFIG.windMax) f.wind = -CONFIG.windMax;
        }
      }
      f.wind -= f.wind * settle;  /* drift back once the cursor has gone */
    }
    draw();
  }

  function initCanvas() {
    if (state) return;
    var canvas = document.createElement('canvas');
    /* borrows the ambient layer's geometry (fixed, inset 0, no pointer
       events) and its forced-colors hide from site.css; .snow-canvas
       only re-stacks it and gives the print rule something to name. */
    canvas.className = 'ambient-grid snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    var ctx = canvas.getContext('2d');
    if (!ctx) return; /* the page is complete without weather */

    state = {
      canvas: canvas, ctx: ctx, flakes: [], w: 0, h: 0, t: 0, last: 0, raf: 0,
      pointer: null,
      onMove: function (e) { if (state) state.pointer = [e.clientX, e.clientY]; },
      onLeave: function () { if (state) state.pointer = null; }
    };
    document.body.prepend(canvas);
    resize();

    if (rmQuery.matches) {
      draw();  /* one still frame: a quiet scatter, no fall, no wind */
      return;
    }
    window.addEventListener('mousemove', state.onMove, { passive: true });
    document.addEventListener('mouseleave', state.onLeave);
    state.raf = requestAnimationFrame(frame);
  }

  function destroyCanvas() {
    if (!state) return;
    var s = state;
    state = null;
    cancelAnimationFrame(s.raf);
    window.removeEventListener('mousemove', s.onMove);
    document.removeEventListener('mouseleave', s.onLeave);
    if (s.canvas.parentNode) s.canvas.parentNode.removeChild(s.canvas);
  }

  /* ---------- what the snow settles on ---------- */

  function capBoxes() {
    var capped = [];
    var all = document.querySelectorAll('div, section, article, aside, form, figure, pre, li, table');
    /* document order, so a parent is already marked by the time its
       children are tested and only the outermost box wears snow */
    Array.prototype.forEach.call(all, function (el) {
      if (el.closest(CAP_SKIP)) return;
      if (el.parentElement && el.parentElement.closest('.snow-cap')) return;
      var r = el.getBoundingClientRect();
      if (r.width < CAP_MIN_W || r.height < CAP_MIN_H) return;
      var cs = getComputedStyle(el);
      if (cs.position === 'fixed') return;
      /* any width, not >= 1: a 1px border computes to 0.8px on a
         fractional device pixel ratio, which is most laptops */
      var boxed = SIDES.every(function (side) {
        return cs['border' + side + 'Style'] === 'solid' &&
               parseFloat(cs['border' + side + 'Width']) > 0;
      });
      if (!boxed) return;
      el.classList.add('snow-cap');
      if (cs.overflow !== 'visible') el.classList.add('snow-cap-inside');
      capped.push(el);
    });
    return capped;
  }

  function dress() {
    if (dressing) return;
    var capped = capBoxes();

    var drift = document.createElement('div');
    drift.className = 'snow-drift';
    drift.setAttribute('aria-hidden', 'true');
    document.body.appendChild(drift);
    document.body.classList.add('has-snow-drift');

    /* same mark, with a cap and a little weather */
    var icon = document.querySelector('link[rel~="icon"]');
    var wasHref = icon ? icon.getAttribute('href') : null;
    if (icon) icon.setAttribute('href', 'favicon-snow.svg');

    dressing = { capped: capped, drift: drift, icon: icon, wasHref: wasHref };
  }

  function undress() {
    if (!dressing) return;
    var d = dressing;
    dressing = null;
    d.capped.forEach(function (el) { el.classList.remove('snow-cap', 'snow-cap-inside'); });
    if (d.drift.parentNode) d.drift.parentNode.removeChild(d.drift);
    document.body.classList.remove('has-snow-drift');
    if (d.icon && d.wasHref) d.icon.setAttribute('href', d.wasHref);
  }

  /* ---------- the switch ---------- */

  var OFF_KEY = 'snow:off';

  function wanted() {
    try { return localStorage.getItem(OFF_KEY) !== '1'; }
    catch (e) { return true; }  /* storage blocked: snow on, just not remembered */
  }

  function mount() { dress(); initCanvas(); }
  function unmount() { destroyCanvas(); undress(); }

  function setEnabled(on) {
    try { localStorage.setItem(OFF_KEY, on ? '0' : '1'); } catch (e) {}
    if (on) mount(); else unmount();
    syncSwitch();
  }

  function syncSwitch() {
    if (switchEl) switchEl.textContent = dressing ? 'snow off' : 'snow on';
  }

  /* lives in the footer's small print, beside the source-code link. It
     stays put when the snow is off — that is the only way back. */
  function mountSwitch() {
    var folio = document.querySelector('.folio');
    if (!folio || switchEl) return;
    switchEl = document.createElement('button');
    switchEl.type = 'button';
    switchEl.className = 'snow-switch';
    switchEl.addEventListener('click', function () { setEnabled(!dressing); });
    folio.appendChild(switchEl);
    syncSwitch();
  }

  window.Snow = {
    mount: mount, unmount: unmount, setEnabled: setEnabled, inSeason: inSeason
  };

  if (!inSeason(new Date())) return;

  var style = document.createElement('style');
  style.id = 'snow-style';
  style.textContent = CSS;
  document.head.appendChild(style);

  /* rebuild rather than patch when the motion preference flips, so the
     still-frame and falling modes never half-apply */
  var onPrefChange = function () {
    if (!state) return;
    destroyCanvas();
    initCanvas();
  };
  if (rmQuery.addEventListener) rmQuery.addEventListener('change', onPrefChange);
  else if (rmQuery.addListener) rmQuery.addListener(onPrefChange);

  document.addEventListener('visibilitychange', function () {
    if (!state || rmQuery.matches) return; /* the still frame has no loop */
    if (document.hidden) {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
      state.last = 0;
    } else if (!state.raf) {
      state.raf = requestAnimationFrame(frame);
    }
  });

  var resizePending = false;
  window.addEventListener('resize', function () {
    if (resizePending) return;
    resizePending = true;
    requestAnimationFrame(function () {
      resizePending = false;
      if (!state) return;
      resize();
      if (!state.raf) draw(); /* resizing clears the still frame */
    });
  });

  function start() {
    if (wanted()) mount();
    mountSwitch();
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();

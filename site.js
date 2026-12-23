// The site's one script. Without it every page still reads in full: the e-mail placeholder stays readable
// ("rschulz at physi dot uni-heidelberg dot de"), and the two drawn figures keep their captions.
"use strict";

// The e-mail address is never in the HTML as one string, so simple scrapers miss it.
document.querySelectorAll("[data-u][data-d]").forEach(function (el) {
  var addr = el.getAttribute("data-u") + "@" + el.getAttribute("data-d");
  var a = document.createElement("a");
  a.href = "mailto:" + addr;
  a.textContent = el.getAttribute("data-label") || addr;
  if (el.getAttribute("data-label")) a.setAttribute("aria-label", "Email " + addr);
  el.replaceWith(a);
});

// ---------------------------------------------------------------------------------------------------------
// Shared drawing helpers: a pgfplots-like frame with inward ticks, set in Latin Modern, in the page's colours.

var STILL = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function colours() {
  var s = getComputedStyle(document.documentElement);
  var v = function (n) { return s.getPropertyValue(n).trim(); };
  return { paper: v("--paper"), ink: v("--ink"), muted: v("--muted"), hair: v("--hair"), blue: v("--fig-blue"), sky: v("--fig-sky"), gold: v("--fig-gold") };
}

/** Sizes the canvas to its box and the screen's pixel ratio, and returns a context in CSS pixels. */
function fit(canvas, aspect) {
  var w = canvas.clientWidth;
  var h = Math.round(w * aspect);
  var r = window.devicePixelRatio || 1;
  canvas.style.height = h + "px";
  canvas.width = Math.round(w * r);
  canvas.height = Math.round(h * r);
  var ctx = canvas.getContext("2d");
  ctx.setTransform(r, 0, 0, r, 0, 0);
  return { ctx: ctx, w: w, h: h };
}

/** A plot box: data ranges mapped onto [x0, x1] × [y0, y1] in pixels, with y pointing up. */
function box(x0, y0, x1, y1, xr, yr) {
  return {
    x0: x0, y0: y0, x1: x1, y1: y1,
    X: function (x) { return x0 + (x - xr[0]) / (xr[1] - xr[0]) * (x1 - x0); },
    Y: function (y) { return y1 - (y - yr[0]) / (yr[1] - yr[0]) * (y1 - y0); },
  };
}

function font(px, italic) { return (italic ? "italic " : "") + px + 'px "LM Roman", "Latin Modern Roman", Georgia, serif'; }

/** A symbol in italics with an optional subscript, e.g. k_x, set from its left edge. Returns its width.
 *  An upright subscript (a digit, as in T₀) takes upright = true. */
function sym(ctx, x, y, base, sub, px, upright) {
  ctx.font = font(px, true);
  ctx.fillText(base, x, y);
  var w = ctx.measureText(base).width;
  if (!sub) return w;
  ctx.font = font(Math.round(px * 0.72), !upright);
  ctx.fillText(sub, x + w + 0.5, y + px * 0.22);
  return w + 0.5 + ctx.measureText(sub).width;
}

/** A run of pieces set one after the other, each [text, italic], e.g. |k| / T. Returns its width. */
function run(ctx, x, y, pieces, px) {
  var x0 = x;
  pieces.forEach(function (p) { ctx.font = font(px, p[1]); ctx.fillText(p[0], x, y); x += ctx.measureText(p[0]).width; });
  return x - x0;
}

/** An upright piece of text after a symbol. Returns its width. */
function text(ctx, x, y, s, px) {
  ctx.font = font(px);
  ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}

/** The frame with its ticks. fmt writes the tick labels, and xfmt those of the x axis if they differ. */
function frame(ctx, b, c, xticks, yticks, fmt, xfmt) {
  var label = function (v) { return fmt(v).replace("-", "−"); };
  ctx.save();
  ctx.strokeStyle = c.ink;
  ctx.fillStyle = c.ink;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(b.x0 + 0.5, b.y0 + 0.5, b.x1 - b.x0, b.y1 - b.y0);
  ctx.font = font(13.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  xticks.forEach(function (t) {
    var x = Math.round(b.X(t)) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, b.y1); ctx.lineTo(x, b.y1 - 5); ctx.moveTo(x, b.y0); ctx.lineTo(x, b.y0 + 5); ctx.stroke();
    ctx.fillText(xfmt ? xfmt(t) : label(t), x, b.y1 + 6);
  });
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  yticks.forEach(function (t) {
    var y = Math.round(b.Y(t)) + 0.5;
    ctx.beginPath(); ctx.moveTo(b.x0, y); ctx.lineTo(b.x0 + 5, y); ctx.moveTo(b.x1, y); ctx.lineTo(b.x1 - 5, y); ctx.stroke();
    ctx.fillText(label(t), b.x0 - 6, y);
  });
  ctx.restore();
}

function clip(ctx, b) {
  ctx.beginPath();
  ctx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  ctx.clip();
}

/** A polyline through points [x, y], mapped by the box b. */
function line(ctx, b, pts) {
  ctx.beginPath();
  pts.forEach(function (p, k) { k ? ctx.lineTo(b.X(p[0]), b.Y(p[1])) : ctx.moveTo(b.X(p[0]), b.Y(p[1])); });
  ctx.stroke();
}

/** Runs draw(t, dt) on animation frames while the figure is on screen. With reduced motion it never starts. */
function animate(canvas, draw) {
  var on = false, raf = 0, last = 0, t = 0, seen = false;
  function tick(now) {
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    t += dt;
    draw(t, dt);
    raf = requestAnimationFrame(tick);
  }
  function start() { if (!on && !STILL && !document.hidden) { on = true; last = 0; raf = requestAnimationFrame(tick); } }
  function stop() { on = false; cancelAnimationFrame(raf); }
  new IntersectionObserver(function (es) { seen = es[0].isIntersecting; if (seen) start(); else stop(); }, { threshold: 0.15 }).observe(canvas);
  document.addEventListener("visibilitychange", function () { if (document.hidden) stop(); else if (seen) start(); });
  return { restart: function () { t = 0; draw(0, 0); }, now: function () { return t; } };
}

/** Seeded random numbers (mulberry32), so every replay is a new draw. */
function rng(seed) {
  var s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------------------------------------------------
// The hydrodynamic attractor of Müller–Israel–Stewart theory in Bjorken flow (home page).
//
// With w = τT and the pressure anisotropy A = (P_T − P_L)/P = 9φ/(2ε), the two equations on the page give
//   (1 + A/12) · w dA/dw = 12 C_η/C_τ − (3/2) w A / C_τ − A²/3,
// with C_η = η/s = 1/4π and C_τ = τ_π T = (2 − ln 2)/2π, the values of Heller and Spaliński (2015). At w → 0 the
// attractor starts at A = 6 (C_η/C_τ)^{1/2}; at large w every solution approaches Navier–Stokes, A = 8 C_η / w.
// RK4 in ln w. Checked on 4 Dec 2026 against a direct RK4 integration of the two equations in τ: same A to 1e-5.

function attractorFigure(canvas) {
  var CE = 1 / (4 * Math.PI), CT = (2 - Math.log(2)) / (2 * Math.PI);
  var WMAX = 1.25, YR = [-2, 9], A00 = 6 * Math.sqrt(CE / CT);
  function rhs(w, A) { return (12 * CE / CT - 1.5 * w * A / CT - A * A / 3) / (1 + A / 12); } // dA / d ln w
  function solve(w0, A0) {
    var s = Math.log(w0), A = A0, n = 600, h = (Math.log(WMAX) - s) / n, pts = [ [w0, A0] ];
    for (var i = 0; i < n; i++) {
      var w = Math.exp(s), wm = Math.exp(s + h / 2), we = Math.exp(s + h);
      var k1 = rhs(w, A), k2 = rhs(wm, A + h / 2 * k1), k3 = rhs(wm, A + h / 2 * k2), k4 = rhs(we, A + h * k3);
      A += h / 6 * (k1 + 2 * k2 + 2 * k3 + k4);
      s += h;
      pts.push([Math.exp(s), A]);
    }
    return pts;
  }
  var attractor = [ [0, A00] ].concat(solve(1e-4, A00));
  var navier = [];
  for (var x = 8 * CE / (YR[1] + 1); x <= WMAX; x += 0.004) navier.push([x, 8 * CE / x]);

  // nine solutions per run, their starting anisotropies spread over [−1.5, 7.5], their starting w over [0.06, 0.3]
  var seed = 7, curves = [];
  function newSet() {
    var r = rng(seed++);
    curves = [];
    for (var i = 0; i < 9; i++) curves.push(solve(0.06 + 0.24 * r(), -1.5 + 9 * (i + r()) / 9));
  }
  newSet();

  var RUN = 6.5, HOLD = 3.5, g, c, cycle = 0;
  function layout() { g = fit(canvas, canvas.clientWidth < 560 ? 0.85 : 0.58); c = colours(); }

  function draw(t) {
    draw.t = t;
    var n = Math.floor(t / (RUN + HOLD));
    if (!STILL && n !== cycle) { cycle = n; newSet(); }
    var u = STILL ? 1 : Math.min(1, (t % (RUN + HOLD)) / RUN);
    var wNow = WMAX * Math.pow(u, 1.45);
    var ctx = g.ctx, w = g.w, h = g.h;

    ctx.fillStyle = c.paper;
    ctx.fillRect(0, 0, w, h);
    var b = box(58, 12, w - 14, h - 46, [0, WMAX], YR);
    frame(ctx, b, c, [0, 0.2, 0.4, 0.6, 0.8, 1, 1.2], [-2, 0, 2, 4, 6, 8], function (v) { return String(Math.round(v * 10) / 10); });

    ctx.save();
    clip(ctx, b);
    ctx.strokeStyle = c.hair; ctx.lineWidth = 0.8;
    line(ctx, b, [ [0, 0], [WMAX, 0] ]);
    ctx.strokeStyle = c.gold; ctx.lineWidth = 1.6; ctx.setLineDash([6, 4]);
    line(ctx, b, navier);
    ctx.setLineDash([]);
    curves.forEach(function (pts, i) {
      if (wNow < pts[0][0]) return;
      var shown = pts.filter(function (p) { return p[0] <= wNow; });
      var head = shown[shown.length - 1];
      ctx.strokeStyle = i % 2 ? c.sky : c.blue; ctx.lineWidth = 1.4;
      line(ctx, b, shown);
      ctx.fillStyle = c.paper; ctx.beginPath(); ctx.arc(b.X(pts[0][0]), b.Y(pts[0][1]), 2.6, 0, 7); ctx.fill(); ctx.stroke();
      if (u < 1) { ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(b.X(head[0]), b.Y(head[1]), 3.1, 0, 7); ctx.fill(); }
    });
    ctx.strokeStyle = c.ink; ctx.lineWidth = 2.2;
    line(ctx, b, attractor);
    ctx.restore();

    // labels on the curves instead of a legend, and the axes
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillStyle = c.ink;
    text(ctx, b.X(0.93), b.Y(1.7), "attractor", 15);
    ctx.fillStyle = c.gold;
    text(ctx, b.X(0.125), b.Y(8.35), "Navier–Stokes", 15);
    ctx.fillStyle = c.ink;
    var lx = (b.x0 + b.x1) / 2 - 28, ly = h - 8;
    lx += sym(ctx, lx, ly, "w", "", 16);
    lx += text(ctx, lx, ly, " = ", 16);
    sym(ctx, lx, ly, "τT", "", 16);
    ctx.save(); ctx.translate(18, (b.y0 + b.y1) / 2 + 5); ctx.rotate(-Math.PI / 2); sym(ctx, 0, 0, "A", "", 16); ctx.restore();
  }

  layout();
  var run = animate(canvas, draw);
  draw(0);
  window.addEventListener("resize", function () { layout(); draw(draw.t || 0); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { layout(); draw(draw.t || 0); });
  var btn = canvas.parentElement.querySelector(".replay");
  if (btn) btn.addEventListener("click", function () { newSet(); cycle = 0; run.restart(); });
}

// ---------------------------------------------------------------------------------------------------------
// Langevin charm quarks in a medium that starts to flow and then cools (Research page).
//
// Eq. (1) holds in the rest frame of the medium. The medium here is homogeneous, with temperature T(t) and
// velocity v(t) along x. Each step boosts a quark into that frame, takes the Itô step dk^i = −η_D k^i dt' + √κ dW^i
// there, with η_D = κ/(2T E'), and boosts it back. dt' = dt E'/E, because the quark's proper time is the same in
// both frames. The stationary state is then the thermal distribution of the moving medium, e^{−u·k/T}.
// κ = 2T³/(D_s T) with 2πTD_s = 5 at every temperature, so the drag falls like T² when the medium cools.
// Units of T₀, the temperature before the cooling, and M = 5T₀. η₀ = κ(T₀)/(2MT₀) is the drag at small momentum
// before the cooling, and the clock counts η₀t. Euler–Maruyama with dt = 0.02/T₀.
// The quarks' temperature is P/n in their own rest frame (the frame of their current N^μ), from N^μ and T^μν of
// the sample, and their velocity is N^x/N^0. For a thermal sample these are T and v exactly.
// Checked on 6 Dec 2026 with 40 000 quarks started from an exact sample of the medium's thermal distribution at
// (T, v) = (T₀, 0.6) and (0.6 T₀, 0.6): over 40/T₀ both stay at T and v to 0.2 %, at dt and at dt/4. The closed
// form of the thermal k_x distribution in thermalOf gave the mean and widths of a 200 000-quark sample to 0.3 %.

function langevinFigure(canvas) {
  var N = 4000, M = 5, K0 = 0.8 * Math.PI, DT = 0.02, ETA0 = K0 / (2 * M);
  // the medium's history in η₀t: at rest at T₀, then it flows at v = 0.6 along x, then it cools to 0.6 T₀
  var VMAX = 0.6, TLOW = 0.6, FLOW = [3.5, 5.5], COOL = [7.5, 9.5], SEND = 15;
  // RATE is η₀t per second of real time, so one run takes 30 s
  var RATE = 0.5, HOLD = 4, REC = 0.05, XR = [-10, 14], YR = [-12, 12], BINS = 60, narrow = false;
  var kx = new Float64Array(N), ky = new Float64Array(N), kz = new Float64Array(N);
  var seed = 3, r, spare = null, simT = 0, acc = 0, holding = 0, hist = [], nextRec = 0, g, c, B;

  function smooth(x) { return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); }
  function medium(s) {
    return { v: VMAX * smooth((s - FLOW[0]) / (FLOW[1] - FLOW[0])),
             T: 1 - (1 - TLOW) * smooth((s - COOL[0]) / (COOL[1] - COOL[0])) };
  }
  var mediumT = [], mediumV = [];
  for (var s0 = 0; s0 <= SEND + 1e-9; s0 += 0.05) { var m0 = medium(s0); mediumT.push([s0, m0.T]); mediumV.push([s0, m0.v]); }

  function gauss() {
    if (spare !== null) { var s = spare; spare = null; return s; }
    var u = 1 - r(), v = r(), m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(2 * Math.PI * v);
    return m * Math.cos(2 * Math.PI * v);
  }
  // every quark starts with 7T₀ < |k| < 9T₀, in a random direction
  function reset() {
    r = rng(seed++); spare = null; simT = 0; acc = 0; holding = 0; hist = []; nextRec = 0;
    for (var i = 0; i < N; i++) {
      var k = 7 + 2 * r(), ct = 2 * r() - 1, st = Math.sqrt(1 - ct * ct), ph = 2 * Math.PI * r();
      kx[i] = k * st * Math.cos(ph); ky[i] = k * st * Math.sin(ph); kz[i] = k * ct;
    }
    record();
  }
  function step() {
    var m = medium(ETA0 * (simT + DT / 2)), T = m.T, v = m.v, ga = 1 / Math.sqrt(1 - v * v), kap = K0 * T * T * T;
    for (var i = 0; i < N; i++) {
      var E = Math.sqrt(kx[i] * kx[i] + ky[i] * ky[i] + kz[i] * kz[i] + M * M);
      var px = ga * (kx[i] - v * E), Ep = ga * (E - v * kx[i]), py = ky[i], pz = kz[i];
      var h = DT * Ep / E, eta = kap / (2 * T * Ep), sq = Math.sqrt(kap * h);
      px += -eta * px * h + sq * gauss();
      py += -eta * py * h + sq * gauss();
      pz += -eta * pz * h + sq * gauss();
      var En = Math.sqrt(px * px + py * py + pz * pz + M * M);
      kx[i] = ga * (px + v * En); ky[i] = py; kz[i] = pz;
    }
    simT += DT;
  }
  // the quarks' velocity N^x/N^0 and their temperature P/n in the rest frame of their current
  function moments() {
    var N0 = 0, Nx = 0, Ny = 0, Nz = 0, T00 = 0, T0x = 0, T0y = 0, T0z = 0;
    var Txx = 0, Tyy = 0, Tzz = 0, Txy = 0, Txz = 0, Tyz = 0;
    for (var i = 0; i < N; i++) {
      var a = kx[i], b = ky[i], d = kz[i], E = Math.sqrt(a * a + b * b + d * d + M * M);
      N0 += 1; Nx += a / E; Ny += b / E; Nz += d / E; T00 += E; T0x += a; T0y += b; T0z += d;
      Txx += a * a / E; Tyy += b * b / E; Tzz += d * d / E; Txy += a * b / E; Txz += a * d / E; Tyz += b * d / E;
    }
    var n = Math.sqrt(N0 * N0 - Nx * Nx - Ny * Ny - Nz * Nz), u0 = N0 / n, ux = Nx / n, uy = Ny / n, uz = Nz / n;
    var e = u0 * u0 * T00 - 2 * u0 * (ux * T0x + uy * T0y + uz * T0z) + ux * ux * Txx + uy * uy * Tyy + uz * uz * Tzz
          + 2 * (ux * uy * Txy + ux * uz * Txz + uy * uz * Tyz);
    return { T: (e - (T00 - Txx - Tyy - Tzz)) / (3 * n), v: Nx / N0 };
  }
  function record() {
    var s = ETA0 * simT;
    if (s + 1e-9 < nextRec) return;
    var q = moments();
    hist.push([s, q.T, q.v]);
    nextRec += REC;
  }
  function runAll() { while (ETA0 * simT < SEND) { step(); record(); } }

  // The medium's thermal distribution in the lab, e^{−γ(E − v k_x)/T}, integrated over k_y and k_z in closed form.
  // With E_x = (k_x² + M²)^{1/2} and a = γ/T, the k_x distribution goes as e^{−γ(E_x − v k_x)/T} (E_x/a + 1/a²), and
  // the mean of k_y² + k_z² in each k_x slice as (2E_x²/a² + 6E_x/a³ + 6/a⁴) / (E_x/a + 1/a²).
  function thermalOf(T, v) {
    var ga = 1 / Math.sqrt(1 - v * v), a = ga / T, dq = 0.05, z = 0, mx = 0, mxx = 0, mpp = 0, pts = [];
    for (var q = -25; q <= 30; q += dq) {
      var cx = Math.sqrt(q * q + M * M), e = Math.exp(-(ga * (cx - v * q) - M) / T);
      var f = e * (cx / a + 1 / (a * a));
      z += f; mx += f * q; mxx += f * q * q; mpp += e * (2 * cx * cx / (a * a) + 6 * cx / (a * a * a) + 6 / (a * a * a * a));
      if (q >= XR[0] - dq && q <= XR[1] + dq) pts.push([q, f]);
    }
    var peak = 0;
    pts.forEach(function (p) { p[1] /= z * dq; peak = Math.max(peak, p[1]); });
    mx /= z;
    return { pts: pts, peak: peak, mx: mx, sx: Math.sqrt(mxx / z - mx * mx), sy: Math.sqrt(mpp / z / 2) };
  }

  // Four panels, two by two on a wide screen. On a phone they stand one below the other and fit on one screen:
  // the upper two share the k_x axis and the lower two the time axis, and the k_x range is wider, so that the
  // k_x–k_y panel can be lower than it is wide with the same scale on both axes.
  function layout() {
    var w = canvas.clientWidth, side, L, R, P, V, unit, tall;
    narrow = w < 560;
    XR = narrow ? [-13, 19] : [-10, 14];
    if (narrow) {
      unit = (w - 64) / (XR[1] - XR[0]);
      tall = Math.max(196, Math.round(20.4 * unit));
      YR = [-tall / (2 * unit), tall / (2 * unit)];
      L = box(52, 6, w - 12, 6 + tall, XR, YR);
      R = box(52, L.y1 + 9, w - 12, L.y1 + 97, XR, [0, 0.25]);
      P = box(52, R.y1 + 50, w - 12, R.y1 + 130, [0, SEND], [0.4, 2.4]);
      V = box(52, P.y1 + 9, w - 12, P.y1 + 89, [0, SEND], [-0.1, 0.8]);
    } else {
      YR = [-12, 12];
      side = Math.round(0.4 * w);
      L = box(52, 10, 52 + side, 10 + side, XR, YR);
      R = box(L.x1 + 74, 10, w - 12, L.y1, XR, [0, 0.25]);
      P = box(52, L.y1 + 66, L.x1, L.y1 + 66 + Math.round(0.62 * side), [0, SEND], [0.4, 2.4]);
      V = box(R.x0, P.y0, R.x1, P.y1, [0, SEND], [-0.1, 0.8]);
    }
    B = { L: L, R: R, P: P, V: V };
    g = fit(canvas, (V.y1 + (narrow ? 42 : 46)) / w);
    c = colours();
  }

  function oneDecimal(v) { return String(Math.round(v * 10) / 10); }
  function none() { return ""; }
  /** "base_sub / T₀", e.g. k_x / T₀, from its left edge. */
  function perT0(ctx, x, y, base, sub) {
    var x0 = x;
    x += sym(ctx, x, y, base, sub, 16);
    x += text(ctx, x, y, " / ", 16);
    return x + sym(ctx, x, y, "T", "0", 16, true) - x0;
  }
  function etaT(ctx, x, y) { x += sym(ctx, x, y, "η", "0", 16, true); sym(ctx, x + 1, y, "t", "", 16); }
  function yLabel(ctx, x, b, half, draw) { ctx.save(); ctx.translate(x, (b.y0 + b.y1) / 2 + half); ctx.rotate(-Math.PI / 2); draw(); ctx.restore(); }
  function dot(ctx, b, x, y, colour) { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(b.X(x), b.Y(y), 3.1, 0, 7); ctx.fill(); }

  function draw(t, dt) {
    if (!STILL && dt) {
      if (ETA0 * simT < SEND) { acc += dt * RATE / ETA0; while (acc >= DT && ETA0 * simT < SEND) { step(); record(); acc -= DT; } }
      else if ((holding += dt) > HOLD) reset();
    }
    var ctx = g.ctx, w = g.w, h = g.h, L = B.L, R = B.R, P = B.P, V = B.V;
    var s = Math.min(SEND, ETA0 * simT), med = medium(s), th = thermalOf(med.T, med.v), now = hist[hist.length - 1];
    ctx.fillStyle = c.paper;
    ctx.fillRect(0, 0, w, h);
    ctx.lineJoin = "round";

    // the quarks in the k_x–k_y plane, and the medium's thermal distribution as an ellipse at two standard deviations
    var kTicks = narrow ? [-12, -8, -4, 0, 4, 8, 12, 16] : [-8, -4, 0, 4, 8, 12], q2 = narrow ? 1.6 : 2;
    frame(ctx, L, c, kTicks, [-8, -4, 0, 4, 8], String, narrow && none);
    ctx.save();
    clip(ctx, L);
    ctx.fillStyle = c.blue;
    for (var i = 0; i < N; i++) ctx.fillRect(L.X(kx[i]) - q2 / 2, L.Y(ky[i]) - q2 / 2, q2, q2);
    ctx.strokeStyle = c.ink; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(L.X(th.mx), L.Y(0), L.X(2 * th.sx) - L.X(0), L.Y(0) - L.Y(2 * th.sy), 0, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // the distribution of k_x against the medium's thermal one
    frame(ctx, R, c, kTicks, [0, 0.1, 0.2], oneDecimal);
    var hb = new Float64Array(BINS), bw = (XR[1] - XR[0]) / BINS, steps = [ [XR[0], 0] ];
    for (var j = 0; j < N; j++) {
      var bi = Math.floor((kx[j] - XR[0]) / bw);
      if (bi >= 0 && bi < BINS) hb[bi] += 1 / (N * bw);
    }
    for (var p = 0; p < BINS; p++) steps.push([XR[0] + p * bw, hb[p] ], [XR[0] + (p + 1) * bw, hb[p] ]);
    steps.push([XR[1], 0]);
    ctx.save();
    clip(ctx, R);
    ctx.strokeStyle = c.blue; ctx.lineWidth = 1.6;
    line(ctx, R, steps);
    ctx.strokeStyle = c.ink; ctx.lineWidth = 2;
    line(ctx, R, th.pts);
    ctx.restore();

    // the temperature and the velocity, of the medium (black) and of the quarks (blue)
    frame(ctx, P, c, [0, 5, 10, 15], narrow ? [1, 2] : [0.5, 1, 1.5, 2], oneDecimal, narrow && none);
    frame(ctx, V, c, [0, 5, 10, 15], narrow ? [0, 0.3, 0.6] : [0, 0.2, 0.4, 0.6, 0.8], oneDecimal);
    [ [P, mediumT, 1, med.T], [V, mediumV, 2, med.v] ].forEach(function (q) {
      var b = q[0];
      ctx.save();
      clip(ctx, b);
      if (q[2] === 2) { ctx.strokeStyle = c.hair; ctx.lineWidth = 0.8; line(ctx, b, [ [0, 0], [SEND, 0] ]); }
      ctx.strokeStyle = c.ink; ctx.lineWidth = 2;
      line(ctx, b, q[1]);
      ctx.strokeStyle = c.blue; ctx.lineWidth = 1.6;
      line(ctx, b, hist.map(function (e) { return [e[0], e[q[2]] ]; }));
      if (s < SEND) { dot(ctx, b, s, q[3], c.ink); dot(ctx, b, now[0], now[q[2]], c.blue); }
      ctx.restore();
    });

    // labels on the curves instead of a legend, the clock, and the axes
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = c.ink;
    text(ctx, Math.min(R.X(th.mx + 1.25 * th.sx), R.x1 - 56), R.Y(0.62 * th.peak), "thermal", 15);
    text(ctx, P.X(0.35), P.Y(narrow ? 0.54 : 0.8), "medium", 15);
    text(ctx, V.X(6.1), V.Y(0.65), "medium", 15);
    ctx.fillStyle = c.blue;
    if (s > 1) text(ctx, P.X(1.7), P.Y(1.72), "quarks", 15);
    if (s > 6.5) text(ctx, V.X(7.3), V.Y(narrow ? 0.18 : 0.27), "quarks", 15);

    ctx.fillStyle = c.muted;
    var label = " = " + s.toFixed(1);
    ctx.font = font(15); var wl = ctx.measureText(label).width;
    ctx.font = font(15, true); var we = ctx.measureText("η").width + ctx.measureText("t").width;
    ctx.font = font(11); we += ctx.measureText("0").width + 1;
    var cx0 = L.x1 - 8 - wl - we;
    etaT(ctx, cx0, L.y0 + 22);
    text(ctx, cx0 + we, L.y0 + 22, label, 15);

    ctx.fillStyle = c.ink;
    (narrow ? [R] : [L, R]).forEach(function (b) { perT0(ctx, (b.x0 + b.x1) / 2 - 24, b.y1 + 36, "k", "x"); });
    (narrow ? [V] : [P, V]).forEach(function (b) { etaT(ctx, (b.x0 + b.x1) / 2 - 8, b.y1 + 36); });
    yLabel(ctx, 16, L, 20, function () { perT0(ctx, 0, 0, "k", "y"); });
    yLabel(ctx, 16, P, 20, function () { perT0(ctx, 0, 0, "T", ""); });
    yLabel(ctx, V.x0 - 36, V, 4, function () { sym(ctx, 0, 0, "v", "", 16); });
  }

  reset();
  if (STILL) runAll();
  layout();
  animate(canvas, draw);
  draw(0, 0);
  window.addEventListener("resize", function () { layout(); draw(0, 0); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { layout(); draw(0, 0); });
  var btn = canvas.parentElement.querySelector(".replay");
  if (btn) btn.addEventListener("click", function () { reset(); if (STILL) runAll(); draw(0, 0); });
}

// Each figure starts once Latin Modern has loaded, so its labels are set in it from the first frame.
var FIGURES = { attractor: attractorFigure, langevin: langevinFigure };
var plots = document.querySelectorAll("canvas[data-fig]");
if (plots.length) {
  var fontsReady = document.fonts && document.fonts.load ? Promise.all([document.fonts.load(font(15)), document.fonts.load(font(15, true))]) : Promise.resolve();
  fontsReady.catch(function () {}).then(function () {
    plots.forEach(function (cv) { var f = FIGURES[cv.getAttribute("data-fig")]; if (f) f(cv); });
  });
}

// Procedural anime-style art: cel-shaded fighters, auras, ki glows, ability icons, map ground and props.
'use strict';
const OUT = '#1c1024';
const RES = 2;            // sprite supersampling
const SPR_SCALE = .78;    // world size of a fighter sprite
const TAU2 = Math.PI * 2;

function hex2rgb(h) {
  if (h[0] === '#') { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  const m = h.match(/[\d.]+/g); return [+m[0], +m[1], +m[2]];
}
function shade(h, a) { // a in -1..1, negative darkens
  const [r, g, b] = hex2rgb(h), f = v => Math.max(0, Math.min(255, Math.round(a < 0 ? v * (1 + a) : v + (255 - v) * a)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function rgba(h, a) { const [r, g, b] = hex2rgb(h); return `rgba(${r},${g},${b},${a})`; }

// ---------------------------------------------------------------- path helpers
// Every path function starts its own subpath, so cel() can combine two copies with an even-odd fill.
function capsule(c, x0, y0, r0, x1, y1, r1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || .01, a = Math.atan2(dy, dx);
  const o = Math.acos(Math.max(-1, Math.min(1, (r0 - r1) / d)));
  c.moveTo(x0 + Math.cos(a + o) * r0, y0 + Math.sin(a + o) * r0);
  c.arc(x0, y0, r0, a + o, a + TAU2 - o);
  c.arc(x1, y1, r1, a - o, a + o);
  c.closePath();
}
function ell(c, x, y, rx, ry, rot = 0) { c.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx); c.ellipse(x, y, rx, ry, rot, 0, TAU2); c.closePath(); }
function polyPath(c, pts) { c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); }
function bez(a, b, d, e, n) {
  return Array.from({length: n}, (_, i) => { const t = i / (n - 1), u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [0, 1].map(j => k[0] * a[j] + k[1] * b[j] + k[2] * d[j] + k[3] * e[j]); });
}
function tube(c, pts, r0, r1) { // tapered tube along a polyline, as one closed outline
  const n = pts.length, A = [], B = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)];
    const dx = q[0] - o[0], dy = q[1] - o[1], d = Math.hypot(dx, dy) || 1, r = r0 + (r1 - r0) * i / (n - 1);
    A.push([p[0] - dy / d * r, p[1] + dx / d * r]); B.push([p[0] + dy / d * r, p[1] - dx / d * r]);
  }
  c.moveTo(A[0][0], A[0][1]); for (const p of A) c.lineTo(p[0], p[1]);
  for (let i = n - 1; i >= 0; i--) c.lineTo(B[i][0], B[i][1]);
  c.closePath();
}
function line(c, pts, col, w) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) c.lineTo(p[0], p[1]); c.strokeStyle = col; c.lineWidth = w; c.stroke(); c.strokeStyle = OUT; }

// Cel shading: light from the upper right gives a highlight rim there and a shadow crescent lower left, then an ink outline.
function cel(c, path, col, o = {}) {
  const d = o.d ?? 2.4, h = o.h ?? 1;
  c.save();
  c.beginPath(); path(c); c.clip();
  c.fillStyle = o.hi || shade(col, .4); c.fill();
  c.translate(-h, h); c.beginPath(); path(c); c.fillStyle = col; c.fill(); c.translate(h, -h);
  if (d) { c.beginPath(); path(c); c.translate(d, -d * .6); path(c); c.translate(-d, d * .6); c.fillStyle = o.sh || shade(col, -.32); c.fill('evenodd'); }
  c.restore();
  if (o.line !== 0) { c.beginPath(); path(c); c.lineWidth = o.lw || 1.3; c.strokeStyle = OUT; c.stroke(); }
}

// ---------------------------------------------------------------- hair silhouettes
// Head-centred (radius ~8.2), face toward +x. [x,y] = corner, [x,y,1] = curve control point.
// Edges between far corners bow toward the head so spikes read sharp. `back` = mane drawn behind the body.
const HL = [[-3.6, 1.8], [-1.4, -1.8], [.8, 1.6], [1.6, -3.2]];      // hairline around the ear
const HLP = [[-3.6, 1], [-1.6, -2], [.4, .2], [1.2, -3.6]];          // hairline for a widow's peak
const HAIRS = {
  goku: {ears: 1, pts: [[2.6, -3.6], [4.6, .6], [5.6, -3.4], [7.6, -.4], [8.4, -4.2], [13.6, -5.6], [9.4, -8.6], [14.6, -14.6], [7.2, -11.8], [6.4, -21.5], [1.2, -12.6], [-6.4, -20.6], [-6.6, -11.2], [-16.8, -13.6], [-9.6, -6.4], [-19.6, -3.6], [-9.8, .6], [-16.2, 7.8], [-7.8, 4.2], [-10.6, 11.6], [-4.8, 5.4], ...HL]},
  ssj: {ears: 1, pts: [[2.8, -3.6], [5.2, 1.4], [6.2, -3.6], [9, -5.2], [14.4, -11], [9.6, -11.4], [12, -21], [5.6, -14.4], [3.8, -27], [-.8, -14.8], [-6.8, -25.4], [-6.8, -12.6], [-15.2, -20], [-9.4, -8], [-18, -9.4], [-9.4, -1.6], [-14.6, 4.2], [-5.6, 4.6], ...HL]},
  ssj3: {ears: 1, pts: [[2.8, -3.6], [5.4, 1.6], [6.4, -3.6], [9.2, -5.2], [14.6, -10.4], [9.4, -11.2], [11.4, -19.6], [4.6, -13.6], [2.6, -22.6], [-2.4, -13.4], [-9.6, -19.4], [-8.2, -9.6], [-14.6, -9.6], [-8.4, -2.4], [-6.2, 4], ...HL],
    back: [[-4, -10], [-11, -8], [-15, 4], [-11, 4], [-18, 20], [-12, 18], [-19, 36], [-12.5, 32], [-17, 50], [-9, 41], [-10, 55], [-4, 39], [-2, 22], [0, 6]]},
  vegeta: {ears: 1, pts: [[4.4, -2.4], [7.6, -5.6], [9.6, -7.6], [12.6, -13.4], [9.4, -14.6], [10.4, -22], [6, -18.6], [4.6, -31], [1, -20.4], [-3.6, -29.6], [-3.6, -18.2], [-10.4, -24.4], [-8.2, -12.4], [-13.6, -12.6], [-8.6, -4.6], [-10.6, 1.2], [-5.8, 2.4], ...HLP]},
  gohan: {ears: 1, pts: [[2.8, -3.6], [5.2, 1], [6.2, -3.6], [7.4, -.6], [8.4, -4.4], [13.2, -7.6], [9, -9.6], [12, -15.6], [5.4, -12.6], [3.6, -19], [-1, -12.6], [-7.6, -17.4], [-6.6, -10.2], [-14.4, -11.2], [-8.8, -4.2], [-14.6, 1.8], [-7.2, 3], [-10, 8.6], [-4.6, 5.4], ...HL]},
  beast: {ears: 1, pts: [[2.8, -3.6], [5.4, 1.6], [6.4, -3.6], [9.4, -5.6], [16, -13], [10, -12.4], [13.4, -27], [5.8, -16], [3.4, -38], [-1.4, -16.4], [-9.8, -33], [-6.8, -13.4], [-18.4, -23], [-9.4, -6.8], [-18.4, -6.4], [-8.8, .4], [-12.8, 6.4], [-5.2, 5], ...HL]},
  trunks: {ears: 0, pts: [[3, -4.6], [5.6, -1.8], [6.6, -4.4], [9.8, -.4], [9.6, -5], [9.6, -11.6, 1], [2, -11.8], [-6.8, -12.2, 1], [-9.6, -3.6], [-10.8, 6], [-8, 4], [-7.6, 8.8], [-5, 5.2], [-3.2, 9.2], [-1.4, 5], [.8, 7.8], [1.4, 1.6], [1.8, -2.4]]},
  a17: {ears: 0, pts: [[3.2, -4.8], [6, -1.8], [7, -4.4], [9.6, -.6], [9.6, -5], [9.4, -11.4, 1], [1.6, -11.6], [-7.6, -11.6, 1], [-10, -2], [-10.6, 9], [-7.6, 6.8], [-6.8, 11], [-4.6, 7], [-2.6, 11], [-1, 6], [1, 9.6], [1.6, 2], [1.8, -2.4]]},
  a18: {ears: 0, pts: [[2.4, -4.6], [7, -1.6], [8, -3.8], [10, .4], [9.8, -5.2], [9.8, -11.8, 1], [1.8, -12], [-8.2, -11.6, 1], [-10.2, -1], [-10.4, 6.2], [-7.8, 4.8], [-6.6, 8.4], [-3.6, 5.6], [-1, 8.6], [.8, 4.4], [2.6, 8.4], [2, 2], [1.8, -2.2]]},
  broly: {ears: 1, pts: [[2.8, -3.6], [5.6, -.2], [6.4, -3.8], [8, -4.2], [12.4, -8], [8.6, -10], [11, -16], [4.4, -12.6], [2, -19], [-2.2, -12.6], [-9.6, -17], [-7.6, -9.8], [-16.6, -9.6], [-9.4, -3], [-16.4, 4], [-8.6, 3.2], [-12.6, 10.4], [-4.8, 5.6], ...HL]},
  brolyssj: {ears: 1, pts: [[2.8, -3.6], [5.4, 1.4], [6.4, -3.8], [9.4, -5.8], [17.6, -11.6], [10.6, -12.4], [15.6, -24], [6.8, -15.4], [4.6, -34], [-.8, -15.6], [-9.6, -31], [-7.4, -12.8], [-20.4, -23], [-9.8, -6.4], [-22.4, -6], [-9.8, 1.4], [-18, 10], [-5.6, 5.6], ...HL]},
  fusion: {ears: 1, pts: [[3.6, -3.6], [5.6, 2.6], [6.6, -3.2], [8.6, -5.2], [13.4, -10.4], [9, -11.6], [10.8, -20], [5, -14.6], [3, -26], [-1.2, -14.8], [-7.6, -24], [-6.6, -12], [-14.4, -17], [-8.8, -6.4], [-15, -6.2], [-8.2, .8], [-10.4, 5.2], [-4.8, 4.2], ...HLP]},
  vegito: {ears: 1, pts: [[4, -2.6], [5.8, 3], [6.6, -3.2], [8.4, -5.2], [12.4, -11.4], [8.8, -12.6], [9.8, -20], [4.6, -16.4], [3.4, -26.6], [-.8, -17], [-5.6, -25], [-4.8, -15.6], [-11.4, -20.4], [-8, -9.6], [-13, -10.4], [-8.6, -2.4], [-10.4, 2.8], [-5.4, 2.6], ...HLP]},
  raditz: {ears: 1, pts: [[4, -2.6], [7, -5.2], [9.2, -6.6], [13, -10.6], [9, -12], [10.4, -18.4], [4.6, -14.6], [2.6, -22], [-1.8, -14.4], [-9.4, -18.6], [-7.4, -10.4], [-13, -8.6], [-7.6, -1.4], [-5.6, 2.6], ...HLP],
    back: [[-5, -8], [-12, -6], [-15.5, 6], [-21, 16], [-15.5, 16], [-22.5, 30], [-16, 28.5], [-21.5, 44], [-14.5, 40], [-17, 54], [-10.5, 44], [-9, 56], [-5, 42], [-2, 30], [0, 14], [1, 4]]},
  swept: {ears: 1, pts: [[3, -3.8], [6, -1.2], [6.6, -4.4], [9.6, -4.2], [8.6, -8.4], [12.4, -10.6], [6, -12.4], [4, -16.8], [-1.4, -13.8], [-8.4, -17.4], [-7.6, -12.2], [-17.6, -12.8], [-10.6, -7.6], [-20.4, -5.4], [-10.6, -2.4], [-17.2, 2.6], [-8.6, 2.8], [-11.2, 7.6], [-5.2, 4.6], ...HL],
    back: [[-6, -6], [-11, -5], [-15.5, 5], [-14, 15], [-17.5, 24], [-11.5, 18], [-10.5, 8], [-6, 2]]},
  tuft: {ears: 1, pts: [[2.8, -3.6], [5.4, -.6], [6, -3.8], [8.6, -2.8], [8.8, -6.6], [11.6, -8.6], [7.4, -10.6], [6.6, -15.6], [1.6, -12.4], [-1.4, -18.4], [-4.2, -12], [-10.6, -13.8], [-8.4, -8.2], [-13.4, -5], [-8.8, -2.6], [-10.6, 2.2], [-5.6, 2.8], ...HL]},
  buns: {ears: 0, puffs: [[-5.6, -12.4, 5], [3.6, -13.6, 4.4]], pts: [[2.6, -4.2], [5.6, -.8], [6.4, -4], [8.6, -1.6], [9.2, -5.6], [9.4, -11.4, 1], [1.4, -12], [-7.8, -11.4, 1], [-9.2, -2.4], [-9.4, 3], [-6.4, 4.2], [-3.4, 1.4], [-1.4, -1.6], [.8, 1.6], [1.6, -3.2]]},
  knight: {ears: 0, pts: [[1.8, -5.2], [5.4, -2.6], [9.2, 1.8], [9.8, -3.2], [10.2, -8], [6.6, -12.4, 1], [-1, -12.4], [-8.6, -11.6, 1], [-10.4, -3], [-10.8, 7.6], [-8, 5.6], [-7.4, 9.4], [-4.6, 5.4], [-2.6, 8.8], [-.6, 3.8], [1.6, -1.4]]},
  longf: {ears: 0, pts: [[2.4, -4.8], [5.2, -1.4], [6, -4.2], [8.4, -.6], [9.4, -5.4], [9.6, -12, 1], [1.6, -12.6], [-8.6, -12, 1], [-10.6, -1], [-10.4, 10], [-7.4, 7], [-5.2, 12], [-3, 6.8], [-.6, 10.4], [.8, 5.2], [2.2, 9.6], [2, 2], [1.8, -2.2]],
    back: [[-4, -10], [-11, -6], [-13, 10], [-14.5, 26], [-12, 37], [-7.5, 30], [-4.5, 39], [-1.5, 29], [1, 35], [2.4, 18], [2, 4]]},
  bob: {ears: 0, pts: [[2, -4.6], [6.4, -1.2], [7.6, -4.2], [10, 1.6], [10.2, -4.6], [9.8, -12, 1], [1.6, -12.6], [-8.8, -12, 1], [-10.8, -2], [-10.4, 6.6], [-6.6, 7], [-3.2, 6.2], [0, 7.4], [1.6, 2], [1.8, -2.2]]},
  mane: {ears: 1, pts: [[2.8, -3.6], [5.6, .4], [6.4, -3.8], [9.6, -3], [10.6, -7.4], [15.6, -9.8], [9.4, -12.4], [11.6, -19.6], [4.4, -15.4], [1.6, -22], [-2.6, -15], [-9.4, -20.6], [-8.6, -12.4], [-18, -14], [-11, -6.8], [-20.4, -3.4], [-11.2, .6], [-18.4, 7.6], [-9, 4.6], [-12.4, 12.6], [-5, 5.4], ...HL],
    back: [[-5, -8], [-14, -6], [-18, 6], [-24, 14], [-17, 16], [-21, 26], [-13, 22], [-12, 32], [-7, 22], [-3, 26], [-1, 12], [0, 4]]},
  neat: {ears: 1, pts: [[2.4, -4.4], [7.4, -3.6], [9.6, -6.8], [9.8, -11, 1], [3.4, -12.2], [-6, -12.6, 1], [-9.6, -6.8], [-9.6, -1.6], [-7, 1.2], ...HL]},
  mohawk: {ears: 1, pts: [[6.4, -5.6], [9.6, -10.2], [6, -10.4], [6.8, -14.4], [1.6, -12.4], [.4, -15.8], [-4, -12.4], [-6, -14.6], [-8.6, -9], [-9.4, -6.6], [-6, -7.4], [-.6, -9.4], [4, -7.8]]},
};
function hairPath(c, pts) {
  const n = pts.length;
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n];
    if (p[2]) { const q = pts[(i + 1) % n]; c.quadraticCurveTo(p[0], p[1], q[0], q[1]); i++; continue; }
    const a = pts[i - 1], mx = (a[0] + p[0]) / 2, my = (a[1] + p[1]) / 2, k = Math.hypot(mx, my) > 9 ? .05 : 0;
    c.quadraticCurveTo(mx * (1 + k), my * (1 + k), p[0], p[1]);
  }
  c.closePath();
}
function drawHair(c, L, H) {
  const col = L.hair;
  if (H.puffs) for (const [x, y, r] of H.puffs) cel(c, k => ell(k, x, y, r, r), shade(col, -.06), {d: 1.6});
  c.save(); c.translate(-.9, .5); c.scale(1.05, 1.03); cel(c, k => hairPath(k, H.pts), shade(col, -.34), {d: 0, h: 0}); c.restore(); // back layer for depth
  cel(c, k => hairPath(k, H.pts), col, {d: 2.8, h: 1.1});
  c.save(); c.beginPath(); hairPath(c, H.pts); c.clip();
  c.globalAlpha = .5;
  H.pts.forEach((p, i) => { // highlight streak down the middle of each spike
    const d = Math.hypot(p[0], p[1]), n = H.pts.length, q = H.pts[(i + 1) % n], o = H.pts[(i + n - 1) % n];
    if (!p[2] && d > 12 && Math.hypot(q[0], q[1]) < d && Math.hypot(o[0], o[1]) < d && p[0] > -14) line(c, [[p[0] * .6, p[1] * .6], [p[0] * .84, p[1] * .84]], shade(col, .6), 1.1);
  });
  c.globalAlpha = 1;
  const n = H.pts.length; // clump separations: from each inner valley toward the head
  for (let i = 0; i < n; i++) {
    const p = H.pts[i], d = Math.hypot(p[0], p[1]);
    if (p[2] || d < 8.6 || d > 16) continue;
    const q = H.pts[(i + 1) % n], o = H.pts[(i + n - 1) % n];
    if (Math.hypot(q[0], q[1]) < d || Math.hypot(o[0], o[1]) < d) continue; // only true valleys (both neighbours are tips)
    line(c, [p, [p[0] * .66, p[1] * .66]], shade(col, -.45), .8);
  }
  const dark = hex2rgb(col).reduce((a, v) => a + v, 0) < 200; // anime 'angel ring' sheen, bluish on black hair
  c.globalAlpha = dark ? .7 : .6; c.setLineDash([3.2, 1.6]);
  line(c, bez([-6.5, -9], [-2.5, -13.6], [3.5, -13.4], [8.5, -8.8], 8), dark ? '#4a5a8a' : shade(col, .75), 1.5);
  c.setLineDash([]); c.globalAlpha = 1;
  c.restore();
}

// ---------------------------------------------------------------- body builds
// sh shoulder half-width, wa waist half-width, ar/fa upper/fore arm radius, le/sn thigh/shin radius, hd head scale
const BUILDS = {
  normal: {sh: 10.8, wa: 7, ar: 3.1, fa: 2.8, le: 4.3, sn: 3.4, hd: 1},
  slim: {sh: 9.6, wa: 6.3, ar: 2.7, fa: 2.5, le: 3.8, sn: 3, hd: 1},
  female: {sh: 8.8, wa: 5.6, ar: 2.4, fa: 2.2, le: 3.7, sn: 2.9, hd: .96},
  muscle: {sh: 12.6, wa: 7.8, ar: 4, fa: 3.5, le: 4.9, sn: 3.9, hd: .97},
  huge: {sh: 15.5, wa: 9.6, ar: 5.2, fa: 4.5, le: 5.8, sn: 4.6, hd: .94},
  fat: {sh: 11.5, wa: 14, ar: 4.4, fa: 3.9, le: 5.2, sn: 4.2, hd: 1.06},
  lanky: {sh: 8, wa: 5.4, ar: 2.2, fa: 2, le: 2.8, sn: 2.4, hd: 1.15},
  kid: {sh: 8.2, wa: 5.8, ar: 2.5, fa: 2.3, le: 3.6, sn: 3, hd: 1.28, lk: .7, ak: .78}, // lk/ak: leg and arm length
};

function torsoPath(k, B) {
  const s = B.sh, w = B.wa;
  k.moveTo(-s + 1.2, -21);
  k.quadraticCurveTo(1, -24.2, s - .6, -21.2);
  k.quadraticCurveTo(s + 1.8, -17, s - 1.4, -9.5);
  k.quadraticCurveTo(w + 1.2, -4, w, 1.5);
  k.lineTo(-w, 1.5);
  k.quadraticCurveTo(-w - 1.2, -4, -s + 1.4, -9.5);
  k.quadraticCurveTo(-s - 1.8, -17, -s + 1.2, -21);
  k.closePath();
}
function fatPath(k, B) {
  k.moveTo(-B.sh + 1, -21); k.quadraticCurveTo(1, -24, B.sh - 1, -21);
  k.bezierCurveTo(B.sh + 7, -15, B.wa + 3, 7, 2, 7.5);
  k.bezierCurveTo(-7, 7.5, -B.sh - 2, -2, -B.sh + 1, -21);
  k.closePath();
}
function panel(side, B, inset) { // open jacket / vest half
  return side > 0
    ? k => { k.moveTo(B.sh - .6, -21.2); k.quadraticCurveTo(B.sh + 1.8, -15, B.wa + 1, 1.4); k.lineTo(B.wa - inset, 1.4); k.quadraticCurveTo(4.2, -10, 3.6, -22.4); k.closePath(); }
    : k => { k.moveTo(-B.sh + 1.2, -21); k.quadraticCurveTo(-B.sh - 1.8, -15, -B.wa - 1, 1.4); k.lineTo(-B.wa + inset - .6, 1.4); k.quadraticCurveTo(-2.6, -10, -2.2, -22.6); k.closePath(); };
}
function muscles(c, col, B) {
  c.strokeStyle = col; c.lineWidth = .8;
  c.beginPath(); c.moveTo(-B.sh * .55, -14); c.quadraticCurveTo(-1, -10.5, 1.2, -13.5); c.quadraticCurveTo(3.5, -10.5, B.sh * .62, -14.5);
  c.moveTo(1, -10); c.lineTo(1, -1); c.moveTo(-3, -7); c.lineTo(4.6, -7.2); c.moveTo(-3, -3.6); c.lineTo(4.6, -3.8); c.stroke(); c.strokeStyle = OUT;
}

function drawTorso(c, L, B) {
  const body = L.body || L.skin, T = k => torsoPath(k, B), top = L.top || 'gi';
  cel(c, k => capsule(k, 1.4, -19.5, 2.5 + B.ar * .25, 2.3, -26, 2.3 + B.ar * .2), body, {d: 1.6});
  switch (top) {
    case 'gi':
      cel(c, T, L.gi);
      cel(c, k => polyPath(k, [[-3, -22.6], [6.4, -22.4], [1.8, -11]]), L.gi2, {d: 1.2});
      line(c, [[6.4, -22.3], [1.6, -10.6], [-2.2, 1]], shade(L.gi, -.45), .9);
      if (L.symbol) kanji(c, 6.2, -15, 2.6);
      break;
    case 'armor':
      cel(c, T, L.gi2);
      cel(c, k => { k.moveTo(-B.sh + 1.4, -20.6); k.quadraticCurveTo(1, -23.4, B.sh - .8, -20.8); k.quadraticCurveTo(B.sh + 1.4, -14, B.wa + 1.4, -6); k.quadraticCurveTo(1, -3.6, -B.wa - 1.4, -6); k.quadraticCurveTo(-B.sh - 1.4, -14, -B.sh + 1.4, -20.6); k.closePath(); }, L.armor, {d: 2.8});
      line(c, [[-B.sh * .4, -13.6], [1.2, -12.2], [B.sh * .55, -13.8]], shade(L.armor, -.3), .8);
      cel(c, k => { k.moveTo(-B.wa - 1.2, -6.2); k.quadraticCurveTo(1, -4, B.wa + 1.2, -6.2); k.lineTo(B.wa + .9, -.8); k.quadraticCurveTo(1, 1, -B.wa - .9, -.8); k.closePath(); }, L.armorTrim, {d: 1.4});
      line(c, [[-B.wa * .5, -5.2], [-B.wa * .5, -.2]], shade(L.armorTrim, -.35), .7); line(c, [[B.wa * .5 + 1, -5.2], [B.wa * .5 + 1, -.2]], shade(L.armorTrim, -.35), .7);
      break;
    case 'vest':
      cel(c, T, body); muscles(c, shade(body, -.35), B);
      for (const s of [-1, 1]) { cel(c, panel(s, B, 3.4), L.vest, {d: 1.8}); }
      if (L.vestTrim) { c.save(); c.beginPath(); panel(1, B, 3.4)(c); panel(-1, B, 3.4)(c); c.lineWidth = 2.4; c.strokeStyle = L.vestTrim; c.stroke(); c.restore(); c.beginPath(); panel(1, B, 3.4)(c); panel(-1, B, 3.4)(c); c.lineWidth = 1.1; c.stroke(); }
      break;
    case 'jacket':
      cel(c, T, L.gi2);
      for (const s of [-1, 1]) cel(c, panel(s, B, 3.8), L.gi, {d: 2});
      cel(c, k => polyPath(k, [[3.6, -22.4], [7.8, -22], [5.4, -17.4]]), shade(L.gi, .15), {d: .8});
      break;
    case 'striped':
      cel(c, T, L.gi2);
      c.save(); c.beginPath(); T(c); c.clip(); c.fillStyle = L.stripe; for (let y = -21; y < 2; y += 3.2) c.fillRect(-20, y, 40, 1.5); c.restore();
      c.beginPath(); T(c); c.lineWidth = 1.3; c.stroke();
      for (const s of [-1, 1]) cel(c, panel(s, B, 2.8), L.gi, {d: 1.8});
      break;
    case 'shirt': case 'uniform':
      cel(c, T, L.gi);
      line(c, [[-2.6, -22.6], [1.8, -18.4], [6.6, -22.4]], shade(L.gi, -.45), .9);
      if (top === 'uniform') { cel(c, k => k.roundRect(2.6, -16.5, 4.6, 3.6, .8), shade(L.gi, -.08), {d: .8}); line(c, [[-B.sh + 2, -20], [B.wa - 1, 0]], shade(L.gi, -.5), 1.4); }
      break;
    case 'suit':
      cel(c, T, L.gi);
      c.save(); c.beginPath(); T(c); c.clip(); c.fillStyle = L.gi2; c.fillRect(-20, -11.5, 40, 6); c.fillRect(-20, -23, 4.5, 26); c.restore();
      c.beginPath(); T(c); c.lineWidth = 1.3; c.stroke();
      break;
    case 'plates':
      cel(c, T, body);
      cel(c, k => ell(k, 2.4, -14.2, 5.6, 4.4), L.dome, {d: 1.6, hi: '#ffffff'});
      for (let y = -7; y < 1; y += 2.8) line(c, [[-B.wa + 2.4, y], [1.6, y + .8], [B.wa - 1.6, y]], shade(body, -.32), .7);
      break;
    case 'cell':
      cel(c, T, body);
      c.save(); c.beginPath(); T(c); c.clip(); c.fillStyle = L.pants; c.fillRect(-20, -4.5, 40, 8); c.restore();
      c.beginPath(); T(c); c.lineWidth = 1.3; c.stroke();
      spots(c, [[-4, -17], [3, -14], [-1, -10], [6, -18], [-6, -11], [4, -8]], B.sh * .07);
      break;
    case 'buu':
      cel(c, k => fatPath(k, B), body, {d: 3.4});
      cel(c, k => { k.moveTo(-B.sh + 1, -21); k.quadraticCurveTo(-B.sh - 2, -10, -B.sh + 2, 2); k.lineTo(-B.sh + 6, 3); k.quadraticCurveTo(-3, -10, -1, -22.6); k.closePath(); }, L.vest, {d: 1.6});
      cel(c, k => { k.moveTo(B.sh - 1, -21); k.quadraticCurveTo(B.sh + 4, -17, B.sh + 3, -12); k.lineTo(B.sh - 1, -13); k.quadraticCurveTo(5, -18, 4, -22.4); k.closePath(); }, L.vest, {d: 1.2});
      break;
    case 'beerus':
      cel(c, T, body); muscles(c, shade(body, -.32), B);
      cel(c, k => { k.moveTo(-8.4, -21.4); k.quadraticCurveTo(1.8, -9.6, 11.4, -21.4); k.quadraticCurveTo(1.8, -15.4, -8.4, -21.4); k.closePath(); }, '#e8c35a', {d: 1.4});
      cel(c, k => ell(k, 2.2, -15.6, 1.4, 1.4), '#3ac8b8', {d: .6});
      break;
    case 'saiba':
      cel(c, T, body);
      line(c, [[-2, -18], [0, -12], [-1.4, -6]], shade(body, -.35), .7); line(c, [[3.6, -17], [2.4, -10]], shade(body, -.35), .7);
      break;
    case 'crop': // bare midriff, cloth across the chest
      cel(c, T, body); muscles(c, shade(body, -.35), B);
      cel(c, k => { k.moveTo(-B.sh + 1.2, -21); k.quadraticCurveTo(1, -24.2, B.sh - .6, -21.2); k.quadraticCurveTo(B.sh + 1.6, -15, B.sh - 1.8, -10.4); k.quadraticCurveTo(1, -8.4, -B.sh + 1.8, -10.4); k.quadraticCurveTo(-B.sh - 1.6, -15, -B.sh + 1.2, -21); k.closePath(); }, L.gi, {d: 1.8});
      if (L.gi2) line(c, [[-B.sh + 2, -10.6], [1, -8.8], [B.sh - 2, -10.6]], L.gi2, 1.6);
      break;
    default: // bare
      cel(c, T, body); muscles(c, shade(body, -.35), B);
  }
  if (L.core) { // glowing chest core
    const g = c.createRadialGradient(2.4, -14.4, 0, 2.4, -14.4, 6.5); g.addColorStop(0, rgba(L.core, .7)); g.addColorStop(1, rgba(L.core, 0));
    c.fillStyle = g; c.fillRect(-5, -21.5, 15, 15);
    cel(c, k => ell(k, 2.4, -14.4, 2.5, 2.5), L.core, {d: .8, hi: '#ffffff', lw: 1});
  }
  if (L.necklace) cel(c, k => { k.moveTo(-5.6, -22.6); k.quadraticCurveTo(2, -16.4, 9.4, -22.4); k.lineTo(9, -19.4); k.quadraticCurveTo(2, -13, -5.2, -19.6); k.closePath(); }, L.necklace, {d: 1});
  if (L.rr) ribbon(c, 5.4, -15.5, 1.3);
  if (L.belt) cel(c, k => k.roundRect(-B.wa - 1, -1.4, B.wa * 2 + 2, 3.8, 1.6), L.belt, {d: 1.2});
  if (L.knot) for (const [x1, y1] of [[-B.wa * .3 - 2.2, 8.6], [-B.wa * .3 + .8, 9.4]]) cel(c, k => capsule(k, -B.wa * .3, 1.4, 1.5, x1, y1, .9), L.belt, {d: .8});
  if (L.tailWrap) { cel(c, k => k.roundRect(-B.wa - 1.6, -3.6, B.wa * 2 + 3.2, 4.4, 2.2), L.tailWrap, {d: 1.2}); for (let x = -B.wa; x < B.wa; x += 2.2) line(c, [[x, -3], [x + 1, -.4]], shade(L.tailWrap, -.4), .6); }
  if (L.majin && top === 'buu') { cel(c, k => ell(k, 3, .6, 3.2, 3.2), '#f6f6f6', {d: .8}); mark(c, 1.4, 2.4, 4, '#d0102a'); }
  if (L.scarf) {
    cel(c, k => { k.moveTo(-4.6, -23.2); k.quadraticCurveTo(2, -19.4, 8, -23.2); k.lineTo(7, -20); k.quadraticCurveTo(2, -16.4, -3.8, -20.2); k.closePath(); }, L.scarf, {d: 1});
    cel(c, k => polyPath(k, [[1, -19], [5.2, -11.6], [2.6, -11.2], [-.4, -16.6]]), L.scarf, {d: .8});
  }
}
function spots(c, pts, r) { c.fillStyle = '#16201a'; for (const [x, y] of pts) { c.beginPath(); ell(c, x, y, r + .7, r + .5); c.fill(); } }
function kanji(c, x, y, r) { // school-crest style badge
  cel(c, k => ell(k, x, y, r, r), '#fafafa', {d: .8, lw: .9});
  c.strokeStyle = '#1d1d26'; c.lineWidth = .7; c.beginPath();
  c.moveTo(x - r * .5, y - r * .42); c.lineTo(x + r * .5, y - r * .42); c.moveTo(x, y - r * .66); c.lineTo(x, y + r * .62);
  c.moveTo(x - r * .44, y + .1); c.lineTo(x + r * .44, y + .1); c.moveTo(x - r * .34, y + r * .48); c.lineTo(x + r * .4, y + r * .48); c.stroke(); c.strokeStyle = OUT;
}
function ribbon(c, x, y, s) { cel(c, k => { k.moveTo(x - 2 * s, y + 2.4 * s); k.lineTo(x, y - .4 * s); k.lineTo(x + 2 * s, y + 2.4 * s); k.lineTo(x, y + 1 * s); k.closePath(); }, '#d82a2a', {d: .5, lw: .7}); }
function mark(c, x, y, size, col) { c.font = `900 ${size}px sans-serif`; c.fillStyle = col; c.fillText('M', x, y); }

function drawHips(c, L, B) {
  if (L.skirt) return cel(c, k => { k.moveTo(-B.wa - .6, -1.2); k.lineTo(B.wa + .6, -1.2); k.lineTo(B.wa + 3.6, 11); k.quadraticCurveTo(0, 12.6, -B.wa - 3.2, 11); k.closePath(); }, L.skirt, {d: 2});
  cel(c, k => k.roundRect(-B.wa - .7, -1.5, B.wa * 2 + 1.4, 9.5, [1, 1, 5, 5]), L.pants || L.gi || L.skin);
}

function drawLeg(c, L, B, g) {
  const dk = g.far ? -.2 : 0, pants = shade(L.pants || L.gi || L.skin, dk), boots = shade(L.boots || L.pants || L.skin, dk);
  const bag = L.baggy ? 1.4 : 0, d = [Math.sin(g.sA), Math.cos(g.sA)], fw = [Math.cos(g.sA), -Math.sin(g.sA)];
  const ank = [g.an[0] - d[0] * 1.5, g.an[1] - d[1] * 1.5];
  cel(c, k => capsule(k, g.kn[0], g.kn[1], B.sn + .3 + bag * .9, ank[0], ank[1], B.sn * .8 + bag * .6), pants);
  if (L.shinPlate) cel(c, k => ell(k, (g.kn[0] + ank[0]) / 2 + fw[0] * .8, (g.kn[1] + ank[1]) / 2 + fw[1] * .8, B.sn * .7, 3.6, g.sA * -1 + Math.PI / 2 * 0), shade(L.shinPlate, dk), {d: 1, hi: '#ffffff'});
  cel(c, k => capsule(k, g.hip[0], g.hip[1], B.le + bag, g.kn[0], g.kn[1], B.sn + .5 + bag), pants);
  if (L.baggy) line(c, [[g.kn[0] - fw[0] * 2, g.kn[1] - 1], [g.kn[0] + fw[0] * 1.5, g.kn[1] + 1.6]], shade(L.pants || L.gi, -.4 + dk), .7);
  const heel = [g.an[0] - fw[0] * 1.4 + d[0] * 2.4, g.an[1] - fw[1] * 1.4 + d[1] * 2.4];
  const toe = [g.an[0] + fw[0] * 6.2 + d[0] * 2.8, g.an[1] + fw[1] * 6.2 + d[1] * 2.8];
  const tl = L.tallBoots ? 7.4 : 4.6, top = [g.an[0] - d[0] * tl, g.an[1] - d[1] * tl];
  cel(c, k => capsule(k, heel[0], heel[1], 2.6 + B.sn * .15, toe[0], toe[1], 2.1), boots, {d: 1.6});
  cel(c, k => capsule(k, top[0], top[1], B.sn * .9 + .7, g.an[0] + fw[0] * .6, g.an[1] + fw[1] * .6, B.sn * .9 + .5), boots, {d: 1.8});
  if (L.bootTrim) cel(c, k => capsule(k, top[0] - d[0] * .6, top[1] - d[1] * .6, B.sn * .9 + 1, top[0] + d[0] * 1.2, top[1] + d[1] * 1.2, B.sn * .9 + .9), shade(L.bootTrim, dk), {d: 1});
}

function drawArm(c, L, B, a) {
  const dk = a.far ? -.2 : 0, body = shade(L.body || L.skin, dk), slv = shade(L.sleeveC || L.gi || L.skin, dk);
  const long = L.sleeve === 'long', mid = [(a.sh[0] + a.el[0]) / 2, (a.sh[1] + a.el[1]) / 2];
  const at = t => [a.el[0] + (a.ha[0] - a.el[0]) * t, a.el[1] + (a.ha[1] - a.el[1]) * t];
  cel(c, k => capsule(k, a.sh[0], a.sh[1], B.ar, a.el[0], a.el[1], B.ar * .84), long ? slv : body);
  if (L.sleeve === 'short') cel(c, k => capsule(k, a.sh[0], a.sh[1] - .4, B.ar + .8, mid[0], mid[1], B.ar + .5), slv);
  if (L.patches) cel(c, k => ell(k, mid[0] + .5, mid[1] + .6, B.ar * .5, B.ar * .9), shade(L.patches, dk), {d: .8, lw: .8});
  if (L.spots) spots(c, [[mid[0], mid[1]]], B.ar * .25);
  cel(c, k => capsule(k, a.el[0], a.el[1], B.fa, a.ha[0], a.ha[1], B.fa * .82), long ? slv : body);
  if (L.patches) { const p = at(.45); cel(c, k => ell(k, p[0], p[1] + .4, B.fa * .9, B.fa * .5), shade(L.patches, dk), {d: .6, lw: .8}); }
  if (L.top === 'plates') { const p = at(.45); cel(c, k => ell(k, p[0], p[1] - .3, B.fa * .95, B.fa * .7), shade(L.dome, dk), {d: .8, hi: '#ffffff'}); }
  if (L.wrist) { const p0 = at(.52), p1 = at(.86); cel(c, k => capsule(k, p0[0], p0[1], B.fa * .95 + .7, p1[0], p1[1], B.fa * .85 + .7), shade(L.wrist, dk), {d: 1.4}); }
  cel(c, k => ell(k, a.ha[0] + .4, a.ha[1], B.fa + .55, B.fa + .35), shade(L.gloves || L.body || L.skin, dk), {d: 1.2});
  // shoulder pieces
  const sx = a.sh[0] + (a.far ? -1.2 : 1.4);
  if (L.top === 'plates') cel(c, k => ell(k, sx, a.sh[1] - 1.4, B.ar + 1.6, B.ar + .7, a.far ? .3 : -.3), shade(L.dome, dk), {d: 1.6, hi: '#ffffff'});
  else if (L.pads) cel(c, k => ell(k, sx + (a.far ? -.6 : .6), a.sh[1] - 1.6, B.ar + 3.4, B.ar + 1.3, a.far ? .35 : -.35), shade(L.armorTrim, dk), {d: 2});
  else if (L.top === 'armor') cel(c, k => capsule(k, a.sh[0] - (a.far ? -.6 : 2.4), a.sh[1] - 3.2, 1.8, a.sh[0] + (a.far ? -1.2 : 1.2), a.sh[1] + 1.4, 2.1), shade(L.armorTrim, dk), {d: 1});
  if (L.capePads) cel(c, k => ell(k, sx - (a.far ? 0 : 1.6), a.sh[1] - 3, B.ar + 2.6, B.ar + 1.2, a.far ? .25 : -.35), shade(L.cape, dk), {d: 2});
}

function drawHead(c, L, H) {
  const kind = L.head || 'human', skin = L.skin;
  const shape = {saiba: [1.04, 1.55, .92], jiren: [1.12, 1.5, 1], buu: [1.06, 1.02, .88], namek: [.98, 1.1, 1.05], frieza: [.98, 1.08, .95]}[kind] || [1, 1, 1];
  const hp = k => headPath(k, ...shape);
  if (kind === 'beerus') for (const [b, t, e] of [[[-6.2, -5], [-10.4, -21.5], [-.8, -8]], [[-.2, -8.2], [3.2, -23.5], [6.8, -4.4]]]) { cel(c, k => polyPath(k, [b, t, e]), skin, {d: 1.6}); cel(c, k => polyPath(k, [[b[0] * .7 + t[0] * .3 + .8, b[1] * .7 + t[1] * .3], [t[0] * .85 + (b[0] + e[0]) * .075, t[1] * .85 + (b[1] + e[1]) * .075 + 1.6], [e[0] * .7 + t[0] * .3 - .4, e[1] * .7 + t[1] * .3]]), '#5e4a86', {d: 0, h: 0, line: 0}); }
  cel(c, hp, skin, {d: 2.2});
  c.save(); c.beginPath(); hp(c); c.clip();
  if (L.dome) { cel(c, k => ell(k, -1.4, -6.4, 7.8, 4.9, -.32), L.dome, {d: 1.8, hi: '#ffffff'}); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); ell(c, 1.6, -8.6, 2.2, 1, -.3); c.fill(); }
  if (kind === 'saiba') for (const p of [[[-6, -14], [-2, -8], [-6, -3]], [[0, -16], [2.4, -11], [.6, -7]], [[4, -14], [5.6, -10]]]) line(c, p, shade(skin, -.38), .7);
  if (kind === 'cell' || kind === 'celljr') { c.fillStyle = shade(skin, -.25); c.beginPath(); ell(c, 7.4, 2.4, 2.2, 3); c.fill(); }
  drawFace(c, L);
  if (L.mask) cel(c, k => { k.moveTo(-2.4, 1.8); k.quadraticCurveTo(4.6, -.2, 10.4, 1.2); k.lineTo(10.4, 12); k.lineTo(-2.4, 12); k.closePath(); }, L.mask, {d: 1.4});
  if (L.shades) { cel(c, k => { k.moveTo(-.6, -2.6); k.quadraticCurveTo(5, -3.4, 10.6, -3); k.lineTo(10.4, .4); k.quadraticCurveTo(7.8, 1.6, 5.6, .6); k.quadraticCurveTo(2.4, 2, -.4, .6); k.closePath(); }, L.shades, {d: 1, hi: '#ffffff'}); line(c, [[1.4, -1.8], [4, -2.2]], 'rgba(255,255,255,.85)', .8); }
  c.restore();
  if (L.beard) {
    cel(c, k => { k.moveTo(-3.4, 1.2); k.quadraticCurveTo(-3.6, 9, 2.8, 12.8); k.quadraticCurveTo(8.4, 12.2, 9.6, 4.6); k.quadraticCurveTo(8.6, 6.4, 6.6, 6); k.quadraticCurveTo(5, 4.6, 3.4, 5.8); k.quadraticCurveTo(.4, 4.8, -3.4, 1.2); k.closePath(); }, L.beard, {d: 1.6});
    cel(c, k => { k.moveTo(3.6, 4.4); k.quadraticCurveTo(6.6, 3.2, 9, 4.2); k.lineTo(9.2, 5.4); k.quadraticCurveTo(6.6, 4.6, 3.6, 5.6); k.closePath(); }, L.beard, {d: .6, lw: .8});
  }
  if (H) drawHair(c, L, H);
  brows(c, L);
  if (H ? H.ears : !['saiba', 'frieza', 'buu', 'cell', 'celljr', 'beerus', 'namek', 'jiren'].includes(kind)) {
    cel(c, k => { k.moveTo(-.6, -1.6); k.bezierCurveTo(-4.2, -3.2, -4.9, 4.4, -1, 4.2); k.closePath(); }, skin, {d: 1, lw: 1});
    line(c, [[-1.6, -.4], [-2.8, 1.2], [-1.8, 2.8]], shade(skin, -.4), .6);
  }
  if (kind === 'namek') {
    cel(c, k => { k.moveTo(-.8, -1.8); k.quadraticCurveTo(-6, -5, -11, -9); k.quadraticCurveTo(-5.6, -.6, -1.4, 3.8); k.closePath(); }, skin, {d: 1.2});
    if (L.turban) {
      cel(c, k => { k.moveTo(-8.8, -.6); k.bezierCurveTo(-9.8, -14.2, 10, -15, 9.2, -2.4); k.quadraticCurveTo(.4, -.2, -8.8, -.6); k.closePath(); }, '#f4f4f4', {d: 2.4});
      cel(c, k => { k.moveTo(-8.8, -.6); k.quadraticCurveTo(.4, -.2, 9.2, -2.4); k.lineTo(9.4, -5); k.quadraticCurveTo(.2, -3.2, -9, -3.6); k.closePath(); }, '#8a3ac8', {d: 1});
    } else for (const [x0, x1] of [[5.4, 9.4], [2.6, 4.6]]) { cel(c, k => tube(k, bez([x0, -6.5], [x0 + 1, -11], [x1 - 1, -14], [x1, -16.5], 6), 1.1, .6), skin, {d: .6, lw: .9}); cel(c, k => ell(k, x1, -16.8, 1.3, 1.3), skin, {d: .5, lw: .9}); }
  }
  if (kind === 'cell' || kind === 'celljr') {
    const s = kind === 'cell' ? 1 : .7;
    cel(c, k => { k.moveTo(6.4, -5.4); k.quadraticCurveTo(2, -15 * s, -7, -20 * s); k.quadraticCurveTo(-13, -17 * s, -16 * s, -10); k.quadraticCurveTo(-8, -9.4, -5, -4); k.quadraticCurveTo(1, -6.6, 6.4, -5.4); k.closePath(); }, L.body, {d: 2});
    cel(c, k => { k.moveTo(3.6, -7); k.quadraticCurveTo(4.6, -14 * s, 3.8, -21 * s); k.quadraticCurveTo(-1.6, -14 * s, -3, -7.6); k.closePath(); }, shade(L.body, -.15), {d: 1.4});
    spots(c, [[-3, -14 * s], [-9, -14 * s], [1, -10], [-6, -9]], .6);
  }
  if (kind === 'buu') cel(c, k => tube(k, bez([.4, -7.6], [-5, -16], [-14, -16], [-15.5, -8], 10), 2.6, 1.3), skin, {d: 1.4});
  if (L.horns) for (const [b, t] of [[[2.2, -7.4], [8.4, -16.4]], [[-3, -7.6], [-5.6, -17]]]) cel(c, k => tube(k, bez(b, [b[0] + .4, b[1] - 4], [t[0] - 2, t[1] + 3], t, 7), 1.8, .25), '#3a2a2a', {d: .8, lw: .9});
  if (L.majin && kind !== 'buu') mark(c, 2.6, -3.6, 5.2, '#d0102a');
  if (L.headband) cel(c, k => { k.moveTo(-8.4, -3.8); k.quadraticCurveTo(1, -6.6, 9.2, -5); k.lineTo(9.2, -3); k.quadraticCurveTo(1, -4.4, -8.4, -1.6); k.closePath(); }, L.headband, {d: .8});
  if (L.helmet) {
    cel(c, k => { k.moveTo(-8.8, -.4); k.bezierCurveTo(-9.8, -14, 10, -14.8, 9.4, -2.6); k.quadraticCurveTo(.4, -.8, -8.8, -.4); k.closePath(); }, L.helmet, {d: 2.4});
    cel(c, k => ell(k, 9.6, -2.6, 4.6, 1.3, -.1), shade(L.helmet, -.15), {d: .8});
    if (L.emblem) ribbon(c, 3.8, -8, 1.2);
  }
  if (L.visor) {
    cel(c, k => { k.moveTo(-8.8, -.6); k.bezierCurveTo(-9.8, -14, 10, -14.8, 9.4, -3); k.quadraticCurveTo(.4, -1.2, -8.8, -.6); k.closePath(); }, L.visor, {d: 2.4});
    c.globalAlpha = .75; cel(c, k => { k.moveTo(1, -3.6); k.lineTo(9.4, -3.4); k.lineTo(9, 1.2); k.lineTo(1.6, 1.4); k.closePath(); }, '#5aff9a', {d: .8, lw: .9}); c.globalAlpha = 1;
  }
  if (L.scouter) {
    cel(c, k => k.roundRect(-3, -2.8, 3, 4.6, .8), '#e8e8f0', {d: .8, lw: .9});
    line(c, [[-.4, -2.4], [1.4, -3.6]], OUT, 1);
    c.globalAlpha = .62; cel(c, k => k.roundRect(1, -3.6, 5.8, 4.4, 1.2), '#3cff8a', {d: .8, lw: .9}); c.globalAlpha = 1;
  }
  if (L.earring) cel(c, k => ell(k, -1.8, 5.4, 1.5, 1.5), L.earring, {d: .6, lw: .8});
  if (L.goggles) { // pushed up on the forehead
    cel(c, k => { k.moveTo(-8.8, -5.6); k.quadraticCurveTo(1, -9.4, 9.6, -7.4); k.lineTo(9.6, -5.6); k.quadraticCurveTo(1, -7.6, -8.8, -3.8); k.closePath(); }, '#3a3a42', {d: .6});
    for (const [x, y, r] of [[3, -8.4, 2.9], [7.8, -8.8, 2.1]]) { cel(c, k => ell(k, x, y, r, r), L.goggles, {d: .8}); cel(c, k => ell(k, x + .2, y - .1, r * .62, r * .62), '#9adfff', {d: .6, hi: '#ffffff', lw: .8}); }
  }
  if (L.circlet) { cel(c, k => { k.moveTo(-8.6, -4.6); k.quadraticCurveTo(1, -7.8, 9.4, -6); k.lineTo(9.4, -4.8); k.quadraticCurveTo(1, -6.4, -8.6, -3.4); k.closePath(); }, L.circlet, {d: .5, lw: .9}); cel(c, k => polyPath(k, [[6.2, -8.6], [7.8, -6], [6.2, -3.6], [4.6, -6]]), '#7ad8ff', {d: .5, hi: '#ffffff', lw: .8}); }
  if (L.crystals) for (const [b0, t, b1] of [[[-7.4, -6.4], [-9.6, -17], [-3.4, -9]], [[-3.6, -9.2], [-.6, -22], [2.4, -10]], [[2, -9.8], [6.4, -18.4], [6.8, -7.6]]]) { cel(c, k => polyPath(k, [b0, t, b1]), L.crystals, {d: 1.2, hi: '#ffffff'}); line(c, [[(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2], t], 'rgba(255,255,255,.75)', .6); }
  if (L.halo) { c.lineWidth = 2.4; c.strokeStyle = L.halo; c.beginPath(); c.ellipse(-1, -19.5, 7.8, 2.2, -.12, 0, TAU2); c.stroke(); c.lineWidth = .8; c.strokeStyle = '#ffffff'; c.stroke(); c.strokeStyle = OUT; }
}

function headPath(c, w = 1, top = 1, chin = 1) {
  c.moveTo(-7.8 * w, -.8);
  c.bezierCurveTo(-8.4 * w, -10.6 * top, 8.8 * w, -11.2 * top, 8.2 * w, -1.4);
  c.bezierCurveTo(8.4 * w, 2.6, 7.2 * chin, 6.6 * chin, 4.6 * chin, 7.8 * chin);
  c.bezierCurveTo(2.2, 8.6, -1.8, 7.4, -3.2, 5.2);
  c.bezierCurveTo(-6.4, 4.4, -7.8 * w, 2.4, -7.8 * w, -.8);
  c.closePath();
}

// Anime eye in 3/4 view; dir +1 = inner corner toward +x (near eye), -1 for the far eye
function eye(c, x, y, w, dir, col, face) {
  const h = w * .62, ix = x + dir * w / 2, ox = x - dir * w / 2, oy = y - h * .32, iy = y + h * .18;
  c.beginPath(); c.moveTo(ox, oy); c.quadraticCurveTo(x, y - h * 1.08, ix, iy); c.quadraticCurveTo(x - dir * w * .05, y + h * .9, ox, oy); c.closePath();
  c.fillStyle = face === 'jiren' ? '#121018' : face === 'beerus' ? '#efe4a4' : face === 'saiba' ? '#e8203a' : '#ffffff'; c.fill();
  if (face !== 'blank') {
    c.save(); c.clip();
    if (face !== 'jiren' && face !== 'saiba') {
      const irx = x + dir * w * .1, iry = y - h * .06;
      c.fillStyle = col; c.beginPath(); ell(c, irx, iry, w * .25, h * .64); c.fill();
      c.fillStyle = face === 'beerus' ? '#0d0d12' : shade(col, -.6); c.beginPath(); ell(c, irx, iry + h * .05, face === 'beerus' ? w * .05 : w * .12, h * .38); c.fill();
    }
    c.fillStyle = '#fff'; c.beginPath(); ell(c, x + dir * w * .2, y - h * .32, w * .08, w * .08); c.fill();
    c.restore();
  }
  c.beginPath(); c.moveTo(ox - dir * .3, oy - .1); c.quadraticCurveTo(x, y - h * 1.16, ix + dir * .25, iy);
  c.lineWidth = face === 'female' ? 1.7 : w > 3 ? 1.5 : 1.1; c.strokeStyle = OUT; c.stroke();
  c.beginPath(); c.moveTo(x - dir * w * .15, y + h * .58); c.quadraticCurveTo(x + dir * w * .2, y + h * .62, ix, iy + .2); c.lineWidth = .55; c.stroke();
  if (face === 'female') { c.lineWidth = .8; c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox - dir * 1.2, oy - .9); c.moveTo(ox + dir * .6, oy - .6); c.lineTo(ox - dir * .2, oy - 1.6); c.stroke(); }
}
function drawFace(c, L) {
  const face = L.face || (L.head === 'saiba' ? 'saiba' : 'male'), col = L.eye || '#25232c';
  c.lineCap = 'round'; c.strokeStyle = OUT;
  if (face === 'closed') { // happy closed eyes and a wide grin
    c.lineWidth = 1.3;
    c.beginPath(); c.arc(3.4, .8, 2, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    c.beginPath(); c.arc(7.5, .6, 1.2, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    c.beginPath(); c.moveTo(2.8, 4.2); c.quadraticCurveTo(6.2, 9, 8.8, 3.8); c.closePath(); c.fillStyle = '#6a1020'; c.fill(); c.lineWidth = 1; c.stroke();
    return;
  }
  const big = face === 'saiba' ? 1.4 : face === 'female' ? 1.12 : face === 'jiren' ? 1.15 : 1;
  eye(c, 3.3, -.1, 4.4 * big, 1, col, face);
  eye(c, 7.45, -.3, 2.3 * big, -1, col, face);
  if (face !== 'saiba') line(c, [[7.5, 1.2], [8.3, 2.8], [7.3, 3.1]], shade(L.skin, -.5), .7);
  if (L.lips) line(c, [[4.6, 5.1], [6.2, 5.5], [7.6, 5.1]], L.lips, 1.4);
  else if (face === 'saiba') { c.fillStyle = '#3a0a12'; c.beginPath(); ell(c, 6.2, 5.2, 1.4, .9); c.fill(); }
  else line(c, face === 'female' ? [[5.4, 5.2], [7, 5.3]] : [[4.4, 5.4], [5.8, 5], [7.4, 5.1]], OUT, face === 'female' ? .7 : .9);
  if (L.stache) cel(c, k => { k.moveTo(4.6, 4); k.quadraticCurveTo(7.6, 2.8, 9.4, 4); k.lineTo(9.8, 7.8); k.quadraticCurveTo(8.6, 5.6, 6.8, 5.2); k.quadraticCurveTo(5.4, 5.4, 4.6, 4); k.closePath(); }, '#1d1d26', {d: .6, lw: .8});
}
function brows(c, L) {
  const face = L.face || 'male';
  if (['closed', 'saiba'].includes(face) || L.head === 'saiba') return;
  if (L.brow === 0 || face === 'alien' || face === 'beerus' || face === 'jiren') { // brow ridge only
    line(c, [[.6, -3.2], [3.4, -3.6], [5.8, -2.2]], shade(L.skin, -.42), .9); line(c, [[6.8, -2], [8.4, -3]], shade(L.skin, -.42), .8);
    return;
  }
  const col = L.hair ? shade(L.hair, -.35) : shade(L.skin, -.55), f = face === 'female';
  c.fillStyle = col; c.strokeStyle = OUT; c.lineWidth = .5;
  c.beginPath(); polyPath(c, f ? [[.8, -3.4], [3.4, -4], [5.8, -3], [5.6, -2.6], [3.4, -3.3], [1, -2.8]] : [[.4, -4.1], [5.9, -2.6], [5.7, -1.8], [.7, -3]]); c.fill(); c.stroke();
  c.beginPath(); polyPath(c, f ? [[6.8, -2.8], [8.6, -3.3], [8.6, -2.8], [6.9, -2.4]] : [[6.7, -2.1], [8.7, -3.4], [8.7, -2.6], [6.9, -1.6]]); c.fill(); c.stroke();
}

function drawCape(c, L, B, sw) {
  cel(c, k => { k.moveTo(-B.sh + 1, -21.4); k.quadraticCurveTo(-B.sh - 11, 4, -B.sh - 13 + sw * 1.8, 35); k.quadraticCurveTo(-B.sh - 6, 32, -B.sh - 2, 36.4); k.quadraticCurveTo(-2, 32, 3, 35.6); k.lineTo(B.sh - 3, 26); k.lineTo(B.sh - 2, -20.6); k.closePath(); }, L.cape, {d: 4});
}
function drawTail(c, col, B, sw) {
  cel(c, k => tube(k, bez([-B.wa + 1, 1.4], [-B.wa - 14, 6], [-B.wa - 24, -4 + sw * 3], [-B.wa - 15, -15 + sw * 2], 16), 3.4, 1), col, {d: 1.8});
}
function drawWings(c) {
  for (const [dx, sc] of [[-2, 1], [2, .86]]) cel(c, k => { k.moveTo(-3 + dx, -18); k.quadraticCurveTo(-24 * sc + dx, -34 * sc, -30 * sc + dx, -6); k.quadraticCurveTo(-18 * sc + dx, -9, -4 + dx, -4); k.closePath(); }, dx < 0 ? '#2c5a26' : '#3c7a32', {d: 3});
}
function drawSword(c) {
  cel(c, k => polyPath(k, [[-8.4, -27.6], [-6.8, -28.6], [12.6, 10], [11, 11]]), '#d8e4f0', {d: .8, lw: 1});
  cel(c, k => capsule(k, -8.2, -28, 1.2, -11.4, -34.2, 1.1), '#6a4a2a', {d: .6, lw: 1});
  cel(c, k => capsule(k, -10.6, -26, 1, -5.2, -30, 1), '#e8c35a', {d: .5, lw: .9});
}
function drawGun(c, a, hand) {
  cel(c, k => k.roundRect(a.ha[0] - 9, a.ha[1] - 2.6, 22, 3.4, 1), '#3a3a42', {d: 1});
  cel(c, k => polyPath(k, [[a.ha[0] - 9, a.ha[1] - 2.2], [a.ha[0] - 14, a.ha[1] + 1.4], [a.ha[0] - 12.6, a.ha[1] + 3.6], [a.ha[0] - 7.4, a.ha[1] + .8]]), '#6a4a2a', {d: .8});
  cel(c, k => ell(k, a.ha[0] + .7, a.ha[1] + .2, 2.6, 2.4), hand, {d: 1});
}

function drawAngelWings(c, sw) {
  for (const [dx, sc, col] of [[-3, 1, '#f4f6ff'], [2, .84, '#dde4ff']]) {
    const path = k => { k.moveTo(-2 + dx, -17); k.bezierCurveTo(-14 * sc + dx, -46 * sc - 4, -34 * sc + dx, -40 * sc, -37 * sc + dx, -20 + sw); k.quadraticCurveTo(-31 * sc + dx, -15, -28 * sc + dx, -9); k.quadraticCurveTo(-23 * sc + dx, -10, -20 * sc + dx, -4); k.quadraticCurveTo(-14 * sc + dx, -7, -9 * sc + dx, -1); k.quadraticCurveTo(-5 + dx, -7, -2 + dx, -11); k.closePath(); };
    cel(c, path, col, {d: 3});
    for (const t of [.35, .6]) line(c, [[-6 * sc + dx, -12 + t * 4], [-30 * sc * t - 4 + dx, -30 * sc + t * 18]], shade(col, -.25), .7);
  }
}
function drawSpear(c, col) { // carried across the back
  cel(c, k => capsule(k, -13, 24, 1.1, 9, -40, 1.1), '#7a5a3a', {d: .6, lw: 1});
  cel(c, k => polyPath(k, [[6.9, -40.7], [12.9, -51.4], [11.1, -39.3]]), col, {d: 1, hi: '#ffffff'});
  cel(c, k => capsule(k, 6.6, -36.6, 1.5, 10.4, -38.2, 1.5), '#e8c35a', {d: .5, lw: .9});
}
function drawStaff(c, L, a) { // held upright in the near hand, an orb on top
  const [x, y] = a.ha, top = [x + 1.4, y - 28];
  cel(c, k => capsule(k, x - 1, y + 22, 1.1, top[0], top[1], 1.1), '#c8a86a', {d: .8, lw: 1});
  c.strokeStyle = '#e8c35a'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(top[0], top[1] - 3.4, 4.6, 4.6, 0, 0, TAU2); c.stroke(); c.strokeStyle = OUT;
  cel(c, k => ell(k, top[0], top[1] - 3.4, 3, 3), L.staff, {d: 1, hi: '#ffffff', lw: 1});
}
function drawCoat(c, L, B, sw) { // long coat tails behind the legs
  cel(c, k => { k.moveTo(-B.wa - 1.4, -4); k.lineTo(B.wa + 1.2, -4); k.quadraticCurveTo(B.wa + 5, 14, B.wa + 4 + sw, 30); k.lineTo(2.6 + sw, 26.5); k.lineTo(-.6, 30.5); k.lineTo(-B.wa - 5 - sw * 1.6, 31.5); k.quadraticCurveTo(-B.wa - 5, 12, -B.wa - 1.4, -4); k.closePath(); }, L.coat, {d: 3});
}
function drawRobe(c, L, B, sw) { // long skirt over the legs, the feet showing below
  const path = k => { k.moveTo(-B.wa - .8, -1.6); k.lineTo(B.wa + .8, -1.6); k.quadraticCurveTo(B.wa + 5, 16, B.wa + 7 + sw * 2, 34); k.quadraticCurveTo(1, 36.8, -B.wa - 6.5 + sw * 2, 34); k.quadraticCurveTo(-B.wa - 4.6, 16, -B.wa - .8, -1.6); k.closePath(); };
  cel(c, path, L.robe, {d: 3});
  if (L.robeTrim) { c.save(); c.beginPath(); path(c); c.clip(); c.fillStyle = L.robeTrim; c.fillRect(-30, 30.6, 60, 8); c.fillRect(-.6, -2, 2.6, 40); c.restore(); c.beginPath(); path(c); c.lineWidth = 1.3; c.stroke(); }
  line(c, [[-2, 4], [-4 + sw, 33]], shade(L.robe, -.35), .8); line(c, [[5, 4], [7.5 + sw, 33]], shade(L.robe, -.35), .8);
}
function drawHeldSword(c, a) { // drawn sword during a slash, the blade continuing the forearm
  const dx = a.ha[0] - a.el[0], dy = a.ha[1] - a.el[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, [x, y] = a.ha;
  cel(c, k => { k.moveTo(x - uy * 1.7, y + ux * 1.7); k.lineTo(x + ux * 31, y + uy * 31); k.lineTo(x + uy * 1.7, y - ux * 1.7); k.closePath(); }, '#d8e4f0', {d: .8, lw: 1, hi: '#ffffff'});
  cel(c, k => capsule(k, x + ux * 2 - uy * 3.6, y + uy * 2 + ux * 3.6, 1, x + ux * 2 + uy * 3.6, y + uy * 2 - ux * 3.6, 1), '#e8c35a', {d: .5, lw: .9});
}

// ---------------------------------------------------------------- skeleton & poses
// Fighter units, +x = facing. Hips at y 4, shoulders at y -18.4; the feet land on FOOT.
const THIGH = 16, SHIN = 15.5, UPPER = 11.5, FORE = 10.5, HS = .82, FOOT = 40.5;
// Hand targets for the near (n) and far (f) arm, solved with two-bone IK. nb/fb: the side an elbow bends to;
// fs: the far shoulder swings forward for two-handed blasts; front: far arm over the body; back: near arm behind it.
const POSES = {
  kame: {n: [31, -14], f: [29, -12.5], fs: 10},
  flash: {n: [30.5, -22], f: [29, -20.5], fs: 10},
  raise: {n: [8, -40], f: [-2, -40.5], nb: [1, 0], fb: [-1, 0]},
  raise1: {n: [9, -42], nb: [1, 0]},
  point: {n: [24.5, -20]},
  palm: {n: [24, -15], f: [-9, -6]},
  punch: {n: [25, -14], f: [6, -13]},
  slash: {n: [22, -6], f: [-7, -10]},
  spread: {n: [21, -10], f: [-20, -10], nb: [0, 1], fb: [0, 1]},
  tri: {n: [27, -26], f: [25.5, -24.5], fs: 9, nb: [1, .4], fb: [-.2, 1]},
  cross: {n: [-2, -12], f: [7, -13], front: 1},
  flare: {n: [9, -30], f: [6, -31], fs: 3, nb: [1, .3], fb: [-1, .3]},
  power: {n: [13, 1], f: [-12, 1], nb: [1, -.3], fb: [-1, -.3]},
  staff: {n: [15, -10], f: [-6, 2]},
  mouth: {n: [11, -25], f: [8, -24], fs: 3},
  masenko: {n: [16, -38], f: [12, -37], fs: 4},
  behind: {n: [-4, -3], f: [-7, -4], back: 1},
  hips: {n: [10, -3], f: [-11, -3], nb: [1, -.3], fb: [-1, -.3]},
  pockets: {n: [6, 2], f: [-6, 2]},
  hero: {n: [6, -46], f: [-10, -2], nb: [1, 0]},
};
function ik(S, T, a, b, p) {
  let dx = T[0] - S[0], dy = T[1] - S[1], d = Math.hypot(dx, dy) || .01;
  const m = a + b - .05; if (d > m) { dx *= m / d; dy *= m / d; d = m; }
  const base = Math.atan2(dy, dx), off = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const E = [base + off, base - off].map(t => [S[0] + Math.cos(t) * a, S[1] + Math.sin(t) * a]);
  const mx = S[0] + dx / 2, my = S[1] + dy / 2, sc = e => (e[0] - mx) * p[0] + (e[1] - my) * p[1];
  return {el: sc(E[0]) >= sc(E[1]) ? E[0] : E[1], ha: [S[0] + dx, S[1] + dy]};
}
// Joint positions for a frame: 0-3 walk, 'i' idle, 'c' powering up, 'a<pose>' attack standing or 'a<pose>:<0-3>' while walking
function rig(L, f, B = BUILDS[L.build] || BUILDS.normal) {
  const lk = B.lk || 1, ak = B.ak || 1, TH = THIGH * lk, SN = SHIN * lk, UP = UPPER * ak, FO = FORE * ak;
  const str = typeof f === 'string', ch = str ? f[0] : '';
  const walk = !str ? f : ch === 'a' && /:\d$/.test(f) ? +f.slice(-1) : -1;
  const pose = ch === 'a' ? f.slice(1).split(':')[0] : ch === 'c' ? 'power' : ch === 'i' ? L.idle : '', P = POSES[pose];
  const sw = walk >= 0 ? Math.sin(walk / 4 * TAU2) : 0, crouch = ch === 'c' ? 3 : 0, hs = B.hd * HS;
  const legs = [-1, 1].map(side => {
    const hip = [side * Math.max(3, B.wa * .48), 4];
    if (walk >= 0) { const s = side * sw, tA = s * .5 + side * .1, kn = [hip[0] + Math.sin(tA) * TH, hip[1] + Math.cos(tA) * TH], sA = tA - .2 - .7 * Math.max(0, -s); return {hip, kn, an: [kn[0] + Math.sin(sA) * SN, kn[1] + Math.cos(sA) * SN], sA, far: side < 0}; }
    const ax = ch === 'c' ? side * 6.5 : ch === 'a' ? (side > 0 ? 4.5 : -4) : (side > 0 ? 2.6 : -2.2);
    const j = ik(hip, [hip[0] + ax, 4 + (TH + SN) * .985 - crouch], TH, SN, [1, 0]);
    return {hip, kn: j.el, an: j.ha, sA: Math.atan2(j.ha[0] - j.el[0], j.ha[1] - j.el[1]), far: side < 0};
  });
  const guard = side => { const s = -side * sw, sh = [side < 0 ? -B.sh + 3 : B.sh - 2.4, -18.4], uA = .1 + s * .55, el = [sh[0] + Math.sin(uA) * UP, sh[1] + Math.cos(uA) * UP], fA = uA + 2.15 - s * .25; return {sh, el, ha: [el[0] + Math.sin(fA) * FO, el[1] + Math.cos(fA) * FO], far: side < 0}; };
  const posed = (side, t, pref) => { const sh = [side < 0 ? -B.sh + 3 + (P.fs || 0) : B.sh - 2.4, -18.4], wide = (B.sh - 10.8) * .6; return {sh, ...ik(sh, [t[0] + (t[0] > 1 ? wide : -wide), t[1]], UP, FO, pref || [-.35, 1]), far: side < 0}; };
  return {legs, near: P && P.n ? posed(1, P.n, P.nb) : guard(1), far: P && P.f ? posed(-1, P.f, P.fb) : guard(-1), P: P || {}, pose, sw, hs,
    drop: (THIGH + SHIN) * (1 - lk) + crouch - Math.abs(sw) * 1.3, hx: 2.5, hy: -25.8 - 7.8 * hs};
}
// Where the casting hand is in an attack pose (fighter units from the sprite origin): ki gathers there
function poseHand(L, pose) { const R = rig(L, 'a' + pose); return [R.near.ha[0], R.near.ha[1] + R.drop]; }

// The Mythic photo fighter: just the photo, animated by frame (walk bob and tilt, charge squash, attack zoom-in)
function drawPhoto(c, f, img) {
  const k = String(f), walk = '0123'.indexOf(k), h = 66, w = h * (img.naturalWidth || 275) / (img.naturalHeight || 320);
  let dy = 0, rot = 0, sx = 1, sy = 1;
  if (walk >= 0) { dy = [0, -5, 0, -5][walk]; rot = [-.09, 0, .09, 0][walk]; sy = walk % 2 ? 1.05 : .96; sx = 2 - sy; }
  else if (k === 'c') { sx = 1.14; sy = .88; dy = 4; }
  else if (k[0] === 'a') { sx = sy = 1.2 + (+k.split(':')[1] || 0) * .04; rot = -.06; dy = -3; }
  c.save(); c.imageSmoothingEnabled = false; c.translate(0, -33 + dy); c.rotate(rot); c.scale(sx, sy); c.drawImage(img, -w / 2, -h / 2, w, h); c.restore();
}
function drawFighter(c, L, f) {
  if (L.photo) return drawPhoto(c, f, PHOTOS[L.photo] || PHOTO);
  const B = BUILDS[L.build] || BUILDS.normal, R = rig(L, f, B), P = R.P, H = HAIRS[L.hairStyle], sw = R.sw;
  const headLayer = fn => { c.save(); c.translate(R.hx, R.hy); c.scale(R.hs, R.hs); fn(); c.restore(); };
  const slash = R.pose === 'slash' && L.sword;
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = OUT;
  c.translate(0, R.drop);
  if (L.wings) L.wings === 'angel' ? drawAngelWings(c, sw) : drawWings(c);
  if (H && H.back) headLayer(() => cel(c, k => hairPath(k, H.back), shade(L.hair, -.1), {d: 3}));
  if (L.cape) drawCape(c, L, B, sw);
  if (L.tail) drawTail(c, L.tail, B, sw);
  if (L.spear) drawSpear(c, L.spear === 1 ? '#d8e4f0' : L.spear);
  if (L.sword && !slash) drawSword(c);
  if (L.coat) drawCoat(c, L, B, sw);
  if (!P.front) drawArm(c, L, B, R.far);
  if (P.back) drawArm(c, L, B, R.near);
  for (const g of R.legs) drawLeg(c, L, B, g);
  drawHips(c, L, B);
  if (L.robe) drawRobe(c, L, B, sw);
  drawTorso(c, L, B);
  headLayer(() => drawHead(c, L, H));
  if (P.front) drawArm(c, L, B, R.far);
  if (L.staff) drawStaff(c, L, R.near);
  if (slash) drawHeldSword(c, R.near);
  if (!P.back) drawArm(c, L, B, R.near);
  if (L.gun) drawGun(c, R.near, L.gloves || L.skin);
}

// ---------------------------------------------------------------- sprite cache
const SPR = new Map();
function sprite(key, L, frame) {
  const k = key + '|' + frame;
  let s = SPR.get(k);
  if (s) return s;
  if (frame === 'w') { // white hit-flash silhouette of frame 0
    const b = sprite(key, L, 0), cv = document.createElement('canvas'); cv.width = b.cv.width; cv.height = b.cv.height;
    const c = cv.getContext('2d'); c.drawImage(b.cv, 0, 0);
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    s = {...b, cv};
  } else {
    const sc = (L.scale || 1) * SPR_SCALE * RES, w = Math.ceil(180 * sc), h = Math.ceil(152 * sc);
    const full = document.createElement('canvas'); full.width = w; full.height = h;
    const c = full.getContext('2d', {willReadFrequently: true});
    c.translate(90 * sc, 104 * sc); c.scale(sc, sc); drawFighter(c, L, frame);
    // crop to the drawn pixels: most of the box is empty, and drawImage pays for every pixel of hundreds of enemies
    const d = c.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4 + 3; x < w; x++, i += 4) if (d[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    if (x0 > x1) x0 = x1 = y0 = y1 = 0;
    const cv = document.createElement('canvas'); cv.width = x1 - x0 + 1; cv.height = y1 - y0 + 1;
    cv.getContext('2d').drawImage(full, -x0, -y0);
    s = {cv, ox: (90 * sc - x0) / RES, oy: (104 * sc - y0) / RES, w: cv.width / RES, h: cv.height / RES};
  }
  SPR.set(k, s);
  return s;
}
function drawSprite(ctx, s, x, y, flip, alpha = 1) {
  if (alpha !== 1) ctx.globalAlpha = alpha;
  if (flip) { ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1); ctx.drawImage(s.cv, -s.ox, -s.oy, s.w, s.h); ctx.restore(); }
  else ctx.drawImage(s.cv, x - s.ox, y - s.oy, s.w, s.h);
  if (alpha !== 1) ctx.globalAlpha = 1;
}
function lookFor(charId, formIdx) {
  const ch = CHAR[charId], f = ch.forms[formIdx] || ch.forms[0];
  return {...ch.look, ...(f.look || {})};
}

// Portraits for menus/HUD: 'bust' frames head and shoulders, 'full' the whole body
const PORTRAITS = {};
function portraitCanvas(charId, formIdx = 0, size = 96, mode = 'bust') {
  const k = charId + formIdx + size + mode;
  if (PORTRAITS[k]) return PORTRAITS[k];
  const cv = document.createElement('canvas'); cv.width = cv.height = size * 2;
  const c = cv.getContext('2d'), L = {...lookFor(charId, formIdx), scale: 1}, aura = CHAR[charId].forms[formIdx].aura;
  if (aura) { const g = c.createRadialGradient(size, size, 4, size, size, size); g.addColorStop(0, rgba(aura, .75)); g.addColorStop(1, rgba(aura, 0)); c.fillStyle = g; c.fillRect(0, 0, size * 2, size * 2); }
  const B = BUILDS[L.build] || BUILDS.normal, drop = (THIGH + SHIN) * (1 - (B.lk || 1));
  if (mode === 'bust') { const z = size * 2 / 50; c.translate(size, size); c.scale(z, z); c.translate(-2.5, 30 - drop); }
  else { const z = size * 2 / 122; c.translate(size, 79 * z); c.scale(z, z); } // tallest hair to feet: y -79..43
  drawFighter(c, L, 'i');
  return (PORTRAITS[k] = cv);
}
const PURL = {};
function portrait(charId, formIdx = 0, size = 96, mode = 'full') { const k = charId + formIdx + size + mode; return PURL[k] || (PURL[k] = portraitCanvas(charId, formIdx, size, mode).toDataURL()); }

// ---------------------------------------------------------------- aura, glows, sparks
// Anime aura: a hollow flame silhouette brighter at the rim, with tongues licking upward.
// style (from the form): divine = calm and sparkling, wisp = thin silver wisps, ego = hard rim, beast = jagged,
// lssj = oversized, kaioken = a red overlay.
const AURA_STYLE = {
  divine: {tong: .16, rim: .62, fill: .3, sparkle: '#ffffff'},
  wisp: {tong: .6, rim: .3, fill: .04, wisp: 1},
  ego: {tong: .26, rim: .78, fill: .08, sparkle: '#ff9ae8'},
  beast: {tong: .7, rim: .6, fill: .18, freq: 6},
  lssj: {tong: .5, rim: .55, fill: .26, size: 1.22},
  kaioken: {tong: .42, rim: .42, fill: .1, size: 1.12},
};
function drawAura(ctx, x, y, col, t, s = 1, bolt = 0, power = 1, style) {
  const S = AURA_STYLE[style] || {}, tong = S.tong ?? .38, freq = S.freq || 3.5, z = s * power * (S.size || 1);
  ctx.save(); ctx.translate(x, y); ctx.scale(z, z);
  ctx.globalCompositeOperation = 'lighter';
  for (let L = 0; L < 2; L++) {
    const W = L ? 20 : 28, HU = L ? 60 : 74, HD = L ? 44 : 52, N = 48;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const th = i / N * TAU2, up = Math.max(0, Math.cos(th));
      const fl = 1 + .08 * Math.sin(th * 9 + t * 24 + L) + up * tong * Math.pow(Math.abs(Math.sin(th * freq - t * 7 + L * 1.3)), S.freq ? 1 : 3);
      const px = Math.sin(th) * W * fl, py = -16 - Math.cos(th) * (up > 0 ? HU : HD) * fl;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    const g = ctx.createRadialGradient(0, -16, 4, 0, -16, HU), fill = S.fill ?? (L ? .22 : .16), rim = S.rim ?? .5;
    g.addColorStop(0, rgba(col, .04)); g.addColorStop(.6, rgba(col, fill + (L ? .06 : 0))); g.addColorStop(1, rgba(col, L ? rim : rim - .12));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = rgba(col, .55); ctx.lineWidth = 1.2; ctx.stroke();
  }
  if (S.wisp) for (let i = 0; i < 7; i++) { // Ultra-Instinct-like silver wisps rising
    const ph = (t * .9 + i / 7) % 1, wx = Math.sin(i * 2.4) * 20, wy = 34 - ph * 104;
    ctx.strokeStyle = rgba(col, .7 * Math.sin(ph * Math.PI)); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + Math.sin(t * 4 + i) * 8, wy - 14, wx + Math.sin(t * 3 + i) * 4, wy - 28); ctx.stroke();
  }
  if (S.sparkle) for (let i = 0; i < 6; i++) {
    const ph = (t * .7 + i / 6) % 1; ctx.globalAlpha = Math.sin(ph * Math.PI); ctx.fillStyle = S.sparkle;
    ctx.beginPath(); ctx.arc(Math.sin(i * 3.1 + t) * 24, 36 - ph * 112, 1.4, 0, TAU2); ctx.fill(); ctx.globalAlpha = 1;
  }
  if (bolt) for (let n = 0; n < 2; n++) if (Math.random() < .45) {
    ctx.strokeStyle = n ? 'rgba(170,230,255,.95)' : 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.4; ctx.beginPath();
    let px = (Math.random() - .5) * 36, py = -70 + Math.random() * 20;
    ctx.moveTo(px, py);
    for (let i = 0; i < 7; i++) { px += (Math.random() - .5) * 16; py += 12; ctx.lineTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
}

const GLOW = {};
function glow(col) { // white-hot core fading through col: drawn with 'lighter' for ki blasts
  if (GLOW[col]) return GLOW[col];
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(.22, '#fff'); g.addColorStop(.42, col); g.addColorStop(1, rgba(col, 0));
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return (GLOW[col] = cv);
}
function drawGlow(ctx, x, y, r, col) { ctx.drawImage(glow(col), x - r, y - r, r * 2, r * 2); }

function drawSpark(ctx, x, y, r, k, col) { // anime impact star
  ctx.save(); ctx.translate(x, y); ctx.rotate(x * .7);
  ctx.beginPath();
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU2, rr = i % 2 ? r * .28 : r * (i % 4 ? .7 : 1); i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(rr, 0); }
  ctx.closePath(); ctx.globalAlpha = k; ctx.fillStyle = col; ctx.fill();
  ctx.scale(.55, .55); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- ability icons
const ICON_DRAW = {
  beam(c, w) { drawGlow(c, 20, 32, 16, w.color); const g = c.createLinearGradient(0, 24, 0, 40); g.addColorStop(0, rgba(w.color, 0)); g.addColorStop(.5, '#fff'); g.addColorStop(1, rgba(w.color, 0)); c.fillStyle = g; if (w.sweep) { for (const a of [-.35, 0, .35]) { c.save(); c.translate(20, 32); c.rotate(a); c.globalAlpha = a ? .5 : 1; c.fillRect(0, -7, 50, 14); c.restore(); } } else c.fillRect(20, w.spiral ? 28 : 23, 46, w.spiral ? 8 : 18); if (w.spiral) { c.strokeStyle = w.color; c.lineWidth = 2.4; c.beginPath(); for (let x = 20; x < 64; x += 2) c.lineTo(x, 32 + Math.sin(x * .45) * 8); c.stroke(); } },
  bomb(c, w) { drawGlow(c, 32, 34, 30, w.color); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU2; drawGlow(c, 32 + Math.cos(a) * 25, 34 + Math.sin(a) * 25, 4, '#ffffff'); } },
  bolt(c, w) { for (const [y0, y1] of [[46, 14], [50, 26], [40, 8]]) { c.strokeStyle = w.color; c.lineWidth = 5; c.beginPath(); c.moveTo(8, y0); c.lineTo(58, y1); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.stroke(); } drawGlow(c, 10, 46, 9, w.color); },
  explode(c, w) { c.strokeStyle = w.color; c.lineWidth = 2.4; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU2; c.beginPath(); c.moveTo(32 + Math.cos(a) * 14, 32 + Math.sin(a) * 14); c.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28); c.stroke(); } drawGlow(c, 32, 32, 20, w.color); },
  orbit(c, w) { c.save(); c.translate(32, 32); c.rotate(-.35); c.fillStyle = rgba(w.color, .6); c.beginPath(); c.ellipse(0, 0, 24, 8, 0, 0, TAU2); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, 0, 17, 3.6, 0, 0, TAU2); c.fill(); c.restore(); c.strokeStyle = rgba(w.color, .7); c.lineWidth = 2; c.beginPath(); c.arc(32, 32, 26, 3.6, 5.2); c.stroke(); },
  fan(c, w) { for (let i = -2; i <= 2; i++) { const a = i * .3; drawGlow(c, 14 + Math.cos(a) * 36, 32 + Math.sin(a) * 36, 7, w.color); } drawGlow(c, 12, 32, 10, w.color); },
  dragon(c, w) { const pts = bez([6, 52], [20, 10], [40, 60], [54, 18], 18); c.lineCap = 'round'; for (let i = 1; i < pts.length; i++) { c.strokeStyle = rgba(w.color, i / pts.length); c.lineWidth = 3 + i * .5; c.beginPath(); c.moveTo(...pts[i - 1]); c.lineTo(...pts[i]); c.stroke(); } c.fillStyle = w.color; c.beginPath(); c.moveTo(62, 12); c.lineTo(48, 12); c.lineTo(52, 26); c.closePath(); c.fill(); drawGlow(c, 54, 18, 9, '#fff6c0'); },
  teleport(c, w) { for (let i = 0; i < 5; i++) { c.fillStyle = rgba(w.core, .2 + i * .15); c.fillRect(10 + i * 8, 14 + i * 2, 5, 38 - i * 4); } drawSpark(c, 50, 30, 14, 1, w.core); },
  sword(c, w) { c.save(); c.translate(32, 32); c.rotate(-.8); drawGlow(c, 0, -6, 22, w.color); c.fillStyle = '#eef6ff'; c.beginPath(); c.moveTo(-2.5, 14); c.lineTo(-2.5, -24); c.lineTo(0, -29); c.lineTo(2.5, -24); c.lineTo(2.5, 14); c.fill(); c.fillStyle = '#e8c35a'; c.fillRect(-8, 13, 16, 3.5); c.fillStyle = '#7a4a2a'; c.fillRect(-2, 16, 4, 10); c.restore(); },
  tri(c, w) { drawGlow(c, 32, 34, 18, w.color); c.strokeStyle = w.color; c.lineWidth = 4; c.beginPath(); c.moveTo(32, 10); c.lineTo(54, 48); c.lineTo(10, 48); c.closePath(); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 1.4; c.stroke(); },
  sun(c, w) { c.strokeStyle = w.color; c.lineWidth = 3; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU2; c.beginPath(); c.moveTo(32 + Math.cos(a) * 18, 32 + Math.sin(a) * 18); c.lineTo(32 + Math.cos(a) * (i % 2 ? 24 : 29), 32 + Math.sin(a) * (i % 2 ? 24 : 29)); c.stroke(); } drawGlow(c, 32, 32, 22, w.color); },
  decoy(c, w) { for (let i = 0; i < 3; i++) { c.globalAlpha = .3 + i * .3; c.fillStyle = i === 2 ? '#fff' : w.color; c.beginPath(); c.arc(18 + i * 12, 20, 5, 0, TAU2); c.fill(); c.beginPath(); c.roundRect(13 + i * 12, 27, 10, 22, 4); c.fill(); } c.globalAlpha = 1; },
  flare(c, w) { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU2; c.strokeStyle = rgba(w.color, i % 2 ? .5 : .9); c.lineWidth = 2; c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + Math.cos(a) * 30, 32 + Math.sin(a) * 30); c.stroke(); } drawGlow(c, 32, 32, 18, '#ffffff'); },
  buff(c, w) { c.fillStyle = rgba(w.color, .8); c.beginPath(); c.moveTo(32, 6); c.quadraticCurveTo(48, 26, 46, 44); c.quadraticCurveTo(40, 56, 32, 56); c.quadraticCurveTo(24, 56, 18, 44); c.quadraticCurveTo(16, 26, 32, 6); c.fill(); drawGlow(c, 32, 42, 12, '#ffffff'); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(32, 18); c.lineTo(40, 30); c.lineTo(35, 30); c.lineTo(35, 40); c.lineTo(29, 40); c.lineTo(29, 30); c.lineTo(24, 30); c.closePath(); c.fill(); },
  hakai(c, w) { c.strokeStyle = w.color; c.lineWidth = 3; c.beginPath(); c.arc(32, 32, 18, 0, TAU2); c.stroke(); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU2 + .4; c.beginPath(); c.moveTo(32 + Math.cos(a) * 8, 32 + Math.sin(a) * 8); c.lineTo(32 + Math.cos(a) * 27, 32 + Math.sin(a) * 27); c.stroke(); } drawGlow(c, 32, 32, 9, w.color); },
  timeskip(c, w) { c.strokeStyle = w.color; c.lineWidth = 3; c.beginPath(); c.arc(32, 32, 20, 0, TAU2); c.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU2; c.beginPath(); c.moveTo(32 + Math.cos(a) * 16, 32 + Math.sin(a) * 16); c.lineTo(32 + Math.cos(a) * 20, 32 + Math.sin(a) * 20); c.stroke(); } c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(32, 32); c.lineTo(32, 17); c.moveTo(32, 32); c.lineTo(42, 36); c.stroke(); },
  drain(c, w) { for (const o of [-8, 8]) { c.strokeStyle = w.color; c.lineWidth = 3; c.beginPath(); for (let x = 8; x <= 44; x += 2) c.lineTo(x, 32 + o * (1 - (x - 8) / 40) + Math.sin(x * .5) * 3); c.stroke(); } drawGlow(c, 48, 32, 12, w.color); },
  heal(c, w) { drawGlow(c, 32, 32, 26, w.color); c.fillStyle = '#fff'; c.fillRect(27, 14, 10, 36); c.fillRect(14, 27, 36, 10); },
  clones(c, w) { for (let i = 0; i < 4; i++) { const a = i / 4 * TAU2 - .8, x = 32 + Math.cos(a) * 15, y = 34 + Math.sin(a) * 12; c.fillStyle = rgba(w.color, .9); c.beginPath(); c.arc(x, y - 7, 4, 0, TAU2); c.fill(); c.beginPath(); c.roundRect(x - 4, y - 2, 8, 13, 3); c.fill(); } },
  javelin(c, w) { c.save(); c.translate(32, 32); c.rotate(-.7); drawGlow(c, 0, 0, 20, w.color); c.fillStyle = '#fff'; c.fillRect(-26, -2, 40, 4); c.fillStyle = w.color; c.beginPath(); c.moveTo(28, 0); c.lineTo(12, -7); c.lineTo(15, 0); c.lineTo(12, 7); c.closePath(); c.fill(); c.restore(); },
  ghosts(c, w) { for (const [x, y, r] of [[18, 36, 8], [34, 24, 10], [48, 40, 7]]) { c.fillStyle = 'rgba(244,248,255,.95)'; c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.lineTo(x + r, y + r); c.lineTo(x + r / 3, y + r * .7); c.lineTo(x - r / 3, y + r); c.lineTo(x - r, y + r * .7); c.closePath(); c.fill(); c.fillStyle = '#1d1d26'; c.fillRect(x - r * .45, y - r * .3, r * .25, r * .4); c.fillRect(x + r * .2, y - r * .3, r * .25, r * .4); } },
  bounce(c, w) { c.strokeStyle = rgba(w.color, .9); c.lineWidth = 3; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(8, 50); c.lineTo(22, 16); c.lineTo(38, 46); c.lineTo(54, 14); c.stroke(); c.setLineDash([]); drawGlow(c, 54, 14, 9, w.color); },
  radial(c, w) { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU2; c.save(); c.translate(32 + Math.cos(a) * 18, 32 + Math.sin(a) * 18); c.rotate(a); c.fillStyle = i % 2 ? w.color : '#fff'; c.beginPath(); c.moveTo(9, 0); c.lineTo(0, -3); c.lineTo(-6, 0); c.lineTo(0, 3); c.closePath(); c.fill(); c.restore(); } drawGlow(c, 32, 32, 8, w.color); },
  rewind(c, w) { c.strokeStyle = w.color; c.lineWidth = 4; c.beginPath(); c.arc(32, 32, 19, -.6, Math.PI * 1.5); c.stroke(); c.fillStyle = w.color; c.beginPath(); c.moveTo(48, 14); c.lineTo(50, 28); c.lineTo(38, 22); c.closePath(); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(32, 32); c.lineTo(32, 21); c.moveTo(32, 32); c.lineTo(24, 36); c.stroke(); },
  volley(c, w) { for (let i = 0; i < 4; i++) drawGlow(c, 12 + i * 13, 44 - i * 8, 5 + i * 1.5, w.color); },
  seek(c, w) { for (const [y0, y1] of [[10, 30], [54, 34], [32, 32]]) { c.strokeStyle = rgba(w.color, .8); c.lineWidth = 2.4; c.beginPath(); c.moveTo(8, y0); c.quadraticCurveTo(30, y0 < 30 ? 4 : y0 > 34 ? 60 : 32, 50, y1); c.stroke(); } drawGlow(c, 52, 32, 10, w.color); },
  pulse(c, w) { for (let i = 1; i <= 3; i++) { c.strokeStyle = rgba(w.color, 1 - i * .22); c.lineWidth = 4; c.beginPath(); c.arc(32, 34, i * 8, Math.PI, TAU2); c.stroke(); } drawGlow(c, 32, 34, 9, w.color); },
};
const ICONS = {};
function abilityIcon(id, px = 64) {
  const k = id + px;
  if (ICONS[k]) return ICONS[k];
  const w = WEAPONS[id], cv = document.createElement('canvas'); cv.width = cv.height = px;
  const c = cv.getContext('2d'); c.scale(px / 64, px / 64);
  const g = c.createRadialGradient(30, 26, 4, 32, 32, 32); g.addColorStop(0, '#3e2c74'); g.addColorStop(1, '#0e0820');
  c.fillStyle = g; c.beginPath(); c.arc(32, 32, 30, 0, TAU2); c.fill();
  c.save(); c.beginPath(); c.arc(32, 32, 28, 0, TAU2); c.clip(); c.globalCompositeOperation = 'lighter'; ICON_DRAW[w.type](c, w); c.restore();
  c.lineWidth = 3; c.strokeStyle = w.color; c.beginPath(); c.arc(32, 32, 30, 0, TAU2); c.stroke();
  return (ICONS[k] = cv);
}
const IURL = {};
function abilityIconURL(id) { return IURL[id] || (IURL[id] = abilityIcon(id, 96).toDataURL()); }

// ---------------------------------------------------------------- map ground & props
function hashRand(a, b, i) { let h = (a * 374761393 + b * 668265263 + i * 2147483647) >>> 0; h = (h ^ (h >>> 13)) * 1274126177 >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const TILES = {};
function groundPattern(ctx, map) {
  if (TILES[map.id]) return TILES[map.id];
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d'), g0 = map.ground[0], g1 = map.ground[1];
  let seed = map.id.length * 977 + 13; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const wrap = fn => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.save(); c.translate(ox, oy); fn(); c.restore(); } };
  c.fillStyle = g0; c.fillRect(0, 0, S, S);
  const blobs = (n, cols, r0, r1, a) => { const B = Array.from({length: n}, (_, i) => [r() * S, r() * S, r0 + r() * (r1 - r0), cols[i % cols.length], r() * 3]); wrap(() => { for (const [x, y, rr, col, rot] of B) { c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rr, rr * .62, rot, 0, TAU2); c.fill(); } c.globalAlpha = 1; }); };
  const grass = (n, cols, len) => { const G = Array.from({length: n}, (_, i) => [r() * S, r() * S, (r() - .5) * 3, len * (.5 + r()), cols[i % cols.length]]); wrap(() => { c.lineWidth = 1.6; c.lineCap = 'round'; for (const [x, y, dx, l, col] of G) { c.strokeStyle = col; c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx, y - l); c.stroke(); } }); };
  const dots = (n, cols, rad) => { const D = Array.from({length: n}, (_, i) => [r() * S, r() * S, cols[i % cols.length]]); wrap(() => { for (const [x, y, col] of D) { c.fillStyle = col; c.beginPath(); c.arc(x, y, rad, 0, TAU2); c.fill(); } }); };
  const slabs = (sz, line, bev) => { for (let x = 0; x < S; x += sz) for (let y = 0; y < S; y += sz) { c.fillStyle = shade(g0, (r() - .5) * .08); c.fillRect(x, y, sz, sz); c.fillStyle = rgba('#ffffff', bev); c.fillRect(x, y, sz, 2); c.fillRect(x, y, 2, sz); c.fillStyle = rgba('#000000', bev * 1.4); c.fillRect(x, y + sz - 2, sz, 2); c.fillRect(x + sz - 2, y, 2, sz); } c.strokeStyle = line; c.lineWidth = 1; for (let i = 0; i <= S; i += sz) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, S); c.moveTo(0, i); c.lineTo(S, i); c.stroke(); } };
  const cracks = (n, col) => { c.strokeStyle = col; c.lineWidth = 1.4; for (let i = 0; i < n; i++) { let x = r() * S, y = r() * S; c.beginPath(); c.moveTo(x, y); for (let j = 0; j < 6; j++) { x += (r() - .5) * 30; y += (r() - .5) * 30; c.lineTo(x, y); } c.stroke(); } };
  const lit = shade(g0, .18), drk = shade(g0, -.18);
  switch (map.id) {
    case 'htc': slabs(64, 'rgba(150,140,120,.25)', .25); blobs(10, ['#ffffff'], 40, 90, .25); break;
    case 'top': slabs(128, 'rgba(20,20,40,.5)', .12); cracks(16, 'rgba(20,18,40,.45)'); blobs(10, ['#9aa8ff', '#5a5f80'], 30, 70, .06); break;
    case 'vegeta': blobs(40, [g1, map.dirt, lit], 12, 50, .45); cracks(26, 'rgba(60,10,5,.5)'); dots(220, [drk, lit, map.dirt], 1.6); break;
    case 'ruins': // cracked city asphalt with faded lane markings
      blobs(30, [g1, lit, drk], 20, 60, .25); cracks(34, 'rgba(20,20,26,.55)');
      c.strokeStyle = 'rgba(230,200,90,.4)'; c.lineWidth = 6; c.setLineDash([40, 30]); c.beginPath(); c.moveTo(0, S / 2); c.lineTo(S, S / 2); c.stroke(); c.setLineDash([]);
      dots(160, [drk, lit], 1.6); break;
    case 'otherworld': blobs(36, ['#fff3c8', '#ffe08a', g1], 16, 46, .55); c.strokeStyle = 'rgba(255,248,220,.7)'; c.lineWidth = 3; for (let i = 0; i < 18; i++) { c.beginPath(); c.arc(r() * S, r() * S, 8 + r() * 16, 0, Math.PI * 1.3); c.stroke(); } dots(90, ['#fffbe8'], 1.4); break;
    default: // grassland maps
      blobs(40, [g1, lit, drk], 14, 56, .2); blobs(8, [map.dirt], 14, 36, .16);
      grass(2600, [lit, drk, shade(g0, .3), shade(g0, -.3)], 5);
      if (map.id === 'earth') dots(70, ['#ffffff', '#ffe14d', '#ff9ad0'], 1.8);
      if (map.id === 'namek') dots(60, ['#bff4ff', '#e8fff8'], 1.6);
      if (map.id === 'beerus') dots(90, ['#ffb6e6', '#fff0a0', '#9af0ff'], 2);
  }
  return (TILES[map.id] = ctx.createPattern(cv, 'repeat'));
}

const DECO_DRAW = {
  tree(c) { cel(c, k => capsule(k, 0, 12, 3.4, 0, -8, 2.6), '#7a4a2a'); for (const [x, y, r] of [[-11, -14, 12], [11, -15, 12], [0, -28, 14], [0, -14, 12]]) cel(c, k => ell(k, x, y, r, r * .92), '#3f9a3c', {d: 4}); },
  rock(c) { cel(c, k => polyPath(k, [[-17, 9], [-13, -6], [-2, -13], [11, -7], [17, 9]]), '#8e8e9e', {d: 4}); line(c, [[-2, -13], [1, 9]], 'rgba(0,0,0,.25)', 1); },
  grass(c) { for (let i = -6; i <= 6; i += 3) line(c, [[i, 4], [i * 1.5, -8 - Math.abs(i)]], '#2a7a2a', 2.2); },
  house(c) { cel(c, k => { k.moveTo(-30, 10); k.lineTo(-30, 2); k.bezierCurveTo(-30, -30, 30, -30, 30, 2); k.lineTo(30, 10); k.closePath(); }, '#f4f4f4', {d: 5}); cel(c, k => k.roundRect(-30, -2, 60, 5, 2), '#4a7ad8', {d: 1}); cel(c, k => k.roundRect(-6, 2, 12, 9, 3), '#3a5ab8', {d: 1}); for (const x of [-18, 12]) cel(c, k => ell(k, x, -10, 3.4, 3.4), '#9ad8ff', {d: 1}); },
  ajissa(c) { cel(c, k => capsule(k, 0, 12, 2.4, 2, -22, 1.6), '#6a5a3a'); cel(c, k => ell(k, 2, -30, 13, 12), '#3ab89a', {d: 4}); cel(c, k => ell(k, 6, -34, 5, 4), '#5ad8b8', {d: 1, line: 0}); },
  dome(c) { cel(c, k => { k.moveTo(-22, 10); k.bezierCurveTo(-24, -34, 24, -34, 22, 10); k.closePath(); }, '#f0f0e0', {d: 5}); for (const x of [-10, 4]) cel(c, k => ell(k, x, -8, 3.6, 3.6), '#3a3a4a', {d: 0}); },
  tile(c) { c.strokeStyle = 'rgba(180,170,150,.45)'; c.strokeRect(-20, -20, 40, 40); },
  crack(c) { line(c, [[-20, -6], [-6, 0], [2, -8], [10, 4], [22, 0]], 'rgba(40,30,40,.45)', 2); line(c, [[-6, 0], [-4, 10]], 'rgba(40,30,40,.45)', 2); },
  spire(c) { cel(c, k => polyPath(k, [[-14, 12], [-6, -40], [4, -46], [14, 12]]), '#9a4030', {d: 5}); },
  crater(c) { cel(c, k => ell(k, 0, 0, 30, 16), '#7a2a1a', {d: 0}); c.fillStyle = '#4e140c'; c.beginPath(); ell(c, 2, 3, 22, 10); c.fill(); },
  pod(c) { cel(c, k => ell(k, 0, -6, 14, 14), '#e8e8f0', {d: 4}); cel(c, k => ell(k, 5, -8, 6, 6), '#d83a4a', {d: 1.4}); cel(c, k => polyPath(k, [[-10, 4], [-15, 12], [-7, 8]]), '#b8b8c8', {d: 1}); },
  pillar(c) { cel(c, k => polyPath(k, [[-10, 12], [-10, -40], [-4, -46], [3, -38], [10, -44], [10, 12]]), '#c8c8d8', {d: 4}); for (const x of [-4, 3]) line(c, [[x, -36], [x, 10]], 'rgba(0,0,0,.18)', 1.2); },
  ruin(c) { // a broken building
    cel(c, k => polyPath(k, [[-26, 12], [-26, -38], [-16, -44], [-10, -34], [-2, -48], [6, -36], [14, -42], [26, -30], [26, 12]]), '#8a8a96', {d: 6});
    for (let x = -18; x <= 14; x += 10) for (let y = -26; y <= 0; y += 12) cel(c, k => k.rect(x, y, 5, 7), '#2a2a36', {d: 0, h: 0, lw: .8});
    line(c, [[-26, -10], [-4, -14], [26, -12]], 'rgba(0,0,0,.25)', 1);
  },
  rubble(c) { for (const [x, y] of [[-10, 0], [6, 4], [0, -6], [12, -4]]) cel(c, k => k.roundRect(x - 5, y - 4, 10, 8, 2), '#9a9aaa', {d: 2}); },
  pyramid(c) { cel(c, k => polyPath(k, [[-34, 14], [0, -40], [34, 14]]), '#dcb85a', {d: 8}); line(c, [[0, -40], [8, 14]], 'rgba(0,0,0,.25)', 1.2); },
  bonsai(c) { cel(c, k => capsule(k, 0, 12, 3, -4, -10, 2.2), '#5a3a2a'); for (const [x, y] of [[-12, -14], [4, -20], [10, -8]]) cel(c, k => ell(k, x, y, 11, 6), '#d05ab8', {d: 2.4}); },
  cloud(c) { for (const [x, y, r] of [[-14, 0, 12], [0, -6, 15], [14, 0, 12]]) { c.fillStyle = 'rgba(255,250,230,.85)'; c.beginPath(); c.arc(x, y, r, 0, TAU2); c.fill(); } },
  snake(c) { c.beginPath(); c.moveTo(-50, 0); c.bezierCurveTo(-20, -20, 20, 20, 50, 0); c.lineWidth = 16; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 12; c.strokeStyle = '#e0b040'; c.stroke(); c.lineWidth = 2; c.strokeStyle = '#ffe48a'; c.stroke(); },
  halo(c) { c.beginPath(); c.ellipse(0, 0, 10, 4, 0, 0, TAU2); c.lineWidth = 3; c.strokeStyle = '#fff6a0'; c.stroke(); },
};
const DECO_CACHE = {};
function decoSprite(type) {
  if (DECO_CACHE[type]) return DECO_CACHE[type];
  const cv = document.createElement('canvas'); cv.width = 120 * RES; cv.height = 120 * RES;
  const c = cv.getContext('2d'); c.translate(60 * RES, 80 * RES); c.scale(RES, RES);
  c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = 1.4; c.strokeStyle = OUT;
  if (!['tile', 'crack', 'crater', 'snake', 'halo', 'cloud', 'rubble', 'grass'].includes(type)) { c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(0, 11, 24, 7, 0, 0, TAU2); c.fill(); }
  DECO_DRAW[type](c);
  return (DECO_CACHE[type] = cv);
}

// Expansion systems, hooked from game.js: the newer technique types and their projectiles, timed effects
// (afterimage decoys, Hakai marks, drain tethers, clones, stopped time, delayed hits), fighter passives,
// the newer ultimates and boss attacks, and how all of it is drawn.
'use strict';

// A delayed action: fn runs after t seconds with its fighter as G.R.P (for damage bonuses and kill credit)
function later(t, fn) { G.R.later.push({t, o: G.R.P, fn}); }
function stunE(e, t) { e.stun = Math.max(e.stun || 0, e.boss ? t * .25 : t); }
function areaEach(x, y, r, fn) { for (const e of G.R.enemies) if (!e.dead && (e.x - x) ** 2 + (e.y - y) ** 2 < (r + e.r) ** 2) fn(e); }
// Four delayed blasts around a point (split bombs, cluster orbs)
function clusterBoom(x, y, r, dmg, col) { for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .8, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; later(.22 + i * .08, () => explode(px, py, r * .6, dmg, col)); } }
// Enemies chase an afterimage that is close to them instead of a fighter
function decoyFor(e) { for (const d of G.R.decoys) if ((d.x - e.x) ** 2 + (d.y - e.y) ** 2 < 380 * 380) return d; return null; }
// A technique evolves once it is maxed and its partner passive (and fighter level) is high enough for the next stage
function canEvolve(P, w) {
  const d = WEAPONS[w.id], n = EVO_NEED[w.evo];
  return !!n && w.lv >= d.max && w.evo < d.evo.st.length && (P.passives[d.evo.req] || 0) >= Math.min(n[0], PASSIVES[d.evo.req].max) && P.lvl >= n[1];
}
const ULT_POSE = {beam: 'kame', nova: 'power', barrage: 'spread', meteor: 'raise', rain: 'raise', slash: 'slash', timestop: 'point', erase: 'palm', rush: 'punch', donut: 'power', rewind: 'staff'};
const KI_POSES = new Set(['kame', 'flash', 'point', 'palm', 'raise', 'raise1', 'tri', 'masenko', 'mouth', 'staff', 'spread']);
// Move speed after Kaioken, energy bursts and a boss's time slow
function spdOf(P) { return P.s.spd * (P.kk > 0 ? 1.2 : 1) * (P.keT > 0 ? 1.2 : 1) * (P.chill > 0 ? .4 : 1); }

// ---------------------------------------------------------------- technique types
const TECH = {
  tri(w, s, P) { // a triangle of ki slams down on the nearest enemies
    const R = G.R, blast = (x, y, k) => {
      R.fx.push({k: 'tri', x, y, r: s.size, life: .45, max: .45, col: s.color});
      areaEach(x, y, s.size, e => { hurtEnemy(e, s.dmg * k, 160, Math.atan2(e.y - y, e.x - x)); if (s.flags.stun && !e.dead) stunE(e, .9); });
      shake(4); Sound.sfx.tri();
    };
    for (const t of nearestN(P.x, P.y, s.amount, s.len)) { const x = t.x, y = t.y; blast(x, y, 1); if (s.flags.echo) later(.35, () => blast(x, y, .6)); }
  },
  sun(w, s, P, d, base) { // a slow miniature sun burns what it touches, then detonates
    for (let i = 0; i < s.amount; i++) { const a = base + (i - (s.amount - 1) / 2) * .6; G.R.proj.push({o: P, k: 'sun', x: P.x, y: P.y - 40, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size * .45, R: s.size, dmg: s.dmg, life: s.dur, tick: 0, col: s.color, grow: s.flags.grow, cluster: s.flags.cluster}); }
    Sound.sfx.charge();
  },
  decoy(w, s, P) { // afterimages lure nearby enemies, then burst
    for (let i = 0; i < s.amount; i++) { const a = i / Math.max(1, s.amount) * TAU + rand(0, 1); G.R.decoys.push({o: P, x: P.x + (i ? Math.cos(a) * 70 : 0), y: P.y + (i ? Math.sin(a) * 50 : 0), t: s.dur, max: s.dur, r: s.size, dmg: s.dmg, stun: s.flags.stun, col: s.color, face: P.face}); }
    P.inv = Math.max(P.inv, .4); ring(P.x, P.y, 6, 60, .3, s.color, 4); Sound.sfx.tp();
  },
  flare(w, s, P) {
    const R = G.R;
    R.fx.push({k: 'flare', x: P.x, y: P.y - 24, r: s.size, life: .5, max: .5, col: s.color});
    if (P === R.me || G.coop) R.flash = Math.max(R.flash, .2);
    areaEach(P.x, P.y, s.size, e => { stunE(e, s.dur); if (s.flags.blind) e.vuln = 1; hurtEnemy(e, s.dmg); });
    Sound.sfx.flare();
  },
  buff(w, s, P) { // Kaioken: multiplied power for a few seconds at a small HP cost
    P.kk = s.dur; P.kkPow = s.pow; P.kkCol = s.color;
    P.hp = Math.max(1, P.hp * .96);
    ring(P.x, P.y, 10, s.size, .4, s.color, 10); burst(P.x, P.y, 24, s.color, 320);
    areaEach(P.x, P.y, s.size, e => hurtEnemy(e, s.dmg, 260, Math.atan2(e.y - P.y, e.x - P.x)));
    shake(6); Sound.sfx.kaioken();
  },
  hakai(w, s, P) { // mark the toughest enemies in range; when the mark completes they are erased
    const R = G.R, pool = R.enemies.filter(e => !e.dead && dist2(e, P) < s.len * s.len && !R.marks.some(m => m.e === e)).sort((a, b) => b.hp - a.hp).slice(0, s.amount);
    for (const e of pool) R.marks.push({o: P, e, t: s.dur, max: s.dur, dmg: s.dmg, r: s.size, burst: s.flags.burst, col: s.color});
    if (pool.length) Sound.sfx.hakai();
  },
  timeskip(w, s, P) { // time stops; when it resumes, every chosen enemy takes the blows at once
    const R = G.R, ts = nearestN(P.x, P.y, s.amount, s.len);
    if (!ts.length) return;
    R.freezeT = Math.max(R.freezeT, s.dur);
    R.fx.push({k: 'freeze', x: P.x, y: P.y, r: s.len, life: s.dur + .15, max: s.dur + .15, col: s.color});
    later(s.dur, () => {
      for (const e of ts) if (!e.dead) { R.fx.push({k: 'spark', x: e.x, y: e.y - e.r * .5, r: 24, life: .22, max: .22, col: s.color}); hurtEnemy(e, s.dmg, 180, rand(0, TAU)); if (s.flags.stun && !e.dead) stunE(e, 1); }
      shake(7); Sound.sfx.boom();
    });
    Sound.sfx.time();
  },
  drain(w, s, P) {
    const ts = nearestN(P.x, P.y, s.amount, s.len);
    for (const e of ts) G.R.tethers.push({o: P, e, t: s.dur, tick: 0, dmg: s.dmg, len: s.len * 1.6, col: s.color, hold: s.flags.hold});
    if (ts.length) Sound.sfx.drain();
  },
  heal(w, s, P) {
    const R = G.R, amt = P.s.maxHp * s.pow;
    if (s.flags.instant) P.hp = Math.min(P.s.maxHp, P.hp + amt); else { P.healT = s.dur; P.healRate = amt / s.dur; }
    ring(P.x, P.y, 10, s.size, .45, s.color, 10); burst(P.x, P.y, 18, s.color, 200);
    areaEach(P.x, P.y, s.size, e => hurtEnemy(e, s.dmg, 320, Math.atan2(e.y - P.y, e.x - P.x)));
    R.texts.push({x: P.x, y: P.y - 54, v: '+' + Math.round(amt) + ' HP', life: .9, max: .9, col: '#6aff6a', sz: 15});
    Sound.sfx.heal();
  },
  clones(w, s, P) {
    for (let i = 0; i < s.amount; i++) G.R.clones.push({o: P, a: i / s.amount * TAU, t: s.dur, max: s.dur, cd: .2 + i * .1, dmg: s.dmg, speed: s.speed, size: s.size, col: s.color, pierce: s.flags.pierce ? 2 : 0, x: P.x, y: P.y});
    ring(P.x, P.y, 10, 80, .3, s.color, 6); Sound.sfx.tp();
  },
  javelin(w, s, P, d, base) {
    for (let i = 0; i < s.amount; i++) { const a = base + (i - (s.amount - 1) / 2) * .14; G.R.proj.push({o: P, k: 'jav', x: P.x, y: P.y - 12, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size, dmg: s.dmg, pierce: s.pierce, life: .7, col: s.color, hit: new Set(), boom: s.len * (s.flags.big ? 1.5 : 1), big: s.flags.big}); }
    Sound.sfx.bolt();
  },
  ghosts(w, s, P) {
    for (let i = 0; i < s.amount; i++) { const a = rand(0, TAU); G.R.proj.push({o: P, k: 'ghost', x: P.x + Math.cos(a) * 16, y: P.y - 24 + Math.sin(a) * 10, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size, sp: s.speed, dmg: s.dmg, life: s.dur, col: s.color, boom: s.len, wob: rand(0, TAU), delay: i * .08}); }
    Sound.sfx.ghost();
  },
  bounce(w, s, P, d, base) {
    for (let i = 0; i < s.amount; i++) { const t = nearest(P.x, P.y, 600), a = (t ? Math.atan2(t.y - P.y, t.x - P.x) : base) + (i - (s.amount - 1) / 2) * .3; G.R.proj.push({o: P, k: 'bounce', x: P.x, y: P.y - 8, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size, dmg: s.dmg, pierce: s.pierce, life: 2.4, col: s.color, hit: new Set(), burst: s.flags.burst}); }
    Sound.sfx.bolt();
  },
  radial(w, s, P) {
    const off = rand(0, TAU), go = k => {
      for (let i = 0; i < s.amount; i++) { const a = off + k * Math.PI / s.amount + i / s.amount * TAU; G.R.proj.push({o: P, k: 'blade', x: P.x, y: P.y - 12, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size, dmg: s.dmg, pierce: s.pierce, life: .9, col: s.color, hit: new Set()}); }
      Sound.sfx.slash();
    };
    go(0); if (s.flags.echo) later(.3, () => go(1));
  },
  rewind(w, s, P) { // heal part of the damage taken in the last 4 seconds; a clock ring hurts and stops nearby foes
    const R = G.R, lost = (P.lost || []).reduce((a, l) => a + (R.t - l[0] < 4 ? l[1] : 0), 0), amt = Math.min(P.s.maxHp - P.hp, lost * s.pow);
    if (amt >= 1) { P.hp += amt; R.texts.push({x: P.x, y: P.y - 54, v: '+' + Math.round(amt) + ' HP', life: .9, max: .9, col: '#7ad8ff', sz: 15}); }
    P.lost = [];
    R.fx.push({k: 'clock', x: P.x, y: P.y, r: s.size, life: .8, max: .8, col: s.color});
    areaEach(P.x, P.y, s.size, e => { hurtEnemy(e, s.dmg, 200, Math.atan2(e.y - P.y, e.x - P.x)); if (!e.dead) stunE(e, s.dur); });
    if (s.flags.clear) R.eb = R.eb.filter(b => dist2(b, P) > s.size * s.size);
    Sound.sfx.time();
  },
  volley(w, s, P, d) { // a quick string of shots at the nearest enemy
    for (let i = 0; i < s.amount; i++) later(i * .07, () => {
      const t = nearest(P.x, P.y, 700), a = (t ? Math.atan2(t.y - P.y, t.x - P.x) : Math.atan2(P.dir.y, P.dir.x)) + rand(-.12, .12);
      G.R.proj.push({o: P, k: 'shot', x: P.x + Math.cos(a) * 14, y: P.y - 10 + Math.sin(a) * 14, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size, dmg: s.dmg, pierce: d.boom ? 0 : s.pierce || 0, life: .9, col: s.color, hit: new Set(), boom: d.boom ? s.len * (s.flags.big ? 1.5 : 1) : 0, big: s.flags.big});
      Sound.sfx.bolt();
    });
  },
  seek(w, s, P, d, base) { // blasts fan out behind you, then home in
    for (let i = 0; i < s.amount; i++) { const a = base + Math.PI + (i - (s.amount - 1) / 2) * (TAU / Math.max(7, s.amount + 1)); G.R.proj.push({o: P, k: 'homing', x: P.x, y: P.y - 12, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240, r: s.size, dmg: s.dmg, pierce: 0, life: 2.6, delay: .15 + i * .03, col: s.color, hit: new Set(), boom: s.flags.burst ? 46 : 0}); }
    Sound.sfx.blast();
  },
};

// Lasers that arc from enemy to enemy
function chain(e, dmg, n, col, hit) {
  if (n <= 0) return;
  let best = null, bd = 260 * 260;
  for (const o of G.R.enemies) if (!o.dead && !hit.has(o.uid)) { const d = dist2(o, e); if (d < bd) { bd = d; best = o; } }
  if (!best) return;
  hit.add(best.uid);
  G.R.fx.push({k: 'zap', x: e.x, y: e.y - e.r * .5, x1: best.x, y1: best.y - best.r * .5, life: .18, max: .18, col});
  later(.06, () => { if (!best.dead) { hurtEnemy(best, dmg * .85); chain(best, dmg * .85, n - 1, col, hit); } });
}

// Newer projectile kinds; true when p was handled this frame
function techProj(p, dt) {
  const R = G.R;
  if (p.k === 'sun') {
    if (!p.tgt || p.tgt.dead) p.tgt = nearest(p.x, p.y, 500);
    if (p.tgt) { const a = Math.atan2(p.tgt.y - p.y, p.tgt.x - p.x), sp = Math.hypot(p.vx, p.vy) || 1; p.vx = lerp(p.vx, Math.cos(a) * sp, dt * 1.5); p.vy = lerp(p.vy, Math.sin(a) * sp, dt * 1.5); }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.grow) p.r += dt * 10;
    if ((p.tick -= dt) <= 0) { p.tick = .2; hurtArea(p.x, p.y, p.r, p.dmg, 40); }
    if (p.life <= 0) {
      explode(p.x, p.y, p.R * 1.8, p.dmg * 5, p.col, true);
      if (p.cluster) for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .4, x = p.x + Math.cos(a) * p.R * 1.5, y = p.y + Math.sin(a) * p.R * 1.5; later(.2 + i * .08, () => explode(x, y, p.R, p.dmg * 2.5, p.col)); }
    }
    return true;
  }
  if (p.k === 'ghost') {
    if (p.delay > 0) { p.delay -= dt; return true; }
    p.wob += dt * 6;
    if (!p.tgt || p.tgt.dead) p.tgt = nearest(p.x, p.y, 420);
    const a = p.tgt ? Math.atan2(p.tgt.y - p.y, p.tgt.x - p.x) : Math.atan2(p.vy, p.vx) + Math.sin(p.wob) * .3;
    p.vx = lerp(p.vx, Math.cos(a) * p.sp, dt * 2.5); p.vy = lerp(p.vy, Math.sin(a) * p.sp, dt * 2.5);
    p.x += p.vx * dt; p.y += p.vy * dt + Math.sin(p.wob) * 12 * dt;
    let hit = p.life <= 0;
    if (!hit) forNear(p.x, p.y, p.r + 30, e => { if (!hit && dist2(e, p) < (p.r + e.r) ** 2) hit = true; });
    if (hit) { p.life = 0; explode(p.x, p.y, p.boom, p.dmg, p.col); }
    return true;
  }
  if (p.k === 'bounce') {
    p.x += p.vx * dt; p.y += p.vy * dt;
    forNear(p.x, p.y, p.r + 34, e => {
      if (p.life <= 0 || p.hit.has(e.uid) || dist2(e, p) > (p.r + e.r) ** 2) return;
      p.hit.add(e.uid); hurtEnemy(e, p.dmg, 60, Math.atan2(p.vy, p.vx));
      if (p.burst) explode(e.x, e.y, 50, p.dmg * .5, p.col);
      if (--p.pierce < 0) { p.life = 0; return; }
      let best = null, bd = 380 * 380;
      for (const o of R.enemies) if (!o.dead && !p.hit.has(o.uid)) { const d2 = dist2(o, e); if (d2 < bd) { bd = d2; best = o; } }
      if (best) { const a = Math.atan2(best.y - e.y, best.x - e.x), sp = Math.hypot(p.vx, p.vy); p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; p.life = Math.max(p.life, .8); }
    });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- timed systems and passives (host side)
function updateTech(dt) {
  const R = G.R;
  if (R.later.length) {
    const due = R.later.filter(l => (l.t -= dt) <= 0);
    if (due.length) { R.later = R.later.filter(l => l.t > 0); for (const l of due) { R.P = l.o; l.fn(); } }
  }
  R.freezeT = Math.max(0, R.freezeT - dt);
  for (const d of R.decoys) if ((d.t -= dt) <= 0) { R.P = d.o; explode(d.x, d.y, d.r, d.dmg, d.col); if (d.stun) areaEach(d.x, d.y, d.r, e => stunE(e, 1.2)); }
  R.decoys = R.decoys.filter(d => d.t > 0);
  for (const m of R.marks) {
    m.t -= dt;
    const e = m.e;
    if (e.dead) { m.t = 0; continue; }
    if (m.t > 0) continue;
    R.P = m.o;
    R.fx.push({k: 'erase', x: e.x, y: e.y - e.r * .4, r: e.r * 2.2 + 20, life: .5, max: .5, col: m.col});
    if (m.burst) areaEach(e.x, e.y, m.r * 2, o => { if (o !== e) hurtEnemy(o, m.dmg * .4); });
    if (e.boss) hurtEnemy(e, m.dmg, 0); else if (!e.dead) { R.texts.push({x: e.x, y: e.y - e.r - 10, v: 'ERASED', life: .7, max: .7, col: m.col, sz: 14}); e.hp = 0; killEnemy(e); }
    burst(e.x, e.y, 14, m.col, 220); Sound.sfx.hakai();
  }
  R.marks = R.marks.filter(m => m.t > 0);
  for (const th of R.tethers) {
    th.t -= dt;
    const e = th.e, P = th.o;
    if (e.dead || P.down || dist2(e, P) > th.len * th.len) { th.t = 0; continue; }
    if ((th.tick -= dt) <= 0) { th.tick = .25; R.P = P; hurtEnemy(e, th.dmg, 0); P.hp = Math.min(P.s.maxHp, P.hp + P.s.maxHp * .004); if (th.hold && !e.dead) stunE(e, .3); }
  }
  R.tethers = R.tethers.filter(th => th.t > 0);
  for (const c of R.clones) {
    const P = c.o;
    c.t -= dt; c.a += dt * 1.4; if (P.down) c.t = 0;
    c.x = P.x + Math.cos(c.a) * 58; c.y = P.y + Math.sin(c.a) * 34;
    if ((c.cd -= dt) <= 0) {
      c.cd = .5; const e = nearest(c.x, c.y, 520);
      if (e) { const a = Math.atan2(e.y - c.y, e.x - c.x); R.proj.push({o: P, k: 'shot', x: c.x, y: c.y - 12, vx: Math.cos(a) * c.speed, vy: Math.sin(a) * c.speed, r: c.size, dmg: c.dmg, pierce: c.pierce, life: .9, col: c.col, hit: new Set()}); }
    }
  }
  R.clones = R.clones.filter(c => c.t > 0);
  for (const P of R.PS) {
    if (P.down) continue;
    P.poseT -= dt; P.kk -= dt; P.chill -= dt; P.fsT -= dt; P.keT -= dt; P.calm += dt;
    if (P.healT > 0) { P.healT -= dt; P.hp = Math.min(P.s.maxHp, P.hp + P.healRate * dt); }
    const pid = P.ch.passive.id;
    if (pid === 'kidenergy' && (P.keC -= dt) <= 0) { P.keC = 10; P.keT = 4; R.texts.push({x: P.x, y: P.y - 64, v: 'ENERGY BURST!', life: 1, max: 1, col: '#ffe46a', sz: 16}); ring(P.x, P.y, 10, 90, .35, '#ffe46a', 6); }
    if (pid === 'immortal' && P.hp < P.s.maxHp / 2) P.hp += P.s.maxHp * .03 * dt;
    if (pid === 'mortal' && (P.nearT -= dt) <= 0) { P.nearT = .25; let n = 0; forNear(P.x, P.y, 180, e => { if (dist2(e, P) < 180 * 180) n++; }); P.near = n; }
  }
}
// Expanding damage ring of the donut ultimate
function updateDonut(f) {
  G.R.P = f.o; f.r = 30 + (f.R - 30) * (1 - f.life / f.max);
  areaEach(f.x, f.y, f.r + 40, e => { if (!f.hit.has(e.uid) && Math.hypot(e.x - f.x, e.y - f.y) > f.r - 44) { f.hit.add(e.uid); hurtEnemy(e, f.dmg, 240, Math.atan2(e.y - f.y, e.x - f.x)); } });
}

// ---------------------------------------------------------------- ultimates
const ULTS = {
  rain(P, u, dmg) { // pillars of light strike enemy after enemy
    const ts = nearestN(P.x, P.y, 24, 650);
    for (let i = 0; i < 30; i++) later(.15 + i * .05, () => {
      const e = ts[i % Math.max(1, ts.length)], x = e && !e.dead ? e.x : P.x + rand(-300, 300), y = e && !e.dead ? e.y : P.y + rand(-220, 220);
      G.R.fx.push({k: 'pillar', x, y, r: 46, life: .35, max: .35, col: u.color});
      explode(x, y, 80, dmg * .35, u.color);
    });
  },
  slash(P, u, dmg) { // two screen-wide slashes form an X
    for (const [i, a] of [[0, -.6], [1, .6]]) later(i * .18, () => {
      G.R.fx.push({k: 'xslash', x: P.x, y: P.y - 12, r: 560, ang: a, life: .45, max: .45, col: u.color});
      areaEach(P.x, P.y, 560, e => hurtEnemy(e, dmg * 1.2, 260, Math.atan2(e.y - P.y, e.x - P.x)));
      shake(14); Sound.sfx.slash();
    });
  },
  timestop(P, u, dmg) {
    const R = G.R;
    R.freezeT = Math.max(R.freezeT, 2.4);
    R.fx.push({k: 'freeze', x: P.x, y: P.y, r: 900, life: 2.5, max: 2.5, col: u.color}); Sound.sfx.time();
    later(2.4, () => { R.fx.push({k: 'nova', o: P, x: P.x, y: P.y, r: 10, R: 700, life: .6, max: .6, dmg: dmg * 1.4, hit: new Set(), col: u.color}); shake(18); Sound.sfx.bigboom(); });
  },
  erase(P, u, dmg) { // everything near is destroyed; bosses take massive damage
    const R = G.R;
    R.fx.push({k: 'erase', x: P.x, y: P.y, r: 520, life: .9, max: .9, col: u.color});
    for (const e of R.enemies) { if (e.dead || dist2(e, P) > 520 * 520) continue; if (e.boss) hurtEnemy(e, dmg * 2.5, 0); else { e.hp = 0; killEnemy(e); } }
    shake(20); Sound.sfx.hakai();
  },
  rush(P, u, dmg) { // afterimages strike twelve times in a blink
    const R = G.R, L = lookFor(P.ch.id, P.form);
    for (let i = 0; i < 12; i++) later(i * .08, () => {
      const e = nearest(P.x, P.y, 520); if (!e) return;
      const side = e.x > P.x ? 1 : -1;
      R.fx.push({k: 'line', x0: P.x, y0: P.y - 12, x1: e.x, y1: e.y - 12, life: .2, max: .2, col: u.color});
      R.fx.push({k: 'ghost', x: e.x - 26 * side, y: e.y, life: .3, max: .3, flip: side < 0, s: sprite(P.ch.id + P.form, L, i % 2 ? 'apunch' : 'apalm')});
      R.fx.push({k: 'spark', x: e.x, y: e.y - e.r * .5, r: 26, life: .18, max: .18, col: u.color});
      areaEach(e.x, e.y, 70, o => hurtEnemy(o, dmg * .3, 200, Math.atan2(o.y - P.y, o.x - P.x)));
      shake(5); Sound.sfx.hit();
    });
  },
  donut(P, u, dmg) { G.R.fx.push({k: 'donut', o: P, x: P.x, y: P.y, r: 30, R: 520, life: 1.3, max: 1.3, dmg: dmg * 1.6, hit: new Set(), col: u.color}); Sound.sfx.beam(); shake(10); },
  rewind(P, u, dmg) {
    const R = G.R, lost = (P.lost || []).reduce((a, l) => a + (R.t - l[0] < 8 ? l[1] : 0), 0);
    P.hp = Math.min(P.s.maxHp, P.hp + Math.max(lost * .8, P.s.maxHp * .25)); P.lost = [];
    R.fx.push({k: 'clock', x: P.x, y: P.y, r: 700, life: 1.2, max: 1.2, col: u.color});
    areaEach(P.x, P.y, 700, e => { hurtEnemy(e, dmg, 220, Math.atan2(e.y - P.y, e.x - P.x)); if (!e.dead) stunE(e, 2.5); });
    R.eb = []; Sound.sfx.time(); Sound.sfx.heal();
  },
};

// ---------------------------------------------------------------- boss attacks
const BOSS_ATK = {
  blades(b, P) { const a0 = Math.atan2(P.y - b.y, P.x - b.x); for (let w = 0; w < 3; w++) later(w * .18, () => { for (let i = -3; i <= 3; i++) bossShot(b, a0 + i * .16 + (w - 1) * .05, 300, 6); Sound.sfx.slash(); }); b.t = .7; },
  rain(b, P) {
    for (let i = 0; i < 7; i++) {
      const x = P.x + (i ? rand(-170, 170) : 0), y = P.y + (i ? rand(-170, 170) : 0);
      G.R.fx.push({k: 'warn', x, y, r: 60, life: .9, max: .9, col: b.def.color});
      later(.9, () => { G.R.fx.push({k: 'pillar', x, y, r: 60, life: .35, max: .35, col: b.def.color}); for (const Q of G.R.PS) if (!Q.down && (Q.x - x) ** 2 + (Q.y - y) ** 2 < 60 * 60) hurtPlayer(Q, b.dmg * 1.1); Sound.sfx.boom(); });
    }
    b.t = 1;
  },
  chase(b, P) { bossShot(b, Math.atan2(P.y - b.y, P.x - b.x), 120, 24, 1, 1); G.R.eb[G.R.eb.length - 1].life = 6; Sound.sfx.charge(); b.t = .6; },
  nova(b) { for (let i = 0; i < 28; i++) bossShot(b, i / 28 * TAU, 140, 8); G.R.fx.push({k: 'wave', x: b.x, y: b.y, r: 10, R: 300, life: .8, max: .8, dmg: b.dmg, hit: new Set(), col: b.def.color}); shake(8); Sound.sfx.boom(); b.t = .7; },
  freeze(b, P) { // time slows around the boss, then it appears behind you
    G.R.fx.push({k: 'freeze', x: b.x, y: b.y, r: 420, life: 1.6, max: 1.6, col: b.def.color});
    for (const Q of G.R.PS) if (!Q.down && dist2(Q, b) < 420 * 420) Q.chill = 1.6;
    const a = Math.atan2(-P.dir.y, -P.dir.x);
    later(.8, () => { if (b.dead) return; b.x = P.x + Math.cos(a) * 110; b.y = P.y + Math.sin(a) * 110; for (let i = 0; i < 10; i++) bossShot(b, i / 10 * TAU, 220, 7); Sound.sfx.tp(); });
    Sound.sfx.time(); b.t = 1.1;
  },
};

// The Crimson Vanguard: five elites arrive together once per run on squad maps
function squadEvent() {
  const R = G.R, c = spawnRing(.7), ids = ['vg_captain', 'vg_brute', 'vg_gunner', 'vg_mystic', 'vg_blitz'];
  ids.forEach((id, i) => { const a = i / ids.length * TAU, e = spawnEnemy(id, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r); e.hp *= 3; e.maxHp *= 3; });
  banner('THE CRIMSON VANGUARD!', 'An elite squad has found you', '#ff3a3a'); Sound.sfx.warn();
}

// ---------------------------------------------------------------- drawing (world space, inside the camera)
function drawTether(x0, y0, x1, y1, col, t) {
  ctx.strokeStyle = rgba(col, .85); ctx.lineWidth = 3; ctx.beginPath();
  const n = 10, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, px = -dy / l, py = dx / l;
  for (let i = 0; i <= n; i++) { const k = i / n, o = Math.sin(k * 12 + t * 18) * 5 * Math.sin(k * Math.PI); ctx.lineTo(x0 + dx * k + px * o, y0 + dy * k + py * o); }
  ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1; ctx.stroke();
  const k = (t * 1.6) % 1; drawGlow(ctx, x1 - dx * k, y1 - dy * k, 6, col);
}
function drawMark(x, y, r, k, col, t) { // a destruction sigil that tightens, then flashes
  ctx.save(); ctx.translate(x, y); ctx.rotate(t * 3);
  ctx.strokeStyle = rgba(col, .4 + .5 * k); ctx.lineWidth = 2;
  const rr = r * (1.4 - .6 * k);
  ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * rr * .5, Math.sin(a) * rr * .5); ctx.lineTo(Math.cos(a) * rr * 1.2, Math.sin(a) * rr * 1.2); ctx.stroke(); }
  ctx.restore();
  drawGlow(ctx, x, y, 8 + 10 * k, col);
}
function drawCopy(Q, x, y, flip, alpha, frame = 'i') { // afterimage or clone of a fighter
  if (!Q) return;
  drawSprite(ctx, sprite(Q.ch.id + Q.form, lookFor(Q.ch.id, Q.form), frame), x, y, flip, alpha);
}
// Decoys, clones, tethers and marks from the host's own lists (an online guest gets them as effects)
function drawTech(t) {
  const R = G.R;
  if (!R.decoys) return;
  for (const d of R.decoys) drawCopy(d.o, d.x, d.y, d.face < 0, .35 + .2 * Math.abs(Math.sin(t * 9)));
  for (const c of R.clones) drawCopy(c.o, c.x, c.y, c.x < c.o.x, .62, 'apunch');
  ctx.globalCompositeOperation = 'lighter';
  for (const th of R.tethers) drawTether(th.o.x, th.o.y - 12, th.e.x, th.e.y - th.e.r * .5, th.col, t);
  for (const m of R.marks) drawMark(m.e.x, m.e.y - m.e.r * .5, m.e.r + 8, 1 - m.t / m.max, m.col, t);
  ctx.globalCompositeOperation = 'source-over';
}

const TECH_PROJ_DRAW = {
  sun(p, t) {
    drawGlow(ctx, p.x, p.y, p.r * 2.4, p.col);
    ctx.strokeStyle = rgba(p.col, .7); ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + t * 2, r0 = p.r * 1.1, r1 = p.r * (1.5 + .25 * Math.sin(t * 13 + i * 2)); ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0); ctx.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,240,.9)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .55, 0, TAU); ctx.fill();
  },
  ghost(p, t) {
    if (p.delay > 0) return;
    drawGlow(ctx, p.x, p.y, p.r * 2.2, p.col);
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.translate(p.x, p.y); ctx.scale(p.vx < 0 ? -1 : 1, 1);
    const r = p.r; ctx.fillStyle = 'rgba(244,248,255,.92)'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI, 0); ctx.lineTo(r, r * .9);
    for (let i = 0; i < 3; i++) ctx.quadraticCurveTo(r - (i + .5) * r * 2 / 3, r * (1.5 + .3 * Math.sin(t * 12 + i)), r - (i + 1) * r * 2 / 3, r * .9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1d1d26'; ctx.beginPath(); ctx.ellipse(r * .1, -r * .15, r * .14, r * .22, 0, 0, TAU); ctx.ellipse(r * .55, -r * .15, r * .12, r * .2, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(r * .32, r * .3, r * .22, 0, Math.PI); ctx.fill();
    ctx.restore();
  },
  bounce(p, t) { drawGlow(ctx, p.x, p.y, p.r * 2.4, p.col); drawGlow(ctx, p.x - p.vx * .03, p.y - p.vy * .03, p.r * 1.4, p.col); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .55, 0, TAU); ctx.fill(); },
  blade(p) { // a streak with a dark edge, not an orb: player blades must never read as enemy bullets
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx));
    ctx.save(); ctx.scale(1.9, .6); drawGlow(ctx, 0, 0, p.r * 2, p.col); ctx.restore();
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = p.col; ctx.strokeStyle = shade(p.col, -.6); ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(p.r * 3.2, 0); ctx.lineTo(0, -p.r * .75); ctx.lineTo(-p.r * 2.2, 0); ctx.lineTo(0, p.r * .75); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(p.r * 2.2, 0); ctx.lineTo(0, -p.r * .3); ctx.lineTo(-p.r * 1.2, 0); ctx.lineTo(0, p.r * .3); ctx.closePath(); ctx.fill();
    ctx.restore();
  },
  crescent(p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx));
    const r = p.r; drawGlow(ctx, 0, 0, r * 1.4, p.col);
    ctx.fillStyle = rgba(p.col, .9); ctx.beginPath(); ctx.arc(0, 0, r, -1.3, 1.3); ctx.arc(-r * .45, 0, r * .9, 1.2, -1.2, true); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * .9, -1, 1); ctx.arc(-r * .3, 0, r * .85, .95, -.95, true); ctx.closePath(); ctx.fill();
    ctx.restore();
  },
  jav(p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx));
    ctx.strokeStyle = rgba(p.col, .8); ctx.lineWidth = p.r * .9; ctx.beginPath(); ctx.moveTo(-p.r * 6, 0); ctx.lineTo(p.r * 1.5, 0); ctx.stroke();
    ctx.fillStyle = p.col; ctx.beginPath(); ctx.moveTo(p.r * 4, 0); ctx.lineTo(p.r * 1, -p.r * 1.1); ctx.lineTo(p.r * 1.6, 0); ctx.lineTo(p.r * 1, p.r * 1.1); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = p.r * .3; ctx.beginPath(); ctx.moveTo(-p.r * 5, 0); ctx.lineTo(p.r * 3, 0); ctx.stroke();
    ctx.restore(); drawGlow(ctx, p.x, p.y, p.r * 2, p.col);
  },
};

// Effects for the newer kinds; also used by an online guest for decoys, clones, tethers and marks
function drawTechFx(f, t) {
  const k = clamp(f.life / f.max, 0, 1), R = G.R;
  switch (f.k) {
    case 'tri': {
      const r = f.r * (1.15 - .3 * k);
      ctx.strokeStyle = rgba(f.col, k); ctx.lineWidth = 6 * k + 1; ctx.beginPath();
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i / 3 * TAU; ctx.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r); }
      ctx.closePath(); ctx.stroke(); ctx.globalAlpha = k * .5; drawGlow(ctx, f.x, f.y, r, f.col); ctx.globalAlpha = 1; break;
    }
    case 'freeze': {
      ctx.strokeStyle = rgba(f.col, .6 * k + .1); ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 - .1 * k), t * .5, t * .5 + TAU); ctx.stroke(); ctx.setLineDash([]); break;
    }
    case 'clock': {
      const r = f.r * (1 - .4 * k);
      ctx.strokeStyle = rgba(f.col, k); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.stroke();
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ctx.beginPath(); ctx.moveTo(f.x + Math.cos(a) * r * .86, f.y + Math.sin(a) * r * .86); ctx.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r); ctx.stroke(); }
      const h = -t * 8; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(h) * r * .7, f.y + Math.sin(h) * r * .7); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(h / 12) * r * .45, f.y + Math.sin(h / 12) * r * .45); ctx.stroke(); break;
    }
    case 'zap': {
      ctx.strokeStyle = rgba(f.col, k); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(f.x, f.y);
      for (let i = 1; i < 6; i++) { const q = i / 6; ctx.lineTo(lerp(f.x, f.x1, q) + rand(-6, 6), lerp(f.y, f.y1, q) + rand(-6, 6)); }
      ctx.lineTo(f.x1, f.y1); ctx.stroke(); ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 1; ctx.stroke(); break;
    }
    case 'pillar': {
      const w = f.r * (.4 + .6 * k), g = ctx.createLinearGradient(f.x - w, 0, f.x + w, 0);
      g.addColorStop(0, rgba(f.col, 0)); g.addColorStop(.5, rgba('#ffffff', k)); g.addColorStop(1, rgba(f.col, 0));
      ctx.fillStyle = g; ctx.fillRect(f.x - w, f.y - 700, w * 2, 700); drawGlow(ctx, f.x, f.y, f.r * 1.4 * k + 8, f.col); break;
    }
    case 'warn': { ctx.strokeStyle = 'rgba(255,40,40,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke(); ctx.fillStyle = `rgba(255,40,40,${.35 * (1 - k)})`; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 - k), 0, TAU); ctx.fill(); break; }
    case 'donut': {
      const g = ctx.createRadialGradient(f.x, f.y, Math.max(1, f.r - 50), f.x, f.y, f.r + 30);
      g.addColorStop(0, rgba(f.col, 0)); g.addColorStop(.6, rgba('#ffffff', .8 * k)); g.addColorStop(.8, rgba(f.col, .7 * k)); g.addColorStop(1, rgba(f.col, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r + 30, 0, TAU); ctx.fill(); break;
    }
    case 'flare': { const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * (1.2 - .5 * k)); g.addColorStop(0, `rgba(255,255,255,${k})`); g.addColorStop(.4, rgba(f.col, .6 * k)); g.addColorStop(1, rgba(f.col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 1.2, 0, TAU); ctx.fill(); break; }
    case 'erase': {
      const r = f.r * (1.1 - .6 * k);
      ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = Math.min(1, k * 1.6);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r); g.addColorStop(0, 'rgba(10,0,20,.9)'); g.addColorStop(.7, rgba(f.col, .6)); g.addColorStop(1, rgba(f.col, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.fill(); ctx.restore(); break;
    }
    case 'xslash': {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang + Math.PI / 4);
      const L = f.r * (1.2 - .2 * k), w = 26 * k + 2;
      ctx.fillStyle = rgba(f.col, k); ctx.beginPath(); ctx.moveTo(-L, 0); ctx.quadraticCurveTo(0, -w, L, 0); ctx.quadraticCurveTo(0, w * .3, -L, 0); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${k})`; ctx.beginPath(); ctx.moveTo(-L * .8, 0); ctx.quadraticCurveTo(0, -w * .5, L * .8, 0); ctx.quadraticCurveTo(0, w * .1, -L * .8, 0); ctx.fill();
      ctx.restore(); break;
    }
    case 'tether': drawTether(f.x, f.y, f.x1, f.y1, f.col, t); break;
    case 'mark': drawMark(f.x, f.y, f.r, 1 - k, f.col, t); break;
    case 'decoy': case 'clone': { // guest side: f.c is the owner's fighter number
      ctx.save(); ctx.globalCompositeOperation = 'source-over';
      drawCopy(R.PS.find(p => p.n === f.c), f.x, f.y, !!f.d, f.k === 'clone' ? .62 : .45, f.k === 'clone' ? 'apunch' : 'i');
      ctx.restore(); break;
    }
  }
}

// The host's decoys, clones, tethers and marks as effect records for an online guest's snapshot
function techFx(R) {
  const out = [];
  for (const d of R.decoys) out.push({k: 'decoy', x: d.x, y: d.y, r: 1, life: d.t, max: d.max, col: d.col, c: d.o.n, d: d.face < 0 ? 1 : 0});
  for (const c of R.clones) out.push({k: 'clone', x: c.x, y: c.y, r: 1, life: c.t, max: c.max, col: c.col, c: c.o.n, d: c.x < c.o.x ? 1 : 0});
  for (const th of R.tethers) out.push({k: 'tether', x: th.o.x, y: th.o.y - 12, x1: th.e.x, y1: th.e.y - th.e.r * .5, life: 1, max: 1, col: th.col});
  for (const m of R.marks) out.push({k: 'mark', x: m.e.x, y: m.e.y - m.e.r * .5, r: m.e.r + 8, life: m.t, max: m.max, col: m.col});
  return out;
}

// ---------------------------------------------------------------- fighter overlays and cinematics (screen or world)
// Transformation: a pillar of light, crackling bolts and a ground ring while the fighter powers up
function drawTransformFx(Q, k, t, col) {
  const sc = pScale(Q), a = Math.sin(Math.PI * Math.min(1, k * 1.15));
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const w = 30 * sc * (.4 + a), g = ctx.createLinearGradient(Q.x - w, 0, Q.x + w, 0);
  g.addColorStop(0, rgba(col, 0)); g.addColorStop(.5, rgba('#ffffff', .55 * a)); g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g; ctx.fillRect(Q.x - w, Q.y - 900, w * 2, 900 + 40 * sc);
  ctx.strokeStyle = rgba(col, .8 * a); ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(Q.x, Q.y + 40 * sc, 60 * k + 20, (60 * k + 20) * .32, 0, 0, TAU); ctx.stroke();
  for (let n = 0; n < 3; n++) if (Math.random() < .6) {
    ctx.strokeStyle = n ? rgba(col, .9) : 'rgba(255,255,255,.95)'; ctx.lineWidth = 2; ctx.beginPath();
    let px = Q.x + rand(-40, 40) * sc, py = Q.y - 70 * sc; ctx.moveTo(px, py);
    for (let i = 0; i < 6; i++) { px += rand(-12, 12); py += 20 * sc; ctx.lineTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
}

// Ultimate cut-in: a slanted band with the fighter's portrait and the attack's name
function drawCutin(c) {
  const k = 1 - c.t / c.max, P = c.P, u = P.ch.ult, a = Math.min(1, k * 7, c.t * 5);
  const y = H * .38, h = Math.min(140, H * .2), sl = Math.min(40, W * .04);
  ctx.save(); ctx.globalAlpha = a;
  ctx.beginPath(); ctx.moveTo(0, y - h / 2 + sl); ctx.lineTo(W, y - h / 2 - sl); ctx.lineTo(W, y + h / 2 - sl); ctx.lineTo(0, y + h / 2 + sl); ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, rgba(u.color, .85)); g.addColorStop(.35, 'rgba(12,6,28,.92)'); g.addColorStop(1, 'rgba(12,6,28,.92)');
  ctx.fillStyle = g; ctx.fill(); ctx.save(); ctx.clip();
  ctx.strokeStyle = rgba(u.color, .45); ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) { const ly = y - h / 2 - sl + (i * 37 % (h + sl * 2)), lx = (W - ((t0 => t0)(performance.now() / 1000) * 1400 + i * 260) % (W + 300)); ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 160, ly - 12); ctx.stroke(); }
  const px = lerp(-h * 1.4, W * .2, 1 - Math.pow(1 - Math.min(1, k * 5), 3));
  ctx.drawImage(portraitCanvas(P.ch.id, P.form, 96, 'bust'), px - h * .8, y - h * .8, h * 1.6, h * 1.6);
  ctx.restore();
  ctx.strokeStyle = rgba(u.color, .9); ctx.lineWidth = 3; ctx.stroke();
  const tx = lerp(W * 1.2, W * .62, 1 - Math.pow(1 - Math.min(1, k * 4), 3));
  txt(u.name.toUpperCase() + '!', tx, y + 14, Math.min(58, W / 13), u.color, 'center');
  txt(P.ch.name, tx, y + 40, 16, '#ffffff', 'center');
  ctx.restore();
}

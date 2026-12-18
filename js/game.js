// Core run: player, weapons, enemies, bosses, collisions, effects, HUD and the main loop.
'use strict';
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, ZOOM = 1;
const G = {state: 'menu', R: null, keys: {}, joy: null, menuT: 0};
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ZOOM = clamp(Math.min(W, H) / 640, .62, 1.25);
}
window.addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- run setup
// A fighter in the run. ctl: 'solo', 'p1'/'p2' (same-device co-op) or 'net' (online partner, moved by net.js)
function makePlayer(ch, o) {
  return {x: 0, y: 0, r: 13, face: 1, dir: {x: 1, y: 0}, moving: 0, anim: 0, hp: 1, s: {}, weapons: [], passives: {},
    lvl: 1, xp: 0, xpNext: 10, ki: 0, ult: 30, form: 0, maxForm: o.maxForm, inv: 1, revives: o.pm.revive || 0,
    zenkai: ch.passive.id === 'zenkai' ? 1 : 0, zenkaiUsed: 0, shieldT: 0, pendingLv: 0, chest: 0, down: 0, rev: 0,
    ch, pm: o.pm, cl: o.cl, abil: o.abil, lo: o.loadout || [], ctl: o.ctl, n: o.n,
    pose: '', poseT: 0, poseCol: '#fff', kk: 0, kkPow: 0, chill: 0, fsT: 0, keT: 0, keC: 10, calm: 0, near: 0, nearT: 0, healT: 0, healRate: 0, lost: [], hitN: 0, critN: 0, absorbHp: 0, absorbK: 0};
}
// Everything a fighter brings from this device's save
function localCfg(id) { return {ch: id, maxForm: SAVE.forms[id] || 0, pm: permanentMods(), cl: charLevel(id).lv - 1, abil: SAVE.abil, loadout: SAVE.loadout}; }

// net: the online partners' configs (host side, from net.js; one or a list); G.coop: same-device second player
function startRun(net) {
  const map = MAP[SAVE.map], diff = DIFFS.find(d => d.id === SAVE.diff);
  const nets = net ? [].concat(net) : [], cfgs = [localCfg(SAVE.selected), ...nets], ctl = nets.length ? ['solo', ...nets.map(() => 'net')] : G.coop ? ['p1', 'p2'] : ['solo'];
  if (!nets.length && G.coop) cfgs.push(localCfg(SAVE.p2));
  const PS = cfgs.map((c, i) => makePlayer(CHAR[c.ch], {...c, ctl: ctl[i], n: i})), P = PS[0];
  G.R = {ch: P.ch, map, mapIdx: MAPS.indexOf(map), diff, P, PS, me: P, coopK: 1 + (PS.length - 1) * .5, t: 0, kills: 0, zeni: 0, enemies: [], proj: [], eb: [], beams: [], gems: [], pickups: [],
    parts: [], fx: [], texts: [], cam: {x: 0, y: 0}, shake: 0, spawnAcc: 0, bossIdx: 0, boss: null, intro: null, clash: null, uid: 1,
    later: [], decoys: [], marks: [], tethers: [], clones: [], freezeT: 0, tfx: null, cutin: null, squad: 0,
    slowT: 0, flash: 0, hurtFlash: 0, banner: null, ended: 0, endT: 0, lastHorde: 0, found: {items: [], balls: []},
    st: {kills: 0, bosses: 0, transforms: 0, ults: 0, evolves: 0, levels: 0, zeni: 0}};
  PS.forEach((Q, i) => {
    G.R.P = Q; Q.x = (i - (PS.length - 1) / 2) * 60; Q.peer = cfgs[i].peer;
    addWeapon(Q.ch.weapon, 1); // one move to start: everything else is earned by leveling up
    computeStats(Q); Q.hp = Q.s.maxHp;
  });
  G.R.P = P; UI.levelOpts = null;
  G.state = 'play';
  Sound.music('battle', map.music);
  banner(map.name, PS.length > 1 ? 'Fight side by side!' : 'Survive the onslaught!', '#ffe14d');
}

function addWeapon(id, sig = 0) { const ws = G.R.P.weapons; ws.push({id, lv: 1, evo: 0, t: .5 + ws.length * .35, cd: 1, on: 0, ang: 0, hits: new Map(), sig}); }

function computeStats(P = G.R.P) {
  const ch = P.ch, f = ch.forms[P.form], pm = P.pm, cl = P.cl;
  const pas = {atk: 0, hp: 0, spd: 0, regen: 0, armor: 0, cd: 0, magnet: 0, xp: 0, area: 0, crit: 0, amount: 0, ult: 0};
  for (const id in P.passives) for (const k in PASSIVES[id].mods) pas[k] += PASSIVES[id].mods[k] * P.passives[id];
  const pid = ch.passive.id, s = P.s, oldMax = s.maxHp || 0;
  s.maxHp = Math.round((ch.stats.hp + pm.hp + pas.hp) * (1 + cl * .03 + pm.hpPct) * (f.hp || 1)) + (P.absorbHp || 0);
  s.atk = ch.stats.atk * (1 + pm.atk + pas.atk + cl * .03) * (f.atk || 1);
  s.spd = 150 * ch.stats.spd * (1 + pm.spd + pas.spd) * (f.spd || 1) * (pid === 'swift' ? 1.15 : pid === 'angel' ? 1.1 : 1);
  s.cd = ch.stats.cd * Math.max(.4, 1 + pm.cd + pas.cd) * (f.cd || 1) * (pid === 'infinite' ? .8 : pid === 'swift' ? .9 : 1);
  s.area = 1 + pas.area;
  s.magnet = 100 * (1 + pm.magnet + pas.magnet);
  s.armor = ch.stats.armor + pm.armor + pas.armor + (pid === 'thorns' ? 1 : 0);
  s.regen = ch.stats.regen + pm.regen + pas.regen + (pid === 'regen' ? 1.5 : 0);
  s.crit = ch.stats.crit + pm.crit + pas.crit + (pid === 'pride' ? .1 : pid === 'showoff' ? .06 : pid === 'frenzy' ? .08 : 0);
  s.amount = pas.amount + (pid === 'potara' ? 1 : 0);
  s.xp = 1 + pm.xp + pas.xp + (pid === 'emperor' ? .15 : 0);
  s.zeni = 1 + pm.zeni + (pid === 'emperor' ? .3 : 0);
  s.ult = 1 + pm.ult + pas.ult + (pid === 'infinite' ? .25 : 0);
  if (oldMax) P.hp = Math.min(s.maxHp, P.hp + Math.max(0, s.maxHp - oldMax));
}

function wstats(w, P = G.R.P) {
  const d = WEAPONS[w.id], s = {...d.base};
  for (let i = 0; i < w.lv - 1; i++) for (const k in d.lv[i]) s[k] = (s[k] || 0) + d.lv[i][k];
  const fl = {};
  for (let i = 0; i < w.evo; i++) { const st = d.evo.st[i]; for (const k in st.mul) s[k] = (s[k] || 0) * st.mul[k]; for (const k in st.add) s[k] = (s[k] || 0) + st.add[k]; Object.assign(fl, st.flags); }
  const ab = abilBonus(P.abil[w.id] || 1); // permanent ability level from the Abilities screen
  s.dmg *= ab.dmg; s.cd *= ab.cd;
  s.amount += P.s.amount; s.size *= P.s.area; if (d.type === 'beam' || d.type === 'orbit') s.len *= P.s.area;
  s.cd *= P.s.cd; s.flags = fl;
  s.color = wColor(w.id, w.evo); s.core = d.core;
  if (d.type === 'sword') s.len = Math.min(360, s.len);
  return s;
}

// --------------------------------------------------------------- combat core
function dmgMult(e) {
  const R = G.R, P = R.P, pid = P.ch.passive.id;
  let m = P.s.atk;
  if (pid === 'potential') m *= 1 + .03 * (P.lvl - 1);
  if (pid === 'rage') m *= 1 + Math.min(.6, R.kills / 6000) + (P.hp < P.s.maxHp / 2 ? .4 : 0);
  if (pid === 'fusion') m *= 1.2;
  if (pid === 'pride' && e.boss) m *= 1.35;
  if (P.zenkaiUsed) m *= 1.2;
  if (P.zk) m *= 1 + P.zk / 100;
  if (P.ch.forms[P.form].special === 'ego') m *= 1 + (1 - P.hp / P.s.maxHp);
  if (P.kk > 0) m *= 1 + P.kkPow; // Kaioken
  if (pid === 'foresight' && P.fsT > 0) m *= 1.3;
  else if (pid === 'kidenergy' && P.keT > 0) m *= 1.5;
  else if (pid === 'mortal') m *= 1 + Math.min(.45, .03 * P.near);
  else if (pid === 'assassin' && e.hp > e.maxHp * .8) m *= 2;
  else if (pid === 'hero' && P.hp > P.s.maxHp * .7) m *= 1.25;
  else if (pid === 'destroyer' && e.boss) m *= 1.4;
  else if (pid === 'stoic') m *= 1 + Math.min(.45, .03 * P.calm);
  return m;
}

function hurtEnemy(e, base, kb = 0, ang = 0) {
  if (e.dead) return;
  const R = G.R, P = R.P;
  const pid = P.ch.passive.id;
  let d = base * dmgMult(e);
  const crit = Math.random() < P.s.crit || (pid === 'frenzy' && ++P.critN % 8 === 0);
  if (crit) d *= pid === 'showoff' ? 3 : 2;
  if (e.vuln && e.stun > 0) d *= 1.5; // blinded by a Solar Flare
  if (pid === 'destroyer' && !e.boss && Math.random() < .04) d = Math.max(d, e.hp);
  if (ADM.ohk && P.ctl !== 'net') d = Math.max(d, e.hp); // admin one-hit KO
  e.hp -= d; e.flash = .08;
  if (R.fx.length < 150 && Math.random() < .6) R.fx.push({k: 'spark', x: e.x + rand(-.5, .5) * e.r, y: e.y - e.r * .5 + rand(-6, 6), r: crit ? 17 : 10, life: .14, max: .14, col: crit ? '#ffe14d' : '#ffffff'});
  if (kb && !e.boss) { e.kx += Math.cos(ang) * kb; e.ky += Math.sin(ang) * kb; }
  if (e.boss) { P.ult = Math.min(100, P.ult + .25 * P.s.ult); if (P.ch.passive.id === 'regen') P.hp = Math.min(P.s.maxHp, P.hp + .3); }
  if (SAVE.settings.numbers && R.texts.length < 140) R.texts.push({x: e.x + rand(-6, 6), y: e.y - e.r - 6, v: Math.round(d), life: .7, max: .7, col: crit ? '#ffdd3a' : '#fff', sz: crit ? 19 : 14});
  Sound.sfx.hit();
  if (e.hp <= 0) killEnemy(e);
}

function hurtArea(x, y, r, dmg, kb = 120, hitSet = null) {
  for (const e of G.R.enemies) {
    if (e.dead) continue;
    const rr = r + e.r;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 < rr * rr) {
      if (hitSet) { if (hitSet.has(e.uid)) continue; hitSet.add(e.uid); }
      hurtEnemy(e, dmg, kb, Math.atan2(e.y - y, e.x - x));
    }
  }
}

function killEnemy(e) {
  const R = G.R, P = R.P;
  e.dead = 1;
  burst(e.x, e.y, e.boss ? 60 : 7, e.boss ? e.def.color : '#ffd86a', e.boss ? 400 : 160);
  if (e.boss) return bossDefeated(e);
  R.kills++;
  P.ult = Math.min(100, P.ult + .9 * P.s.ult * (P.ch.passive.id === 'momentum' ? 1.6 : 1));
  if (P.ch.passive.id === 'absorb' && ++P.absorbK % 8 === 0 && P.absorbHp < 200) { P.absorbHp++; P.s.maxHp++; P.hp++; }
  if (e.def.elite) { dropGem(e.x, e.y, e.def.xp * 4); for (let i = 0; i < 5; i++) R.pickups.push({x: e.x + rand(-30, 30), y: e.y + rand(-30, 30), kind: 'coin', v: Math.ceil(rand(4, 9) * R.diff.reward)}); }
  if (P.form < P.maxForm) P.ki = Math.min(100, P.ki + .5 * P.s.ult / (1 + P.form * .6));
  dropGem(e.x, e.y, e.def.xp);
  const r = Math.random();
  if (r < .05) R.pickups.push({x: e.x, y: e.y, kind: 'coin', v: Math.ceil(rand(2, 6) * R.diff.reward)});
  else if (r < .057) R.pickups.push({x: e.x, y: e.y, kind: 'senzu'});
  else if (r < .059) R.pickups.push({x: e.x, y: e.y, kind: 'radar'});
  if (e.bomber) explodeBomber(e);
}

function explodeBomber(e) {
  const R = G.R;
  ring(e.x, e.y, 10, 70, .35, '#ff7a3a', 10); burst(e.x, e.y, 18, '#ff9a3a', 220);
  for (const P of R.PS) if (Math.hypot(P.x - e.x, P.y - e.y) < 70) hurtPlayer(P, e.dmg * 2);
  Sound.sfx.boom();
}

function dropGem(x, y, v) {
  const R = G.R;
  if (R.gems.length > 320) { const g = R.gems[Math.floor(Math.random() * R.gems.length)]; g.v += v; return; }
  R.gems.push({x: x + rand(-4, 4), y: y + rand(-4, 4), v, pull: 0});
}

function hurtPlayer(P, d, src) {
  const R = G.R;
  if (P.inv > 0 || R.ended || P.down || (ADM.god && P.ctl !== 'net')) return;
  const f = P.ch.forms[P.form], pid = P.ch.passive.id;
  if (f.special === 'dodge' && Math.random() < .3) { P.inv = .3; R.texts.push({x: P.x, y: P.y - 30, v: 'DODGE', life: .8, max: .8, col: '#cfe8ff', sz: 16}); return; }
  if (P.ch.passive.id === 'shield' && P.shieldT <= 0) { P.shieldT = 7; P.inv = .4; ring(P.x, P.y, 20, 60, .3, '#5affc8', 4); R.texts.push({x: P.x, y: P.y - 30, v: 'BLOCK', life: .8, max: .8, col: '#5affc8', sz: 16}); return; }
  if (pid === 'foresight' && Math.random() < .2) { P.inv = .3; P.fsT = 3; R.texts.push({x: P.x, y: P.y - 30, v: 'SIDESTEP', life: .8, max: .8, col: '#9af0ff', sz: 16}); return; }
  if (pid === 'angel' && ++P.hitN % 4 === 0) { P.inv = .3; R.texts.push({x: P.x, y: P.y - 30, v: 'EVADE', life: .8, max: .8, col: '#cfe8ff', sz: 16}); return; }
  d = Math.max(1, d - P.s.armor) * (pid === 'coldhide' ? .8 : 1);
  P.hp -= d; P.inv = .6; P.calm = 0;
  P.lost.push([R.t, d]); if (P.lost.length > 40) P.lost.shift();
  if (pid === 'thorns' && src && !src.dead) { const o = R.P; R.P = P; hurtEnemy(src, 4); R.P = o; }
  if (P.zenkai) P.zk = Math.min(30, (P.zk || 0) + 1); // Zenkai: every hit taken makes a Saiyan stronger
  if (P === R.me || G.coop) { R.hurtFlash = .3; shake(6); }
  Sound.sfx.hurt();
  if (P.hp <= 0) {
    const duo = R.PS.length > 1; // revives only exist in multiplayer: a solo death ends the run
    if (duo && P.zenkai && !P.zenkaiUsed) { P.zenkaiUsed = 1; revive(P, 'ZENKAI BOOST!'); }
    else if (duo && P.revives > 0) { P.revives--; revive(P, 'REVIVED!'); }
    else if (R.PS.some(o => o !== P && !o.down)) { P.down = 1; P.hp = 0; P.rev = 0; banner(P.ch.name.toUpperCase() + ' IS DOWN!', 'Stand next to your partner to revive them', '#ff4a4a'); }
    else endRun(false);
  }
}

// Co-op: a downed fighter gets back up after a partner stands beside them for 3 seconds
function reviveCheck(dt) {
  for (const P of G.R.PS) {
    if (!P.down || P.gone) continue;
    const near = G.R.PS.some(o => o !== P && !o.down && dist2(o, P) < 70 * 70);
    P.rev = near ? P.rev + dt : Math.max(0, P.rev - dt * .5);
    if (P.rev >= 3) revivePlayer(P);
  }
}
function revivePlayer(P) {
  if (P.gone) return;
  P.down = 0; P.rev = 0; P.hp = P.s.maxHp * .5; P.inv = 2.5;
  banner(P.ch.name.toUpperCase() + ' IS BACK!', 'Revived by a partner', '#6aff6a');
  ring(P.x, P.y, 10, 140, .5, '#6aff6a', 8); Sound.sfx.heal();
}

function revive(P, text) {
  P.hp = P.s.maxHp * .5; P.inv = 2.5;
  banner(text, 'Power surges back!', '#6aff6a');
  nova(P.x, P.y, 500, 80, '#ffffff');
  Sound.sfx.transform();
}

function nova(x, y, r, dmg, col) { // instant shockwave damaging everything in range
  ring(x, y, 10, r, .6, col, 18); hurtArea(x, y, r, dmg, 260); shake(14); G.R.flash = .35;
}

// ---------------------------------------------------------------- effects
function burst(x, y, n, col, sp = 160) {
  const p = G.R.parts; if (p.length > 900) n = Math.min(n, 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rand(.2, 1) * sp; p.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(.3, .7), max: .7, sz: rand(2, 4.5), col}); }
}
function ring(x, y, r0, r1, dur, col, w = 6) { G.R.fx.push({k: 'ring', x, y, r0, r1, life: dur, max: dur, col, w}); }
function shake(v) { G.R.shake = Math.max(G.R.shake, v * SAVE.settings.shake); }
function banner(text, sub, col) { G.R.banner = {text, sub, col, t: 2.4}; }

// ---------------------------------------------------------------- targeting
function nearest(x, y, maxD = 1e9) {
  let best = null, bd = maxD * maxD;
  for (const e of G.R.enemies) { if (e.dead) continue; const d = (e.x - x) ** 2 + (e.y - y) ** 2; if (d < bd) { bd = d; best = e; } }
  return best;
}
function nearestN(x, y, n, maxD) {
  const arr = [];
  for (const e of G.R.enemies) { if (e.dead) continue; const d = (e.x - x) ** 2 + (e.y - y) ** 2; if (d < maxD * maxD) arr.push([d, e]); }
  arr.sort((a, b) => a[0] - b[0]);
  return arr.slice(0, n).map(a => a[1]);
}
function nearestP(x, y) { // nearest standing fighter (the first one once everyone is down)
  let best = null, bd = Infinity;
  for (const p of G.R.PS) { if (p.down) continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } }
  return best || G.R.PS[0];
}
function anchorP() { const a = G.R.PS.filter(p => !p.down); return a.length ? pick(a) : G.R.PS[0]; }
function aimAngle() {
  const P = G.R.P, t = nearest(P.x, P.y, 700);
  return t ? Math.atan2(t.y - P.y, t.x - P.x) : Math.atan2(P.dir.y, P.dir.x);
}

// ---------------------------------------------------------------- weapons
function fireWeapon(w, s) {
  const R = G.R, P = R.P, d = WEAPONS[w.id], base = aimAngle();
  P.pose = d.pose; P.poseCol = s.color; P.poseT = Math.max(.32, d.type === 'beam' ? s.dur : 0);
  if (TECH[d.type]) return TECH[d.type](w, s, P, d, base);
  switch (d.type) {
    case 'beam': {
      const tg = nearest(P.x, P.y, s.len);
      for (let i = 0; i < s.amount; i++) {
        let ang = base + (i - (s.amount - 1) / 2) * (d.spiral ? .22 : .4), x = P.x, y = P.y, follow = 1;
        if (s.flags.warp && tg) { // Warp: fired point-blank from beside the target
          const a = rand(0, TAU); x = tg.x + Math.cos(a) * 170; y = tg.y + Math.sin(a) * 170; ang = a + Math.PI + (i - (s.amount - 1) / 2) * .3; follow = 0;
          R.fx.push({k: 'ghost', x, y, life: .4, max: .4, flip: Math.cos(ang) < 0, s: sprite(P.ch.id + P.form, lookFor(P.ch.id, P.form), 'a' + d.pose)});
        }
        const bm = {o: P, x, y, ang, len: s.len, w: s.size, dmg: s.dmg, life: s.dur, max: s.dur, tick: 0, col: s.color, core: s.core, spiral: d.spiral, sweep: d.sweep || s.flags.sweep ? (i % 2 ? -1 : 1) : 0, follow, dark: d.dark};
        if (d.twin) for (const o of [-.09, .09]) R.beams.push({...bm, ang: ang + o, w: s.size * .75});
        else R.beams.push(bm);
        if (s.flags.burst) { const reach = tg ? Math.min(s.len, Math.hypot(tg.x - x, tg.y - y)) : s.len * .8, ex = x + Math.cos(ang) * reach, ey = y + Math.sin(ang) * reach; later(s.dur * .6, () => explode(ex, ey, 70 + s.size, s.dmg * 3, s.color, s.size > 50)); }
      }
      if (s.flags.nova) nova(P.x, P.y, 220 * P.s.area, s.dmg * 2, s.color);
      Sound.sfx.beam(); shake(2); break;
    }
    case 'bomb':
      for (let i = 0; i < s.amount; i++) R.proj.push({o: P, k: 'bomb', x: P.x, y: P.y - 60, r: 4, R: s.size * .4, aoe: s.size, dmg: s.dmg, t: (s.dur || 1) + i * .3, speed: s.speed, col: s.color, life: 6, off: (i - (s.amount - 1) / 2) * 50, split: s.flags.split, dark: d.dark});
      Sound.sfx.charge(); break;
    case 'bolt': {
      const ts = nearestN(P.x, P.y, s.amount, 650);
      for (let i = 0; i < s.amount; i++) {
        const t = ts[i % Math.max(1, ts.length)], a = t ? Math.atan2(t.y - P.y, t.x - P.x) : base + i * .3;
        R.proj.push({o: P, k: 'bolt', x: P.x, y: P.y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size + 2, dmg: s.dmg, pierce: s.pierce, life: s.flags.seek ? 1.1 : .7, col: s.color, hit: new Set(), seek: s.flags.seek, chain: Math.round(s.len || 0)});
      }
      if (s.flags.saucers) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + R.t; R.proj.push({o: P, k: 'saucer', x: P.x, y: P.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, r: 12, dmg: s.dmg * .8, pierce: 99, life: 1.2, col: s.color, hit: new Set()}); }
      Sound.sfx.bolt(); break;
    }
    case 'explode':
      for (let i = 0; i < s.amount; i++) { const a = base + (i - (s.amount - 1) / 2) * .3; R.proj.push({o: P, k: 'orb', x: P.x, y: P.y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: 9 + s.size * .1, aoe: s.size * (s.flags.big ? 1.5 : 1), dmg: s.dmg, life: 1.5, col: s.color, core: s.core, big: s.flags.big, cluster: s.flags.cluster}); }
      Sound.sfx.blast(); break;
    case 'fan':
      for (let i = 0; i < s.amount; i++) { const a = base + (i - (s.amount - 1) / 2) * .16; R.proj.push({o: P, k: 'shot', x: P.x, y: P.y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size, dmg: s.dmg, pierce: s.pierce, life: s.flags.seek ? 1.4 : 1, col: s.color, hit: new Set(), seek: s.flags.seek}); }
      Sound.sfx.blast(); break;
    case 'dragon':
      for (let i = 0; i < s.amount; i++) { const a = base + i * TAU / s.amount; R.proj.push({o: P, k: 'dragon', x: P.x, y: P.y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, r: s.size, dmg: s.dmg, pierce: 999, life: s.dur, col: s.color, hit: new Set(), trail: [], boom: s.flags.burst ? 140 : 0, big: s.flags.burst}); }
      Sound.sfx.beam(); shake(3); break;
    case 'teleport': {
      const pool = R.enemies.filter(e => !e.dead && dist2(e, P) < s.len * s.len);
      for (let i = 0; i < s.amount && pool.length; i++) {
        const e = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        R.fx.push({k: 'line', x0: P.x, y0: P.y, x1: e.x, y1: e.y, life: .25, max: .25, col: s.color});
        R.fx.push({k: 'ghost', x: e.x - 18, y: e.y, life: .35, max: .35, s: sprite(P.ch.id + P.form, lookFor(P.ch.id, P.form), 'apunch')});
        ring(e.x, e.y, 5, s.size, .25, s.color, 5);
        hurtArea(e.x, e.y, s.size, s.dmg, 150);
        if (s.flags.kame) R.beams.push({o: P, x: e.x - 30, y: e.y, ang: rand(-.4, .4), len: 300, w: 26, dmg: s.dmg * .25, life: .35, max: .35, tick: 0, col: '#4fbfff', core: '#eaffff', follow: 0});
      }
      P.inv = Math.max(P.inv, .2); Sound.sfx.tp(); break;
    }
    case 'sword': {
      const fa = Math.atan2(P.dir.y, P.dir.x), half = s.len / 2 * Math.PI / 180;
      for (let i = 0; i < s.amount; i++) {
        const a = fa + i * Math.PI;
        R.fx.push({k: 'slash', x: P.x, y: P.y, ang: a, r: s.size, half, life: .22, max: .22, col: s.color});
        for (const e of R.enemies) {
          if (e.dead) continue;
          const dx = e.x - P.x, dy = e.y - P.y, dd = Math.hypot(dx, dy);
          if (dd > s.size + e.r) continue;
          let da = Math.abs(((Math.atan2(dy, dx) - a) % TAU + TAU * 1.5) % TAU - Math.PI);
          if (da <= half + .2) hurtEnemy(e, s.dmg, 140, Math.atan2(dy, dx));
        }
        if (s.flags.wave) R.proj.push({o: P, k: 'crescent', x: P.x, y: P.y - 10, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, r: s.size * .32, dmg: s.dmg * .8, pierce: 99, life: .75, col: s.color, hit: new Set()});
      }
      Sound.sfx.slash(); break;
    }
    case 'pulse': {
      const go = () => { ring(P.x, P.y, 10, s.size, .35, s.color, 8); hurtArea(P.x, P.y, s.size, s.dmg, 220); if (s.flags.reflect) R.eb = R.eb.filter(b => dist2(b, P) > s.size * s.size); };
      go(); if (s.flags.fast) later(.4, go);
      if (d.selfdmg) { P.hp = Math.max(1, P.hp * .9); R.fx.push({k: 'flashball', x: P.x, y: P.y, r: s.size, life: .35, max: .35, col: s.color}); shake(10); Sound.sfx.boom(); } // Final Explosion costs 10% HP
      if (s.flags.cluster) clusterBoom(P.x, P.y, s.size * .8, s.dmg * .5, s.color);
      Sound.sfx.blast(); break;
    }
  }
}

function updateWeapons(dt) {
  for (const P of G.R.PS) if (!P.down) { G.R.P = P; weaponsFor(P, dt); }
}
function weaponsFor(P, dt) {
  const R = G.R;
  for (const w of P.weapons) {
    const s = wstats(w), d = WEAPONS[w.id];
    w.cd = s.cd;
    if (d.type === 'orbit') {
      if (w.on > 0 || s.flags.perm) {
        w.on -= dt; w.ang += s.speed * dt;
        for (let i = 0; i < s.amount; i++) {
          const a = w.ang + i * TAU / s.amount, x = P.x + Math.cos(a) * s.len, y = P.y + Math.sin(a) * s.len;
          forNear(x, y, s.size + 34, e => {
            if ((e.x - x) ** 2 + (e.y - y) ** 2 > (s.size + e.r) ** 2) return;
            const last = w.hits.get(e.uid) || -9;
            if (R.t - last > .45) { w.hits.set(e.uid, R.t); hurtEnemy(e, s.dmg, 90, a + Math.PI / 2); }
          });
        }
        if (w.hits.size > 600) w.hits.clear();
        if (w.on <= 0 && !s.flags.perm) w.t = s.cd;
      } else if ((w.t -= dt) <= 0) { w.on = s.dur; Sound.sfx.slash(); }
      continue;
    }
    if ((w.t -= dt) <= 0) {
      w.t = s.cd;
      if (R.enemies.length || ['pulse', 'sword', 'heal'].includes(d.type)) {
        fireWeapon(w, s);
        if (P.ch.passive.id === 'chaos' && Math.random() < .25) later(.15, () => fireWeapon(w, s));
      }
    }
  }
}

// ---------------------------------------------------------------- spatial grid
const CELL = 64;
let GRID = new Map();
function buildGrid() {
  GRID = new Map();
  for (const e of G.R.enemies) {
    if (e.dead) continue;
    const k = Math.floor(e.x / CELL) * 100003 + Math.floor(e.y / CELL);
    let a = GRID.get(k); if (!a) GRID.set(k, a = []); a.push(e);
  }
}
function forNear(x, y, r, cb) {
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const a = GRID.get(cx * 100003 + cy); if (a) for (const e of a) if (!e.dead) cb(e);
  }
}

// ---------------------------------------------------------------- enemies
function viewRadius() { return Math.hypot(W, H) / 2 / ZOOM + 50; }

function spawnEnemy(id, x, y) {
  const R = G.R, def = ENEMIES[id], sc = R.diff.hp * R.coopK * (1 + R.t / 60 * .3 + R.mapIdx * .35);
  const e = {uid: R.uid++, id, def, x, y, r: def.r, hp: def.hp * sc, maxHp: def.hp * sc, spd: def.spd * rand(.9, 1.1), dmg: def.dmg * R.diff.dmg * (1 + R.t / 600 + R.mapIdx * .15),
    kx: 0, ky: 0, flash: 0, t: rand(0, 2), state: 0, frame: Math.random() * 4, bomber: def.bomber && Math.random() < def.bomber};
  R.enemies.push(e);
  return e;
}

function spawnAround(n, ids) {
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, c = spawnRing(); spawnEnemy(pick(ids), c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r); }
}

// Where new enemies appear: just off screen around one fighter (same-device co-op: around the shared view)
function spawnRing(k = 1) {
  const R = G.R, vr = viewRadius() * k;
  if (G.coop) { const [a, b] = R.PS; return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: vr + Math.hypot(a.x - b.x, a.y - b.y) / 2}; }
  const P = anchorP(); return {x: P.x, y: P.y, r: vr};
}
function updateSpawns(dt) {
  const R = G.R, pool = R.map.pool.filter(p => R.t >= p[1]).map(p => p[0]);
  const rate = (1.3 + R.t / 60 * 1.1) * R.diff.spawn * (R.boss ? .45 : 1);
  R.spawnAcc += rate * dt;
  const cap = 430;
  while (R.spawnAcc >= 1) { R.spawnAcc--; if (R.enemies.length < cap) spawnAround(1, pool); }
  const minute = Math.floor(R.t / 60);
  if (minute > R.lastHorde && !R.boss) { // encircling horde every minute
    R.lastHorde = minute;
    const c = spawnRing(.9), n = 20 + minute * 4, id = pick(pool);
    for (let i = 0; i < n; i++) { const a = i / n * TAU; spawnEnemy(id, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r); }
    banner('HORDE INCOMING!', ENEMIES[id].name + ' squad surrounds you', '#ff6a3a');
  }
  if (R.map.squad && !R.squad && R.t >= 240 && !R.boss) { R.squad = 1; squadEvent(); }
  if (R.bossIdx < 3 && R.t >= BOSS_TIMES[R.bossIdx] && !R.boss) spawnBoss(R.map.bosses[R.bossIdx], R.bossIdx);
}

function updateEnemies(dt) {
  const R = G.R, vr = viewRadius();
  for (const e of R.enemies) {
    if (e.dead) continue;
    e.flash -= dt;
    if (R.freezeT > 0) continue; // time is stopped
    e.frame += dt * 7;
    if (e.boss) { updateBoss(e, dt); continue; }
    if (e.stun > 0) { e.stun -= dt; e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= .86; e.ky *= .86; continue; }
    const P = decoyFor(e) || nearestP(e.x, e.y), dx = P.x - e.x, dy = P.y - e.y, dd = Math.hypot(dx, dy) || 1, ux = dx / dd, uy = dy / dd;
    let vx = ux * e.spd, vy = uy * e.spd;
    const ai = e.def.ai;
    e.t -= dt;
    if (e.bomber && dd < 46 && !e.state) { e.state = 1; e.t = .6; }
    if (e.state === 1) { vx = vy = 0; if (e.t <= 0) { e.dead = 1; R.kills++; dropGem(e.x, e.y, e.def.xp); explodeBomber(e); continue; } }
    else if (ai === 'shoot') {
      if (dd < e.def.range) { vx = -uy * e.spd * .4; vy = ux * e.spd * .4; }
      if (e.t <= 0 && dd < e.def.range + 60) {
        e.t = e.def.rate * rand(.8, 1.2);
        const n = e.def.spread || 1, a0 = Math.atan2(dy, dx);
        for (let i = 0; i < n; i++) { const a = a0 + (i - (n - 1) / 2) * .22; R.eb.push({x: e.x, y: e.y, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, r: 5, dmg: e.dmg, life: 3, col: e.def.shot}); }
      }
    } else if (ai === 'charge') {
      if (e.state === 2) { vx = e.cx; vy = e.cy; if (e.t <= 0) { e.state = 0; e.t = rand(3, 5); } }
      else if (e.state === 3) { vx = vy = 0; if (e.t <= 0) { e.state = 2; e.t = .45; e.cx = ux * e.spd * 4.5; e.cy = uy * e.spd * 4.5; } }
      else if (e.t <= 0 && dd < 320) { e.state = 3; e.t = .45; }
    }
    // knockback decays
    e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt;
    e.kx *= .86; e.ky *= .86;
    e.face = dx < 0 ? -1 : 1;
    if (dd > vr * 1.5) { e.x = P.x + ux * vr * 1.1 + rand(-80, 80); e.y = P.y + uy * vr * 1.1 + rand(-80, 80); } // recycle stragglers ahead of the player
    if (dd < e.r + P.r) hurtPlayer(P, e.dmg, e);
  }
  // separation
  for (const e of R.enemies) {
    if (e.dead || e.boss) continue;
    forNear(e.x, e.y, e.r * 2, o => {
      if (o === e || o.boss) return;
      const dx = e.x - o.x, dy = e.y - o.y, rr = e.r + o.r, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > .01) { const d = Math.sqrt(d2), push = (rr - d) * .25; e.x += dx / d * push; e.y += dy / d * push; }
    });
  }
}

// ---------------------------------------------------------------- bosses
function spawnBoss(id, idx) {
  const R = G.R, P = anchorP(), def = BOSSES[id], a = Math.random() * TAU;
  const hp = def.hp * R.diff.hp * R.coopK * (1 + R.mapIdx * .4) * (idx === 2 ? 1.3 : 1);
  const b = {uid: R.uid++, id, def, boss: 1, x: P.x + Math.cos(a) * 380, y: P.y + Math.sin(a) * 380, r: def.r, hp, maxHp: hp, spd: def.spd,
    dmg: def.dmg * R.diff.dmg * (1 + R.mapIdx * .15) * (idx ? 1 : .75), kx: 0, ky: 0, flash: 0, frame: 0, mode: 'move', t: 2, atk: null, final: idx === 2};
  R.enemies.push(b); R.boss = b; R.bossIdx++;
  R.intro = {t: 2.8, max: 2.8, b};
  Sound.sfx.warn(); Sound.music('boss', R.map.music);
}

function updateBoss(b, dt) {
  const R = G.R, P = b.tgt = nearestP(b.x, b.y), def = b.def;
  const dx = P.x - b.x, dy = P.y - b.y, dd = Math.hypot(dx, dy) || 1;
  const enraged = def.enrage ? b.hp < b.maxHp * .5 : b.hp < b.maxHp * .3, sp = enraged ? .65 : 1;
  b.face = dx < 0 ? -1 : 1; b.t -= dt;
  if (b.stun > 0) { b.stun -= dt; return; }
  if (b.mode === 'move') {
    b.x += dx / dd * b.spd * dt; b.y += dy / dd * b.spd * dt;
    if (b.t <= 0) { b.atk = pick(def.atk); b.mode = 'tele'; b.t = .75 * sp; b.lock = Math.atan2(dy, dx); b.tx = P.x; b.ty = P.y; }
  } else if (b.mode === 'tele') {
    if (b.atk === 'beam' || b.atk === 'dash') b.lock = Math.atan2(dy, dx);
    if (b.t <= 0) startBossAttack(b);
  } else if (b.mode === 'act') {
    const a = b.atk;
    if (a === 'dash') { b.x += Math.cos(b.lock) * b.spd * 6.5 * dt; b.y += Math.sin(b.lock) * b.spd * 6.5 * dt; if (Math.random() < .5) burst(b.x, b.y, 1, def.color, 40); }
    if (a === 'spiral' && (b.sub -= dt) <= 0) { b.sub = .07; b.ang = (b.ang || 0) + .45; for (let k = 0; k < 2; k++) bossShot(b, b.ang + k * Math.PI, 210, 7); }
    if (a === 'beam' && b.beam) { b.beam.life -= dt; }
    if (b.t <= 0) { b.mode = 'move'; b.t = rand(1.2, 2) * sp; b.beam = null; }
  }
  if (dd < b.r + P.r) hurtPlayer(P, b.dmg * (b.mode === 'act' && b.atk === 'dash' ? 1.4 : 1), b);
  // boss beam damage
  if (b.beam) {
    const bm = b.beam, ex = Math.cos(bm.ang), ey = Math.sin(bm.ang);
    for (const Q of R.PS) { const px = Q.x - b.x, py = Q.y - b.y, along = px * ex + py * ey; if (along > 0 && along < bm.len && Math.abs(px * ey - py * ex) < bm.w / 2 + Q.r) hurtPlayer(Q, b.dmg); }
  }
}

function bossShot(b, a, sp, r, homing = 0, big = 0) {
  G.R.eb.push({x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r, dmg: b.dmg * (big ? 1.3 : .5), life: big ? 4 : homing ? 3.5 : 4, col: b.def.color, homing, big, sp});
}

function startBossAttack(b) {
  const R = G.R, P = b.tgt || nearestP(b.x, b.y), a = b.atk;
  b.mode = 'act'; b.t = .4;
  switch (a) {
    case 'dash': b.t = .5; Sound.sfx.slash(); break;
    case 'radial': for (let w = 0; w < 2; w++) for (let i = 0; i < 22; i++) bossShot(b, i / 22 * TAU + w * .14, 170 + w * 60, 7); Sound.sfx.blast(); break;
    case 'beam': b.beam = {ang: b.lock, len: 1000, w: 52, life: 1.2}; b.t = 1.2; Sound.sfx.beam(); shake(8); break;
    case 'spiral': b.t = 2; b.sub = 0; break;
    case 'summon': {
      const ids = b.id === 'cell' ? ['celljr'] : R.map.pool.map(p => p[0]);
      for (let i = 0; i < 8; i++) { const ang = i / 8 * TAU; spawnEnemy(pick(ids), b.x + Math.cos(ang) * 70, b.y + Math.sin(ang) * 70); }
      ring(b.x, b.y, 10, 90, .4, b.def.color, 6); break;
    }
    case 'shockwave': R.fx.push({k: 'wave', x: b.x, y: b.y, r: 10, R: 360, life: .9, max: .9, dmg: b.dmg * 1.2, hit: new Set(), col: b.def.color}); shake(10); Sound.sfx.boom(); b.t = .6; break;
    case 'homing': for (let i = 0; i < 6; i++) bossShot(b, i / 6 * TAU, 150, 9, 1); Sound.sfx.blast(); break;
    case 'bigball': bossShot(b, Math.atan2(P.y - b.y, P.x - b.x), 150, 42, 0, 1); Sound.sfx.charge(); b.t = .8; break;
    case 'teleport': {
      R.fx.push({k: 'ghost', x: b.x, y: b.y, life: .3, max: .3, s: sprite('B' + b.id, b.def.look, 0)});
      const ba = Math.atan2(-P.dir.y, -P.dir.x);
      b.x = P.x + Math.cos(ba) * 130; b.y = P.y + Math.sin(ba) * 130;
      for (let i = 0; i < 12; i++) bossShot(b, i / 12 * TAU, 200, 7);
      Sound.sfx.tp(); break;
    }
    default: if (BOSS_ATK[a]) BOSS_ATK[a](b, P);
  }
}

function bossDefeated(b) {
  const R = G.R;
  R.boss = null; R.st.bosses++;
  R.slowT = 1; R.flash = .6; shake(25);
  Sound.sfx.bigboom(); Sound.music('battle', R.map.music);
  for (let i = 0; i < 4; i++) ring(b.x, b.y, 10, 200 + i * 120, .6 + i * .2, b.def.color, 14);
  banner(b.def.name + ' DEFEATED!', 'Collect the capsule for a reward', '#ffe14d');
  R.pickups.push({x: b.x, y: b.y, kind: 'chest'});
  const coins = Math.round((40 + R.mapIdx * 25) * R.diff.reward * (b.final ? 2 : 1));
  for (let i = 0; i < 12; i++) R.pickups.push({x: b.x + rand(-60, 60), y: b.y + rand(-60, 60), kind: 'coin', v: Math.ceil(coins / 12)});
  for (let i = 0; i < 25; i++) dropGem(b.x + rand(-80, 80), b.y + rand(-80, 80), 5 + R.mapIdx * 2);
  const missing = SAVE.dballs.map((v, i) => v || R.found.balls.includes(i) ? -1 : i).filter(i => i >= 0);
  if (missing.length && Math.random() < (b.final ? .7 : .4)) { const n = pick(missing); R.found.balls.push(n); R.pickups.push({x: b.x + 30, y: b.y, kind: 'ball', n}); }
  if (Math.random() < .75) R.found.items.push(rollItem(R.diff.reward * 4 + R.mapIdx * 2));
  for (const p of R.PS) { p.ult = 100; if (p.down) revivePlayer(p); }
  if (b.final) { R.ended = 1; R.endT = 3; R.victory = 1; }
}

// ---------------------------------------------------------------- ultimates, transform, clash
function tryUltimate(P) {
  const R = G.R;
  if (G.state !== 'play' || !R || R.intro || R.ended || !P) return;
  if (R.clash) { R.clash.v += .085; R.clash.push = .1; return; }
  if (P.down || P.ult < 100) return;
  P.ult = 0; R.st.ults++; R.P = P;
  const u = P.ch.ult, dmg = u.dmg * P.s.atk * (1 + P.lvl * .04);
  const b = R.boss;
  if (b && b.mode !== 'move' && b.atk === 'beam' && !b.stun) { // beam struggle!
    b.beam = null; b.mode = 'move'; b.t = 99;
    R.clash = {b, t: 5, v: 0, dmg, push: 0, p: P};
    banner('BEAM CLASH!', 'Mash SPACE / tap to overpower!', '#ffffff'); Sound.sfx.ult(); return;
  }
  P.inv = 2; shake(18); R.flash = .4; Sound.sfx.ult();
  R.cutin = {P, t: 1.2, max: 1.2}; R.slowT = Math.max(R.slowT, .5);
  P.pose = ULT_POSE[u.type] || 'power'; P.poseCol = u.color; P.poseT = 1.2;
  const ang = aimAngle();
  if (u.type === 'beam') R.beams.push({o: P, x: P.x, y: P.y, ang, len: 1700, w: 130, dmg: dmg * .3, life: 2, max: 2, tick: 0, col: u.color, core: '#ffffff', follow: 1, ult: 1});
  else if (u.type === 'nova') { R.fx.push({k: 'nova', o: P, x: P.x, y: P.y, r: 10, R: 750, life: 1, max: 1, dmg, hit: new Set(), col: u.color}); }
  else if (u.type === 'barrage') { for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; R.proj.push({o: P, k: 'homing', x: P.x + Math.cos(a) * 60, y: P.y + Math.sin(a) * 60, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, r: 9, dmg: dmg * .5, pierce: 0, life: 3, delay: i * .03, col: u.color, hit: new Set()}); } }
  else if (u.type === 'meteor') R.proj.push({o: P, k: 'meteor', x: P.x, y: P.y - 40, vx: Math.cos(ang) * 230, vy: Math.sin(ang) * 230, r: 70, aoe: 420, dmg: dmg * 2, life: 2.2, col: u.color, core: '#fff2a0'});
  else if (ULTS[u.type]) ULTS[u.type](P, u, dmg);
}

function tryTransform(P) {
  const R = G.R;
  if (G.state !== 'play' || !R || R.intro || R.clash || R.ended || !P || P.down) return;
  if (P.ki < 100 || P.form >= P.maxForm) return;
  P.form++; P.ki = 0; R.st.transforms++; R.P = P;
  R.tfx = {P, t: 1.3, max: 1.3, from: P.form - 1};
  computeStats(P); P.hp = Math.min(P.s.maxHp, P.hp + P.s.maxHp * .3);
  const f = P.ch.forms[P.form];
  R.slowT = 1.2; P.inv = 2; R.flash = .7;
  banner(f.name.toUpperCase() + '!', P.ch.name + ' transforms!', f.aura || '#fff');
  for (let i = 0; i < 3; i++) ring(P.x, P.y, 10, 250 + i * 150, .5 + i * .2, f.aura || '#fff', 12);
  burst(P.x, P.y, 60, f.aura || '#fff', 400);
  hurtArea(P.x, P.y, 450, 60 * P.s.atk, 300);
  shake(22); Sound.sfx.transform();
  if (f.adds && WEAPONS[f.adds] && !P.weapons.some(w => w.id === f.adds)) { addWeapon(f.adds, 2); R.texts.push({x: P.x, y: P.y - 80, v: 'NEW TECHNIQUE: ' + WEAPONS[f.adds].name.toUpperCase(), life: 2.2, max: 2.2, col: WEAPONS[f.adds].color, sz: 18}); }
}

function updateClash(dt) {
  const R = G.R, c = R.clash, P = c.p;
  c.t -= dt; c.push -= dt;
  c.v -= dt * (.22 + R.mapIdx * .03 + (R.diff.hp - 1) * .05);
  if (Math.random() < .6) burst(lerp(P.x, c.b.x, (c.v + 1) / 2), lerp(P.y, c.b.y, (c.v + 1) / 2), 3, Math.random() < .5 ? P.ch.ult.color : c.b.def.color, 300);
  shake(4);
  if (c.v >= 1 || (c.t <= 0 && c.v >= 0)) {
    const b = c.b; R.clash = null; b.t = 2; b.stun = 2;
    b.hp -= b.maxHp * .25 + c.dmg; b.flash = .3;
    R.beams.push({o: P, x: P.x, y: P.y, ang: Math.atan2(b.y - P.y, b.x - P.x), len: 1600, w: 140, dmg: c.dmg * .2, life: 1.4, max: 1.4, tick: 0, col: P.ch.ult.color, core: '#fff', follow: 1, ult: 1});
    banner('CLASH WON!', c.b.def.name + ' is overwhelmed!', '#ffe14d'); shake(25); R.flash = .5; Sound.sfx.bigboom(); P.inv = 2;
    if (b.hp <= 0) killEnemy(b);
  } else if (c.v <= -1 || c.t <= 0) {
    R.clash = null; c.b.t = 1.5;
    banner('CLASH LOST!', 'You were overpowered...', '#ff4a4a'); P.inv = 0;
    hurtPlayer(P, P.s.maxHp * .3); Sound.sfx.boom();
  }
}
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- projectiles & beams
function updateProj(dt) {
  const R = G.R;
  for (const p of R.proj) {
    const P = R.P = p.o || R.PS[0];
    p.life -= dt;
    if (techProj(p, dt)) continue;
    if (p.k === 'bomb') {
      if (p.t > 0) { p.t -= dt; p.x = P.x + p.off; p.y = P.y - 70 - p.r * .8; p.r = lerp(p.r, p.R, dt * 2.5); if (Math.random() < .6) R.parts.push({x: p.x + rand(-120, 120), y: p.y + rand(-120, 120), tx: p.x, ty: p.y, life: .5, max: .5, sz: 2.5, col: '#bfefff', suck: 1}); if (p.t <= 0) { const t = nearest(p.x, p.y, 700), a = t ? Math.atan2(t.y - p.y, t.x - p.x) : -Math.PI / 2; p.vx = Math.cos(a) * p.speed; p.vy = Math.sin(a) * p.speed; p.life = 2.2; } continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      let hit = p.life <= 0;
      if (!hit) forNear(p.x, p.y, p.r + 30, e => { if (!hit && dist2(e, p) < (p.r + e.r) ** 2) hit = true; });
      if (hit) { p.life = 0; explode(p.x, p.y, p.aoe, p.dmg, p.col, true); if (p.split) clusterBoom(p.x, p.y, p.aoe, p.dmg * .5, p.col); }
      continue;
    }
    if (p.k === 'homing') {
      if (p.delay > 0) { p.delay -= dt; p.x += p.vx * dt * .3; p.y += p.vy * dt * .3; continue; }
      if (!p.tgt || p.tgt.dead) p.tgt = nearest(p.x, p.y, 900);
      if (p.tgt) { const a = Math.atan2(p.tgt.y - p.y, p.tgt.x - p.x); p.vx = lerp(p.vx, Math.cos(a) * 650, dt * 6); p.vy = lerp(p.vy, Math.sin(a) * 650, dt * 6); }
    }
    if (p.k === 'dragon') { p.trail.push(p.x, p.y); if (p.trail.length > 40) p.trail.splice(0, 2); }
    if (p.seek) { // home in on the nearest enemy
      if (!p.tgt || p.tgt.dead) p.tgt = nearest(p.x, p.y, 500);
      if (p.tgt) { const a = Math.atan2(p.tgt.y - p.y, p.tgt.x - p.x), sp = Math.hypot(p.vx, p.vy); p.vx = lerp(p.vx, Math.cos(a) * sp, Math.min(1, dt * 6)); p.vy = lerp(p.vy, Math.sin(a) * sp, Math.min(1, dt * 6)); }
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.k === 'meteor') { if (p.life <= 0) explode(p.x, p.y, p.aoe, p.dmg, p.col, true); continue; }
    if (p.k === 'orb') {
      let hit = p.life <= 0;
      if (!hit) forNear(p.x, p.y, p.r + 30, e => { if (!hit && dist2(e, p) < (p.r + e.r) ** 2) hit = true; });
      if (hit) { p.life = 0; explode(p.x, p.y, p.aoe, p.dmg, p.col, p.big); if (p.cluster) clusterBoom(p.x, p.y, p.aoe * .7, p.dmg * .5, p.col); }
      continue;
    }
    forNear(p.x, p.y, p.r + 34, e => {
      if (p.life <= 0 || p.hit.has(e.uid) || dist2(e, p) > (p.r + e.r) ** 2) return;
      p.hit.add(e.uid);
      hurtEnemy(e, p.dmg, p.k === 'dragon' ? 200 : 60, Math.atan2(p.vy, p.vx));
      if (p.k === 'dragon') burst(e.x, e.y, 3, p.col, 120);
      if (p.chain) chain(e, p.dmg, p.chain, p.col, new Set([e.uid]));
      if (--p.pierce < 0) p.life = 0;
    });
    if (p.boom && p.life <= 0 && !p.boomed) { p.boomed = 1; explode(p.x, p.y, p.boom, p.dmg * .8, p.col, p.big); }
  }
  R.proj = R.proj.filter(p => p.life > 0);

  for (const bm of R.beams) {
    const P = R.P = bm.o || R.PS[0];
    bm.life -= dt; bm.tick -= dt;
    if (bm.follow) { bm.x = P.x; bm.y = P.y; }
    if (bm.sweep) bm.ang += bm.sweep * dt * 1.6;
    if (bm.tick > 0) continue;
    bm.tick = .1;
    const ex = Math.cos(bm.ang), ey = Math.sin(bm.ang), grow = Math.min(1, (bm.max - bm.life) / .12);
    for (const e of R.enemies) {
      if (e.dead) continue;
      const px = e.x - bm.x, py = e.y - bm.y, along = px * ex + py * ey;
      if (along < -e.r || along > bm.len * grow + e.r) continue;
      if (Math.abs(px * ey - py * ex) < bm.w / 2 + e.r) hurtEnemy(e, bm.dmg, bm.ult ? 50 : 25, bm.ang);
    }
    if (bm.ult) shake(5);
  }
  R.beams = R.beams.filter(b => b.life > 0);

  for (const b of R.eb) {
    if (R.freezeT > 0) continue;
    b.life -= dt;
    if (b.homing && b.life > 1) { const T = nearestP(b.x, b.y), a = Math.atan2(T.y - b.y, T.x - b.x); b.vx = lerp(b.vx, Math.cos(a) * b.sp, dt * 1.8); b.vy = lerp(b.vy, Math.sin(a) * b.sp, dt * 1.8); }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const hit = R.PS.find(P => !P.down && dist2(b, P) < (b.r + P.r - 3) ** 2);
    if (hit) { hurtPlayer(hit, b.dmg); b.life = 0; if (b.big) { ring(b.x, b.y, 10, 130, .4, b.col, 10); Sound.sfx.boom(); } }
    else if (b.big && b.life <= 0) { ring(b.x, b.y, 10, 130, .4, b.col, 10); for (const P of R.PS) if (dist2(b, P) < 130 * 130) hurtPlayer(P, b.dmg); Sound.sfx.boom(); }
  }
  R.eb = R.eb.filter(b => b.life > 0);
}

function explode(x, y, r, dmg, col, big) {
  ring(x, y, 5, r, big ? .55 : .35, col, big ? 16 : 8);
  burst(x, y, big ? 40 : 12, col, r * 3);
  G.R.fx.push({k: 'flashball', x, y, r: r * .7, life: .25, max: .25, col});
  hurtArea(x, y, r, dmg, 180);
  shake(big ? 14 : 3); big ? Sound.sfx.bigboom() : Sound.sfx.boom();
}

// ---------------------------------------------------------------- pickups / XP
function updatePickups(dt) {
  const R = G.R;
  for (const g of R.gems) {
    const P = nearestP(g.x, g.y), d2 = dist2(g, P);
    if (g.pull || d2 < P.s.magnet ** 2) {
      g.pull = 1; const d = Math.sqrt(d2) || 1, sp = 520;
      g.x += (P.x - g.x) / d * sp * dt; g.y += (P.y - g.y) / d * sp * dt;
      if (d < P.r + 6) { g.v && addXp(g.v); g.v = 0; Sound.sfx.pickup(); }
    }
  }
  R.gems = R.gems.filter(g => g.v);
  for (const p of R.pickups) {
    const P = nearestP(p.x, p.y), d = Math.sqrt(dist2(p, P)) || 1;
    if (d < (p.kind === 'chest' || p.kind === 'ball' ? 60 : P.s.magnet * .7)) { p.x += (P.x - p.x) / d * 420 * dt; p.y += (P.y - p.y) / d * 420 * dt; }
    if (d < P.r + 10) {
      p.got = 1;
      if (p.kind === 'coin') { const v = Math.round(p.v * P.s.zeni); R.zeni += v; R.st.zeni += v; Sound.sfx.coin(); }
      if (p.kind === 'senzu') { P.hp = P.s.maxHp; Sound.sfx.heal(); R.texts.push({x: P.x, y: P.y - 30, v: 'SENZU!', life: 1, max: 1, col: '#6aff6a', sz: 16}); }
      if (p.kind === 'radar') { R.gems.forEach(g => g.pull = 1); Sound.sfx.pick(); }
      if (p.kind === 'ball') { banner(`${p.n + 1}-STAR DRAGON BALL!`, 'A Dragon Ball was found!', '#ffb43a'); Sound.sfx.win(); }
      if (p.kind === 'chest') { Sound.sfx.level(); P.pendingLv++; P.chest = 1; }
    }
  }
  R.pickups = R.pickups.filter(p => !p.got);
}

function addXp(v) { // every fighter gains XP from every gem
  for (const P of G.R.PS) {
    P.xp += v * P.s.xp;
    while (P.xp >= P.xpNext) { P.xp -= P.xpNext; P.lvl++; P.pendingLv++; G.R.st.levels++; P.xpNext = Math.round(6 + P.lvl * 7 + P.lvl * P.lvl * .6); }
  }
}

function levelOptions(chest) {
  const P = G.R.P, opts = [], pool = [];
  for (const w of P.weapons) {
    const d = WEAPONS[w.id];
    if (canEvolve(P, w)) opts.push({t: 'evo', id: w.id});
    else if (w.lv < d.max) pool.push({t: 'wup', id: w.id, wt: 3});
  }
  // new techniques only from owned abilities, while an ability slot is free
  const w2 = P.ch.weapon2; // the second signature move is learned in the run (secret ones included)
  if (w2 && !P.weapons.some(w => w.id === w2)) pool.push({t: 'wnew', id: w2, wt: 4});
  if (P.weapons.filter(w => !w.sig).length < LOADOUT) for (const id in WEAPONS) if (P.abil[id] && id !== w2 && !WEAPONS[id].secret && !P.weapons.find(w => w.id === id)) pool.push({t: 'wnew', id, wt: P.lo.includes(id) ? 4 : 1.5});
  const owned = Object.keys(P.passives);
  for (const id in PASSIVES) {
    const lv = P.passives[id] || 0;
    if (lv >= PASSIVES[id].max || (!lv && owned.length >= 6)) continue;
    const helps = P.weapons.some(w => WEAPONS[w.id].evo.req === id && w.evo < WEAPONS[w.id].evo.st.length);
    pool.push({t: lv ? 'pup' : 'pnew', id, wt: helps ? 3 : 1.5});
  }
  const res = opts.slice(0, chest ? 2 : 1);
  while (res.length < (chest ? 4 : 3) && pool.length) {
    const tot = pool.reduce((a, o) => a + o.wt, 0); let r = Math.random() * tot, i = 0;
    while ((r -= pool[i].wt) > 0) i++;
    res.push(pool.splice(i, 1)[0]);
  }
  if (!res.length) res.push({t: 'heal'}, {t: 'zeni'});
  return res;
}

function applyOption(o) {
  const R = G.R, P = R.P;
  if (o.t === 'wnew') addWeapon(o.id, o.id === P.ch.weapon2 ? 1 : 0);
  if (o.t === 'wup') P.weapons.find(w => w.id === o.id).lv++;
  if (o.t === 'pnew' || o.t === 'pup') P.passives[o.id] = (P.passives[o.id] || 0) + 1;
  if (o.t === 'evo') {
    const w = P.weapons.find(w => w.id === o.id), col = wColor(o.id, ++w.evo); R.st.evolves++;
    banner(wName(o.id, w.evo).toUpperCase() + '!', 'Technique evolved ' + '★'.repeat(w.evo), col);
    ring(P.x, P.y, 10, 400, .7, col, 16); burst(P.x, P.y, 40, col, 360); R.flash = .4; shake(12); Sound.sfx.transform();
  }
  if (o.t === 'heal') P.hp = P.s.maxHp;
  if (o.t === 'zeni') { R.zeni += 50; R.st.zeni += 50; }
  computeStats();
}

// ---------------------------------------------------------------- main update
function update(dt) {
  const R = G.R;
  if (R.tfx && (R.tfx.t -= dt) <= 0) R.tfx = null;
  if (R.cutin && (R.cutin.t -= dt) <= 0) R.cutin = null;
  R.flash -= dt; // real time: in slow motion a lingering flash would hide the transformation
  if (R.intro) { R.intro.t -= dt; if (R.intro.t <= 0) R.intro = null; updateCamera(dt, R.intro ? R.intro.b : camTarget()); return; }
  if (R.clash) { updateClash(dt); updateFx(dt); return; }
  if (R.slowT > 0) { R.slowT -= dt; dt *= .3; }
  R.t += dt;
  pollPads();
  for (const P of R.PS) {
    if (P.choosing) { P.moving = 0; P.inv = Math.max(P.inv, .2); } // picking a power online: frozen but safe
    else if (P.ctl === 'net') NET.moveRemote(P, dt);
    else if (!P.down) moveBy(P, readMove(P), dt);
    else P.moving = 0;
    P.inv -= dt; P.shieldT -= dt;
    if (!P.down) P.hp = Math.min(P.s.maxHp, P.hp + P.s.regen * dt);
  }
  if (G.coop) keepTogether();
  reviveCheck(dt);
  if (R.ended) { R.endT -= dt; if (R.endT <= 0) return endRun(true); }
  buildGrid();
  updateSpawns(dt);
  updateWeapons(dt);
  updateTech(dt);
  updateProj(dt);
  updateEnemies(dt);
  R.enemies = R.enemies.filter(e => !e.dead);
  updatePickups(dt);
  updateFx(dt);
  R.P = R.me;
  updateCamera(dt, camTarget());
  // offline, level-ups pause the fight; online the others keep playing while one fighter picks
  const online = R.PS.some(p => p.ctl === 'net');
  for (const L of R.PS) {
    if (L.pendingLv <= 0 || L.gone || L.choosing || R.ended || G.state !== 'play' || (online && (L.ctl === 'net' ? NET.offer : UI.levelOpts))) continue;
    if (online) L.choosing = 1; else G.state = 'levelup';
    R.P = L; Sound.sfx.level();
    const opts = levelOptions(L.chest); L.chest = 0;
    L.ctl === 'net' ? NET.offerLevel(L, opts) : UI.levelUp(opts, L);
    if (!online) break;
    R.P = R.me;
  }
}

function moveBy(P, [mx, my], dt) {
  const ml = Math.hypot(mx, my);
  P.moving = ml > .1;
  if (P.moving) { if (ml > 1) { mx /= ml; my /= ml; } const sp = spdOf(P); P.x += mx * sp * dt; P.y += my * sp * dt; P.dir = {x: mx / (ml > 1 ? 1 : ml), y: my / (ml > 1 ? 1 : ml)}; if (Math.abs(mx) > .1) P.face = mx < 0 ? -1 : 1; P.anim += dt * 9; }
}

// Controls. Solo: WASD/arrows, drag, first gamepad. Co-op: P1 = WASD, left half of the screen, second gamepad;
// P2 = arrows, right half of the screen, first gamepad.
function readMove(P) {
  const k = G.keys, c = P.ctl; let mx = 0, my = 0;
  if (c !== 'p2') { if (k.KeyW) my--; if (k.KeyS) my++; if (k.KeyA) mx--; if (k.KeyD) mx++; }
  if (c !== 'p1') { if (k.ArrowUp) my--; if (k.ArrowDown) my++; if (k.ArrowLeft) mx--; if (k.ArrowRight) mx++; }
  const pad = G.pads[c === 'p1' ? 1 : 0];
  if (pad && Math.hypot(pad.x, pad.y) > .25) { mx = pad.x; my = pad.y; }
  const j = c === 'p2' ? G.joy2 : G.joy;
  if (j && j.active) { mx = j.dx; my = j.dy; }
  return [mx, my];
}
G.pads = []; G.padBtn = [];
function pollPads() { // gamepads: stick moves, A = ultimate, B/X = transform, Start = pause
  const list = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  G.pads = list.map((g, i) => {
    const b = g.buttons.map(x => x.pressed), was = G.padBtn[i] || [];
    G.padBtn[i] = b;
    const P = G.R.PS.find(p => p.ctl === (G.coop ? (i ? 'p1' : 'p2') : i ? '-' : 'solo'));
    if (P) { if (b[0] && !was[0]) act('ul', P); if ((b[1] && !was[1]) || (b[2] && !was[2])) act('tf', P); }
    if (b[9] && !was[9] && G.state === 'play') UI.pause();
    return {x: g.axes[0] || 0, y: g.axes[1] || 0};
  });
}
// Every ultimate/transform input goes through here: an online guest asks the host instead
function act(kind, P) {
  if (!G.R) return;
  if (G.R.guest) return NET.guestAct(kind);
  kind === 'ul' ? tryUltimate(P) : tryTransform(P);
}
// Same-device co-op shares one screen: fighters can't drift further apart than it shows
function keepTogether() {
  const [a, b] = G.R.PS, lim = {x: W / ZOOM - 110, y: H / ZOOM - 150};
  for (const k of ['x', 'y']) {
    const d = b[k] - a[k];
    if (Math.abs(d) > lim[k]) { const c = (a[k] + b[k]) / 2, h = Math.sign(d) * lim[k] / 2; a[k] = c - h; b[k] = c + h; }
  }
}
function camTarget() {
  const R = G.R;
  if (G.coop) { const [a, b] = R.PS; return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; }
  return R.me;
}

function updateFx(dt) {
  const R = G.R;
  for (const p of R.parts) { p.life -= dt; if (p.suck) { p.x = lerp(p.x, p.tx, dt * 6); p.y = lerp(p.y, p.ty, dt * 6); } else { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .93; p.vy *= .93; } }
  R.parts = R.parts.filter(p => p.life > 0);
  for (const f of R.fx) {
    f.life -= dt;
    if (f.k === 'wave') { f.r = f.R * (1 - f.life / f.max); for (const P of R.PS) if (!f.hit.has(P) && Math.abs(Math.hypot(P.x - f.x, P.y - f.y) - f.r) < 22) { f.hit.add(P); hurtPlayer(P, f.dmg); } }
    if (f.k === 'nova') { R.P = f.o || R.P; f.r = f.R * (1 - f.life / f.max); hurtArea(f.x, f.y, f.r, f.dmg, 300, f.hit); }
    if (f.k === 'donut') updateDonut(f);
  }
  R.fx = R.fx.filter(f => f.life > 0);
  for (const t of R.texts) { t.life -= dt; t.y -= 40 * dt; }
  R.texts = R.texts.filter(t => t.life > 0);
  // aura particles while transformed
  for (const P of R.PS) { const f = P.ch.forms[P.form]; if (f.aura && !P.down && Math.random() < .7) R.parts.push({x: P.x + rand(-14, 14), y: P.y + rand(0, 20), vx: rand(-10, 10), vy: rand(-140, -60), life: .5, max: .5, sz: rand(1.5, 3), col: f.aura}); }
  R.shake *= Math.pow(.02, dt); R.hurtFlash -= dt;
  if (R.banner) { R.banner.t -= dt; if (R.banner.t <= 0) R.banner = null; }
}

function updateCamera(dt, tgt) {
  const c = G.R.cam;
  c.x = lerp(c.x, tgt.x, Math.min(1, dt * 8)); c.y = lerp(c.y, tgt.y, Math.min(1, dt * 8));
}

function endRun(victory) {
  const R = G.R;
  if (G.state === 'result') return;
  G.state = 'result';
  victory ? Sound.sfx.win() : Sound.sfx.lose();
  Sound.music('menu');
  const timeBonus = Math.round(R.t / 60 * 25 * R.diff.reward), winBonus = victory ? Math.round(400 * (R.mapIdx + 1) * R.diff.reward) : 0;
  const zeni = R.zeni + timeBonus + winBonus;
  const cxp = R.kills + Math.round(R.t * 2) + R.st.bosses * 150 + (victory ? 500 : 0);
  const ids = [...new Set(R.PS.filter(p => p.ctl !== 'net').map(p => p.ch.id))], before = ids.map(id => charLevel(id).lv);
  SAVE.zeni += zeni; ids.forEach(id => SAVE.charXp[id] = (SAVE.charXp[id] || 0) + cxp);
  const S = SAVE.stats;
  S.kills += R.kills; S.bosses += R.st.bosses; S.runs++; S.time += R.t; S.evolves += R.st.evolves; S.transforms += R.st.transforms; S.ults += R.st.ults;
  S.zeni += zeni; S.levels += R.st.levels; S.bestLevel = Math.max(S.bestLevel, R.me.lvl);
  R.found.items.forEach(it => SAVE.items.push(it));
  R.found.balls.forEach(n => SAVE.dballs[n] = 1);
  if (victory) { SAVE.clears[R.map.id] = SAVE.clears[R.map.id] || {}; SAVE.clears[R.map.id][R.diff.id] = 1; }
  const prog = {kills: R.kills, bosses: R.st.bosses, time: R.t / 60, transforms: R.st.transforms, ults: R.st.ults, zeni, evolves: R.st.evolves, levels: R.st.levels};
  dailyMissions().forEach(m => m.progress = Math.min(m.n, m.progress + (prog[m.k] || 0)));
  persist();
  if (R.PS.some(p => p.ctl === 'net')) NET.sendEnd(victory);
  UI.result({victory, R, zeni, timeBonus, winBonus, cxp, lvUp: ids.some((id, i) => charLevel(id).lv > before[i])});
}

// ---------------------------------------------------------------- rendering
function render(now) {
  const t = now / 1000;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G.state === 'menu' || !G.R) return renderMenuScene(t);
  const R = G.R, P = R.me, cam = R.cam;
  let zoom = ZOOM;
  if (R.intro) zoom *= 1 + .25 * Math.sin(Math.PI * Math.min(1, (R.intro.max - R.intro.t) / R.intro.max));
  if (R.tfx) zoom *= 1 + .1 * Math.sin(Math.PI * clamp(1 - R.tfx.t / R.tfx.max, 0, 1));
  const sx = (Math.random() - .5) * R.shake, sy = (Math.random() - .5) * R.shake;
  ctx.save();
  ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(zoom, zoom); ctx.translate(-cam.x, -cam.y);
  const vw = W / 2 / zoom + 80, vh = H / 2 / zoom + 80;
  const inView = (x, y, m = 0) => Math.abs(x - cam.x) < vw + m && Math.abs(y - cam.y) < vh + m;
  drawGround(R.map, cam.x, cam.y, vw, vh);

  // gems & pickups
  for (const g of R.gems) {
    if (!inView(g.x, g.y)) continue;
    const col = g.v >= 20 ? '#ff4a6a' : g.v >= 5 ? '#5aff7a' : '#5ab8ff';
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(g.x, g.y - 6); ctx.lineTo(g.x + 4, g.y); ctx.lineTo(g.x, g.y + 6); ctx.lineTo(g.x - 4, g.y); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(g.x - 1, g.y - 3, 2, 3);
  }
  for (const p of R.pickups) drawPickup(p, t);

  // shadows
  ctx.fillStyle = 'rgba(0,0,0,.25)'; // shadows under the feet
  for (const e of R.enemies) if (inView(e.x, e.y)) { const sc = (e.def.look.scale || 1) * SPR_SCALE; ctx.beginPath(); ctx.ellipse(e.x, e.y + FOOT * sc, 14 * sc, 4.5 * sc, 0, 0, TAU); ctx.fill(); }
  for (const Q of R.PS) { const sc = pScale(Q); ctx.beginPath(); ctx.ellipse(Q.x, Q.y + FOOT * sc, 14 * sc, 4.5 * sc, 0, 0, TAU); ctx.fill(); }

  // boss telegraphs
  const b = R.boss;
  if (b && b.mode === 'tele') drawTelegraph(b);
  for (const f of R.fx) if (f.k === 'wave') { ctx.strokeStyle = rgba(f.col, .8); ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke(); }

  if (R.tfx) drawTransformFx(R.tfx.P, clamp(1 - R.tfx.t / R.tfx.max, 0, 1), t, R.tfx.P.ch.forms[R.tfx.P.form].aura || '#ffffff'); // behind the fighter, who stays in view
  // entities sorted by y
  const list = R.enemies.filter(e => inView(e.x, e.y, 60));
  list.push(...R.PS); list.sort((a, c) => a.y - c.y);
  for (const e of list) {
    if (R.PS.includes(e)) { drawPlayer(e, t); continue; }
    if (e.boss) drawAura(ctx, e.x, e.y, e.def.color, t, e.def.look.scale * SPR_SCALE, b && b.hp < b.maxHp * .3);
    const key = (e.boss ? 'B' : 'E') + e.id, L = e.def.look;
    const fl = e.flash > 0 || (e.state === 1 && Math.floor(t * 12) % 2) || (e.state === 3 && Math.floor(t * 16) % 2);
    drawSprite(ctx, sprite(key, L, fl ? 'w' : Math.floor(e.frame) % 4), e.x, e.y, e.face < 0);
    if (e.bomber && !fl) { ctx.fillStyle = 'rgba(255,60,30,.35)'; ctx.beginPath(); ctx.arc(e.x, e.y - 12, 8, 0, TAU); ctx.fill(); }
    if (!e.boss && e.hp < e.maxHp && e.maxHp > 60) { ctx.fillStyle = '#300'; ctx.fillRect(e.x - 14, e.y - e.r - 26, 28, 3); ctx.fillStyle = e.def.elite ? '#ff3a8a' : '#f44'; ctx.fillRect(e.x - 14, e.y - e.r - 26, 28 * e.hp / e.maxHp, 3); }
    if (e.stun > 0 && !R.freezeT) for (let i = 0; i < 3; i++) { const a = t * 5 + i * TAU / 3; drawSpark(ctx, e.x + Math.cos(a) * 12, e.y - e.r - 14 + Math.sin(a) * 4, 5, .9, '#fff27a'); }
  }
  // fighter HP bars, co-op tags and revive progress
  for (const Q of R.PS) {
    const hy = Q.y + (FOOT + 2) * pScale(Q) + 4, k = Math.max(0, Q.hp / Q.s.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(Q.x - 20, hy, 40, 5);
    ctx.fillStyle = k < .3 ? '#ff3a3a' : '#5aff6a'; ctx.fillRect(Q.x - 20, hy, 40 * k, 5);
    if (R.PS.length > 1) txt(tagOf(Q), Q.x, Q.y - 58 * pScale(Q), 13, Q.n ? '#9ad8ff' : '#ffe14d', 'center');
    if (Q.down) { txt(Q.gone ? 'LEFT' : 'REVIVE!', Q.x, Q.y - 70 * pScale(Q), 15, '#ff6a6a', 'center'); ctx.strokeStyle = '#6aff6a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(Q.x, Q.y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * Q.rev / 3); ctx.stroke(); }
  }

  drawTech(t);
  ctx.globalCompositeOperation = 'lighter';
  // orbiting discs
  for (const Q of R.PS) if (!Q.down) for (const [a0, n, len, sz, col] of discsOf(Q)) for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n; drawDisc(Q.x + Math.cos(a) * len, Q.y + Math.sin(a) * len, sz, col, t); }
  for (const bm of R.beams) drawBeam(bm, t);
  if (b && b.beam) drawBeam({x: b.x, y: b.y, ang: b.beam.ang, len: b.beam.len, w: b.beam.w, life: b.beam.life, max: 1.2, col: b.def.color, core: '#fff'}, t);
  if (R.clash) drawClash(t);
  for (const p of R.proj) drawProj(p, t);
  for (const e of R.eb) if (inView(e.x, e.y)) drawGlow(ctx, e.x, e.y, e.r * 2, e.col);
  for (const f of R.fx) drawFx(f, t);
  for (const p of R.parts) { if (!inView(p.x, p.y)) continue; ctx.globalAlpha = Math.max(0, p.life / p.max); drawGlow(ctx, p.x, p.y, p.sz * 1.6, p.col); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  // ghosts (afterimages)
  for (const f of R.fx) if (f.k === 'ghost') drawSprite(ctx, f.s, f.x, f.y, !!f.flip, f.life / f.max * .6);
  // damage numbers
  ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  for (const tx of R.texts) {
    ctx.globalAlpha = Math.min(1, tx.life / tx.max * 2);
    ctx.font = `${tx.sz}px Bangers, Impact, sans-serif`;
    ctx.strokeText(tx.v, tx.x, tx.y); ctx.fillStyle = tx.col; ctx.fillText(tx.v, tx.x, tx.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // screen overlays
  if (R.freezeT > 0) { ctx.fillStyle = 'rgba(140,110,255,.16)'; ctx.fillRect(0, 0, W, H); }
  if (R.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(.8, R.flash)})`; ctx.fillRect(0, 0, W, H); }
  if (R.hurtFlash > 0) { const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .7); g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,0,0,${R.hurtFlash})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  vignette();
  if (P.hp / P.s.maxHp < .25) { const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .75); g.addColorStop(0, 'rgba(120,0,0,0)'); g.addColorStop(1, `rgba(160,0,0,${.25 + .15 * Math.sin(t * 6)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  drawHUD(t);
  if (R.cutin) drawCutin(R.cutin);
  if (R.intro) drawIntro(R.intro, t);
}

const pScale = Q => (lookFor(Q.ch.id, Q.form).scale || 1) * SPR_SCALE;
function tagOf(Q) { return G.coop ? 'P' + (Q.n + 1) : Q === G.R.me ? 'YOU' : 'ALLY'; }
function drawPlayer(Q, t) {
  const tf = G.R.tfx && G.R.tfx.P === Q ? G.R.tfx : null, k = tf ? 1 - tf.t / tf.max : 0;
  const fi = tf && k < .55 && Math.floor(t * 14) % 2 ? tf.from : Q.form, L = lookFor(Q.ch.id, fi), form = Q.ch.forms[fi], sc = (L.scale || 1);
  const walk = Q.moving ? Math.floor(Q.anim) % 4 : 's', posing = Q.poseT > 0 && Q.pose && !Q.down;
  const fr = tf ? 'c' : posing ? 'a' + Q.pose + ':' + walk : Q.moving ? walk : 'i', bob = fr === 'i' ? Math.sin(t * 3 + Q.n) * sc : 0;
  if (Q.kk > 0 && !Q.down) drawAura(ctx, Q.x, Q.y, '#ff2a2a', t, sc * 1.1, 0, 1, 'kaioken');
  if (form.aura && !Q.down) drawAura(ctx, Q.x, Q.y, form.aura, t, sc, form.bolt, tf ? 1 + .4 * Math.sin(Math.PI * k) : 1, form.auraStyle);
  drawSprite(ctx, sprite(Q.ch.id + fi, L, fr), Q.x, Q.y + bob, Q.face < 0, Q.down ? .35 : Q.inv > 0 && !tf && Math.floor(t * 20) % 2 ? .5 : 1);
  if (posing && KI_POSES.has(Q.pose)) { // ki gathering in the casting hand
    const h = poseHand(L, Q.pose), z = sc * SPR_SCALE;
    ctx.globalCompositeOperation = 'lighter'; drawGlow(ctx, Q.x + h[0] * z * Q.face, Q.y + h[1] * z, (6 + 2 * Math.sin(t * 30)) * sc, Q.poseCol); ctx.globalCompositeOperation = 'source-over';
  }
  if (Q.ch.passive.id === 'shield' && Q.shieldT <= 0 && !Q.down) { ctx.strokeStyle = 'rgba(90,255,200,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(Q.x, Q.y, 26, 0, TAU); ctx.stroke(); }
}
// Orbiting discs per fighter: [angle, count, radius, size, color, spin]; an online guest gets them ready-made
function discsOf(Q) {
  if (Q.discs) return Q.discs;
  const out = [];
  for (const w of Q.weapons) { if (WEAPONS[w.id].type !== 'orbit') continue; const s = wstats(w, Q); if (w.on > 0 || s.flags.perm) out.push([w.ang, s.amount, s.len, s.size, s.color, s.speed]); }
  return out;
}

function drawGround(map, cx, cy, vw, vh) {
  ctx.fillStyle = groundPattern(ctx, map);
  ctx.fillRect(cx - vw, cy - vh, vw * 2, vh * 2);
  const CH = 360, x0 = Math.floor((cx - vw) / CH), x1 = Math.floor((cx + vw) / CH), y0 = Math.floor((cy - vh - 60) / CH), y1 = Math.floor((cy + vh + 60) / CH);
  for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
    const n = 1 + Math.floor(hashRand(gx, gy, 1) * 3);
    for (let i = 0; i < n; i++) {
      const type = map.deco[Math.floor(hashRand(gx, gy, i + 10) * map.deco.length)];
      const x = gx * CH + hashRand(gx, gy, i + 20) * CH, y = gy * CH + hashRand(gx, gy, i + 30) * CH;
      ctx.drawImage(decoSprite(type), x - 60, y - 80, 120, 120);
    }
  }
}

function drawPickup(p, t) {
  const bob = Math.sin(t * 4 + p.x) * 3;
  if (p.kind === 'coin') { ctx.fillStyle = '#ffcc2a'; ctx.strokeStyle = '#8a5a0a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y + bob, 6 * Math.abs(Math.cos(t * 3 + p.x)) + 1, 6, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
  else if (p.kind === 'senzu') { ctx.fillStyle = '#6ad84a'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y + bob, 5, 8, .5, 0, TAU); ctx.fill(); ctx.stroke(); }
  else if (p.kind === 'radar') { ctx.fillStyle = '#e8e8e8'; ctx.strokeStyle = OUT; ctx.beginPath(); ctx.arc(p.x, p.y + bob, 9, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#3ad86a'; ctx.beginPath(); ctx.arc(p.x, p.y + bob, 6, 0, TAU); ctx.fill(); ctx.fillStyle = '#ff3a3a'; ctx.fillRect(p.x - 1 + Math.sin(t * 5) * 3, p.y + bob - 1, 2, 2); }
  else if (p.kind === 'ball') drawDragonBall(ctx, p.x, p.y + bob, 12, p.n + 1, t);
  else if (p.kind === 'chest') {
    drawAura(ctx, p.x, p.y + 10, '#ffe14d', t, .55);
    ctx.fillStyle = '#f4f4f4'; ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(p.x - 10, p.y - 16 + bob, 20, 30, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8c35a'; ctx.fillRect(p.x - 10, p.y - 3 + bob, 20, 4); ctx.font = 'bold 8px sans-serif'; ctx.fillStyle = '#3a5ab8'; ctx.textAlign = 'center'; ctx.fillText('CC', p.x, p.y - 6 + bob);
  }
}

function drawDragonBall(c, x, y, r, stars, t = 0) {
  const g = c.createRadialGradient(x - r * .3, y - r * .3, 1, x, y, r);
  g.addColorStop(0, '#fff6c0'); g.addColorStop(.35, '#ffb42a'); g.addColorStop(1, '#d86a0a');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.fillStyle = '#d8201a';
  for (let i = 0; i < stars; i++) {
    const a = i / stars * TAU, sr = stars > 1 ? r * .38 : 0, cx = x + Math.cos(a) * sr, cy = y + Math.sin(a) * sr, s = r * .2;
    c.beginPath(); for (let k = 0; k < 10; k++) { const aa = k / 10 * TAU - Math.PI / 2, rr = k % 2 ? s * .45 : s; c.lineTo(cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr); } c.fill();
  }
}

function drawTelegraph(b) {
  const a = b.atk, k = clamp(1 - b.t / .75, 0, 1);
  ctx.save();
  if (a === 'beam' || a === 'dash') {
    ctx.strokeStyle = `rgba(255,40,40,${.25 + .4 * k})`; ctx.lineWidth = a === 'beam' ? 52 * k : 24; ctx.setLineDash(a === 'dash' ? [14, 10] : []);
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + Math.cos(b.lock) * (a === 'beam' ? 1000 : 400), b.y + Math.sin(b.lock) * (a === 'beam' ? 1000 : 400)); ctx.stroke();
  } else if (a === 'shockwave') { ctx.strokeStyle = 'rgba(255,40,40,.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(b.x, b.y, 360 * k, 0, TAU); ctx.stroke(); }
  else { ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 70 * k + 10); g.addColorStop(0, rgba(b.def.color, .8)); g.addColorStop(1, rgba(b.def.color, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, 80, 0, TAU); ctx.fill(); }
  ctx.restore();
  if (a === 'beam' && G.R.PS.some(p => p.ctl !== 'net' && p.ult >= 100)) { ctx.font = '18px Bangers, Impact'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeText('ULTIMATE READY: PRESS SPACE TO CLASH!', b.x, b.y - 80); ctx.fillText('ULTIMATE READY: PRESS SPACE TO CLASH!', b.x, b.y - 80); }
}

function drawBeam(bm, t) {
  const grow = Math.min(1, (bm.max - bm.life) / .12), fade = Math.min(1, bm.life / .15), len = bm.len * grow;
  const w = bm.w * fade * (1 + .08 * Math.sin(t * 50));
  ctx.save(); ctx.translate(bm.x, bm.y); ctx.rotate(bm.ang); ctx.translate(16, 0); // starts at the hands, so the caster stays visible
  const g = ctx.createLinearGradient(0, -w, 0, w);
  g.addColorStop(0, rgba(bm.col, 0)); g.addColorStop(.3, rgba(bm.col, .7)); g.addColorStop(.5, bm.core); g.addColorStop(.7, rgba(bm.col, .7)); g.addColorStop(1, rgba(bm.col, 0));
  ctx.fillStyle = g; ctx.fillRect(0, -w, len, w * 2);
  ctx.fillStyle = bm.core; ctx.fillRect(0, -w * .18, len, w * .36);
  if (bm.spiral) { ctx.strokeStyle = bm.col; ctx.lineWidth = 3; ctx.beginPath(); for (let x = 0; x < len; x += 6) { const y = Math.sin(x * .08 - t * 30) * w * 1.3; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); }
  const mr = Math.min(w * 1.6, 24 + w * .6), rg = ctx.createRadialGradient(0, 0, 0, 0, 0, mr); rg.addColorStop(0, '#fff'); rg.addColorStop(.5, rgba(bm.col, .8)); rg.addColorStop(1, rgba(bm.col, 0));
  ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, mr, 0, TAU); ctx.fill();
  drawGlow(ctx, len, 0, w * 1.1, bm.col); // the beam's head
  if (bm.dark) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(24,4,22,.85)'; ctx.fillRect(w * .5, -w * .22, len - w * .5, w * .44); }
  ctx.restore();
}

function drawDisc(x, y, r, col, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(t * 20);
  ctx.fillStyle = rgba(col, .5); ctx.beginPath(); ctx.ellipse(0, 0, r * 1.3, r * .45, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 0, r * .9, r * .2, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawProj(p, t) {
  if (TECH_PROJ_DRAW[p.k]) return TECH_PROJ_DRAW[p.k](p, t);
  if (p.k === 'bolt') { ctx.strokeStyle = p.col; ctx.lineWidth = p.r * 1.4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = p.r * .5; ctx.stroke(); return; }
  if (p.k === 'saucer') return drawDisc(p.x, p.y, p.r, p.col, t);
  if (p.k === 'dragon') {
    ctx.lineCap = 'round';
    for (let i = 2; i < p.trail.length; i += 2) { const k = i / p.trail.length; ctx.strokeStyle = rgba(p.col, k * .8); ctx.lineWidth = p.r * k * 1.4; ctx.beginPath(); ctx.moveTo(p.trail[i - 2], p.trail[i - 1] + Math.sin(i + t * 20) * 4); ctx.lineTo(p.trail[i], p.trail[i + 1] + Math.sin(i + 2 + t * 20) * 4); ctx.stroke(); }
    const a = Math.atan2(p.vy, p.vx);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.fillStyle = p.col; ctx.beginPath(); ctx.moveTo(p.r * 1.6, 0); ctx.lineTo(0, -p.r); ctx.lineTo(-p.r * .4, -p.r * 1.5); ctx.lineTo(-p.r * .2, 0); ctx.lineTo(-p.r * .4, p.r * 1.5); ctx.lineTo(0, p.r); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.r * .6, -p.r * .35, p.r * .15, 0, TAU); ctx.fill();
    ctx.restore(); return;
  }
  const r = p.k === 'bomb' || p.k === 'meteor' ? p.r * (1 + .05 * Math.sin(t * 20)) : p.r;
  if (p.k === 'bomb' && !p.dark) { // a see-through sphere with a crisp rim, so a big bomb never whites out the screen
    ctx.globalAlpha = .5; drawGlow(ctx, p.x, p.y, r * 1.3, p.col); ctx.globalAlpha = 1;
    ctx.save(); ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createRadialGradient(p.x - r * .3, p.y - r * .3, r * .08, p.x, p.y, r);
    g.addColorStop(0, 'rgba(255,255,255,.8)'); g.addColorStop(.55, rgba(p.col, .42)); g.addColorStop(1, rgba(p.col, .22));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    ctx.lineWidth = Math.max(2, r * .05); ctx.strokeStyle = rgba(p.col, .9); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1.5, r * .025);
    for (let i = 0; i < 3; i++) { const a = t * 2.4 + i * 2.1; ctx.beginPath(); ctx.arc(p.x, p.y, r * (.42 + i * .17), a, a + 1.3); ctx.stroke(); }
    ctx.restore(); return;
  }
  drawGlow(ctx, p.x, p.y, r * 1.9, p.col);
  if (p.dark) { ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(30,6,20,.9)'; ctx.beginPath(); ctx.arc(p.x, p.y, r * .62, 0, TAU); ctx.fill(); ctx.strokeStyle = rgba(p.col, .9); ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
  else if (p.k === 'bomb' || p.k === 'meteor' || p.k === 'orb') { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(p.x, p.y, r * .5, 0, TAU); ctx.fill(); }
}

function drawFx(f, t) {
  const k = clamp(f.life / f.max, 0, 1);
  drawTechFx(f, t);
  if (f.k === 'ring') { const r = lerp(f.r1, f.r0, k); ctx.strokeStyle = rgba(f.col, k); ctx.lineWidth = f.w * k + 1; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.stroke(); }
  if (f.k === 'flashball') { const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r); g.addColorStop(0, `rgba(255,255,255,${k})`); g.addColorStop(1, rgba(f.col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill(); }
  if (f.k === 'line') { ctx.strokeStyle = rgba('#9af0ff', k); ctx.lineWidth = 4 * k; ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke(); }
  if (f.k === 'slash') { ctx.strokeStyle = rgba(f.col, k); ctx.lineWidth = 16 * k + 2; ctx.beginPath(); const sweep = (1 - k) * f.half * 2; ctx.arc(f.x, f.y, f.r * .8, f.ang - f.half, f.ang - f.half + Math.max(.2, sweep)); ctx.stroke(); ctx.strokeStyle = `rgba(255,255,255,${k})`; ctx.lineWidth = 3; ctx.stroke(); }
  if (f.k === 'spark') drawSpark(ctx, f.x, f.y, f.r * (1.3 - .6 * k), k, f.col);
  if (f.k === 'nova') { const g = ctx.createRadialGradient(f.x, f.y, f.r * .7, f.x, f.y, f.r); g.addColorStop(0, rgba(f.col, 0)); g.addColorStop(.85, rgba(f.col, .55 * k + .2)); g.addColorStop(1, rgba('#ffffff', .8 * k)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill(); }
}

function drawClash(t) {
  const R = G.R, c = R.clash, P = c.p, b = c.b, k = (c.v + 1) / 2;
  const mx = lerp(P.x, b.x, k), my = lerp(P.y, b.y, k), a = Math.atan2(b.y - P.y, b.x - P.x), d = Math.hypot(b.x - P.x, b.y - P.y);
  drawBeam({x: P.x, y: P.y, ang: a, len: d * k, w: 50, life: 1, max: 1, col: P.ch.ult.color, core: '#fff'}, t);
  drawBeam({x: b.x, y: b.y, ang: a + Math.PI, len: d * (1 - k), w: 50, life: 1, max: 1, col: b.def.color, core: '#fff'}, t);
  const g = ctx.createRadialGradient(mx, my, 0, mx, my, 90 + Math.sin(t * 30) * 10);
  g.addColorStop(0, '#fff'); g.addColorStop(.4, rgba(P.ch.ult.color, .8)); g.addColorStop(1, rgba(b.def.color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mx, my, 100, 0, TAU); ctx.fill();
}

function bar(x, y, w, h, v, col, bg = 'rgba(0,0,0,.55)') {
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  if (v > 0) { ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x, y, Math.max(h, w * Math.min(1, v)), h, h / 2); ctx.fill(); }
}
function txt(s, x, y, size, col = '#fff', align = 'left') {
  ctx.font = `${size}px Bangers, Impact, sans-serif`; ctx.textAlign = align;
  ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = '#000'; ctx.strokeText(s, x, y); ctx.fillStyle = col; ctx.fillText(s, x, y);
}

const TOUCH = matchMedia('(pointer: coarse)').matches;
let VIG = null;
function vignette() { // cached at half resolution; the gradient is smooth anyway
  if (!VIG || VIG.w !== W || VIG.h !== H) {
    const c = document.createElement('canvas'), w = c.width = Math.ceil(W / 2), h = c.height = Math.ceil(H / 2), x = c.getContext('2d');
    const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .38, w / 2, h / 2, Math.hypot(w, h) / 2);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(12,0,30,.5)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    VIG = {c, w: W, h: H};
  }
  ctx.drawImage(VIG.c, 0, 0, W, H);
}

function drawHUD(t) {
  const R = G.R, me = R.me, duo = R.PS.length > 1, others = R.PS.filter(p => p !== me);
  // XP bars, timer, kills, Zeni
  const xg = ctx.createLinearGradient(0, 0, W, 0); xg.addColorStop(0, '#2a6aff'); xg.addColorStop(1, '#5af0ff');
  const xpBar = (P, x, w) => { bar(x, 8, w, 12, P.xp / P.xpNext, xg); ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, 8, w, 12, 6); ctx.stroke(); };
  const mm = Math.floor(R.t / 60), ss = Math.floor(R.t % 60);
  txt(`${mm}:${String(ss).padStart(2, '0')}`, W / 2, 50, 30, '#fff', 'center');
  if (duo) {
    const all = [me, ...others], n = all.length, bw = (W - 8 * (n + 1)) / n;
    all.forEach((P, i) => xpBar(P, 8 + i * (bw + 8), bw));
    txt(`${tagOf(me)} LV ${me.lvl}`, 14, 42, 20, '#ffe14d'); // the middle of the row belongs to the timer, so allies share the right label
    txt(n > 2 ? `ALLIES LV ${others.map(p => p.lvl).join(' · ')}` : `LV ${others[0].lvl} ${tagOf(others[0])}`, W - 14, 42, n > 2 ? 17 : 20, '#9ad8ff', 'right');
    txt('KO ' + R.kills, W / 2 - 8, 70, 16, '#ff9a9a', 'right'); txt('Z ' + R.zeni, W / 2 + 8, 70, 16, '#ffd23a');
  } else {
    xpBar(me, 8, W - 16); txt('LV ' + me.lvl, 14, 42, 22, '#ffe14d');
    txt('KO ' + R.kills, W / 2, 70, 16, '#ff9a9a', 'center'); txt('Z ' + R.zeni, W - 14, 42, 20, '#ffd23a', 'right');
  }
  techRow(me, 0); others.forEach((Q, i) => techRow(Q, i + 1));
  // boss bar
  const b = R.boss;
  if (b && !R.intro) {
    const bw = Math.min(520, W - 40), by = W < 900 ? 136 : 94;
    txt(b.def.name.toUpperCase(), W / 2, by - 6, 20, b.def.color, 'center');
    bar(W / 2 - bw / 2, by, bw, 14, b.hp / b.maxHp, b.hp < b.maxHp * .3 ? '#ff3a3a' : '#ff8a2a');
    ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(W / 2 - bw / 2, by, bw, 14, 7); ctx.stroke();
  }
  fighterPanel(me, 0, t); others.forEach((Q, i) => fighterPanel(Q, i + 1, t));
  // banner
  if (R.banner) {
    const bn = R.banner, a = Math.min(1, bn.t * 2, (2.4 - bn.t) * 4), sc = 1 + Math.max(0, (2.2 - bn.t)) * .02;
    ctx.globalAlpha = a;
    txt(bn.text, W / 2, H * .3, Math.min(54, W / 14) * sc, bn.col, 'center');
    if (bn.sub) txt(bn.sub, W / 2, H * .3 + 30, 18, '#fff', 'center');
    ctx.globalAlpha = 1;
  }
  if (R.note) txt(R.note, W / 2, H * .62, 22, '#fff', 'center');
  if (R.clash) {
    const c = R.clash, bw = Math.min(420, W - 40);
    txt('MASH SPACE / TAP!', W / 2, H * .72, 34, Math.floor(t * 8) % 2 ? '#fff' : '#ffe14d', 'center');
    bar(W / 2 - bw / 2, H * .72 + 14, bw, 16, 1, R.boss ? R.boss.def.color : c.b.def.color);
    bar(W / 2 - bw / 2, H * .72 + 14, bw * (c.v + 1) / 2, 16, 1, c.p.ch.ult.color, 'rgba(0,0,0,0)');
  }
}


// Techniques with cooldown sweeps, then passives; partners' rows sit top-right, left of the pause button (a second one below)
function techRow(P, right) {
  const small = G.R.PS.length > 1 && W < 700, S = small ? 26 : 34, gap = small ? 4 : 5, y = 52 + (right > 1 ? S + 36 : 0);
  let x = right ? W - 64 - P.weapons.length * (S + gap) + gap : 12;
  for (const w of P.weapons) {
    const d = WEAPONS[w.id], cx = x + S / 2, cy = y + S / 2;
    ctx.drawImage(abilityIcon(w.id, 68), x, y, S, S);
    const active = d.type === 'orbit' && (w.on > 0 || d.evo.st.slice(0, w.evo).some(st => st.flags && st.flags.perm)), k = active ? 0 : clamp(w.t / (w.cd || 1), 0, 1);
    if (k > 0) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, S / 2 - 1, -Math.PI / 2, -Math.PI / 2 + k * TAU); ctx.fill(); }
    if (w.evo) { ctx.strokeStyle = wColor(w.id, w.evo); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, S / 2, 0, TAU); ctx.stroke(); }
    txt(w.evo ? '★'.repeat(w.evo) : String(w.lv), w.evo ? cx : x + S - 3, y + S + 3, small ? 11 : 13, w.evo ? '#ffe14d' : '#fff', 'center');
    x += S + gap;
  }
  const ids = Object.keys(P.passives), py = y + S + 8;
  x = right ? W - 64 - ids.length * 24 + 4 : 12;
  for (const id of ids) {
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.roundRect(x, py, 20, 20, 5); ctx.fill();
    ctx.fillStyle = PASSIVES[id].color; ctx.beginPath(); ctx.roundRect(x + 4, py + 4, 12, 12, 3); ctx.fill();
    txt(String(P.passives[id]), x + 18, py + 22, 11, '#fff', 'center');
    x += 24;
  }
}

// Fighter panel: portrait, HP, Ki and Ultimate (bottom-left for you, bottom-right for a partner)
function fighterPanel(P, right, t) {
  const form = P.ch.forms[P.form], blink = Math.floor(t * 6) % 2, mw = clamp(W - 300, 90, 210), pw = mw + 80;
  const px = right ? W - 12 - pw : 12, py = H - 80 - (TOUCH && (right || G.coop) ? 116 : 0) - (right > 1 ? 94 : 0), bx = px + 70, aura = form.aura || '#ffd23a';
  ctx.fillStyle = 'rgba(12,6,28,.65)'; ctx.beginPath(); ctx.roundRect(px, py, pw, 68, 18); ctx.fill();
  ctx.strokeStyle = rgba(aura, .55); ctx.lineWidth = 2; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.arc(px + 34, py + 34, 28, 0, TAU); ctx.clip();
  ctx.fillStyle = '#2a1c50'; ctx.fillRect(px, py, 68, 68);
  if (P.down) ctx.globalAlpha = .35;
  ctx.drawImage(portraitCanvas(P.ch.id, P.form, 48, 'bust'), px + 4, py + 4, 60, 60); ctx.restore();
  ctx.strokeStyle = aura; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(px + 34, py + 34, 28, 0, TAU); ctx.stroke();
  const hpk = Math.max(0, P.hp / P.s.maxHp), canT = P.form < P.maxForm, kiReady = canT && P.ki >= 100, ultReady = P.ult >= 100;
  const local = P.ctl !== 'net', keys = P.ctl === 'p2' ? ['/', 'ENTER'] : ['T', 'SPACE'], hint = (on, word, key) => on && local ? (TOUCH ? word + ' READY!' : `${word}! [${key}]`) : on ? word + ' READY' : word;
  bar(bx, py + 9, mw, 14, hpk, hpk < .3 ? '#ff3a3a' : '#4ae86a');
  txt(P.down ? (P.gone ? 'DISCONNECTED' : 'DOWN · REVIVE ME!') : `${Math.ceil(P.hp)} / ${P.s.maxHp}`, bx + 6, py + 21, 13, P.down ? '#ff8a8a' : '#fff');
  bar(bx, py + 29, mw, 12, canT ? P.ki / 100 : 1, canT ? (kiReady ? (blink ? '#fff' : '#ffe14d') : '#ffb43a') : '#666');
  txt(canT ? (kiReady ? hint(1, 'TRANSFORM', keys[0]) : 'KI') : 'MAX FORM', bx + 6, py + 40, 12);
  bar(bx, py + 47, mw, 12, P.ult / 100, ultReady ? (blink ? '#fff' : P.ch.ult.color) : P.ch.ult.color);
  txt(hint(ultReady, 'ULTIMATE', keys[1]), bx + 6, py + 58, 12);
  txt((G.R.PS.length > 1 ? tagOf(P) + ' · ' : '') + form.name.toUpperCase(), px + 6, py - 8, 17, aura);
}

function drawIntro(it, t) {
  const k = 1 - it.t / it.max, b = it.b, bh = H * .14 * Math.min(1, k * 5, it.t * 4);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh);
  const slide = Math.min(1, k * 4), x = lerp(-W, W / 2, 1 - Math.pow(1 - slide, 3));
  ctx.globalAlpha = Math.min(1, it.t * 3);
  txt('WARNING!', W / 2, bh + 40, 26, Math.floor(t * 8) % 2 ? '#ff3a3a' : '#fff', 'center');
  txt(b.def.name.toUpperCase(), x, H - bh - 40, Math.min(72, W / 9), b.def.color, 'center');
  txt(b.def.title, x, H - bh - 10, 20, '#fff', 'center');
  ctx.globalAlpha = 1;
}

// Menu backdrop: chosen fighter powering up over the chosen map
function renderMenuScene(t) {
  const map = MAP[SAVE.map] || MAPS[0], ch = CHAR[SAVE.selected], fi = SAVE.forms[ch.id] || 0, f = ch.forms[fi];
  const z = clamp(Math.min(W, H) / 300, 1.4, 3);
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z);
  const cx = t * 20, cy = t * 8;
  ctx.translate(-cx, -cy);
  drawGround(map, cx, cy, W / 2 / z + 80, H / 2 / z + 80);
  ctx.restore();
  ctx.fillStyle = 'rgba(10,6,20,.45)'; ctx.fillRect(0, 0, W, H);
  const px = W > 760 ? W * .72 : W / 2, py = W > 760 ? H * .55 : H * .3, s2 = z * 1.3;
  const L = lookFor(ch.id, fi), sc = +(s2 * (L.scale || 1)).toFixed(2);
  drawAura(ctx, px, py, f.aura || '#ffffff', t, 1.1 * sc, f.bolt, f.aura ? 1 : .6, f.aura && f.auraStyle);
  drawSprite(ctx, sprite('M' + ch.id + fi + '@' + sc, {...L, scale: sc}, 'i'), px, py + Math.sin(t * 2) * 3 * s2, false);
}

// ---------------------------------------------------------------- loop
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame); // scheduled first so one bad frame can't stop the loop
  const dt = clamp((now - lastT) / 1000, 0, .05); lastT = now; // rAF time can precede a lastT reset in an event handler
  if (G.R && G.R.guest) NET.guestFrame(dt); // online guest: the host simulates, this view follows
  else if (G.state === 'play') update(dt);
  if (NET.role === 'host') NET.hostFrame(now);
  render(now);
}

// ---------------------------------------------------------------- input
window.addEventListener('keydown', e => {
  G.keys[e.code] = 1;
  const R = G.R, one = R && R.PS.find(p => p.ctl === 'solo' || p.ctl === 'p1'), two = R && R.PS.find(p => p.ctl === 'p2');
  if (e.code === 'Space') { e.preventDefault(); act('ul', one); }
  if (e.code === 'KeyT' || e.code === 'KeyE') act('tf', one);
  if (two && ['Enter', 'NumpadEnter', 'Period'].includes(e.code)) { e.preventDefault(); act('ul', two); }
  if (two && ['Slash', 'ShiftRight', 'Numpad0'].includes(e.code)) act('tf', two);
  if (e.code === 'Escape' || e.code === 'KeyP') { if (G.state === 'play') UI.pause(); else if (G.state === 'pause') UI.resume(); }
});
window.addEventListener('keyup', e => { G.keys[e.code] = 0; });
window.addEventListener('blur', () => { G.keys = {}; if (G.state === 'play') UI.pause(); });

// Virtual joysticks: drag anywhere on the canvas (same-device co-op: left half moves P1, right half P2)
cv.addEventListener('pointerdown', e => {
  Sound.init();
  if (G.state !== 'play') return;
  if (G.R.clash) { act('ul', G.R.me); return; }
  const k = G.coop && e.clientX > W / 2 ? 'joy2' : 'joy';
  if (G[k]) return;
  G[k] = {active: 1, ox: e.clientX, oy: e.clientY, dx: 0, dy: 0, id: e.pointerId};
  document.getElementById(k).style.cssText = `display:block;left:${e.clientX - 50}px;top:${e.clientY - 50}px`;
});
window.addEventListener('pointermove', e => {
  for (const k of ['joy', 'joy2']) {
    const j = G[k]; if (!j || e.pointerId !== j.id) continue;
    let dx = e.clientX - j.ox, dy = e.clientY - j.oy; const d = Math.hypot(dx, dy), m = 45;
    if (d > m) { dx = dx / d * m; dy = dy / d * m; }
    j.dx = dx / m; j.dy = dy / m;
    document.querySelector('#' + k + ' i').style.transform = `translate(${dx}px,${dy}px)`;
  }
});
const endJoy = e => { for (const k of ['joy', 'joy2']) if (G[k] && e.pointerId === G[k].id) { G[k] = null; const el = document.getElementById(k); el.style.display = 'none'; el.querySelector('i').style.transform = ''; } };
window.addEventListener('pointerup', endJoy); window.addEventListener('pointercancel', endJoy);

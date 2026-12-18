// Online co-op over the artifact's live room (claude.use('room')). The host runs the whole fight; the guest moves its
// own fighter locally, streams position and button presses through its room presence, and draws the host's snapshots.
// Presence (not events) carries everything because every viewer may set it. Data from the other side is untrusted:
// it is decoded defensively and never becomes markup.
// Off Claude (e.g. on GitHub Pages) the room is P2P.room() from p2p.js: the same calls over PeerJS, joined by code.
'use strict';
const NET = {room: null, state: 'connecting', role: null, g: null, code: '', lobby: [], peers: [], mates: [], myPeer: null, spect: 0, MAX: 2,
  offer: null, oq: 0, run: 0, seq: 0, lastSend: 0, endData: null, cnt: {tf: 0, ul: 0}, pk: null, lastPr: null, lastOffer: 0, ended: 0};

// ---- compact encoding: fixed-width base64 digits; positions are offsets from a base point near the guest
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', B64I = {};
[...B64].forEach((c, i) => B64I[c] = i);
const enc = (n, w) => { let s = ''; n = Math.max(0, Math.min(Math.round(n), 64 ** w - 1)); for (let i = 0; i < w; i++) { s = B64[n & 63] + s; n = Math.floor(n / 64); } return s; };
function decN(s, i, w) { let n = 0; for (let k = 0; k < w; k++) { const v = B64I[s[i + k]]; if (v === undefined) return -1; n = n * 64 + v; } return n; }
const ang64 = a => ((Math.round(a / TAU * 64) % 64) + 64) % 64;
const num = (v, d = 0) => typeof v === 'number' && isFinite(v) ? v : d;
const int = (v, lo, hi) => Math.round(clamp(num(v, lo), lo, hi));
const EIDS = Object.keys(ENEMIES), BIDS = Object.keys(BOSSES), CIDS = CHARS.map(c => c.id), WIDS = Object.keys(WEAPONS), PIDS = Object.keys(PASSIVES);
const PKINDS = ['shot', 'bolt', 'orb', 'bomb', 'homing', 'dragon', 'saucer', 'meteor', 'sun', 'ghost', 'bounce', 'blade', 'jav', 'crescent'];
const FKINDS = ['ring', 'flashball', 'line', 'slash', 'spark', 'nova', 'wave', 'tri', 'freeze', 'clock', 'zap', 'pillar', 'donut', 'warn', 'flare', 'erase', 'xslash', 'decoy', 'clone', 'tether', 'mark'];
const POSE_IDS = Object.keys(POSES);
const PICKS = ['coin', 'senzu', 'radar', 'ball', 'chest'], MODES = ['move', 'tele', 'act'], ATKS = ['dash', 'radial', 'beam', 'spiral', 'summon', 'shockwave', 'homing', 'bigball', 'teleport', 'blades', 'rain', 'chase', 'nova', 'freeze'];
const OPT_T = ['evo', 'wup', 'wnew', 'pnew', 'pup', 'heal', 'zeni'];
// every color an attack or effect can have, so one index travels instead of a string
const PAL = [...new Set(['#ffffff', '#ffd86a', '#ff7a3a', '#ff9a3a', '#6aff6a', '#5affc8', '#9af0ff', '#bfefff', '#ffe14d', '#7ae0ff',
  ...Object.values(WEAPONS).flatMap(w => [w.color, ...w.evo.st.map(st => st.color)]), '#ff2a2a', '#4fbfff', ...CHARS.flatMap(c => [c.ult.color, ...c.forms.map(f => f.aura).filter(Boolean)]),
  ...Object.values(BOSSES).map(b => b.color), ...Object.values(ENEMIES).map(e => e.shot).filter(Boolean)])];
const PALI = Object.fromEntries(PAL.map((c, i) => [c, i])), EBC = [...new Set([...Object.values(ENEMIES).map(e => e.shot).filter(Boolean), ...Object.values(BOSSES).map(b => b.color)])];
const pal = c => PALI[c] || 0;

Object.assign(NET, {
  // Connection (called once the menus exist). The page works without it: online play just stays unavailable.
  async connect() {
    try {
      const cl = window.claude && typeof window.claude.use === 'function';
      const room = cl ? await window.claude.use('room') : typeof Peer === 'function' ? P2P.room() : null;
      if (!room) { NET.state = 'none'; return UI.netChanged(); }
      NET.room = room; NET.p2p = !cl; NET.state = 'on';
      room.onPeers(c => { NET.lobby = c.peers; UI.netChanged(); }, () => { NET.state = 'none'; UI.netChanged(); });
      UI.netChanged();
    } catch (e) { NET.state = 'none'; UI.netChanged(); }
  },
  openGames() {
    return NET.lobby.filter(p => !p.sameTab && p.presence && p.presence.mp && typeof p.presence.mp.c === 'string' && /^[A-Z0-9]{4}$/.test(p.presence.mp.c) && p.presence.mp.open)
      .map(p => ({code: p.presence.mp.c, ch: CHAR[p.presence.mp.ch] ? CHAR[p.presence.mp.ch].name : 'Fighter', map: MAP[p.presence.mp.m] ? MAP[p.presence.mp.m].name : ''}));
  },

  async host() {
    if (!NET.room || NET.role) return;
    const code = Array.from({length: 4}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    const n = 'dbs-' + code.toLowerCase();
    let g; try { g = await (NET.p2p ? NET.room.host(n) : NET.room.join(n)); } catch (e) { return toast('Online games are not available here.'); }
    Object.assign(NET, {g, code, role: 'host', mates: [], offer: null, endData: null});
    g.onPeers(c => NET.onRoom(c), () => NET.lost());
    NET.hostLobby(); UI.lobby();
  },

  async join(code) {
    if (!NET.room || NET.role || !/^[A-Z0-9]{4}$/.test(code)) return;
    let g; try { g = await NET.room.join('dbs-' + code.toLowerCase()); } catch (e) { return toast('Could not join that game.'); }
    Object.assign(NET, {g, code, role: 'guest', hostPeer: null, spect: 0, run: 0, lastPr: null, lastOffer: 0, pk: null, ended: 0});
    g.onPeers(c => NET.onRoom(c), () => NET.lost());
    NET.send({g: 1, cfg: NET.myCfg()}); UI.lobby();
  },

  async leave() {
    const g = NET.g;
    Object.assign(NET, {g: null, role: null, mates: [], offer: null, code: '', hostPeer: null, endData: null});
    if (G.R && G.R.guest) G.R = null;
    if (NET.room) NET.room.presence({mp: null}).catch(() => {});
    if (g) try { await g.leave(); } catch (e) { /* already gone */ }
  },
  lost() { if (NET.role) { toast('Lost the connection to the online game.'); NET.leave(); UI.main(); } },
  send(o) { if (NET.g) NET.g.presence(o).catch(() => {}); },

  // what this device's fighter brings to someone else's game
  myCfg() {
    const id = SAVE.selected, ch = CHAR[id], ab = {};
    for (const w of [ch.weapon, ch.weapon2, ...SAVE.loadout]) if (w && SAVE.abil[w]) ab[w] = SAVE.abil[w];
    return {ch: id, mf: SAVE.forms[id] || 0, cl: charLevel(id).lv - 1, lo: SAVE.loadout.filter(Boolean), ab, pm: permanentMods()};
  },
  cleanCfg(c) {
    if (!c || typeof c !== 'object' || !CHAR[c.ch]) return null;
    const ch = CHAR[c.ch], abil = {}, pm = {}, ab = c.ab && typeof c.ab === 'object' ? c.ab : {};
    for (const id of Object.keys(ab)) if (WEAPONS[id]) abil[id] = int(ab[id], 1, ABIL_MAX);
    for (const w of [ch.weapon, ch.weapon2]) if (w && !abil[w]) abil[w] = 1;
    for (const k of Object.keys(permanentMods())) pm[k] = clamp(num(c.pm && c.pm[k]), -1, k === 'revive' ? 2 : 1000);
    return {ch: c.ch, maxForm: int(c.mf, 0, ch.forms.length - 1), cl: int(c.cl, 0, 29), abil, pm, loadout: (Array.isArray(c.lo) ? c.lo : []).filter(id => abil[id]).slice(0, LOADOUT)};
  },

  onRoom(c) {
    NET.peers = c.peers;
    if (NET.role === 'host') {
      for (const m of NET.mates.slice()) if (!c.peers.some(p => p.peer === m.peer)) NET.mateLeft(m);
      for (const g of c.peers) { // up to MAX partners; later arrivals wait in their lobby and are told the game is full
        if (NET.mates.length >= NET.MAX || g.sameTab || !g.presence || g.presence.g !== 1 || NET.mates.some(m => m.peer === g.peer)) continue;
        const cfg = NET.cleanCfg(g.presence.cfg);
        if (cfg) { NET.mates.push({peer: g.peer, cfg}); NET.advertise(); if (!NET.inRun()) NET.hostLobby(); Sound.sfx.pick(); UI.netChanged(); }
      }
      for (const m of NET.mates) {
        const p = c.peers.find(p => p.peer === m.peer), P = G.R && !G.R.guest && G.R.PS.find(Q => Q.ctl === 'net' && Q.peer === m.peer);
        if (p && p.presence && P) NET.onInput(P, p.presence.in);
      }
    } else if (NET.role === 'guest') {
      const h = c.peers.find(p => !p.sameTab && p.presence && p.presence.h === 1), me = c.peers.find(p => p.sameTab);
      if (!h) { if (NET.hostPeer) NET.hostLeft(); return; }
      NET.hostPeer = h.peer; if (me) NET.myPeer = me.peer;
      const ms = Array.isArray(h.presence.ms) ? h.presence.ms : [];
      if (ms.length >= NET.MAX && me && !ms.includes(me.peer)) { toast('That game is full.'); NET.leave(); return UI.mp(); }
      NET.onSnapshot(h.presence);
    }
  },

  // ---------------------------------------------------------------- host side
  inRun() { return G.R && !G.R.guest && G.R.PS.some(p => p.ctl === 'net') && G.state !== 'result'; },
  advertise() { if (NET.room && NET.role === 'host') NET.room.presence({mp: {c: NET.code, ch: SAVE.selected, m: SAVE.map, d: SAVE.diff, open: NET.mates.length < NET.MAX ? 1 : 0}}).catch(() => {}); },
  hostLobby() {
    NET.advertise();
    NET.send({h: 1, st: 'lobby', ch: SAVE.selected, m: SAVE.map, d: SAVE.diff, ...BLANK, ms: NET.mates.map(m => m.peer)});
  },
  start() {
    if (!NET.mates.length) return toast('Waiting for a partner to join…');
    G.coop = 0; NET.run++; NET.offer = null; NET.endData = null;
    startRun(NET.mates.map(m => ({...m.cfg, peer: m.peer})));
    NET.lastSend = 0;
  },
  mateLeft(m) {
    NET.mates = NET.mates.filter(x => x !== m);
    const P = G.R && !G.R.guest && G.R.PS.find(p => p.ctl === 'net' && p.peer === m.peer);
    if (P && NET.inRun()) { P.down = 1; P.gone = 1; P.pendingLv = 0; banner('PARTNER LEFT', 'The fight goes on!', '#ff6a6a'); }
    if (NET.offer && NET.offer.P === P) { NET.offer = null; if (G.state === 'levelup') UI.resume(); }
    toast('Your partner left the game.');
    if (!NET.inRun()) NET.hostLobby(); else NET.advertise();
    UI.netChanged();
  },
  onInput(P, i) {
    if (!i || typeof i !== 'object' || !NET.inRun() || P.gone) return;
    if (isFinite(i.x) && isFinite(i.y) && typeof i.x === 'number' && typeof i.y === 'number') { P.tx = clamp(i.x, -1e6, 1e6); P.ty = clamp(i.y, -1e6, 1e6); }
    P.netMoving = i.m ? 1 : 0; if (i.f === -1 || i.f === 1) P.face = i.f;
    if (Array.isArray(i.d)) { const dx = num(i.d[0]), dy = num(i.d[1]), l = Math.hypot(dx, dy); if (l > 1) P.dir = {x: dx / l, y: dy / l}; }
    for (const [k, fn] of [['tf', tryTransform], ['ul', tryUltimate]]) {
      const v = num(i[k], -1), seen = P[k + 'Seen'];
      if (seen !== undefined && v > seen) for (let n = Math.min(5, v - seen); n > 0; n--) fn(P);
      if (v >= 0) P[k + 'Seen'] = v;
    }
    if (Array.isArray(i.pk) && NET.offer && NET.offer.P === P && i.pk[0] === NET.offer.q) NET.pick(i.pk[1]);
  },
  moveRemote(P, dt) {
    if (P.down || P.tx === undefined) { P.moving = 0; return; }
    const dx = P.tx - P.x, dy = P.ty - P.y, d = Math.hypot(dx, dy);
    if (d > 400) { P.x = P.tx; P.y = P.ty; } else { const k = Math.min(1, dt * 14); P.x += dx * k; P.y += dy * k; }
    P.moving = P.netMoving; if (P.moving) P.anim += dt * 9;
  },
  offerLevel(P, opts) { NET.offer = {q: ++NET.oq, opts, P, t0: performance.now()}; UI.waitMate(); },
  pick(i) {
    const o = NET.offer; if (!o || G.state !== 'levelup') return;
    const opt = o.opts[int(i, 0, o.opts.length - 1)];
    NET.offer = null; G.R.P = o.P; applyOption(opt); o.P.pendingLv--; UI.resume();
  },
  sendEnd(victory) {
    const R = G.R;
    NET.endData = [victory ? 1 : 0, Math.round(R.t), R.kills, R.st.bosses, R.zeni, R.mapIdx, R.diff.id, R.found.balls, R.found.items.length];
    NET.send({h: 1, st: 'end', run: NET.run, end: NET.endData, ...BLANK});
  },
  hostFrame(now) {
    if (!NET.g || now - NET.lastSend < 66) return;
    NET.lastSend = now;
    if (NET.offer && now - NET.offer.t0 > 25000) NET.pick(0); // a partner who stopped answering gets the first card
    if (NET.inRun()) NET.send(NET.snapshot(G.R));
  },

  // One world snapshot for the guest, kept under the 4 KiB presence limit by shrinking the lists if needed
  snapshot(R) {
    let caps = {e: 200, eb: 70, pr: 70, fx: 24, gm: 90, pk: 15}, o;
    for (let k = 0; k < 5; k++) {
      o = NET.build(R, caps);
      if (JSON.stringify(o).length < 3800) break;
      caps = {e: caps.e * .75 | 0, eb: caps.eb * .7 | 0, pr: caps.pr * .6 | 0, fx: caps.fx >> 1, gm: caps.gm >> 1, pk: caps.pk};
    }
    return o;
  },
  build(R, caps) {
    // one snapshot serves every guest: positions are offsets from the guests' middle, lists keep what is nearest any of them
    // shortcut: guests more than ~2000 px from that middle lose far things; fine while fights stay on one screen or two
    const ms = R.PS.slice(1), live = ms.some(p => !p.gone) ? ms.filter(p => !p.gone) : ms;
    const bx = Math.round(live.reduce((a, p) => a + p.x, 0) / live.length), by = Math.round(live.reduce((a, p) => a + p.y, 0) / live.length);
    const dist = o => Math.min(...live.map(p => (o.x - p.x) ** 2 + (o.y - p.y) ** 2));
    const rel = (x, y) => { const X = Math.round(x - bx) + 2048, Y = Math.round(y - by) + 2048; return X >= 0 && X < 4096 && Y >= 0 && Y < 4096 ? enc(X, 2) + enc(Y, 2) : ''; };
    const near = (list, n) => list.length <= n ? list : list.map(o => [dist(o), o]).sort((a, b) => a[0] - b[0]).slice(0, n).map(a => a[1]);
    const pl = (P, full) => {
      const a = [Math.round(P.x), Math.round(P.y), P.face, P.moving ? 1 : 0, CIDS.indexOf(P.ch.id), P.form, Math.ceil(P.hp), P.s.maxHp, Math.round(P.ki), Math.round(P.ult),
        P.down ? (P.gone ? 2 : 1) : 0, Math.round(P.rev * 10), P.inv > 0 ? 1 : 0, P.lvl, Math.round(P.xp), P.xpNext, P.maxForm, P.ch.passive.id === 'shield' && P.shieldT <= 0 ? 1 : 0,
        discsOf(P).map(([a0, n, len, sz, col, spin]) => [Math.round(a0 * 100) / 100, n, Math.round(len), Math.round(sz), pal(col), Math.round(spin * 10) / 10]),
        [POSE_IDS.indexOf(P.pose), Math.round(Math.max(0, P.poseT) * 10), P.kk > 0 ? 1 : 0, pal(P.poseCol)]];
      if (full) a.push(P.weapons.map(w => [WIDS.indexOf(w.id), w.lv, w.evo, Math.round(clamp(w.t / (w.cd || 1), 0, 1) * 20), w.on > 0 ? 1 : 0]),
        Object.entries(P.passives).map(([id, lv]) => [PIDS.indexOf(id), lv]), Math.round(spdOf(P) / (P.kk > 0 ? 1.2 : 1)));
      return a;
    };
    let e = '', eb = '', pr = '', bm = '', fx = '', gm = '', pk = '';
    for (const x of near(R.enemies.filter(x => !x.boss && !x.dead), caps.e)) { const r = rel(x.x, x.y); if (r) e += enc(x.uid & 4095, 2) + enc(EIDS.indexOf(x.id) | (x.flash > 0 ? 64 : 0) | (x.state === 1 ? 128 : 0) | (x.bomber ? 256 : 0) | (x.stun > 0 ? 512 : 0), 2) + r; }
    for (const b of near(R.eb, caps.eb)) { const r = rel(b.x, b.y); if (r) eb += r + enc(Math.max(0, EBC.indexOf(b.col)) | (b.big ? 16 : 0), 1) + enc(ang64(Math.atan2(b.vy, b.vx)), 1) + enc(Math.hypot(b.vx, b.vy) / 8, 1); }
    for (const p of near(R.proj, caps.pr)) { const r = rel(p.x, p.y); if (r) pr += enc(PKINDS.indexOf(p.k), 1) + enc(pal(p.col), 2) + r + enc(p.r, 1) + enc(ang64(Math.atan2(p.vy || 0, p.vx || 1)), 1) + enc(p.t > 0 ? 0 : Math.hypot(p.vx || 0, p.vy || 0) / 20, 1); }
    for (const b of R.beams) { const r = rel(b.x, b.y); if (r) bm += r + enc((((b.ang / TAU) % 1 + 1) % 1) * 4096, 2) + enc(b.len, 2) + enc(b.w / 3, 1) + enc(b.life / b.max * 63, 1) + enc(pal(b.col), 2) + enc((b.spiral ? 1 : 0) | (b.ult ? 2 : 0) | (b.o === R.PS[1] ? 4 : 0) | (b.o === R.PS[2] ? 32 : 0) | (b.follow ? 8 : 0) | (b.dark ? 16 : 0), 1); }
    const fxs = [...techFx(R), ...R.fx.filter(f => FKINDS.includes(f.k)).sort((a, b) => (a.k === 'spark') - (b.k === 'spark'))].slice(0, caps.fx);
    for (const f of fxs) {
      const k = clamp(f.life / f.max, 0, 1), K = FKINDS.indexOf(f.k), tie = f.k === 'zap' || f.k === 'tether';
      const [x, y, a, c, d] = f.k === 'ring' ? [f.x, f.y, lerp(f.r1, f.r0, k), f.w, 0] : f.k === 'line' ? [f.x0, f.y0, Math.hypot(f.x1 - f.x0, f.y1 - f.y0), ang64(Math.atan2(f.y1 - f.y0, f.x1 - f.x0)), 0]
        : tie ? [f.x, f.y, Math.hypot(f.x1 - f.x, f.y1 - f.y), ang64(Math.atan2(f.y1 - f.y, f.x1 - f.x)), 0]
        : f.k === 'slash' ? [f.x, f.y, f.r, ang64(f.ang), f.half * 20] : f.k === 'xslash' ? [f.x, f.y, f.r, ang64(f.ang), 0]
        : f.k === 'decoy' || f.k === 'clone' ? [f.x, f.y, 1, f.c, f.d] : [f.x, f.y, f.r, 0, 0];
      const r = rel(x, y); if (r) fx += enc(K, 1) + enc(pal(f.col), 2) + r + enc(a, 2) + enc(k * 63, 1) + enc(c, 1) + enc(d, 1);
    }
    for (const g of near(R.gems, caps.gm)) { const r = rel(g.x, g.y); if (r) gm += enc(g.v >= 20 ? 2 : g.v >= 5 ? 1 : 0, 1) + r; }
    for (const p of near(R.pickups, caps.pk)) { const r = rel(p.x, p.y); if (r) pk += enc(PICKS.indexOf(p.kind), 1) + enc(p.n || 0, 1) + r; }
    const b = R.boss, bn = R.banner, cut = s => s.length > 960 ? s.match(/[^]{1,960}/g) : s; // long lists travel as chunks of under 1 KiB
    [e, eb, pr, bm, fx, gm, pk] = [e, eb, pr, bm, fx, gm, pk].map(cut);
    return {h: 1, st: 'play', run: NET.run, q: ++NET.seq, ch: R.ch.id, m: R.map.id, d: R.diff.id, gp: ms.map(p => p.peer), ms: NET.mates.map(m => m.peer), bx, by,
      w: [Math.round(R.t * 10) / 10, R.kills, R.zeni, Math.round(Math.max(0, R.flash) * 100) / 100, G.state === 'pause' ? 1 : G.state === 'levelup' && !NET.offer ? 2 : 0, Math.round(R.freezeT * 10) / 10],
      p: [pl(R.PS[0]), ...ms.map(P => pl(P, 1))], e, eb, pr, bm, fx, gm, pk,
      b: b ? [BIDS.indexOf(b.id), Math.round(b.x), Math.round(b.y), Math.round(b.hp / b.maxHp * 1000), MODES.indexOf(b.mode), ATKS.indexOf(b.atk), Math.round((b.lock || 0) * 100) / 100, Math.round(b.t * 100) / 100,
        b.beam ? [Math.round(b.beam.ang * 100) / 100, b.beam.len, b.beam.w, Math.round(b.beam.life * 100) / 100] : 0, b.flash > 0 ? 1 : 0] : 0,
      bn: bn ? [bn.text, bn.sub || '', bn.col, Math.round(bn.t * 10) / 10] : 0, in: R.intro ? Math.round(R.intro.t * 100) / 100 : 0,
      tf: R.tfx ? [R.PS.indexOf(R.tfx.P), Math.round(R.tfx.t * 100) / 100, R.tfx.from] : 0, ci: R.cutin ? [R.PS.indexOf(R.cutin.P), Math.round(R.cutin.t * 100) / 100] : 0,
      lo: NET.offer ? [NET.offer.q, NET.offer.opts.map(o => [o.t, o.id || '']), R.PS.indexOf(NET.offer.P)] : 0, end: null};
  },

  // ---------------------------------------------------------------- guest side
  hostLeft() {
    toast('The host left the game.');
    const R = G.R;
    if (R && R.guest && G.state !== 'result') NET.guestEnd([0, R.t, R.kills, 0, R.zeni, R.mapIdx, R.diff.id, [], 0]);
    NET.leave(); if (G.state !== 'result') UI.mp();
  },
  onSnapshot(pr) {
    if (pr === NET.lastPr) return;
    NET.lastPr = pr;
    if (pr.st === 'play' && typeof pr.run === 'number') {
      const n = Array.isArray(pr.p) ? pr.p.length : 0, mi = Array.isArray(pr.gp) ? pr.gp.indexOf(NET.myPeer) + 1 : 0;
      // not in this fight (joined while it was running): wait in the lobby for the next one
      if (mi < 1 || mi >= n || n > NET.MAX + 1) { if (!NET.spect) { NET.spect = 1; UI.netChanged(); } return; }
      NET.spect = 0;
      if (!G.R || !G.R.guest || NET.run !== pr.run || G.R.myIdx !== mi || G.R.PS.length !== n) NET.startGuest(pr, mi);
      NET.apply(pr);
    } else if (pr.st === 'end' && Array.isArray(pr.end) && G.R && G.R.guest && pr.run === NET.run && !NET.ended) NET.guestEnd(pr.end);
    else if (pr.st === 'lobby') { NET.spect = 0; UI.netChanged(); }
  },
  startGuest(pr, mi) {
    const map = MAP[pr.m] || MAPS[0], diff = DIFFS.find(d => d.id === pr.d) || DIFFS[0], mine = CHAR[SAVE.selected];
    const mk = (ch, n, ctl) => ({x: 0, y: 0, tx: 0, ty: 0, r: 13, face: 1, dir: {x: 1, y: 0}, moving: 0, anim: 0, hp: 1, s: {maxHp: 1, spd: 150}, weapons: [], passives: {},
      lvl: 1, xp: 0, xpNext: 6, ki: 0, ult: 0, form: 0, maxForm: 0, inv: 0, down: 0, rev: 0, shieldT: 1, ch, ctl, n, discs: []});
    const PS = pr.p.map((a, i) => i === mi ? mk(mine, i, 'solo') : mk((i ? CHAR[CIDS[Array.isArray(a) ? a[4] : -1]] : CHAR[pr.ch]) || CHAR.goku, i, 'net')), me = PS[mi];
    if (Array.isArray(pr.p[mi])) { me.x = num(pr.p[mi][0]); me.y = num(pr.p[mi][1]); }
    Object.assign(NET, {run: pr.run, ended: 0, lastOffer: 0, pk: null});
    G.coop = 0;
    G.R = {guest: 1, ch: mine, map, mapIdx: MAPS.indexOf(map), diff, P: me, me, PS, myIdx: mi, t: 0, kills: 0, zeni: 0, enemies: [], emap: new Map(), proj: [], eb: [], beams: [], gems: [], pickups: [],
      parts: [], fx: [], texts: [], cam: {x: me.x, y: me.y}, shake: 0, boss: null, intro: null, clash: null, slowT: 0, flash: 0, hurtFlash: 0, banner: null, ended: 0, note: '',
      st: {kills: 0, bosses: 0, transforms: 0, ults: 0, evolves: 0, levels: 0, zeni: 0}, found: {items: [], balls: []}};
    G.state = 'play'; UI.clear(); setPlayButtons(true); lastT = performance.now();
    Sound.music('battle', map.music);
  },
  apply(pr) {
    const R = G.R;
    try {
      const bx = num(pr.bx), by = num(pr.by), pos = (s, i) => { const X = decN(s, i, 2), Y = decN(s, i + 2, 2); return X < 0 || Y < 0 ? null : [X - 2048 + bx, Y - 2048 + by]; };
      const str = v => typeof v === 'string' ? v : Array.isArray(v) ? v.filter(x => typeof x === 'string').join('') : '';
      if (Array.isArray(pr.w)) { R.t = num(pr.w[0]); R.kills = num(pr.w[1]); R.zeni = num(pr.w[2]); R.flash = Math.max(R.flash, num(pr.w[3])); R.note = pr.w[4] === 1 ? 'Your partner paused the game' : pr.w[4] === 2 ? 'Your partner is choosing a power…' : ''; R.freezeT = clamp(num(pr.w[5]), 0, 5); }
      const who = a => Array.isArray(a) && R.PS[a[0]] ? R.PS[a[0]] : null;
      R.tfx = who(pr.tf) ? {P: who(pr.tf), t: clamp(num(pr.tf[1]), 0, 2), max: 1.3, from: int(pr.tf[2], 0, who(pr.tf).ch.forms.length - 1)} : null;
      R.cutin = who(pr.ci) ? {P: who(pr.ci), t: clamp(num(pr.ci[1]), 0, 2), max: 1.2} : null;
      if (Array.isArray(pr.p)) pr.p.forEach((a, i) => R.PS[i] && NET.readPl(R.PS[i], a, i === R.myIdx ? 1 : 0));
      // enemies keep their identity between snapshots so they glide instead of jumping
      const s = str(pr.e), seen = new Set();
      for (let i = 0; i + 8 <= s.length; i += 8) {
        const uid = decN(s, i, 2), f = decN(s, i + 2, 2), p = pos(s, i + 4), id = EIDS[f & 63];
        if (uid < 0 || f < 0 || !p || !id) continue;
        let e = R.emap.get(uid);
        if (!e || e.id !== id) R.emap.set(uid, e = {uid, id, def: ENEMIES[id], x: p[0], y: p[1], r: ENEMIES[id].r, frame: Math.random() * 4, face: 1, hp: 1, maxHp: 1});
        e.tx = p[0]; e.ty = p[1]; e.flash = f & 64 ? .1 : 0; e.state = f & 128 ? 1 : 0; e.bomber = f & 256 ? 1 : 0; e.stun = f & 512 ? 1 : 0;
        seen.add(uid);
      }
      for (const uid of R.emap.keys()) if (!seen.has(uid)) R.emap.delete(uid);
      R.enemies = [...R.emap.values()];
      const b = Array.isArray(pr.b) && BIDS[pr.b[0]] ? pr.b : null;
      if (b) {
        const id = BIDS[b[0]], o = R.boss && R.boss.id === id ? R.boss : (R.boss = {boss: 1, id, def: BOSSES[id], x: num(b[1]), y: num(b[2]), r: BOSSES[id].r, frame: 0, face: 1, maxHp: 1000});
        Object.assign(o, {tx: num(b[1]), ty: num(b[2]), hp: num(b[3]), mode: MODES[b[4]] || 'move', atk: ATKS[b[5]] || 'dash', lock: num(b[6]), t: num(b[7]), flash: b[9] ? .1 : 0,
          beam: Array.isArray(b[8]) ? {ang: num(b[8][0]), len: num(b[8][1]), w: num(b[8][2]), life: num(b[8][3])} : null});
        R.enemies.push(o);
      } else R.boss = null;
      R.intro = pr.in && R.boss ? {t: num(pr.in), max: 2.8, b: R.boss} : null;
      R.eb = [];
      const se = str(pr.eb);
      for (let i = 0; i + 7 <= se.length; i += 7) {
        const p = pos(se, i), c = decN(se, i + 4, 1), a = decN(se, i + 5, 1) / 64 * TAU, v = decN(se, i + 6, 1) * 8;
        if (p && c >= 0) R.eb.push({x: p[0], y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: c & 16 ? 42 : 6, big: c & 16, col: EBC[c & 15] || '#ff4a4a'});
      }
      R.proj = [];
      const sp = str(pr.pr);
      for (let i = 0; i + 10 <= sp.length; i += 10) {
        const k = PKINDS[decN(sp, i, 1)], col = PAL[decN(sp, i + 1, 2)], p = pos(sp, i + 3), r = decN(sp, i + 7, 1), a = decN(sp, i + 8, 1) / 64 * TAU, v = decN(sp, i + 9, 1) * 20;
        if (k && col && p && r >= 0) R.proj.push({k, x: p[0], y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.max(2, r), col, core: '#ffffff', trail: [], life: 1});
      }
      R.beams = [];
      const sb = str(pr.bm);
      for (let i = 0; i + 13 <= sb.length; i += 13) {
        const p = pos(sb, i), col = PAL[decN(sb, i + 10, 2)], fl = decN(sb, i + 12, 1);
        if (p && col && fl >= 0) R.beams.push({x: p[0], y: p[1], ang: decN(sb, i + 4, 2) / 4096 * TAU, len: decN(sb, i + 6, 2), w: decN(sb, i + 8, 1) * 3, life: decN(sb, i + 9, 1) / 63, max: 1, col, core: '#ffffff', spiral: fl & 1, ult: fl & 2, mine: fl & (R.myIdx === 2 ? 32 : 4), follow: fl & 8, dark: fl & 16});
      }
      R.fx = [];
      const sf = str(pr.fx);
      for (let i = 0; i + 12 <= sf.length; i += 12) {
        const k = FKINDS[decN(sf, i, 1)], col = PAL[decN(sf, i + 1, 2)], p = pos(sf, i + 3), a = decN(sf, i + 7, 2), life = decN(sf, i + 9, 1) / 63, c = decN(sf, i + 10, 1), d = decN(sf, i + 11, 1);
        if (!k || !col || !p || a < 0) continue;
        const f = {k, x: p[0], y: p[1], col, life, max: 1, r: a};
        if (k === 'ring') Object.assign(f, {r0: a, r1: a, w: c});
        if (k === 'line') { const an = c / 64 * TAU; Object.assign(f, {x0: p[0], y0: p[1], x1: p[0] + Math.cos(an) * a, y1: p[1] + Math.sin(an) * a}); }
        if (k === 'slash') Object.assign(f, {ang: c / 64 * TAU, half: d / 20});
        if (k === 'zap' || k === 'tether') { const an = c / 64 * TAU; Object.assign(f, {x1: p[0] + Math.cos(an) * a, y1: p[1] + Math.sin(an) * a}); }
        if (k === 'xslash') f.ang = c / 64 * TAU;
        if (k === 'decoy' || k === 'clone') Object.assign(f, {c, d: d ? 1 : 0});
        R.fx.push(f);
      }
      R.gems = [];
      const sg = str(pr.gm);
      for (let i = 0; i + 5 <= sg.length; i += 5) { const t = decN(sg, i, 1), p = pos(sg, i + 1); if (p) R.gems.push({x: p[0], y: p[1], v: t === 2 ? 20 : t === 1 ? 5 : 1}); }
      R.pickups = [];
      const sk = str(pr.pk);
      for (let i = 0; i + 6 <= sk.length; i += 6) { const kind = PICKS[decN(sk, i, 1)], n = decN(sk, i + 1, 1), p = pos(sk, i + 2); if (kind && p) R.pickups.push({kind, n: clamp(n, 0, 6), x: p[0], y: p[1]}); }
      R.banner = Array.isArray(pr.bn) ? {text: str(pr.bn[0]).slice(0, 60), sub: str(pr.bn[1]).slice(0, 80), col: /^#[0-9a-f]{6}$/i.test(pr.bn[2]) ? pr.bn[2] : '#ffffff', t: num(pr.bn[3])} : null;
      // a level-up card offer for this device's fighter
      const forMe = Array.isArray(pr.lo) && (pr.lo[2] === undefined ? 1 : pr.lo[2]) === R.myIdx;
      if (Array.isArray(pr.lo) && !forMe) R.note = 'Your partner is choosing a power…';
      if (forMe && pr.lo[0] !== NET.lastOffer && Array.isArray(pr.lo[1]) && G.state === 'play') {
        const opts = pr.lo[1].filter(o => Array.isArray(o) && OPT_T.includes(o[0]) && (!o[1] || WEAPONS[o[1]] || PASSIVES[o[1]])).map(o => ({t: o[0], id: o[1] || undefined}));
        if (opts.length) { NET.lastOffer = pr.lo[0]; NET.offerQ = pr.lo[0]; G.state = 'levelup'; Sound.sfx.level(); UI.levelUp(opts, R.me); }
      }
    } catch (e) { /* malformed snapshot: keep the last good frame */ }
  },
  readPl(P, a, mine) {
    if (!Array.isArray(a)) return;
    P.ch = CHAR[CIDS[a[4]]] || P.ch; P.form = int(a[5], 0, P.ch.forms.length - 1);
    const hp = num(a[6]);
    if (mine && hp < P.hp - .5) { G.R.hurtFlash = .3; G.R.shake = Math.max(G.R.shake, 6 * SAVE.settings.shake); Sound.sfx.hurt(); }
    P.hp = hp; P.s.maxHp = Math.max(1, num(a[7], 1)); P.ki = num(a[8]); P.ult = num(a[9]); P.down = a[10] ? 1 : 0; P.gone = a[10] === 2; P.rev = num(a[11]) / 10;
    P.inv = a[12] ? .3 : 0; P.lvl = num(a[13], 1); P.xp = num(a[14]); P.xpNext = Math.max(1, num(a[15], 1)); P.maxForm = int(a[16], 0, P.ch.forms.length - 1); P.shieldT = a[17] ? 0 : 1;
    P.discs = (Array.isArray(a[18]) ? a[18] : []).filter(Array.isArray).slice(0, 4).map(d => [num(d[0]), int(d[1], 0, 12), num(d[2]), num(d[3]), PAL[d[4]] || '#ffe46a', num(d[5])]);
    const x = Array.isArray(a[19]) ? a[19] : []; // pose being struck, Kaioken
    P.pose = POSE_IDS[x[0]] || ''; P.poseT = num(x[1]) / 10; P.kk = x[2] ? .5 : 0; P.poseCol = PAL[x[3]] || '#ffffff';
    if (!mine) { P.tx = num(a[0]); P.ty = num(a[1]); P.face = a[2] < 0 ? -1 : 1; P.moving = a[3] ? 1 : 0; return; }
    if (Array.isArray(a[20])) P.weapons = a[20].filter(w => Array.isArray(w) && WIDS[w[0]]).slice(0, 10).map(w => ({id: WIDS[w[0]], lv: int(w[1], 1, 8), evo: int(w[2], 0, WEAPONS[WIDS[w[0]]].evo.st.length), t: num(w[3]) / 20, cd: 1, on: w[4] ? 1 : 0}));
    if (Array.isArray(a[21])) P.passives = Object.fromEntries(a[21].filter(p => Array.isArray(p) && PIDS[p[0]]).map(p => [PIDS[p[0]], int(p[1], 1, 5)]));
    P.s.spd = clamp(num(a[22], 150), 50, 600);
  },
  guestAct(kind) { if (G.state === 'play' && G.R && !G.R.me.down) NET.cnt[kind === 'ul' ? 'ul' : 'tf']++; },
  guestPick(i) { NET.pk = [NET.offerQ, i]; },
  guestFrame(dt) {
    const R = G.R, me = R.me, now = performance.now();
    if (G.state === 'play' && !me.down && !R.note) { pollPads(); moveBy(me, readMove(me), dt); } else me.moving = 0;
    const k = Math.min(1, dt * 12);
    for (const e of R.enemies) { if (e.tx !== undefined) { e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; } e.frame += dt * 7; e.face = nearestP(e.x, e.y).x < e.x ? -1 : 1; }
    for (const Q of R.PS) {
      if (Q === me) continue;
      if (Math.hypot(Q.tx - Q.x, Q.ty - Q.y) > 400) { Q.x = Q.tx; Q.y = Q.ty; } else { Q.x += (Q.tx - Q.x) * k; Q.y += (Q.ty - Q.y) * k; }
      if (Q.moving) Q.anim += dt * 9;
    }
    for (const Q of R.PS) Q.poseT -= dt;
    if (R.tfx && (R.tfx.t -= dt) <= 0) R.tfx = null;
    if (R.cutin && (R.cutin.t -= dt) <= 0) R.cutin = null;
    for (const b of R.eb) { b.x += b.vx * dt; b.y += b.vy * dt; }
    for (const p of R.proj) { p.x += p.vx * dt; p.y += p.vy * dt; }
    for (const bm of R.beams) if (bm.mine && bm.follow) { bm.x = me.x; bm.y = me.y; }
    for (const Q of R.PS) for (const d of Q.discs) d[0] += d[5] * dt;
    for (const Q of R.PS) { const f = Q.ch.forms[Q.form]; if (f.aura && !Q.down && Math.random() < .7) R.parts.push({x: Q.x + rand(-14, 14), y: Q.y + rand(0, 20), vx: rand(-10, 10), vy: rand(-140, -60), life: .5, max: .5, sz: rand(1.5, 3), col: f.aura}); }
    for (const p of R.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    R.parts = R.parts.filter(p => p.life > 0);
    R.shake *= Math.pow(.02, dt); R.flash -= dt; R.hurtFlash -= dt; me.inv -= dt;
    if (R.banner) { R.banner.t -= dt; if (R.banner.t <= 0) R.banner = null; }
    updateCamera(dt, me);
    if (now - NET.lastSend >= 66) {
      NET.lastSend = now;
      NET.send({g: 1, in: {x: Math.round(me.x), y: Math.round(me.y), f: me.face, m: me.moving ? 1 : 0, d: [Math.round(me.dir.x * 100), Math.round(me.dir.y * 100)], tf: NET.cnt.tf, ul: NET.cnt.ul, pk: NET.pk}});
    }
  },
  // The host reports the outcome; this device pays out its own rewards with the same rules as a solo run
  guestEnd(a) {
    NET.ended = 1;
    const R = G.R, victory = !!a[0], t = clamp(num(a[1]), 0, 900), kills = int(a[2], 0, 50000), bosses = int(a[3], 0, 3), coins = int(a[4], 0, 20000);
    const mapIdx = int(a[5], 0, MAPS.length - 1), diff = DIFFS.find(d => d.id === a[6]) || DIFFS[0], items = int(a[8], 0, 3), map = MAPS[mapIdx];
    const timeBonus = Math.round(t / 60 * 25 * diff.reward), winBonus = victory ? Math.round(400 * (mapIdx + 1) * diff.reward) : 0, zeni = coins + timeBonus + winBonus;
    const cxp = kills + Math.round(t * 2) + bosses * 150 + (victory ? 500 : 0), id = R.me.ch.id, before = charLevel(id).lv;
    SAVE.zeni += zeni; SAVE.charXp[id] = (SAVE.charXp[id] || 0) + cxp;
    const S = SAVE.stats;
    S.kills += kills; S.bosses += bosses; S.runs++; S.time += t; S.zeni += zeni; S.bestLevel = Math.max(S.bestLevel, R.me.lvl);
    const balls = (Array.isArray(a[7]) ? a[7] : []).filter(n => Number.isInteger(n) && n >= 0 && n < 7);
    balls.forEach(n => SAVE.dballs[n] = 1);
    const found = Array.from({length: items}, () => rollItem(diff.reward * 4 + mapIdx * 2));
    found.forEach(it => SAVE.items.push(it));
    if (victory) { SAVE.clears[map.id] = SAVE.clears[map.id] || {}; SAVE.clears[map.id][diff.id] = 1; }
    const prog = {kills, bosses, time: t / 60, zeni};
    dailyMissions().forEach(m => m.progress = Math.min(m.n, m.progress + (prog[m.k] || 0)));
    persist();
    G.state = 'result'; victory ? Sound.sfx.win() : Sound.sfx.lose(); Sound.music('menu');
    Object.assign(R, {t, kills, zeni: coins, map, mapIdx, diff, found: {items: found, balls}}); R.st.bosses = bosses;
    UI.result({victory, R, zeni, timeBonus, winBonus, cxp, lvUp: charLevel(id).lv > before});
  },
});
// fields of a play snapshot, cleared whenever the host's presence is not a running fight
const BLANK = {q: null, gp: null, bx: null, by: null, w: null, p: null, e: null, eb: null, pr: null, bm: null, fx: null, gm: null, pk: null, b: null, bn: null, in: null, lo: null, tf: null, ci: null};

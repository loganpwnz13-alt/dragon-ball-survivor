// Online play outside Claude (e.g. on GitHub Pages): a stand-in for claude.use('room') built on PeerJS, which links
// browsers directly over WebRTC through its free cloud server. The host takes the game code's id and the other players
// connect to it; the host relays everyone's presence. Same calls net.js makes on a room: presence, onPeers, leave.
// There is no shared lobby here, so games are joined by typing the code. Data from other browsers is untrusted: only
// plain objects pass on, and net.js decodes them defensively.
'use strict';
const P2P = {
  ID: 'dbsurvivor-', WAIT: 15000,
  room: () => ({presence: () => Promise.resolve(), onPeers: () => () => {}, host: n => P2P.open(n, 1), join: n => P2P.open(n, 0)}),

  open(name, hub) {
    return new Promise((resolve, reject) => {
      const me = P2P.ID + (hub ? name : Math.random().toString(36).slice(2, 12)), home = P2P.ID + name;
      const peer = new Peer(me, {debug: 0}), conns = new Map(), pres = new Map(), subs = [];
      let mine = {}, left = 0, ready = 0, queued = 0;
      const emit = () => { queued = 0; if (left) return; const c = {peers: [{peer: me, sameTab: true, isMe: true, presence: mine},
        ...[...pres].map(([peer, presence]) => ({peer, sameTab: false, isMe: false, presence}))]}; subs.forEach(s => s.fn(c)); };
      const later = () => { if (!queued) { queued = 1; setTimeout(emit); } };
      const send = (c, m) => { try { if (c.open) c.send(m); } catch (e) { /* closing */ } };
      const ok = d => d && typeof d === 'object' && typeof d.id === 'string' && d.id.length < 64 && d.id !== me
        && (d.p === null || (typeof d.p === 'object' && !Array.isArray(d.p)));
      const done = () => { ready = 1; clearTimeout(timer); resolve(g); };
      const fail = e => { if (!ready) { ready = 1; clearTimeout(timer); peer.destroy(); reject(e); } };
      const timer = setTimeout(() => fail(new Error('timeout')), P2P.WAIT);
      const g = {
        presence(patch) {
          if (left) return Promise.resolve();
          const n = {...mine};
          for (const k in patch) { if (patch[k] === null) delete n[k]; else n[k] = patch[k]; }
          mine = n; for (const c of conns.values()) send(c, {id: me, p: mine});
          later(); return Promise.resolve();
        },
        onPeers(fn, lost) { const s = {fn, lost}; subs.push(s); later(); return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); }; },
        leave() { left = 1; subs.length = 0; clearTimeout(timer); peer.destroy(); return Promise.resolve(); },
      };
      peer.on('error', fail);
      if (hub) {
        peer.on('open', done);
        peer.on('connection', c => {
          const drop = () => { if (!conns.delete(c.peer)) return; pres.delete(c.peer); for (const o of conns.values()) send(o, {id: c.peer, p: null}); later(); };
          c.on('open', () => {
            conns.set(c.peer, c); pres.set(c.peer, {});
            send(c, {id: me, p: mine}); for (const [id, p] of pres) if (id !== c.peer) send(c, {id, p});
            later();
          });
          c.on('data', d => { if (!conns.has(c.peer) || !ok(d)) return; pres.set(c.peer, d.p || {}); for (const [id, o] of conns) if (id !== c.peer) send(o, {id: c.peer, p: d.p || {}}); later(); });
          c.on('close', drop); c.on('error', drop);
        });
      } else {
        peer.on('open', () => {
          const c = peer.connect(home, {serialization: 'json', reliable: true});
          c.on('open', () => { conns.set(home, c); done(); });
          c.on('data', d => { if (!ok(d)) return; if (d.p === null) pres.delete(d.id); else pres.set(d.id, d.p); later(); });
          // the host is gone for good: say so first, then report the room as lost
          c.on('close', () => { if (left) return; conns.clear(); pres.clear(); emit(); subs.slice().forEach(s => s.lost && s.lost()); });
          c.on('error', e => fail(e));
        });
      }
    });
  },
};

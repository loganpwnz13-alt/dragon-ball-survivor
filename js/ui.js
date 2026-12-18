// DOM menus: main menu, summons, fighters, multiplayer, transformations, shop, equipment, Dragon Balls, missions, settings,
// admin mode, maps, in-run overlays.
'use strict';
// Admin cheats for this page load. shortcut: the passcode lives in the page's code, so it only keeps casual players out.
const ADM = {on: 0, god: 0, ohk: 0, free: 0}, ADMIN_PIN = '6650';
const ui = document.getElementById('ui');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fmt = n => Math.round(n).toLocaleString();
const STAT_NAMES = {dmg: 'damage', cd: 's cooldown', amount: 'amount', size: 'area', len: 'range', speed: 'speed', pierce: 'pierce', dur: 's duration', pow: 'power'};
// What an evolution stage changes, in words: its multipliers, additions and new behaviour
const EVO_FLAGS = {warp: 'fires from beside the target', burst: 'detonates where it lands', nova: 'releases a shockwave around you', split: 'splits into four blasts', cluster: 'scatters extra explosions',
  big: 'much bigger blast', saucers: 'adds a ring of spinning saucers', seek: 'homes in on enemies', perm: 'orbits permanently', kame: 'every strike fires a Kamehameha', wave: 'launches a cutting crescent',
  fast: 'pulses twice', reflect: 'erases enemy shots', echo: 'strikes a second time', stun: 'stuns what it hits', grow: 'grows as it burns', blind: 'blinded foes take +50% damage',
  hold: 'pins drained foes in place', instant: 'heals instantly', pierce: 'clone shots pierce', sweep: 'sweeps across the field', clear: 'erases enemy shots'};
const evoText = st => [...Object.entries(st.mul || {}).map(([k, v]) => `×${v} ${STAT_NAMES[k] || k}`), ...Object.entries(st.add || {}).map(([k, v]) => `+${v} ${STAT_NAMES[k] || k}`), ...Object.keys(st.flags || {}).map(k => EVO_FLAGS[k] || k)].join(' · ');

function head(title, back = 'main') {
  return `<header class="top"><button class="back" data-a="${back}">◀ Back</button><h2>${title}</h2><div class="zeni">Z ${fmt(SAVE.zeni)}</div></header>`;
}
function ballCanvas(n, on, size = 44) {
  const c = document.createElement('canvas'); c.width = c.height = size * 2;
  const x = c.getContext('2d'); x.scale(2, 2);
  drawDragonBall(x, size / 2, size / 2, size / 2 - 2, n);
  if (!on) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(20,14,40,.75)'; x.fillRect(0, 0, size, size); }
  return c.toDataURL();
}
function claimable() {
  const d = dailyMissions().filter(m => m.progress >= m.n && !m.claimed).length;
  const a = ACHIEVEMENTS.filter(a => { const [p, g] = a.check(SAVE); return p >= g && !SAVE.achieved[a.id]; }).length;
  return d + a;
}
function setPlayButtons(on) {
  document.getElementById('hudBtns').style.display = on ? 'flex' : 'none';
  document.getElementById('hudBtns2').style.display = on && G.coop ? 'flex' : 'none';
  document.body.classList.toggle('coop', !!(on && G.coop));
}
const stars = r => '★'.repeat(r + 1);
const ULT_KIND = {beam: 'Giant beam', nova: 'Shockwave', barrage: 'Homing barrage', meteor: 'Giant energy sphere', rain: 'Rain of light pillars', slash: 'Screen-wide X slash',
  timestop: 'Stops time, then strikes everything', erase: 'Erases every nearby enemy', rush: 'Afterimage rush', donut: 'Expanding ring of ki', rewind: 'Rewinds damage and stuns all foes'};
const AURA_NAME = {divine: 'Divine aura', wisp: 'Silver wisps', ego: 'Destroyer aura', beast: 'Beast aura', lssj: 'Legendary aura'};
const rarTag = c => `<span class="pill rar" style="--c:${RARITY[c.rarity].color}">${stars(c.rarity)} ${RARITY[c.rarity].name}</span>`;
// a fighter tile: full-body art in its rarity frame (silhouette until summoned)
const fCard = (c, act, on, sub) => `<button class="card ${on ? 'on' : ''} ${SAVE.unlocked.includes(c.id) ? '' : 'locked'}" style="--c:${RARITY[c.rarity].color}" data-a="${act}" data-v="${c.id}">
  <img src="${portrait(c.id, SAVE.forms[c.id] || 0, 64, 'bust')}" alt=""><b>${esc(c.name)}</b><small>${sub}</small></button>`;

const UI = {
  screen: '', lastHtml: '',
  // name marks screens that live data re-renders (multiplayer, lobby); an identical re-render is skipped
  show(html, cls = '', name = '') {
    if (name && name === UI.screen && html === UI.lastHtml) return;
    const same = name && name === UI.screen, y = ui.scrollTop;
    UI.screen = name; UI.lastHtml = html; ui.className = cls; ui.innerHTML = html; ui.scrollTop = same ? y : 0;
  },
  clear() { UI.screen = ''; UI.lastHtml = ''; ui.innerHTML = ''; ui.className = ''; },
  // out of any run: back to the menu scene
  menuState() { G.state = 'menu'; G.R = null; setPlayButtons(false); },

  main() {
    UI.menuState(); G.coop = 0; if (NET.role) NET.leave();
    const ch = CHAR[SAVE.selected], n = claimable();
    const r = RARITY[ch.rarity], m = MAP[SAVE.map], d = DIFFS.find(x => x.id === SAVE.diff), fi = SAVE.forms[ch.id] || 0;
    const ico = (a, e, t, extra = '') => `<button data-a="${a}"><i>${e}</i>${t}${extra}</button>`;
    UI.show(`<div class="menu">
      <h1>Dragon Ball<br><span>Survivor</span></h1>
      <div class="chips"><span class="chip gold">Z ${fmt(SAVE.zeni)}</span><span class="chip">${SAVE.unlocked.length}/${CHARS.length} fighters</span></div>
      <button class="mhero" data-a="chars" style="--c:${r.color}"><img src="${portrait(ch.id, fi, 48, 'bust')}" alt="">
        <span><small>${stars(ch.rarity)} ${r.name} · Lv ${charLevel(ch.id).lv}</small><b>${esc(ch.name)}</b><em>${esc(ch.title)}</em></span><u>Change</u></button>
      <button class="big go" data-a="maps">Battle<small>${m ? esc(m.name) : ''}${d ? ' · ' + d.name : ''}</small></button>
      <button class="big alt" data-a="mp">Multiplayer<small>Play with up to 3 friends</small></button>
      <div class="grid2 icons">
        ${ico('summon', '✨', 'Summon', SAVE.zeni >= SUMMON.cost || ADM.free ? '<b class="badge">!</b>' : '')}${ico('chars', '🥋', 'Fighters')}
        ${ico('abil', '💥', 'Abilities')}${ico('forms', '⚡', 'Forms')}
        ${ico('shop', '🏋️', 'Training')}${ico('gear', '🎁', 'Capsules')}
        ${ico('dragon', '🐉', 'Dragon Balls')}${ico('missions', '📜', 'Missions', n ? `<b class="badge">${n}</b>` : '')}
        ${ico('settings', '⚙️', 'Settings', ADM.on ? ' <b class="badge adm">ADMIN</b>' : '')}
      </div>
    </div>`, 'left');
  },

  // Fighters only come from summons
  summon() {
    const c1 = ADM.free ? 0 : SUMMON.cost, c10 = ADM.free ? 0 : SUMMON.cost10, left = SUMMON.pity - (SAVE.pity || 0);
    const legends = CHARS.filter(c => c.rarity === 3);
    UI.show(head('Summon') + `<div class="sbanner">
        <div class="sfigs">${legends.map(c => `<img src="${portrait(c.id, 0, 96, 'full')}" alt="${esc(c.name)}">`).join('')}</div>
        <div class="sinfo"><h3>Shenron's Summon</h3>
          <p>Fighters can't be bought: summon them! Every summon brings a fighter. A new one joins your roster; a fighter you already have becomes bonus XP for them.</p>
          <p class="rates">${RARITY.map((r, i) => `<span class="pill" style="--c:${r.color}">${stars(i)} ${r.name} ${SUMMON.rates[i]}%</span>`).join('')}</p>
          <p class="dim">Legendary guaranteed within <b class="gold">${left}</b> more summon${left === 1 ? '' : 's'}. ×10 always includes an Epic or better.</p>
          <div class="sbtns"><button class="big" data-a="roll" data-v="1" ${SAVE.zeni < c1 ? 'disabled' : ''}>Summon ×1<small>Z ${fmt(c1)}</small></button>
          <button class="big" data-a="roll" data-v="10" ${SAVE.zeni < c10 ? 'disabled' : ''}>Summon ×10<small>Z ${fmt(c10)}</small></button></div>
        </div></div>
      <h3>Collection ${SAVE.unlocked.length} / ${CHARS.length}</h3>
      <div class="cards coll">${CHARS.map(c => fCard(c, 'chars', 0, SAVE.unlocked.includes(c.id) ? 'Lv ' + charLevel(c.id).lv : stars(c.rarity))).join('')}</div>`);
  },
  reveal(res) {
    const best = Math.max(...res.map(r => r.r)), n = res.length, cost = ADM.free ? 0 : n === 10 ? SUMMON.cost10 : SUMMON.cost;
    UI.show(`<div class="modal reveal"><h2 class="${best === 3 ? 'win' : ''}">${best === 3 ? 'LEGENDARY!' : 'Summon Results'}</h2>
      <div class="rcards">${res.map((r, i) => { const c = CHAR[r.id], q = RARITY[r.r]; return `<div class="rcard r${r.r}" style="--c:${q.color};--d:${(.25 + i * .16).toFixed(2)}s"><div class="flip">
        <div class="front"><img src="${portrait(r.id, 0, 96, 'full')}" alt=""><b>${esc(c.name)}</b><small>${stars(r.r)} ${q.name}</small>${r.isNew ? '<i class="new">NEW!</i>' : `<i class="xp">+${fmt(r.xp)} XP</i>`}</div>
        <div class="back"></div></div></div>`; }).join('')}</div>
      <div class="rbtns"><button data-a="roll" data-v="${n}" ${SAVE.zeni < cost ? 'disabled' : ''}>Again ×${n} · Z ${fmt(cost)}</button><button class="small" data-a="summon">Done</button></div></div>`, 'overlay');
    best === 3 ? Sound.sfx.win() : best === 2 ? Sound.sfx.transform() : Sound.sfx.level();
  },

  // Two players on one device, or online with a friend who has this page open
  mp() {
    UI.menuState(); G.coop = 0; if (NET.role) NET.leave();
    if (!SAVE.unlocked.includes(SAVE.p2)) SAVE.p2 = SAVE.unlocked.find(id => id !== SAVE.selected) || SAVE.selected;
    const a = CHAR[SAVE.selected], b = CHAR[SAVE.p2], games = NET.openGames();
    const duo = (c, tag) => `<div class="duo"><img src="${portrait(c.id, SAVE.forms[c.id] || 0, 96, 'full')}" alt=""><b>${tag}</b><span>${esc(c.name)}</span></div>`;
    const online = NET.state === 'connecting' ? '<p class="dim">Connecting…</p>'
      : NET.state === 'none' ? '<p class="dim">Online play isn\'t available in this view. It works when this game is shared with friends who are signed in and have it open at the same time.</p>'
      : NET.p2p ? `<button class="big" data-a="host">Host a game</button>
        <p class="lbl">Join a friend's game</p>
        <div class="codein"><input id="joinCode" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Game code"><button data-a="joinCode">Join</button></div>
        <p class="dim">Your friend hosts a game and tells you its code.</p>`
      : `<button class="big" data-a="host">Host a game</button>
        <p class="lbl">Open games</p>
        <div class="list">${games.map(g => `<div class="row"><div><h4>Game ${esc(g.code)}</h4><p>Host: ${esc(g.ch)} · ${esc(g.map)}</p></div><button data-a="join" data-v="${esc(g.code)}">Join</button></div>`).join('')
          || '<p class="dim">No open games yet. Ask a friend to open this page and host one, or host your own.</p>'}</div>`;
    UI.show(head('Multiplayer') + `<div class="mpgrid">
      <div class="detail"><h3>Same Device</h3><p class="sub">Two players, one screen. Enemies and bosses get tougher.</p>
        <div class="duos">${duo(a, 'P1')}${duo(b, 'P2')}</div>
        <p class="lbl">Player 2 fighter</p>
        <div class="cards mini">${SAVE.unlocked.map(id => fCard(CHAR[id], 'p2', id === SAVE.p2, 'Lv ' + charLevel(id).lv)).join('')}</div>
        <p class="dim"><b>P1:</b> WASD · T transform · Space ultimate · left half of the screen.<br><b>P2:</b> arrows · / transform · Enter ultimate · right half of the screen.<br>Gamepads work too. Stand next to a downed partner to revive them.</p>
        <button class="big" data-a="coop">Choose battlefield</button></div>
      <div class="detail"><h3>Online</h3><p class="sub">Team up with up to 2 friends who have this page open. You fight as ${esc(a.name)}.</p>${online}</div>
    </div>`, '', 'mp');
  },
  lobby() {
    UI.menuState(); G.coop = 0;
    if (!NET.role) return UI.mp();
    const me = CHAR[SAVE.selected], slot = (c, tag) => c ? `<div class="duo"><img src="${portrait(c.id, 0, 96, 'full')}" alt=""><b>${tag}</b><span>${esc(c.name)}</span></div>`
      : `<div class="duo wait"><i>?</i><b>${tag}</b><span>Waiting…</span></div>`;
    let body;
    if (NET.role === 'host') {
      const m = MAP[SAVE.map], d = DIFFS.find(x => x.id === SAVE.diff), mates = NET.mates.map(x => CHAR[x.cfg.ch]), n = mates.length, mate = n > 0, code = '<b>' + esc(NET.code) + '</b>';
      body = `<div class="duos trio">${slot(me, 'You')}${slot(mates[0], 'Partner')}${slot(mates[1], 'Partner')}</div>
        <p class="hint">${!n ? 'Tell up to 2 friends to open Multiplayer and join game ' + code + '.' : n < NET.MAX ? 'Your partner is ready. One more friend can join game ' + code + ', or start now.' : 'Your team is ready!'}</p>
        <div class="row"><div><h4>${esc(m.name)}</h4><p>${d.name}</p></div><button class="small" data-a="maps">Change</button></div>
        <button class="big" data-a="netStart" ${mate ? '' : 'disabled'}>Start the fight</button>`;
    } else {
      const h = NET.peers.find(p => !p.sameTab && p.presence && p.presence.h === 1), hp = h ? h.presence : {};
      const hc = CHAR[hp.ch], m = MAP[hp.m], d = DIFFS.find(x => x.id === hp.d);
      // the other partner's fighter comes from their own presence (untrusted: only a roster id is read)
      const others = (Array.isArray(hp.ms) ? hp.ms : []).filter(x => x !== NET.myPeer).map(x => { const p = NET.peers.find(q => q.peer === x), c = p && p.presence && p.presence.cfg; return c && CHAR[c.ch]; }).filter(Boolean).slice(0, 1);
      body = `<div class="duos${others.length ? ' trio' : ''}">${slot(hc, 'Host')}${others.map(c => slot(c, 'Partner')).join('')}${slot(me, 'You')}</div>
        ${m ? `<div class="row"><div><h4>${esc(m.name)}</h4><p>${d ? d.name : ''}</p></div></div>` : ''}
        <p class="hint">${NET.spect ? 'A fight is on. You\'ll join the next one.' : h ? 'Waiting for the host to start the fight…' : 'Looking for the host…'}</p>`;
    }
    UI.show(head('Online Game ' + esc(NET.code), 'leaveNet') + `<div class="detail lobby">${body}<button class="small wide" data-a="leaveNet">Leave game</button></div>`, '', 'lobby');
  },
  netChanged() { if (UI.screen === 'mp') UI.mp(); else if (UI.screen === 'lobby') UI.lobby(); },

  // Fighter select: filterable roster, large art, full kit, form previews and how to unlock
  chars(id = UI.cid || SAVE.selected, pf) {
    if (!CHAR[id]) id = SAVE.selected;
    UI.cid = id;
    const ch = CHAR[id], own = SAVE.unlocked.includes(id), cl = charLevel(id), cur = SAVE.forms[id] || 0, fi = pf ?? cur, f = ch.forms[fi] || ch.forms[0];
    const flt = UI.cf || 'all', list = CHARS.filter(c => flt === 'all' || (flt === 'own' ? SAVE.unlocked.includes(c.id) : c.rarity === +flt));
    const st = ch.stats, m = k => fi ? f[k] || 1 : 1, col = f.aura || RARITY[ch.rarity].color;
    const bar = (n, v, max, shown) => `<div class="stat"><span>${n}</span><em>${shown}</em><i style="width:${Math.max(4, Math.min(100, v / max * 100))}%"></i></div>`;
    const tech = (wid, note = '') => WEAPONS[wid].secret && !SAVE.unlocked.includes(ch.id) ? `<div class="tech" style="--c:${WEAPONS[wid].color}"><i class="aicon none">?</i><div><b>??? Secret move${note}</b><small>Revealed when you summon this fighter.</small></div></div>`
      : `<div class="tech" style="--c:${WEAPONS[wid].color}"><img src="${abilityIconURL(wid)}" alt=""><div><b>${esc(WEAPONS[wid].name)}${note}</b><small>${esc(WEAPONS[wid].desc)}</small></div></div>`;
    const odds = (SUMMON.rates[ch.rarity] / CHARS.filter(c => c.rarity === ch.rarity).length).toFixed(2);
    const tabs = [['all', 'All ' + CHARS.length], ['own', 'Owned ' + SAVE.unlocked.length], ...RARITY.map((r, i) => [String(i), stars(i) + ' ' + r.name])];
    UI.show(head('Fighters') + `<div class="tabs">${tabs.map(([v, n]) => `<button class="${flt === v ? 'on' : ''}" data-a="cfilter" data-v="${v}">${n}</button>`).join('')}</div>
      <div class="split fsel">
      <div class="cards">${list.map(c => fCard(c, 'chars', c.id === id, SAVE.unlocked.includes(c.id) ? 'Lv ' + charLevel(c.id).lv : stars(c.rarity))).join('') || '<p class="dim">No fighters here yet.</p>'}</div>
      <div class="detail fdetail" style="--c:${RARITY[ch.rarity].color}">
        <div class="stage" style="--a:${col}">${rarTag(ch)}<img class="${own ? '' : 'locked'}" src="${portrait(id, fi, 160, 'full')}" alt="${esc(ch.name)}"></div>
        <div class="fname"><h3>${esc(ch.name)}</h3><span class="sub">${esc(ch.title)}</span></div>
        <p>${esc(ch.desc || '')}</p>
        ${own ? `<p class="dim">Level ${cl.lv} · ${fmt(cl.xp)} / ${fmt(cl.next)} XP · +${(cl.lv - 1) * 3}% damage &amp; HP</p>` : ''}
        <p class="lbl2">Stats${fi ? ' · ' + esc(f.name) : ''}</p>
        ${bar('Health', st.hp * m('hp'), 260, Math.round(st.hp * m('hp')))}${bar('Power', st.atk * m('atk'), 3, '×' + (st.atk * m('atk')).toFixed(2))}${bar('Speed', st.spd * m('spd'), 1.6, '×' + (st.spd * m('spd')).toFixed(2))}
        ${bar('Attack rate', 2 - st.cd * m('cd'), 1.5, 'cooldown ×' + (st.cd * m('cd')).toFixed(2))}${bar('Armor', st.armor + .5, 4.5, st.armor)}${bar('Critical', st.crit, .3, Math.round(st.crit * 100) + '%')}
        <p class="lbl2">Passive</p><p><b>${esc(ch.passive.name)}:</b> ${esc(ch.passive.desc)}</p>
        <p class="lbl2">Signature technique${ch.weapon2 ? 's' : ''}</p>${tech(ch.weapon)}${ch.weapon2 ? tech(ch.weapon2) : ''}
        <p class="lbl2">Ultimate</p><p><b style="color:${ch.ult.color}">${esc(ch.ult.name)}</b> <span class="dim">· ${ULT_KIND[ch.ult.type] || ''}</span></p>
        <p class="lbl2">Transformations</p>
        <div class="fforms">${ch.forms.map((g, i) => `<button class="${i === fi ? 'on' : ''} ${i > cur ? 'lock' : ''}" style="--c:${g.aura || '#ffffff'}" data-a="cform" data-v="${id}:${i}">${i > cur ? '🔒 ' : ''}${esc(g.name)}</button>`).join('')}</div>
        <div class="formbox" style="--c:${col}">
          <b>${esc(f.name)}</b> ${fi ? `<span class="dim">· ${AURA_NAME[f.auraStyle] || 'Ki aura'}</span>` : ''}
          <p>${fi ? `Power ×${f.atk} · Speed ×${f.spd || 1}${f.cd ? ' · Cooldown ×' + f.cd : ''}${f.hp ? ' · HP ×' + f.hp : ''}${f.special === 'dodge' ? '<br>Autonomous dodge: 30% evasion' : f.special === 'ego' ? '<br>Damage rises as HP falls' : ''}` : 'Starting form. Transform in battle by filling the Ki meter, then press T.'}</p>
          ${f.adds ? tech(f.adds, ' <span class="pill">new in this form</span>') : ''}
          ${fi ? (i => i <= cur ? '<span class="pill got">Unlocked</span>' : `<small class="dim">Unlock in Transformations: Z ${fmt(f.cost)} · fighter Lv ${f.req}${fi > cur + 1 ? ' · after the previous form' : ''}</small>`)(fi) : ''}
        </div>
        <p class="lbl2">How to unlock</p>
        <p class="dim">${own ? 'Recruited. Duplicate summons give this fighter bonus XP.' : `Summon only: ${odds}% per summon (${RARITY[ch.rarity].name} ${SUMMON.rates[ch.rarity]}% ÷ ${CHARS.filter(c => c.rarity === ch.rarity).length} fighters).${ch.rarity === 3 ? ` A Legendary is guaranteed within ${SUMMON.pity} summons.` : ''}`}</p>
        ${own ? (SAVE.selected === id ? '<button class="big" data-a="maps">Fight as ' + esc(ch.name) + '</button>' : `<button class="big" data-a="select" data-v="${id}">Select</button>`)
              : `<button class="big" data-a="summon">Summon</button>`}
      </div></div>`);
  },

  forms(id = SAVE.selected) {
    if (!SAVE.unlocked.includes(id)) id = SAVE.selected;
    const ch = CHAR[id], cur = SAVE.forms[id] || 0, lv = charLevel(id).lv;
    UI.show(head('Transformations') + `<div class="tabs">${SAVE.unlocked.map(c => `<button class="${c === id ? 'on' : ''}" data-a="forms" data-v="${c}">${esc(CHAR[c].name)}</button>`).join('')}</div>
      <p class="hint">Unlocked forms become available in battle: fill your Ki meter by defeating enemies, then press <b>T</b> to ascend to the next form.</p>
      <div class="forms">${ch.forms.map((f, i) => {
        const got = i <= cur, next = i === cur + 1, ok = next && lv >= f.req && SAVE.zeni >= f.cost;
        return `<div class="form ${got ? 'got' : ''}" style="--c:${f.aura || '#ffffff'}">
          <img src="${portrait(id, i, 96, 'bust')}" alt=""><h4>${esc(f.name)}</h4>
          <p>${i ? `Power ×${f.atk} · Speed ×${f.spd || 1}${f.cd ? ' · Cooldown ×' + f.cd : ''}${f.hp ? ' · HP ×' + f.hp : ''}${f.special === 'dodge' ? '<br><b>Autonomous dodge: 30% evasion</b>' : f.special === 'ego' ? '<br><b>Damage rises as HP falls</b>' : ''}` : 'Starting form'}</p>
          ${got ? '<span class="pill got">Unlocked</span>' : next ? `<button data-a="unlockForm" data-v="${id}" ${ok ? '' : 'disabled'}>Unlock · Z ${fmt(f.cost)}</button><small>Requires fighter Lv ${f.req}</small>` : `<small>Unlock previous form first</small>`}
        </div>`;
      }).join('')}</div>`);
  },

  shop() {
    UI.show(head('Training') + `<p class="hint">Permanent upgrades for every fighter.</p><div class="list">${SHOP.map(u => {
      const lv = SAVE.shop[u.id] || 0, cost = shopCost(u, lv), max = lv >= u.max;
      return `<div class="row"><div><h4>${esc(u.name)}</h4><p>${esc(u.desc)} per level${u.note ? `<br><span class="dim">${esc(u.note)}</span>` : ''}</p><div class="pips">${Array.from({length: u.max}, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div></div>
        <button data-a="buy" data-v="${u.id}" ${max || SAVE.zeni < cost ? 'disabled' : ''}>${max ? 'Max' : 'Z ' + fmt(cost)}</button></div>`;
    }).join('')}</div>`);
  },

  equip() {
    const items = SAVE.items.slice().sort((a, b) => b.rarity - a.rarity || b.value - a.value);
    const card = (it, eq) => `<button class="item" style="--c:${RARITY[it.rarity].color}" data-a="${eq ? 'unequip' : 'equip'}" data-v="${it.id}">
      <small>${RARITY[it.rarity].name} ${SLOTS[it.slot].name}</small><b>${esc(it.name)}</b><span>${fmtItemStat(it)}</span></button>`;
    UI.show(head('Capsules') + `<p class="hint">Equipment drops from bosses. Tap an item to equip it; tap an equipped item to remove it.</p>
      <div class="slots">${Object.keys(SLOTS).map(s => { const it = SAVE.items.find(i => i.id === SAVE.equipped[s]); return it ? card(it, 1) : `<div class="item empty"><small>${SLOTS[s].name}</small><b>Empty</b></div>`; }).join('')}</div>
      <h3>Inventory (${items.length})</h3>
      <div class="inv">${items.filter(i => !Object.values(SAVE.equipped).includes(i.id)).map(i => `<div class="invc">${card(i)}<button class="sell" data-a="sell" data-v="${i.id}">Sell Z ${fmt(sellPrice(i))}</button></div>`).join('') || '<p class="dim">No spare equipment yet. Defeat bosses to find capsules.</p>'}</div>`);
  },

  dragon() {
    const all = SAVE.dballs.every(Boolean);
    UI.show(head('Dragon Balls') + `<div class="balls">${SAVE.dballs.map((b, i) => `<img src="${ballCanvas(i + 1, b, 64)}" alt="${i + 1}-star ball ${b ? 'found' : 'missing'}">`).join('')}</div>
      <p class="hint">${all ? 'All seven Dragon Balls gathered! Summon the Eternal Dragon and make a wish.' : `Collected ${SAVE.dballs.filter(Boolean).length} / 7. Bosses can drop Dragon Balls (final bosses more often).`}</p>
      ${all ? `<div class="list">${WISHES.map(w => `<div class="row"><div><h4>${w.name}</h4><p>${w.desc}</p></div><button data-a="wish" data-v="${w.id}">Wish</button></div>`).join('')}</div>` : ''}
      <p class="dim">Wishes granted: ${SAVE.stats.wishes}</p>`);
  },

  missions(tab = 'daily') {
    const list = tab === 'daily' ? dailyMissions().map((m, i) => ({name: missionText(m), p: m.progress, g: m.n, r: m.r, done: m.claimed, id: i}))
      : ACHIEVEMENTS.map(a => { const [p, g] = a.check(SAVE); return {name: a.name, desc: a.desc, p, g, r: a.r, done: SAVE.achieved[a.id], id: a.id}; });
    UI.show(head('Missions') + `<div class="tabs"><button class="${tab === 'daily' ? 'on' : ''}" data-a="missions" data-v="daily">Daily</button><button class="${tab === 'ach' ? 'on' : ''}" data-a="missions" data-v="ach">Achievements</button></div>
      ${tab === 'daily' ? '<p class="hint">New missions every day. Progress counts from every run.</p>' : ''}
      <div class="list">${list.map(m => `<div class="row ${m.done ? 'done' : ''}"><div><h4>${esc(m.name)}</h4>${m.desc ? `<p>${esc(m.desc)}</p>` : ''}
        <div class="prog"><i style="width:${Math.min(100, m.p / m.g * 100)}%"></i></div><small>${fmt(Math.min(m.p, m.g))} / ${fmt(m.g)} · Reward Z ${fmt(m.r)}</small></div>
        <button data-a="claim" data-v="${tab}:${m.id}" ${m.done || m.p < m.g ? 'disabled' : ''}>${m.done ? 'Claimed' : 'Claim'}</button></div>`).join('')}</div>`);
  },

  settings(fromPause) {
    const s = SAVE.settings;
    UI.show((fromPause ? '<header class="top"><button class="back" data-a="pause">◀ Back</button><h2>Settings</h2></header>' : head('Settings')) + `<div class="list">
      <label class="row">Music volume <input type="range" min="0" max="1" step=".05" value="${s.music}" data-s="music"></label>
      <label class="row">Sound effects <input type="range" min="0" max="1" step=".05" value="${s.sfx}" data-s="sfx"></label>
      <label class="row">Screen shake <input type="checkbox" ${s.shake ? 'checked' : ''} data-s="shake"></label>
      <label class="row">Damage numbers <input type="checkbox" ${s.numbers ? 'checked' : ''} data-s="numbers"></label>
      <div class="row"><div><h4>Controls</h4><p>Move: WASD / arrows / drag on screen · Ultimate: Space · Transform: T · Pause: Esc<br>Same-device co-op, Player 2: arrows · Enter ultimate · / transform</p></div></div>
      ${fromPause ? '' : `<div class="row"><div><h4>Admin mode</h4><p>${ADM.on ? 'Unlocked for this session.' : 'Enter the passcode to unlock cheats.'}</p></div><button class="small" data-a="${ADM.on ? 'admin' : 'pin'}">${ADM.on ? 'Open' : 'Unlock'}</button></div>
      <div class="row"><div><h4>Reset progress</h4><p>Erase all saved progress on this device.</p></div><button class="danger" data-a="reset">Reset</button></div>`}
    </div>`);
  },

  pin() {
    const v = UI.pinV || '';
    UI.show(`<div class="modal pin"><h2>Admin Mode</h2><p class="sub">Enter the passcode</p>
      <div class="dots">${[0, 1, 2, 3].map(i => `<i class="${i < v.length ? 'on' : ''}"></i>`).join('')}</div>
      <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-a="pinKey" data-v="${n}">${n}</button>`).join('')}<button class="small" data-a="pinKey" data-v="del" aria-label="Delete">⌫</button><button data-a="pinKey" data-v="0">0</button><button class="small" data-a="settings">Cancel</button></div></div>`, 'overlay', 'pin');
  },
  admin() {
    const row = (v, name, desc, btn = 'Apply') => `<div class="row"><div><h4>${name}</h4><p>${desc}</p></div><button data-a="adm" data-v="${v}">${btn}</button></div>`;
    const tog = (v, name, desc) => `<div class="row"><div><h4>${name}</h4><p>${desc}</p></div><button class="${ADM[v] ? 'on' : 'small'} tog" data-a="adm" data-v="${v}">${ADM[v] ? 'ON' : 'OFF'}</button></div>`;
    UI.show(head('Admin Mode', 'settings') + `<p class="hint">Cheats for this device. Unlocks are saved; the switches last until the page reloads.</p><div class="list">
      ${tog('god', 'God mode', 'Your fighters take no damage.')}${tog('ohk', 'One-hit KO', 'Every hit defeats its target, bosses included.')}${tog('free', 'Free summons', 'Summons cost nothing.')}
      ${row('zeni', '+100,000 Zeni', 'Add Zeni to your wallet.')}${row('roster', 'Unlock every fighter', 'All ' + CHARS.length + ' fighters join your roster.')}
      ${row('forms', 'Max fighters', 'Every transformation unlocked and every fighter at level 30.')}${row('abil', 'Master every ability', 'Learn every technique at Lv ' + ABIL_MAX + '.')}
      ${row('shop', 'Max training', 'Every permanent upgrade at max.')}${row('maps', 'Unlock battlefields', 'Every battlefield and difficulty.')}
      ${row('balls', 'Seven Dragon Balls', 'Gather all seven to make a wish.')}${row('gear', 'Legendary capsules', 'A Legendary item for every slot, equipped.')}
      ${row('lock', 'Lock admin mode', 'Turn every switch off and lock.', 'Lock')}</div>`);
  },

  maps() {
    const ch = CHAR[SAVE.selected], p2 = G.coop ? CHAR[SAVE.p2] : null, host = NET.role === 'host';
    const unlockedMap = i => i === 0 || !!SAVE.clears[MAPS[i - 1].id];
    if (!unlockedMap(MAPS.findIndex(m => m.id === SAVE.map))) SAVE.map = 'earth';
    const m = MAP[SAVE.map], c = SAVE.clears[m.id] || {};
    const diffOk = d => d.id === 'normal' || (d.id === 'hard' ? c.normal : c.hard);
    if (!diffOk(DIFFS.find(d => d.id === SAVE.diff))) SAVE.diff = 'normal';
    UI.show(head('Choose Battlefield', host ? 'lobby' : G.coop ? 'mp' : 'main') + `<div class="maps">${MAPS.map((mp, i) => `<button class="mapc ${mp.id === SAVE.map ? 'on' : ''}" ${unlockedMap(i) ? `data-a="setMap" data-v="${mp.id}"` : 'disabled'} style="--g1:${mp.ground[0]};--g2:${mp.dirt}">
        <b>${esc(mp.name)}</b><small>${unlockedMap(i) ? esc(mp.desc) : 'Clear ' + esc(MAPS[i - 1].name) + ' to unlock'}</small>${SAVE.clears[mp.id] ? '<span class="pill got">Cleared</span>' : ''}</button>`).join('')}</div>
      <div class="detail wide"><h3>${esc(m.name)}</h3>
        <p><b>Enemies:</b> ${m.pool.map(p => esc(ENEMIES[p[0]].name)).join(', ')}</p>
        <p><b>Bosses:</b> ${m.bosses.map((b, i) => `${esc(BOSSES[b].name)} <span class="dim">(${Math.floor(BOSS_TIMES[i] / 60)}:${String(BOSS_TIMES[i] % 60).padStart(2, '0')})</span>`).join(' → ')}</p>
        <div class="tabs">${DIFFS.map(d => `<button class="${d.id === SAVE.diff ? 'on' : ''}" style="--c:${d.color}" ${diffOk(d) ? `data-a="setDiff" data-v="${d.id}"` : 'disabled'}>${d.name}${diffOk(d) ? '' : ' 🔒'}</button>`).join('')}</div>
        <p class="dim">Rewards ×${DIFFS.find(d => d.id === SAVE.diff).reward}. Hard unlocks after a Normal clear, Nightmare after Hard.</p>
        <div class="lrow"><b>Abilities</b>${[ch.weapon, ch.weapon2].filter(Boolean).map(id => `<img src="${abilityIconURL(id)}" alt="${esc(WEAPONS[id].name)}" title="${esc(WEAPONS[id].name)} (signature)">`).join('')}<span class="sep"></span>${SAVE.loadout.map(id => id ? `<img src="${abilityIconURL(id)}" alt="${esc(WEAPONS[id].name)}" title="${esc(WEAPONS[id].name)} Lv ${SAVE.abil[id]}">` : '<i class="emptyslot">+</i>').join('')}<button class="small" data-a="abil">Edit</button></div>
        ${host ? '<button class="big" data-a="lobby">Back to the lobby</button>' : `<button class="big" data-a="start">Fight as ${esc(ch.name)}${p2 ? ' + ' + esc(p2.name) : ''}</button>`}</div>`);
  },

  abil(sel) {
    syncAbilities();
    const ch = CHAR[SAVE.selected], sig = [ch.weapon, ch.weapon2].filter(Boolean), lv = id => SAVE.abil[id] || 0;
    sel = WEAPONS[sel] ? sel : WEAPONS[UI.abilSel] ? UI.abilSel : SAVE.loadout.find(Boolean) || ch.weapon;
    UI.abilSel = sel;
    const icon = (id, cls = '') => `<img class="aicon ${cls}" src="${abilityIconURL(id)}" alt="">`;
    const d = WEAPONS[sel], L = lv(sel), slotOf = SAVE.loadout.indexOf(sel);
    const stat = b => `${Math.round(d.base.dmg * b.dmg)} damage · ${(d.base.cd * b.cd).toFixed(2)}s cooldown`;
    UI.show(head('Abilities') + `
      <p class="hint">Tap a technique, then equip it to one of your <b>4 ability slots</b>. Every fight starts with only ${esc(ch.name)}'s signature move. Equipped techniques show up far more often when you level up. Upgrade techniques you own with Zeni to make them permanently stronger.</p>
      <div class="loadout">
        ${sig.map(id => `<button class="aslot sig ${id === sel ? 'on' : ''}" data-a="abil" data-v="${id}">${icon(id)}<b>${esc(WEAPONS[id].name)}</b><small>Signature · Lv ${lv(id)}</small></button>`).join('')}
        ${SAVE.loadout.map((id, i) => `<button class="aslot ${id ? '' : 'empty'} ${id && id === sel ? 'on' : ''}" data-a="slot" data-v="${i}"><kbd>${i + 1}</kbd>${id ? icon(id) + `<b>${esc(WEAPONS[id].name)}</b><small>Lv ${lv(id)}</small>` : `<i class="aicon none">+</i><b>Slot ${i + 1}</b><small>Empty</small>`}</button>`).join('')}
      </div>
      <div class="split">
        <div class="agrid">${Object.values(WEAPONS).filter(w => !w.secret).map(w => { const k = SAVE.loadout.indexOf(w.id); return `<button class="acard ${w.id === sel ? 'on' : ''} ${lv(w.id) ? '' : 'locked'}" style="--c:${w.color}" data-a="abil" data-v="${w.id}">${icon(w.id)}<b>${esc(w.name)}</b><small>${lv(w.id) ? 'Lv ' + lv(w.id) : '🔒 Z ' + fmt(w.cost)}</small>${k >= 0 ? `<i class="eq">${k + 1}</i>` : sig.includes(w.id) ? '<i class="eq sig">★</i>' : ''}</button>`; }).join('')}</div>
        <div class="detail adetail" style="--c:${d.color}">
          ${icon(sel, 'big')}
          <h3>${esc(d.name)}</h3>
          <p class="sub">${L ? `Mastery Lv ${L} / ${ABIL_MAX}` : 'Not learned yet'}${sig.includes(sel) ? ` · always active for ${esc(ch.name)}` : ''}</p>
          <p>${esc(d.desc)}</p>
          ${L ? `<div class="pips">${Array.from({length: ABIL_MAX}, (_, i) => `<i class="${i < L ? 'on' : ''}"></i>`).join('')}</div>` : ''}
          <p><b>${stat(abilBonus(Math.max(1, L)))}</b>${L && L < ABIL_MAX ? `<br><span class="dim">Next level: ${stat(abilBonus(L + 1))}</span>` : ''}</p>
          <p class="lbl">Evolutions in a run (max technique level + ${esc(PASSIVES[d.evo.req].name)})</p>
          <ol class="evolist">${d.evo.st.map((st, i) => `<li style="--c:${st.color}"><b>${'★'.repeat(i + 1)} ${esc(st.name)}</b><small>${esc(PASSIVES[d.evo.req].name)} Lv ${Math.min(EVO_NEED[i][0], PASSIVES[d.evo.req].max)}${EVO_NEED[i][1] > 1 ? ` · fighter Lv ${EVO_NEED[i][1]}` : ''}</small><span>${esc(evoText(st))}</span></li>`).join('')}</ol>
          ${L ? `<p class="lbl">Equip to slot</p><div class="eqrow">${SAVE.loadout.map((id, i) => `<button class="${i === slotOf ? 'on' : ''}" data-a="equipA" data-v="${i}">${i === slotOf ? '✓ ' : ''}Slot ${i + 1}</button>`).join('')}</div>
            ${slotOf >= 0 ? '<button class="small wide" data-a="unequipA">Unequip</button>' : ''}
            <button class="big" data-a="upA" ${L >= ABIL_MAX || SAVE.zeni < abilUpCost(L) ? 'disabled' : ''}>${L >= ABIL_MAX ? 'Mastered' : `Upgrade to Lv ${L + 1} · Z ${fmt(abilUpCost(L))}`}</button>`
          : `<button class="big" data-a="buyA" ${SAVE.zeni < d.cost ? 'disabled' : ''}>Learn · Z ${fmt(d.cost)}</button>`}
        </div>
      </div>`);
  },

  levelUp(opts, P = G.R.P) {
    UI.levelOpts = opts; UI.levelP = P; setPlayButtons(false);
    const info = o => {
      if (o.t === 'heal') return {name: 'Senzu Bean', tag: 'Restore', desc: 'Fully restore HP.', col: '#6ad84a'};
      if (o.t === 'zeni') return {name: 'Zeni Bag', tag: 'Bonus', desc: '+50 Zeni.', col: '#ffd23a'};
      if (o.t === 'evo') { const all = WEAPONS[o.id].evo.st, w = P.weapons.find(w => w.id === o.id) || {evo: 0}, st = all[Math.min(w.evo, all.length - 1)]; return {name: st.name, tag: 'EVOLUTION ' + '★'.repeat(w.evo + 1), desc: `${esc(wName(o.id, w.evo))} evolves: ${esc(evoText(st))}.`, col: st.color, evo: 1}; }
      if (o.t[0] === 'w') {
        const d = WEAPONS[o.id], w = P.weapons.find(w => w.id === o.id);
        if (!w) return {name: d.name, tag: 'NEW technique', desc: d.desc + ` <i>Evolves with ${PASSIVES[d.evo.req].name}.</i>`, col: d.icon};
        const delta = d.lv[w.lv - 1];
        return {name: d.name, tag: `Lv ${w.lv} → ${w.lv + 1}${w.lv + 1 === d.max ? ' (MAX)' : ''}`, desc: Object.entries(delta).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${STAT_NAMES[k]}`).join(', '), col: d.icon};
      }
      const p = PASSIVES[o.id], lv = P.passives[o.id] || 0;
      const evoFor = Object.values(WEAPONS).filter(w => w.evo.req === o.id).map(w => w.name).join(', ');
      return {name: p.name, tag: lv ? `Lv ${lv} → ${lv + 1}` : 'NEW passive', desc: p.desc + (evoFor ? ` <i>Evolves: ${evoFor}.</i>` : ''), col: p.color};
    };
    UI.show(`<div class="modal"><h2>${G.coop ? tagOf(P) + ' ' : ''}${opts.length > 3 ? 'Capsule Opened!' : 'Level Up!'}</h2><p class="sub">${G.coop ? esc(P.ch.name) + ': c' : 'C'}hoose a power</p><div class="choices">${opts.map((o, i) => {
      const f = info(o), ic = o.t[0] === 'w' || o.t === 'evo' ? `<img class="orb" src="${abilityIconURL(o.id)}" alt="">` : '<i class="orb"></i>';
      return `<button class="choice ${f.evo ? 'evo' : ''}" style="--c:${f.col}" data-a="choose" data-v="${i}">${ic}<small>${f.tag}</small><b>${esc(f.name)}</b><p>${f.desc}</p><kbd>${i + 1}</kbd></button>`;
    }).join('')}</div></div>`, 'overlay');
  },

  pause() {
    if (G.state !== 'play' || UI.levelOpts) return; // online, the power cards stay up while the fight runs
    G.state = 'pause'; setPlayButtons(false);
    const R = G.R, guest = R.guest, mine = guest ? [R.me] : R.PS.filter(p => p.ctl !== 'net');
    const build = P => `<div class="build">${G.coop ? `<b class="pill">${tagOf(P)} ${esc(P.ch.name)}</b>` : ''}${P.weapons.map(w => `<span class="pill" style="--c:${WEAPONS[w.id].icon}"><img class="pi" src="${abilityIconURL(w.id)}" alt="">${esc(wName(w.id, w.evo))} ${w.evo ? '★'.repeat(w.evo) : 'Lv ' + w.lv}</span>`).join('')}
      ${Object.entries(P.passives).map(([id, l]) => `<span class="pill">${esc(PASSIVES[id].name)} Lv ${l}</span>`).join('')}</div>
      ${guest ? '' : `<p class="dim">HP ${Math.ceil(P.hp)} / ${P.s.maxHp} · Damage ×${P.s.atk.toFixed(2)} · Armor ${P.s.armor} · Crit ${Math.round(P.s.crit * 100)}%</p>`}`;
    UI.show(`<div class="modal"><h2>Paused</h2>${guest ? '<p class="sub">The fight goes on while this menu is open.</p>' : ''}${mine.map(build).join('')}
      ${ADM.on && !guest ? `<div class="admrow"><b>Admin</b><button class="small" data-a="admRun" data-v="lvl">Level up</button><button class="small" data-a="admRun" data-v="ki">Full Ki + Ultimate</button><button class="small" data-a="admRun" data-v="boss" ${R.bossIdx < 3 && !R.boss ? '' : 'disabled'}>Next boss</button><button class="small" data-a="admRun" data-v="win">Instant victory</button></div>` : ''}
      <button class="big" data-a="resume">Resume</button><button data-a="settingsP">Settings</button>${guest ? '<button class="danger" data-a="leaveNet">Leave the game</button>' : '<button class="danger" data-a="quit">Retreat (keep rewards)</button>'}</div>`, 'overlay');
  },
  resume() { G.state = 'play'; UI.clear(); setPlayButtons(true); lastT = performance.now(); },

  result(d) {
    setPlayButtons(false);
    const R = d.R;
    UI.show(`<div class="modal result"><h2 class="${d.victory ? 'win' : 'lose'}">${d.victory ? 'Victory!' : 'Defeated'}</h2>
      <p class="sub">${esc(R.map.name)} · ${R.diff.name} · ${R.PS.map(p => esc(p.ch.name)).join(' + ')}</p>
      <div class="stats"><div><b>${Math.floor(R.t / 60)}:${String(Math.floor(R.t % 60)).padStart(2, '0')}</b>Time</div><div><b>${fmt(R.kills)}</b>Defeated</div><div><b>${R.me.lvl}</b>Level</div><div><b>${R.st.bosses}</b>Bosses</div></div>
      <div class="list"><div class="row"><span>Zeni collected</span><b>Z ${fmt(R.zeni)}</b></div><div class="row"><span>Survival bonus</span><b>Z ${fmt(d.timeBonus)}</b></div>
      ${d.winBonus ? `<div class="row"><span>Victory bonus</span><b>Z ${fmt(d.winBonus)}</b></div>` : ''}
      <div class="row"><span>Total</span><b class="gold">Z ${fmt(d.zeni)}</b></div><div class="row"><span>${G.coop ? 'Fighter' : esc(R.me.ch.name)} XP</span><b>+${fmt(d.cxp)}${d.lvUp ? ' · LEVEL UP!' : ''}</b></div></div>
      ${R.found.items.length ? `<h3>Capsules found</h3><div class="inv">${R.found.items.map(it => `<div class="item" style="--c:${RARITY[it.rarity].color}"><small>${RARITY[it.rarity].name}</small><b>${esc(it.name)}</b><span>${fmtItemStat(it)}</span></div>`).join('')}</div>` : ''}
      ${R.found.balls.length ? `<h3>Dragon Balls found</h3><div class="balls">${R.found.balls.map(n => `<img src="${ballCanvas(n + 1, 1, 48)}" alt="">`).join('')}</div>` : ''}
      ${NET.role === 'host' ? `<button class="big" data-a="netStart" ${NET.mates.length ? '' : 'disabled'}>Fight again together</button><button data-a="lobby">Back to the lobby</button><button class="small" data-a="leaveNet">Leave the game</button>`
        : NET.role === 'guest' ? '<button class="big" data-a="lobby">Back to the lobby</button><button class="small" data-a="leaveNet">Leave the game</button>'
        : '<button class="big" data-a="start">Fight again</button><button data-a="main">Main menu</button>'}</div>`, 'overlay');
  },
};

function sellPrice(it) { return Math.round(60 * RARITY[it.rarity].mul); }
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1800); }

const ACT = {
  main: () => UI.main(), maps: () => UI.maps(), abil: v => UI.abil(v), summon: () => UI.summon(), mp: () => UI.mp(),
  roll(n) {
    n = n === '10' ? 10 : 1;
    const cost = ADM.free ? 0 : n === 10 ? SUMMON.cost10 : SUMMON.cost; if (SAVE.zeni < cost) return toast('Not enough Zeni.');
    SAVE.zeni -= cost;
    const res = [];
    for (let i = 0; i < n; i++) res.push(summonOne(i === 9 && !res.some(r => r.r >= 2) ? 2 : 0));
    syncAbilities(); persist(); UI.reveal(res);
  },
  p2(id) { if (SAVE.unlocked.includes(id)) { SAVE.p2 = id; persist(); UI.mp(); } },
  coop() { G.coop = 1; UI.maps(); },
  host: () => NET.host(), join: code => NET.join(code),
  joinCode() {
    const code = String((document.getElementById('joinCode') || {}).value || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return toast('Game codes are 4 letters or numbers.');
    NET.join(code);
  },
  lobby() { if (NET.role === 'host') NET.hostLobby(); UI.lobby(); },
  leaveNet() { NET.leave(); UI.mp(); },
  netStart() { if (!NET.mates.length) return toast('Waiting for a partner to join…'); persist(); UI.clear(); setPlayButtons(true); NET.start(); },
  pin() { UI.pinV = ''; UI.pin(); },
  pinKey(k) {
    const v = UI.pinV || '';
    UI.pinV = k === 'del' ? v.slice(0, -1) : (v + k).slice(0, 4);
    if (UI.pinV.length < 4) return UI.pin();
    if (UI.pinV === ADMIN_PIN) { ADM.on = 1; UI.pinV = ''; Sound.sfx.win(); toast('Admin mode unlocked!'); return UI.admin(); }
    UI.pinV = ''; Sound.sfx.hurt(); toast('Wrong passcode.'); UI.pin();
  },
  admin() { if (ADM.on) UI.admin(); },
  adm(v) {
    if (!ADM.on) return;
    if (['god', 'ohk', 'free'].includes(v)) { ADM[v] = ADM[v] ? 0 : 1; return UI.admin(); }
    if (v === 'lock') { Object.assign(ADM, {on: 0, god: 0, ohk: 0, free: 0}); toast('Admin mode locked.'); return UI.settings(); }
    if (v === 'zeni') SAVE.zeni += 100000;
    if (v === 'roster') { SAVE.unlocked = CHARS.map(c => c.id); syncAbilities(); }
    if (v === 'forms') { let xp = 0; for (let l = 1; l < 30; l++) xp += Math.round(120 * Math.pow(l, 1.5)); CHARS.forEach(c => { SAVE.forms[c.id] = c.forms.length - 1; SAVE.charXp[c.id] = Math.max(SAVE.charXp[c.id] || 0, xp); }); }
    if (v === 'abil') for (const id in WEAPONS) SAVE.abil[id] = ABIL_MAX;
    if (v === 'shop') SHOP.forEach(u => SAVE.shop[u.id] = u.max);
    if (v === 'maps') MAPS.forEach(m => SAVE.clears[m.id] = {...SAVE.clears[m.id], normal: 1, hard: 1, nightmare: 1});
    if (v === 'balls') SAVE.dballs = [1, 1, 1, 1, 1, 1, 1];
    if (v === 'gear') for (const slot in SLOTS) { const S = SLOTS[slot], it = {id: SAVE.nextItemId++, slot, rarity: 3, value: +(S.base * RARITY[3].mul).toFixed(3), name: S.names[3]}; SAVE.items.push(it); SAVE.equipped[slot] = it.id; }
    persist(); Sound.sfx.level(); toast('Done!'); UI.admin();
  },
  admRun(v) {
    const R = G.R; if (!ADM.on || !R || R.guest) return;
    const mine = R.PS.filter(p => p.ctl !== 'net');
    if (v === 'win') { G.state = 'play'; return endRun(true); }
    if (v === 'lvl') { R.P = R.me; addXp(Math.max(0, R.me.xpNext - R.me.xp) / R.me.s.xp + .01); }
    if (v === 'ki') mine.forEach(P => { P.ki = 100; P.ult = 100; });
    if (v === 'boss' && R.bossIdx < 3 && !R.boss) spawnBoss(R.map.bosses[R.bossIdx], R.bossIdx);
    UI.resume();
  },
  slot(i) { const id = SAVE.loadout[+i], sel = UI.abilSel; if (id) return UI.abil(id); if (sel && SAVE.abil[sel]) ACT.equipA(i); },
  equipA(i) {
    const sel = UI.abilSel, j = SAVE.loadout.indexOf(sel); i = +i;
    if (!SAVE.abil[sel] || j === i || WEAPONS[sel].secret) return; // secret moves stay with their fighter
    if (j >= 0) SAVE.loadout[j] = SAVE.loadout[i]; // moving between slots swaps them
    SAVE.loadout[i] = sel; persist(); Sound.sfx.pick(); toast(`${WEAPONS[sel].name} → slot ${i + 1}`); UI.abil(sel);
  },
  unequipA() { const j = SAVE.loadout.indexOf(UI.abilSel); if (j < 0) return; SAVE.loadout[j] = null; persist(); UI.abil(); },
  upA() { const id = UI.abilSel, L = SAVE.abil[id] || 0, c = abilUpCost(L); if (!L || L >= ABIL_MAX || SAVE.zeni < c) return; SAVE.zeni -= c; SAVE.abil[id] = L + 1; persist(); Sound.sfx.level(); toast(`${WEAPONS[id].name} reached Lv ${L + 1}!`); UI.abil(id); },
  buyA() {
    const id = UI.abilSel, d = WEAPONS[id]; if (SAVE.abil[id] || SAVE.zeni < d.cost) return;
    SAVE.zeni -= d.cost; SAVE.abil[id] = 1;
    const free = SAVE.loadout.indexOf(null); if (free >= 0) SAVE.loadout[free] = id;
    persist(); Sound.sfx.win(); toast(d.name + ' learned!' + (free >= 0 ? ` Equipped to slot ${free + 1}.` : '')); UI.abil(id);
  }, chars: v => UI.chars(v), cform: v => { const [id, i] = String(v).split(':'); UI.chars(id, +i || 0); }, cfilter: v => { UI.cf = v; UI.chars(); }, forms: v => UI.forms(v), shop: () => UI.shop(), gear: () => UI.equip(),
  dragon: () => UI.dragon(), missions: v => UI.missions(v), settings: () => UI.settings(), settingsP: () => UI.settings(1),
  select(id) { SAVE.selected = id; persist(); UI.chars(id); },
  unlockForm(id) {
    const cur = SAVE.forms[id] || 0, f = CHAR[id].forms[cur + 1];
    if (!f || SAVE.zeni < f.cost || charLevel(id).lv < f.req) return;
    SAVE.zeni -= f.cost; SAVE.forms[id] = cur + 1; persist(); Sound.sfx.transform(); toast(f.name + ' unlocked!'); UI.forms(id);
  },
  buy(id) { const u = SHOP.find(u => u.id === id), lv = SAVE.shop[id] || 0, c = shopCost(u, lv); if (lv >= u.max || SAVE.zeni < c) return; SAVE.zeni -= c; SAVE.shop[id] = lv + 1; persist(); Sound.sfx.level(); UI.shop(); },
  equip(id) { const it = SAVE.items.find(i => i.id === +id); SAVE.equipped[it.slot] = it.id; persist(); Sound.sfx.pick(); UI.equip(); },
  unequip(id) { const it = SAVE.items.find(i => i.id === +id); delete SAVE.equipped[it.slot]; persist(); UI.equip(); },
  sell(id) { const i = SAVE.items.findIndex(i => i.id === +id); SAVE.zeni += sellPrice(SAVE.items[i]); SAVE.items.splice(i, 1); persist(); Sound.sfx.coin(); UI.equip(); },
  wish(id) {
    if (!SAVE.dballs.every(Boolean)) return;
    let res;
    if (id === 'char') { res = [summonOne(3)]; syncAbilities(); toast('Shenron summons ' + CHAR[res[0].id].name + '!'); }
    if (id === 'zeni') { SAVE.zeni += 25000; toast('Your wish is granted: 25,000 Zeni!'); }
    if (id === 'power') { SAVE.wishPower++; toast('Eternal power flows through all fighters!'); }
    SAVE.dballs = [0, 0, 0, 0, 0, 0, 0]; SAVE.stats.wishes++; persist(); Sound.sfx.transform(); res ? UI.reveal(res) : UI.dragon();
  },
  claim(v) {
    const [tab, id] = v.split(':');
    if (tab === 'daily') { const m = dailyMissions()[+id]; if (m.progress < m.n || m.claimed) return; m.claimed = 1; SAVE.zeni += m.r; }
    else { const a = ACHIEVEMENTS.find(a => a.id === id), [p, g] = a.check(SAVE); if (p < g || SAVE.achieved[id]) return; SAVE.achieved[id] = 1; SAVE.zeni += a.r; }
    persist(); Sound.sfx.coin(); UI.missions(tab);
  },
  reset(_, btn) { if (btn.dataset.sure) { resetSave(); Sound.volumes(); UI.main(); toast('Progress reset.'); } else { btn.dataset.sure = 1; btn.textContent = 'Tap again to confirm'; } },
  setMap(id) { SAVE.map = id; persist(); UI.maps(); },
  setDiff(id) { SAVE.diff = id; persist(); UI.maps(); },
  start() { persist(); UI.clear(); setPlayButtons(true); startRun(); },
  choose(i) {
    const o = UI.levelOpts && UI.levelOpts[+i]; if (!o) return;
    UI.levelOpts = null; Sound.sfx.pick();
    if (G.R.guest) { NET.guestPick(+i); return UI.resume(); } // the host applies it
    G.R.P = UI.levelP || G.R.P; applyOption(o); G.R.P.pendingLv--; G.R.P.choosing = 0; UI.resume();
  },
  pause: () => { G.state = 'play'; UI.pause(); }, resume: () => UI.resume(),
  quit() { G.state = 'play'; endRun(false); },
};

ui.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  Sound.init(); Sound.sfx.click();
  ACT[b.dataset.a](b.dataset.v, b);
});
ui.addEventListener('input', e => {
  const k = e.target.dataset.s; if (!k) return;
  SAVE.settings[k] = e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : +e.target.value;
  persist(); Sound.volumes();
});
// typing a game code must not reach the fight controls (T transforms, Space fires the ultimate)
document.addEventListener('keydown', e => { if (e.target.id === 'joinCode') { e.stopPropagation(); if (e.key === 'Enter') ACT.joinCode(); } });
window.addEventListener('keydown', e => {
  if (UI.levelOpts && /^Digit[1-4]$/.test(e.code)) ACT.choose(+e.code.slice(5) - 1);
  if (UI.screen === 'pin') { const d = /^(Digit|Numpad)(\d)$/.exec(e.code); if (d) ACT.pinKey(d[2]); else if (e.code === 'Backspace') ACT.pinKey('del'); }
});
// touch buttons: bottom-right acts for the solo fighter (co-op: Player 2), bottom-left for co-op Player 1
for (const [id, kind, left] of [['bUlt', 'ul', 0], ['bTf', 'tf', 0], ['bUlt2', 'ul', 1], ['bTf2', 'tf', 1]])
  document.getElementById(id).addEventListener('pointerdown', e => { e.stopPropagation(); if (G.R) act(kind, G.coop ? G.R.PS[left ? 0 : 1] : G.R.me); });
document.getElementById('bPause').addEventListener('pointerdown', e => { e.stopPropagation(); UI.pause(); });
document.addEventListener('pointerdown', () => { Sound.init(); if (!Sound.started && G.state === 'menu') { Sound.started = 1; Sound.music('menu'); } }, {once: false});

// start once the Mythic photo is decoded, so no sprite or portrait of it gets cached blank
Promise.all(Object.values(PHOTOS).map(i => i.decode().catch(() => {}))).then(() => {
  UI.main();
  NET.connect();
  requestAnimationFrame(frame); // started last: the loop reads every script's globals (NET, UI)
});

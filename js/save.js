// Local persistence of all progression.
'use strict';
const SAVE_KEY = 'dbsurvivor_save_v1';

function defaultSave() {
  return {
    zeni: 300, unlocked: ['goku', 'vegeta'], selected: 'goku', map: 'earth', diff: 'normal',
    pity: 0, p2: 'vegeta', // summons since the last Legendary; Player 2's fighter for same-device co-op
    forms: {},          // charId -> highest unlocked form index
    charXp: {},         // charId -> xp
    shop: {},           // upgradeId -> level
    abil: {kame: 1, galick: 1, masenko: 1, disc: 1}, // owned abilities -> permanent level (1-10)
    loadout: ['masenko', 'disc', null, null],        // equipped ability ids, active from the start of every run
    items: [], equipped: {}, nextItemId: 1,
    dballs: [0, 0, 0, 0, 0, 0, 0], wishPower: 0,
    clears: {},         // mapId -> {normal:1, hard:1, nightmare:1}
    stats: {kills: 0, bosses: 0, runs: 0, time: 0, evolves: 0, transforms: 0, ults: 0, zeni: 0, levels: 0, bestLevel: 0, wishes: 0},
    achieved: {},       // achId -> claimed
    daily: null,        // {date, list:[{k,n,r,progress,claimed}]}
    settings: {music: .5, sfx: .7, shake: 1, numbers: 1},
  };
}

let SAVE = loadSave();
syncAbilities();

function loadSave() {
  const d = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
    s.stats = {...d.stats, ...s.stats};
    s.settings = {...d.settings, ...s.settings};
    return s;
  } catch (e) { return d; }
}

function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch (e) { /* storage unavailable: progress lives for this session only */ }
}

function resetSave() { SAVE = defaultSave(); syncAbilities(); persist(); }

// Fighters' signature attacks count as owned abilities; drop unknown, unowned or duplicate loadout entries
function syncAbilities() {
  // fighters removed from the roster drop out of old saves
  SAVE.unlocked = SAVE.unlocked.filter(id => CHAR[id]);
  if (!CHAR[SAVE.selected]) SAVE.selected = SAVE.unlocked[0] || 'goku';
  if (!CHAR[SAVE.p2]) SAVE.p2 = SAVE.selected;
  for (const id of SAVE.unlocked) for (const w of [CHAR[id].weapon, CHAR[id].weapon2]) if (w && !SAVE.abil[w]) SAVE.abil[w] = 1;
  const lo = SAVE.loadout || [];
  SAVE.loadout = Array.from({length: LOADOUT}, (_, i) => { const id = lo[i]; return id && WEAPONS[id] && !WEAPONS[id].secret && SAVE.abil[id] && lo.indexOf(id) === i ? id : null; });
}

// Character level from XP: each level needs 120 * lvl^1.5
function charLevel(id) {
  let xp = SAVE.charXp[id] || 0, lv = 1;
  while (lv < 30 && xp >= Math.round(120 * Math.pow(lv, 1.5))) { xp -= Math.round(120 * Math.pow(lv, 1.5)); lv++; }
  return {lv, xp, next: Math.round(120 * Math.pow(lv, 1.5))};
}

function todayStr() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

function dailyMissions() {
  const t = todayStr();
  if (!SAVE.daily || SAVE.daily.date !== t) {
    let seed = [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
    const pool = MISSION_TEMPLATES.slice(), list = [];
    for (let i = 0; i < 3; i++) {
      const m = pool.splice(Math.floor(rnd() * pool.length), 1)[0], tier = Math.floor(rnd() * 3);
      list.push({k: m.k, n: m.ns[tier], r: m.r[tier], progress: 0, claimed: 0});
    }
    SAVE.daily = {date: t, list};
    persist();
  }
  return SAVE.daily.list;
}

function missionText(m) {
  return MISSION_TEMPLATES.find(t => t.k === m.k).text.replace('{n}', m.n.toLocaleString());
}

// Aggregate permanent bonuses: shop + equipment + wishes
function permanentMods() {
  const m = {atk: 0, hp: 0, spd: 0, regen: 0, armor: 0, cd: 0, magnet: 0, xp: 0, zeni: 0, ult: 0, revive: 0, crit: 0, hpPct: 0};
  for (const u of SHOP) { const lv = SAVE.shop[u.id] || 0; for (const k in u.mods) m[k] += u.mods[k] * lv; }
  for (const slot in SAVE.equipped) {
    const it = SAVE.items.find(i => i.id === SAVE.equipped[slot]);
    if (it) m[SLOTS[it.slot].stat] += it.value;
  }
  m.atk += SAVE.wishPower * .1; m.hpPct += SAVE.wishPower * .1;
  return m;
}

// One fighter summon: roll a rarity (Legendary forced at the pity limit), then a fighter of that rarity.
// New fighters join the roster; duplicates become bonus XP for that fighter.
function summonOne(min = 0) {
  SAVE.pity = (SAVE.pity || 0) + 1;
  let r = SUMMON.rates.length - 1, x = Math.random() * 100;
  while (r > 0 && (x -= SUMMON.rates[r]) >= 0) r--;
  if (SAVE.pity >= SUMMON.pity) r = Math.max(r, 3);
  r = Math.max(r, min);
  if (r >= 3) SAVE.pity = 0;
  const pool = CHARS.filter(c => c.rarity === r), c = pool[Math.floor(Math.random() * pool.length)];
  const isNew = !SAVE.unlocked.includes(c.id);
  if (isNew) SAVE.unlocked.push(c.id); else SAVE.charXp[c.id] = (SAVE.charXp[c.id] || 0) + SUMMON.dupeXp[r];
  return {id: c.id, r, isNew, xp: isNew ? 0 : SUMMON.dupeXp[r]};
}

function rollItem(luck = 0) {
  const slots = Object.keys(SLOTS), slot = slots[Math.floor(Math.random() * slots.length)];
  let roll = Math.random() * 100 - luck, ri = 0;
  for (let i = 3; i >= 0; i--) { const cum = RARITY.slice(i).reduce((a, r) => a + r.w, 0); if (roll < cum) { ri = i; break; } } // gear stops at Legendary
  const S = SLOTS[slot], value = +(S.base * RARITY[ri].mul * (0.85 + Math.random() * .3)).toFixed(3);
  return {id: SAVE.nextItemId++, slot, rarity: ri, value, name: S.names[Math.min(ri, S.names.length - 1)]};
}

function fmtItemStat(it) {
  const S = SLOTS[it.slot], v = it.value;
  if (S.fmt.startsWith('%')) return (v > 0 ? '+' : '') + Math.round(v * 100) + S.fmt;
  return '+' + (Math.round(v * 10) / 10) + S.fmt;
}

// Mogul Bay — browser UI. Builds the DOM once, then updates the numbers,
// progress bars and feeds every animation frame. All game rules live in
// sim.js; this file only renders state and forwards clicks and keys.

import {
  BUSINESS_DEFS, GLOBAL_UPGRADES, ACHIEVEMENTS, WIN_NET_WORTH,
  UPGRADE_NAMES, fmtMoney, fmtRate, fmtClock, nextBusinessCost,
  nextUpgradeCost, cycleSeconds, cyclePayout, autoIncomePerSec,
  netWorth, workValue,
  buyBusiness, buyUpgrade, hireManager, runCycle, work, buyGlobalUpgrade,
  logLine,
} from './sim.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

// ---------------------------------------------------------------- sound

let audioCtx = null;
function beep(freq, dur = 0.07, type = 'sine', vol = 0.05) {
  if (state.muted) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + dur);
  } catch { /* sound is decoration; never break the game */ }
}
const sfx = {
  click: () => beep(660, 0.05, 'square', 0.03),
  cash: () => { beep(880, 0.06); setTimeout(() => beep(1320, 0.09), 60); },
  buy: () => { beep(523, 0.07); setTimeout(() => beep(784, 0.1), 70); },
  error: () => beep(160, 0.12, 'sawtooth', 0.04),
  win: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.16), i * 130)); },
};

// ---------------------------------------------------------------- state + build

let state;
let onRequestNewGame = null;
let lastLogLength = 0;
let lastWon = false;
let chartCtx = null;

const bizRefs = []; // per business: {card, fill, runBtn, buyBtn, upgBtn, mgrBtn, ownedEl, payoutEl, cycleEl}
const upgRefs = []; // per global upgrade: {row, btn}

export function initUI(gameState, callbacks) {
  state = gameState;
  onRequestNewGame = callbacks?.onRequestNewGame ?? null;
  buildHeader();
  buildBusinesses();
  buildSide();
  buildOverlays();
  bindKeys();
  chartCtx = $('#chart').getContext('2d');
  $('#work-btn').addEventListener('click', () => doWork());
  $('#pause-btn').addEventListener('click', togglePause);
  $('#speed-btn').addEventListener('click', toggleSpeed);
  $('#mute-btn').addEventListener('click', toggleMute);
  $('#new-btn').addEventListener('click', () => {
    if (window.confirm('Start a brand new empire? Your current save will be lost.')) onRequestNewGame?.();
  });
  $('#help-btn').addEventListener('click', () => showOverlay('help'));
  $('#overlay-btn').addEventListener('click', hideOverlay);
  $('#win-btn').addEventListener('click', hideOverlay);
  updateMuteBtn();
  logLine(state, '🏙️ Welcome to Mogul Bay! Buy a Lemonade Stand and run its first cycle.');
}

function buildHeader() {
  const hud = $('#hud');
  hud.innerHTML = '';
  const mk = (id, label) => {
    const box = el('div', 'stat');
    box.append(el('span', 'lbl', label));
    box.append(el('span', 'val', '—'));
    box.id = id;
    hud.append(box);
    return box;
  };
  mk('stat-cash', '💵 Cash');
  mk('stat-worth', '👑 Net worth');
  mk('stat-auto', '🤖 Auto /s');
  mk('stat-clock', '🕒 Time');
  mk('stat-goal', '🎯 Goal $1B');
}

// ---------------------------------------------------------------- businesses

function buildBusinesses() {
  const list = $('#biz-list');
  list.innerHTML = '';
  BUSINESS_DEFS.forEach((def, i) => {
    const card = el('div', 'biz');
    card.id = `biz-${def.id}`;

    const head = el('div', 'biz-head');
    head.append(el('span', 'biz-icon', def.icon));
    const titles = el('div', 'biz-titles');
    titles.append(el('div', 'biz-name', def.name));
    titles.append(el('div', 'biz-blurb', def.blurb));
    head.append(titles);
    const ownedEl = el('div', 'biz-owned', '×0');
    head.append(ownedEl);
    card.append(head);

    const mid = el('div', 'biz-mid');
    const payoutEl = el('div', 'biz-payout', '—');
    const cycleEl = el('div', 'biz-cycle', '—');
    mid.append(payoutEl, cycleEl);
    card.append(mid);

    const bar = el('div', 'progress');
    const fill = el('div', 'fill');
    bar.append(fill);
    card.append(bar);

    const row = el('div', 'biz-btns');
    const runBtn = el('button', 'btn run', '▶ Run cycle');
    runBtn.title = `Start a cycle (key ${i + 1})`;
    runBtn.addEventListener('click', () => {
      if (runCycle(state, i)) { sfx.click(); } else { sfx.error(); }
    });
    const buyBtn = el('button', 'btn buy', 'Buy');
    buyBtn.title = `Buy one (Shift+${i + 1})`;
    buyBtn.addEventListener('click', () => {
      if (buyBusiness(state, i)) { sfx.buy(); refreshStatic(); } else sfx.error();
    });
    const upgBtn = el('button', 'btn upg', 'Upgrade');
    upgBtn.addEventListener('click', () => {
      if (buyUpgrade(state, i)) { sfx.buy(); refreshStatic(); } else sfx.error();
    });
    const mgrBtn = el('button', 'btn mgr', '👔 Manager');
    mgrBtn.addEventListener('click', () => {
      if (hireManager(state, i)) { sfx.buy(); refreshStatic(); } else sfx.error();
    });
    row.append(runBtn, buyBtn, upgBtn, mgrBtn);
    card.append(row);

    list.append(card);
    bizRefs.push({ card, fill, runBtn, buyBtn, upgBtn, mgrBtn, ownedEl, payoutEl, cycleEl });
  });
}

// ---------------------------------------------------------------- side panel

function buildSide() {
  // Global upgrades.
  const upgList = $('#upg-list');
  upgList.innerHTML = '';
  GLOBAL_UPGRADES.forEach((u, i) => {
    const row = el('div', 'upg');
    row.append(el('span', 'upg-icon', u.icon));
    const body = el('div', 'upg-body');
    body.append(el('div', 'upg-name', u.name));
    body.append(el('div', 'upg-desc', u.desc));
    row.append(body);
    const btn = el('button', 'btn buy', fmtMoney(u.cost));
    btn.addEventListener('click', () => {
      if (buyGlobalUpgrade(state, i)) { sfx.buy(); refreshStatic(); } else sfx.error();
    });
    row.append(btn);
    upgList.append(row);
    upgRefs.push({ row, btn });
  });

  // Achievements.
  const achList = $('#ach-list');
  achList.innerHTML = '';
  ACHIEVEMENTS.forEach((a) => {
    const row = el('div', 'ach');
    row.id = `ach-${a.id}`;
    row.append(el('span', 'ach-icon', '🔒'));
    const body = el('div', 'ach-body');
    body.append(el('div', 'ach-name', a.name));
    body.append(el('div', 'ach-desc', a.desc));
    row.append(body);
    achList.append(row);
  });
}

function buildOverlays() {
  $('#overlay-title').textContent = '🏙️ MOGUL BAY';
  $('#overlay-body').innerHTML =
    '<b>Build a business empire from a lemonade stand to a rocket port.</b><br><br>' +
    'Buy a business, run its cycle to earn cash, then buy more, upgrade them, ' +
    'and hire managers so they run themselves. Watch the market: booms, viral ' +
    'moments and crashes change what every business pays.<br><br>' +
    'Reach a net worth of <b>$1,000,000,000</b> to become a billionaire. ' +
    'Your game saves itself in this browser, and you keep earning while away.<br><br>' +
    '<b>Mouse:</b> click Run / Buy / Upgrade / Manager, or the big Work button.<br>' +
    '<b>Keys:</b> 1–8 run a cycle · Shift+1–8 buy · Space hustle · P pause · M mute.';
}

// ---------------------------------------------------------------- actions

function doWork() {
  const amount = work(state);
  sfx.cash();
  const btn = $('#work-btn');
  btn.classList.remove('pop');
  void btn.offsetWidth; // restart the pop animation
  btn.classList.add('pop');
  const float = el('span', 'float', `+${fmtMoney(amount)}`);
  float.style.left = `${30 + Math.random() * 40}%`;
  $('#work-wrap').append(float);
  setTimeout(() => float.remove(), 900);
  refreshStatic();
}

function togglePause() {
  state.paused = !state.paused;
  $('#pause-btn').textContent = state.paused ? '▶ Resume (P)' : '⏸ Pause (P)';
  $('#paused-banner').classList.toggle('hidden', !state.paused);
  sfx.click();
}

function toggleSpeed() {
  state.speed = state.speed === 1 ? 3 : 1;
  $('#speed-btn').textContent = `⏩ ${state.speed}× speed`;
  sfx.click();
}

function toggleMute() {
  state.muted = !state.muted;
  updateMuteBtn();
  if (!state.muted) sfx.click();
}

function updateMuteBtn() {
  $('#mute-btn').textContent = state.muted ? '🔇 Muted (M)' : '🔊 Sound (M)';
}

// ---------------------------------------------------------------- overlays

function showOverlay(which) {
  const ov = $('#overlay');
  ov.classList.remove('hidden');
  $('#overlay-title').textContent = which === 'win' ? '👑 BILLIONAIRE!' : '🏙️ MOGUL BAY';
  if (which === 'win') {
    $('#overlay-body').innerHTML =
      `You did it — your empire is worth <b>${fmtMoney(netWorth(state))}</b>! ` +
      `Total earned ${fmtMoney(state.totalEarned)} in ${fmtClock(state.playSeconds)}. ` +
      'The board is yours now. Keep playing: there is always a bigger number.';
    $('#overlay-btn').textContent = '▶ Keep building the empire';
    sfx.win();
  } else {
    buildOverlays();
    $('#overlay-btn').textContent = '▶ Start building';
  }
}

function hideOverlay() {
  $('#overlay').classList.add('hidden');
  sfx.click();
}

// ---------------------------------------------------------------- keyboard

function bindKeys() {
  document.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === ' ') { e.preventDefault(); doWork(); return; }
    if (e.key === 'p' || e.key === 'P') { togglePause(); return; }
    if (e.key === 'm' || e.key === 'M') { toggleMute(); return; }
    if (e.key === 'h' || e.key === 'H') { showOverlay('help'); return; }
    if (e.key === 'Escape') { hideOverlay(); return; }
    const n = Number.parseInt(e.key, 10);
    if (n >= 1 && n <= BUSINESS_DEFS.length) {
      const i = n - 1;
      if (e.shiftKey) {
        if (buyBusiness(state, i)) { sfx.buy(); refreshStatic(); } else sfx.error();
      } else if (runCycle(state, i)) {
        sfx.click();
      } else {
        sfx.error();
      }
    }
  });
}

// ---------------------------------------------------------------- render

function setVal(id, text) {
  const n = document.querySelector(`#${id} .val`);
  if (n && n.textContent !== text) n.textContent = text;
}

/** Rebuild the parts that only change on a purchase (buttons, costs, lists). */
export function refreshStatic() {
  BUSINESS_DEFS.forEach((def, i) => {
    const b = state.businesses[i];
    const r = bizRefs[i];
    r.ownedEl.textContent = `×${b.owned}`;
    r.card.classList.toggle('owned', b.owned > 0);
    r.card.classList.toggle('managed', b.manager);
    const cost = nextBusinessCost(state, i);
    r.buyBtn.textContent = `Buy ${fmtMoney(cost)}`;
    r.buyBtn.disabled = state.cash < cost;
    const uc = nextUpgradeCost(state, i);
    if (b.owned === 0) {
      r.upgBtn.textContent = 'Upgrade —';
      r.upgBtn.disabled = true;
    } else if (uc === null) {
      r.upgBtn.textContent = '★ Maxed';
      r.upgBtn.disabled = true;
    } else {
      r.upgBtn.textContent = `⬆ ${UPGRADE_NAMES[b.upgrades]} ${fmtMoney(uc)}`;
      r.upgBtn.disabled = state.cash < uc;
    }
    if (b.manager) {
      r.mgrBtn.textContent = '👔 Managed';
      r.mgrBtn.disabled = true;
    } else {
      r.mgrBtn.textContent = `👔 ${fmtMoney(def.manager)}`;
      r.mgrBtn.disabled = b.owned === 0 || state.cash < def.manager;
    }
  });
  GLOBAL_UPGRADES.forEach((u, i) => {
    const r = upgRefs[i];
    const owned = state.globalUpgrades[i];
    r.row.classList.toggle('owned', owned);
    r.btn.textContent = owned ? '✓ Owned' : fmtMoney(u.cost);
    r.btn.disabled = owned || state.cash < u.cost;
  });
  ACHIEVEMENTS.forEach((a) => {
    const row = document.querySelector(`#ach-${a.id}`);
    if (!row) return;
    const got = Boolean(state.achievements[a.id]);
    row.classList.toggle('got', got);
    row.querySelector('.ach-icon').textContent = got ? '🏆' : '🔒';
  });
  $('#work-pay').textContent = `pays ${fmtMoney(workValue(state))} × combo`;
  const goalPct = Math.min(100, (netWorth(state) / WIN_NET_WORTH) * 100);
  $('#goal-fill').style.width = `${goalPct}%`;
  $('#goal-text').textContent = `${goalPct.toFixed(goalPct < 1 ? 2 : 1)}% to $1B`;
}

export function render() {
  const worth = netWorth(state);
  setVal('stat-cash', fmtMoney(state.cash));
  setVal('stat-worth', fmtMoney(worth));
  setVal('stat-auto', `${fmtRate(autoIncomePerSec(state))}/s`);
  setVal('stat-clock', fmtClock(state.playSeconds));
  setVal('stat-goal', fmtMoney(WIN_NET_WORTH));

  BUSINESS_DEFS.forEach((def, i) => {
    const b = state.businesses[i];
    const r = bizRefs[i];
    r.fill.style.width = `${Math.min(100, b.progress * 100)}%`;
    r.fill.classList.toggle('running', b.running);
    r.runBtn.disabled = b.owned === 0 || b.running;
    r.runBtn.textContent = b.manager ? '🤖 Auto-running' : b.running ? '⏳ Running…' : '▶ Run cycle';
    r.payoutEl.textContent = b.owned === 0
      ? 'Not owned yet'
      : `${fmtMoney(cyclePayout(state, i))} per cycle · ${cycleSeconds(state, i).toFixed(1)}s`;
    r.cycleEl.textContent = b.owned === 0
      ? `First unit: ${fmtMoney(def.cost)}`
      : `Upgrades: ${b.upgrades}/3${b.manager ? ' · 👔 managed' : ''}`;
    r.buyBtn.disabled = state.cash < nextBusinessCost(state, i);
  });

  // Combo meter.
  const comboEl = $('#combo');
  if (state.combo > 1 && state.now <= state.comboUntil) {
    comboEl.textContent = `🔥 Combo ×${(1 + (state.combo - 1) * 0.1).toFixed(1)} (${state.combo})`;
    comboEl.classList.remove('hidden');
  } else {
    comboEl.classList.add('hidden');
  }

  // Active market events.
  const evBox = $('#events');
  const active = state.events.map((e) => {
    const left = Math.max(0, e.until - state.now);
    const label = e.scope === 'one'
      ? `${BUSINESS_DEFS.find((d) => d.id === e.bizId)?.name ?? ''} ×${e.mult}`
      : e.speed ? 'Rush hour ×2 speed' : `Market ×${e.mult}`;
    return `${label} · ${Math.ceil(left)}s left`;
  });
  const evText = active.join('  •  ');
  if (evBox.textContent !== evText) evBox.textContent = active.length ? `📰 ${evText}` : '📰 Market calm. Something always happens soon…';

  // Feed: only re-render when a line was added.
  if (state.log.length !== lastLogLength) {
    lastLogLength = state.log.length;
    const feed = $('#feed');
    feed.innerHTML = '';
    for (const line of state.log.slice(0, 12)) {
      feed.append(el('div', 'feed-line', line.text));
    }
  }

  // Win overlay, once.
  if (state.won && !lastWon) {
    lastWon = true;
    showOverlay('win');
  }

  drawChart();
  refreshAffordability();
}

/** Cheap per-frame pass: only the disabled state of buy buttons. */
function refreshAffordability() {
  BUSINESS_DEFS.forEach((def, i) => {
    bizRefs[i].buyBtn.disabled = state.cash < nextBusinessCost(state, i);
  });
}

function drawChart() {
  if (!chartCtx) return;
  const c = $('#chart');
  const w = c.width;
  const h = c.height;
  const ctx = chartCtx;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#12151d';
  ctx.fillRect(0, 0, w, h);
  const data = state.history;
  ctx.fillStyle = '#8a8fa0';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('Net worth over time', 8, 14);
  if (data.length < 2) {
    ctx.fillText('Play a little — your empire\'s curve draws itself here.', 8, h / 2);
    return;
  }
  const lo = Math.max(1, Math.min(...data));
  const hi = Math.max(...data, lo * 1.1);
  const logLo = Math.log10(lo);
  const logHi = Math.log10(hi);
  const x = (i) => (i / (data.length - 1)) * (w - 16) + 8;
  const y = (v) => h - 8 - ((Math.log10(Math.max(1, v)) - logLo) / Math.max(0.001, logHi - logLo)) * (h - 26);
  ctx.strokeStyle = '#2a2f3c';
  ctx.beginPath();
  ctx.moveTo(8, h - 8);
  ctx.lineTo(w - 8, h - 8);
  ctx.stroke();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.beginPath();
  data.forEach((v, i) => { if (i === 0) ctx.moveTo(x(i), y(v)); else ctx.lineTo(x(i), y(v)); });
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.fillStyle = '#ffd166';
  ctx.fillText(fmtMoney(hi), 8, 26);
  ctx.fillStyle = '#8a8fa0';
  ctx.fillText(fmtMoney(lo), 8, h - 12);
}

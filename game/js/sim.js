// Mogul Bay — pure simulation logic. No DOM, no network, no imports.
// The browser UI (ui.js) and the headless self-test (main.ts) both drive
// this module. All randomness flows through a serialisable xorshift state
// so a saved game restores exactly and a seeded game replays exactly.

/** One business you can buy, upgrade and staff. */
export const BUSINESS_DEFS = [
  { id: 'lemonade', name: 'Lemonade Stand', icon: '🍋', blurb: 'Squeezed fresh, sold on the corner.', cost: 15, payout: 1, cycle: 2, manager: 250 },
  { id: 'truck', name: 'Food Truck', icon: '🚚', blurb: 'Tacos on wheels, lines around the block.', cost: 120, payout: 9, cycle: 4, manager: 1500 },
  { id: 'coffee', name: 'Coffee Shop', icon: '☕', blurb: 'Flat whites and free Wi-Fi.', cost: 1300, payout: 75, cycle: 6, manager: 12000 },
  { id: 'bakery', name: 'Bakery', icon: '🥐', blurb: 'Warm bread at dawn, every dawn.', cost: 14000, payout: 600, cycle: 9, manager: 120000 },
  { id: 'burger', name: 'Burger Joint', icon: '🍔', blurb: 'Smash burgers, milkshakes, neon sign.', cost: 160000, payout: 5200, cycle: 12, manager: 1100000 },
  { id: 'startup', name: 'Tech Startup', icon: '💻', blurb: 'An app that disrupts napping.', cost: 1800000, payout: 48000, cycle: 15, manager: 9000000 },
  { id: 'mall', name: 'Shopping Mall', icon: '🛍️', blurb: 'Three floors of pure foot traffic.', cost: 22000000, payout: 420000, cycle: 20, manager: 90000000 },
  { id: 'rocket', name: 'Rocket Port', icon: '🚀', blurb: 'Tickets to orbit. The sky is not the limit.', cost: 300000000, payout: 3800000, cycle: 25, manager: 800000000 },
];

/** Cost multiplier of the next unit of a business you already own. */
export const COST_GROWTH = 1.15;
/** Upgrade tiers per business: each doubles payout. Costs are multiples of base cost. */
export const UPGRADE_COST_MULTS = [10, 80, 600];
export const UPGRADE_NAMES = ['Copper', 'Silver', 'Gold'];

/** One-time empire-wide upgrades. `mult` multiplies every payout. */
export const GLOBAL_UPGRADES = [
  { id: 'ads', name: 'Local Ads', icon: '📣', desc: 'Flyers everywhere. All payouts ×1.5.', cost: 500, mult: 1.5 },
  { id: 'loyalty', name: 'Loyalty Cards', icon: '🎫', desc: 'Stamp collectors, unite. All payouts ×1.5.', cost: 5000, mult: 1.5 },
  { id: 'supply', name: 'Supply Contracts', icon: '📦', desc: 'Bulk buying power. All payouts ×2.', cost: 60000, mult: 2 },
  { id: 'franchise', name: 'Franchise License', icon: '🏪', desc: 'Your brand, their money. All payouts ×2.', cost: 800000, mult: 2 },
  { id: 'ai', name: 'AI Automation', icon: '🤖', desc: 'Robots run the till. All payouts ×2, cycles 20% faster.', cost: 12000000, mult: 2, speed: 0.8 },
  { id: 'monopoly', name: 'Global Monopoly', icon: '🌍', desc: 'You own the whole board. All payouts ×3.', cost: 150000000, mult: 3 },
];

/** Net worth that crowns you a billionaire and wins the game. */
export const WIN_NET_WORTH = 1_000_000_000;
/** A game day lasts this many real seconds. */
export const DAY_SECONDS = 120;

export const ACHIEVEMENTS = [
  { id: 'worth-1k', name: 'First Grand', desc: 'Reach $1,000 net worth.', worth: 1000 },
  { id: 'worth-100k', name: 'Six Figures', desc: 'Reach $100,000 net worth.', worth: 100000 },
  { id: 'worth-1m', name: 'Millionaire', desc: 'Reach $1,000,000 net worth.', worth: 1000000 },
  { id: 'worth-100m', name: 'Centimillionaire', desc: 'Reach $100,000,000 net worth.', worth: 100000000 },
  { id: 'worth-1b', name: 'Billionaire', desc: 'Reach $1,000,000,000 net worth.', worth: 1000000000 },
  { id: 'biz-10', name: 'Small Chain', desc: 'Own 10 businesses in total.', owned: 10 },
  { id: 'biz-25', name: 'Growing Empire', desc: 'Own 25 businesses in total.', owned: 25 },
  { id: 'biz-50', name: 'Conglomerate', desc: 'Own 50 businesses in total.', owned: 50 },
  { id: 'mgr-1', name: 'First Hire', desc: 'Hire your first manager.', managers: 1 },
  { id: 'mgr-all', name: 'Hands Off', desc: 'Hire a manager for every business type.', managers: 8 },
  { id: 'work-100', name: 'Hustler', desc: 'Hustle (click Work) 100 times.', work: 100 },
  { id: 'day-10', name: 'Decade of Days', desc: 'Play through 10 game days.', days: 10 },
];

/** Market events. `scope` is 'all' or 'one' business; `mult` multiplies payout. */
const EVENT_DEFS = [
  { kind: 'boom', scope: 'one', mult: 3, secs: 60, text: (b) => `📈 ${b} is booming! Payouts ×3 for 60s.` },
  { kind: 'viral', scope: 'one', mult: 5, secs: 30, text: (b) => `🔥 ${b} went viral! Payouts ×5 for 30s.` },
  { kind: 'rush', scope: 'all', mult: 1, secs: 30, speed: 0.5, text: () => '⚡ Rush hour! Every cycle runs twice as fast for 30s.' },
  { kind: 'recession', scope: 'all', mult: 0.7, secs: 45, text: () => '📉 Recession bites. All payouts ×0.7 for 45s.' },
  { kind: 'crash', scope: 'all', mult: 0.5, secs: 30, text: () => '💥 Market crash! All payouts halved for 30s.' },
  { kind: 'windfall', scope: 'cash', secs: 0, text: () => '💰 A distant relative left you money!' },
  { kind: 'investor', scope: 'cash', secs: 0, text: () => '🤝 An investor loved your pitch!' },
  { kind: 'tax', scope: 'cash', secs: 0, text: () => '🧾 Tax audit! The tax office takes its cut.' },
];

// ---------------------------------------------------------------- helpers

/** Advance the game's serialisable RNG and return a float in [0, 1). */
export function nextRandom(state) {
  let x = (state.rng + 0x6d2b79f5) | 0;
  state.rng = x;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** '$1,234' style for whole dollars, with K / M / B / T / Qa suffixes past a thousand. */
export function fmtMoney(n) {
  if (!Number.isFinite(n)) return '$—';
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a < 1000) return `${sign}$${a < 100 ? a.toFixed(2).replace(/\.00$/, '') : Math.floor(a)}`;
  const units = ['K', 'M', 'B', 'T', 'Qa'];
  let v = a;
  let u = -1;
  while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  return `${sign}$${v.toFixed(v >= 100 ? 0 : 2)}${units[u]}`;
}

/** '1.5/s' style rate, or a whole number when it is tidy. */
export function fmtRate(n) {
  if (n >= 1000) return fmtMoney(n);
  return `$${n >= 100 ? Math.floor(n) : n.toFixed(1)}`;
}

/** Game clock: 'Day 3 · 14:22'. */
export function fmtClock(playSeconds) {
  const day = Math.floor(playSeconds / DAY_SECONDS) + 1;
  const frac = (playSeconds % DAY_SECONDS) / DAY_SECONDS;
  const mins = Math.floor(frac * 24 * 60);
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `Day ${day} · ${hh}:${mm}`;
}

// ---------------------------------------------------------------- state

export function createGame(seed) {
  const s = seed ?? ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
  return {
    version: 1,
    rng: s >>> 0,
    now: 0,
    playSeconds: 0,
    cash: 50,
    totalEarned: 0,
    totalSpent: 0,
    workClicks: 0,
    combo: 0,
    comboUntil: 0,
    businesses: BUSINESS_DEFS.map(() => ({ owned: 0, upgrades: 0, manager: false, running: false, progress: 0 })),
    globalUpgrades: GLOBAL_UPGRADES.map(() => false),
    achievements: {},
    events: [],
    nextEventAt: 25,
    log: [],
    history: [],
    historyAt: 0,
    won: false,
    paused: false,
    speed: 1,
    muted: false,
    startedAt: Date.now(),
  };
}

/** Append a line to the event feed (newest first, capped). */
export function logLine(state, text) {
  state.log.unshift({ t: state.now, text });
  if (state.log.length > 40) state.log.length = 40;
}

// ---------------------------------------------------------------- derived

export function totalOwned(state) {
  return state.businesses.reduce((n, b) => n + b.owned, 0);
}

export function managerCount(state) {
  return state.businesses.filter((b) => b.manager).length;
}

export function globalMult(state) {
  return GLOBAL_UPGRADES.reduce((m, u, i) => (state.globalUpgrades[i] ? m * u.mult : m), 1);
}

export function speedMult(state) {
  let m = state.globalUpgrades[4] ? GLOBAL_UPGRADES[4].speed : 1;
  for (const e of state.events) if (e.speed) m *= e.speed;
  return m;
}

/** Payout multiplier from active market events for one business. */
export function eventMult(state, bizId) {
  let m = 1;
  for (const e of state.events) {
    if (e.scope === 'all') m *= e.mult;
    else if (e.scope === 'one' && e.bizId === bizId) m *= e.mult;
  }
  return m;
}

/** Price of the next unit of business i, given how many are owned. */
export function nextBusinessCost(state, i) {
  const def = BUSINESS_DEFS[i];
  return Math.ceil(def.cost * Math.pow(COST_GROWTH, state.businesses[i].owned));
}

/** Price of the next upgrade tier of business i (null when maxed). */
export function nextUpgradeCost(state, i) {
  const b = state.businesses[i];
  if (b.upgrades >= UPGRADE_COST_MULTS.length) return null;
  return Math.ceil(BUSINESS_DEFS[i].cost * UPGRADE_COST_MULTS[b.upgrades]);
}

/** Seconds one cycle of business i takes, after speed upgrades and events. */
export function cycleSeconds(state, i) {
  return BUSINESS_DEFS[i].cycle * speedMult(state);
}

/** Cash one completed cycle of business i pays. */
export function cyclePayout(state, i) {
  const b = state.businesses[i];
  if (b.owned === 0) return 0;
  const def = BUSINESS_DEFS[i];
  return def.payout * b.owned * Math.pow(2, b.upgrades) * globalMult(state) * eventMult(state, def.id);
}

/** Automatic income per second from managed businesses (for display and offline gains). */
export function autoIncomePerSec(state) {
  let sum = 0;
  for (let i = 0; i < BUSINESS_DEFS.length; i++) {
    const b = state.businesses[i];
    if (b.manager && b.owned > 0) sum += cyclePayout(state, i) / cycleSeconds(state, i);
  }
  return sum;
}

/** Cash value of everything you own, for net worth. */
export function businessValue(state) {
  let sum = 0;
  for (let i = 0; i < BUSINESS_DEFS.length; i++) {
    const b = state.businesses[i];
    if (b.owned === 0) continue;
    // Value is roughly what you paid: the geometric sum of unit costs.
    const def = BUSINESS_DEFS[i];
    sum += def.cost * ((Math.pow(COST_GROWTH, b.owned) - 1) / (COST_GROWTH - 1));
  }
  return sum;
}

export function netWorth(state) {
  return state.cash + businessValue(state);
}

/** What one Work click pays right now (before combo). */
export function workValue(state) {
  return (1 + totalOwned(state)) * globalMult(state);
}

// ---------------------------------------------------------------- actions

function spend(state, amount) {
  if (state.cash < amount) return false;
  state.cash -= amount;
  state.totalSpent += amount;
  return true;
}

function earn(state, amount, why) {
  state.cash += amount;
  state.totalEarned += amount;
  if (why) logLine(state, why);
}

export function buyBusiness(state, i) {
  const cost = nextBusinessCost(state, i);
  if (!spend(state, cost)) return false;
  const b = state.businesses[i];
  b.owned++;
  logLine(state, `🛒 Bought a ${BUSINESS_DEFS[i].name} for ${fmtMoney(cost)} (now ${b.owned}).`);
  checkAchievements(state);
  return true;
}

export function buyUpgrade(state, i) {
  const cost = nextUpgradeCost(state, i);
  if (cost === null) return false;
  if (!spend(state, cost)) return false;
  const b = state.businesses[i];
  b.upgrades++;
  logLine(state, `⬆️ ${BUSINESS_DEFS[i].name} upgraded to ${UPGRADE_NAMES[b.upgrades - 1]} — payout doubled!`);
  return true;
}

export function hireManager(state, i) {
  const b = state.businesses[i];
  if (b.manager || b.owned === 0) return false;
  if (!spend(state, BUSINESS_DEFS[i].manager)) return false;
  b.manager = true;
  if (!b.running) { b.running = true; b.progress = 0; }
  logLine(state, `👔 Hired a manager for ${BUSINESS_DEFS[i].name} — it runs itself now!`);
  checkAchievements(state);
  return true;
}

export function runCycle(state, i) {
  const b = state.businesses[i];
  if (b.owned === 0 || b.running) return false;
  b.running = true;
  b.progress = 0;
  return true;
}

export function work(state) {
  const now = state.now;
  state.combo = now <= state.comboUntil ? Math.min(state.combo + 1, 10) : 1;
  state.comboUntil = now + 1.5;
  const mult = 1 + (state.combo - 1) * 0.1;
  const amount = workValue(state) * mult;
  state.cash += amount;
  state.totalEarned += amount;
  state.workClicks++;
  checkAchievements(state);
  return amount;
}

export function buyGlobalUpgrade(state, i) {
  if (state.globalUpgrades[i]) return false;
  if (!spend(state, GLOBAL_UPGRADES[i].cost)) return false;
  state.globalUpgrades[i] = true;
  logLine(state, `${GLOBAL_UPGRADES[i].icon} ${GLOBAL_UPGRADES[i].name} — ${GLOBAL_UPGRADES[i].desc}`);
  return true;
}

// ---------------------------------------------------------------- events

function fireEvent(state) {
  const roll = nextRandom(state);
  const def = EVENT_DEFS[Math.floor(roll * EVENT_DEFS.length)];
  if (def.scope === 'cash') {
    if (def.kind === 'windfall') {
      const amount = Math.max(50, Math.round(autoIncomePerSec(state) * 60));
      earn(state, amount, `${def.text()} +${fmtMoney(amount)}`);
    } else if (def.kind === 'investor') {
      const amount = Math.max(100, Math.round(netWorth(state) * 0.05));
      earn(state, amount, `${def.text()} +${fmtMoney(amount)}`);
    } else if (def.kind === 'tax') {
      if (state.cash > 100) {
        const amount = Math.max(10, Math.round(state.cash * 0.05));
        state.cash -= amount;
        logLine(state, `${def.text()} −${fmtMoney(amount)}`);
      } else {
        logLine(state, '🧾 Tax audit — nothing to take, you are too broke to tax!');
      }
    }
    return;
  }
  let bizId = null;
  if (def.scope === 'one') {
    const ownedIdx = BUSINESS_DEFS.map((d, i) => (state.businesses[i].owned > 0 ? i : -1)).filter((i) => i >= 0);
    const pick = ownedIdx.length > 0
      ? ownedIdx[Math.floor(nextRandom(state) * ownedIdx.length)]
      : Math.floor(nextRandom(state) * BUSINESS_DEFS.length);
    bizId = BUSINESS_DEFS[pick].id;
    logLine(state, def.text(BUSINESS_DEFS[pick].name));
  } else {
    logLine(state, def.text());
  }
  state.events.push({
    kind: def.kind, scope: def.scope, bizId,
    mult: def.mult, speed: def.speed ?? null,
    until: state.now + def.secs,
  });
}

function checkAchievements(state) {
  const worth = netWorth(state);
  const owned = totalOwned(state);
  const days = Math.floor(state.playSeconds / DAY_SECONDS) + 1;
  for (const a of ACHIEVEMENTS) {
    if (state.achievements[a.id]) continue;
    let hit = false;
    if (a.worth !== undefined && worth >= a.worth) hit = true;
    if (a.owned !== undefined && owned >= a.owned) hit = true;
    if (a.managers !== undefined && managerCount(state) >= a.managers) hit = true;
    if (a.work !== undefined && state.workClicks >= a.work) hit = true;
    if (a.days !== undefined && days >= a.days) hit = true;
    if (!hit) continue;
    state.achievements[a.id] = true;
    const bonus = Math.max(50, Math.round((a.worth ?? 1000) * 0.02));
    state.cash += bonus;
    state.totalEarned += bonus;
    logLine(state, `🏆 Achievement: ${a.name} — bonus +${fmtMoney(bonus)}!`);
  }
}

// ---------------------------------------------------------------- tick

export function tick(state, dt) {
  if (state.paused) return;
  const scaled = dt * state.speed;
  state.now += scaled;
  state.playSeconds += scaled;

  if (state.now >= state.comboUntil) state.combo = 0;

  // Market events.
  if (state.now >= state.nextEventAt) {
    fireEvent(state);
    state.nextEventAt = state.now + 20 + nextRandom(state) * 25;
  }
  if (state.events.length > 0) {
    const before = state.events.length;
    state.events = state.events.filter((e) => e.until > state.now);
    if (state.events.length < before) logLine(state, '📰 A market event has ended.');
  }

  // Business cycles.
  for (let i = 0; i < BUSINESS_DEFS.length; i++) {
    const b = state.businesses[i];
    if (!b.running || b.owned === 0) continue;
    b.progress += scaled / cycleSeconds(state, i);
    while (b.progress >= 1) {
      const payout = cyclePayout(state, i);
      state.cash += payout;
      state.totalEarned += payout;
      if (b.manager) {
        b.progress -= 1;
      } else {
        b.running = false;
        b.progress = 0;
        break;
      }
    }
  }

  // Net-worth history, one sample a second.
  if (state.now - state.historyAt >= 1) {
    state.historyAt = state.now;
    state.history.push(Math.round(netWorth(state)));
    if (state.history.length > 240) state.history.shift();
  }

  checkAchievements(state);

  if (!state.won && netWorth(state) >= WIN_NET_WORTH) {
    state.won = true;
    logLine(state, '👑 BILLIONAIRE! You built an empire worth $1,000,000,000!');
  }
}

// ---------------------------------------------------------------- save/load

export function serialize(state) {
  const { history, log, ...rest } = state;
  return JSON.stringify({ ...rest, history: history.slice(-120), log: log.slice(0, 20) });
}

export function deserialize(json) {
  const data = JSON.parse(json);
  const fresh = createGame(data.rng ?? 1);
  const merged = { ...fresh, ...data };
  merged.businesses = BUSINESS_DEFS.map((_, i) => ({ ...fresh.businesses[i], ...(data.businesses?.[i] ?? {}) }));
  merged.globalUpgrades = GLOBAL_UPGRADES.map((_, i) => Boolean(data.globalUpgrades?.[i]));
  merged.events = Array.isArray(data.events) ? data.events : [];
  merged.log = Array.isArray(data.log) ? data.log : [];
  merged.history = Array.isArray(data.history) ? data.history : [];
  merged.achievements = data.achievements ?? {};
  return merged;
}

/** Offline gains: half the managed income for the time away, capped at 8 hours. */
export function offlineGains(state, awaySeconds) {
  const capped = clamp(awaySeconds, 0, 8 * 3600);
  return Math.round(autoIncomePerSec(state) * capped * 0.5);
}

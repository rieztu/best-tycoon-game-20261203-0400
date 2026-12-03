// Mogul Bay — bootstrap. Owns the animation loop, autosave and offline
// gains; the rules live in sim.js and the DOM in ui.js.

import { createGame, tick, serialize, deserialize, offlineGains, fmtMoney, logLine } from './sim.js';
import { initUI, render, refreshStatic } from './ui.js';

const SAVE_KEY = 'mogul-bay-save-v1';
const SAVE_AT_KEY = 'mogul-bay-saved-at';

let state = load() ?? createGame();
let lastFrame = performance.now();
let saveTimer = 0;

function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const game = deserialize(raw);
    const savedAt = Number(localStorage.getItem(SAVE_AT_KEY) ?? '0');
    const away = savedAt > 0 ? (Date.now() - savedAt) / 1000 : 0;
    if (away > 120) {
      const gains = offlineGains(game, away);
      if (gains > 0) {
        game.cash += gains;
        game.totalEarned += gains;
        logLine(game, `🌙 While you were away (${Math.round(away / 60)} min), your managers earned ${fmtMoney(gains)}!`);
      }
    }
    return game;
  } catch {
    return null;
  }
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
    localStorage.setItem(SAVE_AT_KEY, String(Date.now()));
  } catch { /* private mode or full storage: the game still plays */ }
}

function newGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(SAVE_AT_KEY);
  } catch { /* ignore */ }
  state = createGame();
  initUI(state, { onRequestNewGame: newGame });
  refreshStatic();
}

initUI(state, { onRequestNewGame: newGame });
refreshStatic();

function frame(now) {
  const dt = Math.min(0.25, (now - lastFrame) / 1000);
  lastFrame = now;
  tick(state, dt);
  render();
  saveTimer += dt;
  if (saveTimer >= 10) {
    saveTimer = 0;
    save();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('beforeunload', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

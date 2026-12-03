// Mogul Bay — the program that hands the game in, plus local dev modes:
//  - `node main.ts`            hands in: copies game/ + screenshots/ to /output
//                              (or $MAKEFUN_OUTPUT_DIR) and writes dossier.json
//  - `node main.ts --serve`    serves game/ on http://localhost:8902 to play-test
//  - `node main.ts --selftest` runs the headless sim smoke test, exits 0/1
// Erasable TypeScript only (no enums / namespaces / parameter properties),
// so it runs directly with Node's built-in type stripping.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createGame, tick, buyBusiness, buyUpgrade, hireManager, runCycle,
  work, netWorth, cyclePayout, serialize, deserialize, offlineGains,
  BUSINESS_DEFS,
} from './game/js/sim.js';
import { buildDossier } from './vendor/makefun-game.ts';
import { DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('./game/', import.meta.url));
const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
};

// ---- hand-in (the grader runs `node main.ts`) ----
function handIn(): number {
  const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(out, { recursive: true });
  cpSync(join(HERE, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(HERE, 'screenshots'))) {
    cpSync(join(HERE, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
  // The scorer's caps for this competition: 4 screenshots at most 256 KiB
  // each, game/ at most 993 entries and 48 MiB in all, paths at most 1000 bytes.
  // buildDossier refuses (DossierError) if any cap is over; the grader keeps
  // a run's output, so a local run is where a refusal is read before submit.
  const caps: DossierCaps = {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: no dossier.json written: ${err.message}`);
      return 1;
    }
    throw err;
  }
  console.log(`Mogul Bay handed in to ${out}`);
  return 0;
}

async function selftest(): Promise<number> {
  let fails = 0;
  const check = (name: string, cond: boolean): void => {
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
    if (!cond) fails++;
  };

  // Determinism: same seed, same inputs, same outcome.
  const a = createGame(7);
  const b = createGame(7);
  buyBusiness(a, 0);
  buyBusiness(b, 0);
  for (let i = 0; i < 600; i++) { runCycle(a, 0); tick(a, 0.1); runCycle(b, 0); tick(b, 0.1); }
  check('deterministic sim', a.cash === b.cash && a.now === b.now);

  // A cycle pays out.
  const g = createGame(42);
  g.cash = 1000;
  check('buy lemonade stand', buyBusiness(g, 0) && g.businesses[0].owned === 1);
  const before = g.cash;
  runCycle(g, 0);
  tick(g, 3);
  check('cycle pays out', g.cash > before && cyclePayout(g, 0) > 0);

  // Upgrades double the payout.
  const p0 = cyclePayout(g, 0);
  g.cash = 100000;
  check('upgrade buys', buyUpgrade(g, 0));
  check('upgrade doubles payout', Math.abs(cyclePayout(g, 0) - p0 * 2) < 1e-6);

  // A manager runs cycles on its own.
  const m = createGame(99);
  m.cash = 100000;
  buyBusiness(m, 1);
  check('hire manager', hireManager(m, 1) && m.businesses[1].manager);
  const mBefore = m.cash;
  for (let i = 0; i < 200; i++) tick(m, 0.1);
  check('manager earns without clicks', m.cash > mBefore);

  // Hustling pays, and the combo grows the payout.
  const w = createGame(5);
  const first = work(w);
  const tenth = work(w);
  check('work pays and combo grows it', first > 0 && tenth >= first && w.workClicks === 2);

  // Market events fire on their own.
  const e = createGame(1234);
  e.cash = 100000;
  buyBusiness(e, 0);
  let sawEvent = false;
  for (let i = 0; i < 1200; i++) {
    tick(e, 0.1);
    if (e.events.length > 0 || e.log.some((l) => l.text.includes('📈') || l.text.includes('💰') || l.text.includes('📉'))) sawEvent = true;
  }
  check('market events fire', sawEvent);

  // Save / load round-trips.
  const s = createGame(77);
  s.cash = 100000;
  buyBusiness(s, 2);
  buyBusiness(s, 2);
  const restored = deserialize(serialize(s));
  check('save/load round-trip', restored.cash === s.cash && restored.businesses[2].owned === 2);

  // Offline gains need managers and pay something.
  const o = createGame(3);
  o.cash = 100000;
  buyBusiness(o, 0);
  hireManager(o, 0);
  check('offline gains positive', offlineGains(o, 3600) > 0);
  check('offline gains capped at 8h', offlineGains(o, 999999) === offlineGains(o, 8 * 3600));

  // The billionaire win triggers.
  const v = createGame(11);
  v.cash = 1_000_000_000;
  tick(v, 0.1);
  check('billionaire win triggers', v.won === true && netWorth(v) >= 1_000_000_000);

  // Eight businesses, all defined.
  check('eight business types', BUSINESS_DEFS.length === 8);
  console.log(fails === 0 ? 'SELFTEST OK' : `SELFTEST: ${fails} failure(s)`);
  return fails === 0 ? 0 : 1;
}

async function serve(port: number): Promise<void> {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      let path = normalize(join(ROOT, decodeURIComponent(url.pathname)));
      if (!path.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
      if (path.endsWith('/')) path = join(path, 'index.html');
      const body = await readFile(path);
      res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  server.listen(port, () => {
    console.log(`Mogul Bay — open http://localhost:${port}/ to play`);
    console.log('Click Run / Buy / Upgrade / Manager, or Hustle. Keys: 1-8 run, Shift+1-8 buy, Space hustle, P pause, M mute.');
  });
}

const args = process.argv.slice(2);
if (args.includes('--selftest')) {
  process.exitCode = await selftest();
} else if (args.includes('--serve')) {
  const portArg = args.find((a) => a.startsWith('--port='));
  await serve(portArg ? Number(portArg.slice(7)) : 8902);
} else {
  process.exitCode = handIn();
}

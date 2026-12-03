/**
 * Tests LeHoopIQ's game model on this season's finished games and saves the
 * settings and results to src/data/model.json. The site shows these numbers.
 *
 *   node scripts/backtest-model.mjs
 *
 * The model, also in src/model.ts:
 *   team rating  = points scored minus allowed per game, times games / (games + k)
 *   home margin  = home rating - away rating + home court (zero at neutral sites)
 *   total points = each side's expected points from its scoring and the
 *                  opponent's points allowed, both pulled toward the league average
 *
 * Every prediction only uses games played before that day. The settings are
 * chosen on the earlier ~60% of games and then scored on the later games,
 * which the tuning never saw. Lines are DraftKings closing lines, from ESPN.
 */
import { writeFile } from 'node:fs/promises';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = xs => Math.sqrt(mean(xs.map(x => (x - mean(xs)) ** 2)));
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

async function getJSON(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
    } catch { /* retry */ }
    await sleep(800 * (attempt + 1));
  }
  throw new Error(`Failed: ${url}`);
}

const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');

// ---- Finished regular-season games ----
const today = await getJSON(`${SITE}/scoreboard`);
const season = today.leagues?.[0]?.season;
if (season?.type?.type !== 2) throw new Error('Run this during the regular season.');
const start = new Date(season.startDate); // preseason games are skipped below
if (Number.isNaN(start.getTime())) throw new Error('ESPN did not give a season start date.');
const end = new Date(); end.setUTCDate(end.getUTCDate() - 1);
const games = [];
for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
  const board = await getJSON(`${SITE}/scoreboard?dates=${ymd(d)}`);
  for (const e of board.events ?? []) {
    const c = e.competitions[0];
    if (!c.status.type.completed || e.season?.type !== 2) continue;
    const home = c.competitors.find(x => x.homeAway === 'home');
    const away = c.competitors.find(x => x.homeAway === 'away');
    games.push({
      id: e.id, date: ymd(d), home: home.team.id, away: away.team.id,
      hs: Number(home.score), as: Number(away.score), neutral: Boolean(c.neutralSite),
    });
  }
  await sleep(120);
}

// Closing lines stay on each finished game's summary page.
const queue = [...games];
await Promise.all(Array.from({ length: 3 }, async () => {
  while (queue.length) {
    const g = queue.shift();
    const s = await getJSON(`${SITE}/summary?event=${g.id}`).catch(() => null);
    const line = (s?.pickcenter ?? []).find(p => p.spread !== undefined && p.spread !== null);
    if (line) Object.assign(g, { spread: line.spread, total: line.overUnder ?? null, provider: line.provider?.name });
    await sleep(150);
  }
}));
games.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
console.log(`Games: ${games.length}, with lines: ${games.filter(g => g.spread !== undefined).length}`);

// ---- Model ----
function form(history, team) {
  let gp = 0, pf = 0, pa = 0;
  for (const g of history) {
    if (g.home === team) { gp++; pf += g.hs; pa += g.as; }
    else if (g.away === team) { gp++; pf += g.as; pa += g.hs; }
  }
  return gp ? { gp, pf: pf / gp, pa: pa / gp } : null;
}

export function predict(home, away, neutral, leagueAvg, { hca, k }) {
  const shrink = t => t.gp / (t.gp + k);
  const rating = t => (t.pf - t.pa) * shrink(t);
  const margin = rating(home) - rating(away) + (neutral ? 0 : hca);
  const homePts = leagueAvg + shrink(home) * (home.pf - leagueAvg) + shrink(away) * (away.pa - leagueAvg);
  const awayPts = leagueAvg + shrink(away) * (away.pf - leagueAvg) + shrink(home) * (home.pa - leagueAvg);
  return { margin, total: homePts + awayPts };
}

function run(subset, settings) {
  const out = [];
  for (const g of subset) {
    const history = games.filter(x => x.date < g.date);
    if (history.length < 30) continue;
    const h = form(history, g.home), a = form(history, g.away);
    if (!h || !a) continue;
    const leagueAvg = mean(history.flatMap(x => [x.hs, x.as]));
    out.push({ g, ...predict(h, a, g.neutral, leagueAvg, settings) });
  }
  return out;
}

const split = games[Math.floor(games.length * 0.6)].date;
const train = games.filter(g => g.date < split);
const test = games.filter(g => g.date >= split);

let best = null;
for (const hca of [1, 1.5, 2, 2.5, 3]) {
  for (const k of [0, 3, 5, 8, 12]) {
    const rows = run(train, { hca, k });
    const err = mean(rows.map(r => Math.abs(r.margin - (r.g.hs - r.g.as))));
    if (!best || err < best.err) best = { hca, k, err, rows };
  }
}
const settings = { hca: best.hca, k: best.k };
// How far actual margins land from predictions, to turn a margin into a win chance.
const sigma = round(sd(best.rows.map(r => r.g.hs - r.g.as - r.margin)), 1);

const rows = run(test, settings).filter(r => r.g.spread !== undefined);
const actual = r => r.g.hs - r.g.as;
const vegasMargin = r => -r.g.spread; // ESPN spreads are from the home team's side
const withTotals = rows.filter(r => r.g.total !== null);
const disagree = rows.filter(r => Math.abs(r.margin - vegasMargin(r)) >= 3 && actual(r) !== vegasMargin(r));

const result = {
  updated: new Date().toISOString().slice(0, 10),
  settings: { ...settings, sigma },
  test: {
    from: test[0]?.date, to: test.at(-1)?.date, games: rows.length, provider: rows[0]?.g.provider ?? 'DraftKings',
    marginMissOurs: round(mean(rows.map(r => Math.abs(r.margin - actual(r))))),
    marginMissVegas: round(mean(rows.map(r => Math.abs(vegasMargin(r) - actual(r))))),
    totalMissOurs: round(mean(withTotals.map(r => Math.abs(r.total - (r.g.hs + r.g.as))))),
    totalMissVegas: round(mean(withTotals.map(r => Math.abs(r.g.total - (r.g.hs + r.g.as))))),
    winnerOurs: round(mean(rows.map(r => (r.margin > 0) === (actual(r) > 0))), 3),
    winnerVegas: round(mean(rows.filter(r => vegasMargin(r) !== 0).map(r => (vegasMargin(r) > 0) === (actual(r) > 0))), 3),
    disagree3: {
      games: disagree.length,
      ourSideCovered: disagree.filter(r => (actual(r) - vegasMargin(r)) * (r.margin - vegasMargin(r)) > 0).length,
    },
  },
};
console.log(JSON.stringify(result, null, 1));
if (rows.length < 50) throw new Error('Too few test games to report. model.json was not updated.');
await writeFile(new URL('../src/data/model.json', import.meta.url), `${JSON.stringify(result, null, 1)}\n`);
console.log('Saved src/data/model.json');

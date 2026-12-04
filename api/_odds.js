import { MODEL, SITE, getJSON } from './_model.js';

/**
 * Playoff odds: plays out the rest of the regular season many times, then
 * the play-in and every playoff series, using the same team ratings and
 * home edge as our game lines (api/_model.js predict).
 *
 * Simplifications, stated on the page: ties in the standings are broken at
 * random (not by the NBA's tiebreak rules), and every series uses
 * 2-2-1-1-1 home court for the better record.
 */

function normalCdf(x) {
  // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Small seeded random generator, so one run gives the same odds every time it's asked. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussian(rand) {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Current standings: record, conference and points per game, by team id. */
export async function loadTeams(season) {
  const data = await getJSON(`https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?season=${season}`);
  const teams = [];
  for (const conf of data.children ?? []) {
    const east = /east/i.test(conf.name ?? conf.abbreviation ?? '');
    for (const e of conf.standings?.entries ?? []) {
      const stat = name => e.stats.find(s => s.name === name)?.value ?? 0;
      teams.push({
        id: String(e.team.id), abbr: e.team.abbreviation, name: e.team.displayName, conf: east ? 'East' : 'West',
        w: stat('wins'), l: stat('losses'), pf: stat('avgPointsFor'), pa: stat('avgPointsAgainst'),
      });
    }
  }
  return teams;
}

/** Every regular season game not yet finished, from each team's schedule. */
export async function loadRemaining(teams) {
  const seen = new Map();
  const queue = [...teams];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const t = queue.shift();
      const s = await getJSON(`${SITE}/teams/${t.abbr.toLowerCase()}/schedule?seasontype=2`);
      for (const e of s.events ?? []) {
        const c = e.competitions?.[0];
        if (!c || c.status?.type?.completed || seen.has(e.id)) continue;
        if (e.seasonType && e.seasonType.type !== 2) continue;
        const home = c.competitors?.find(x => x.homeAway === 'home'), away = c.competitors?.find(x => x.homeAway === 'away');
        if (!home || !away) continue;
        seen.set(e.id, { home: String(home.team?.id ?? home.id), away: String(away.team?.id ?? away.id), neutral: Boolean(c.neutralSite) });
      }
    }
  }));
  // Same order every time, so a given day's odds don't depend on which request answered first.
  return [...seen.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, g]) => g);
}

/**
 * Runs `sims` seasons. Returns per-team odds (0 to 1) and average final record.
 * Each simulated season draws every team's true strength around its rating,
 * so a team with few games played has a wider range of outcomes.
 */
export function simulate(teams, remaining, { sims = 20000, seed = 1 } = {}) {
  const { hca, k, sigma } = MODEL.settings;
  const rand = rng(seed);
  const n = teams.length;
  const index = new Map(teams.map((t, i) => [t.id, i]));
  const rating = teams.map(t => { const gp = t.w + t.l; return (t.pf - t.pa) * (gp / (gp + k)); });
  const spread = teams.map(t => sigma / Math.sqrt(t.w + t.l + k));
  const games = remaining.map(g => [index.get(g.home), index.get(g.away), g.neutral ? 0 : hca]).filter(g => g[0] !== undefined && g[1] !== undefined);
  const confOf = teams.map(t => t.conf);

  const count = { playoffs: new Float64Array(n), top6: new Float64Array(n), playIn: new Float64Array(n), seed1: new Float64Array(n), round2: new Float64Array(n), confFinals: new Float64Array(n), finals: new Float64Array(n), title: new Float64Array(n), wins: new Float64Array(n) };
  const strength = new Float64Array(n), wins = new Float64Array(n);

  const winGame = (h, a, edge) => rand() < normalCdf((strength[h] - strength[a] + edge) / sigma);
  /** Best of 7; `high` has home court in games 1, 2, 5 and 7. */
  const series = (high, low) => {
    let hw = 0, lw = 0;
    for (let g = 0; hw < 4 && lw < 4; g++) {
      const highHome = g === 0 || g === 1 || g === 4 || g === 6;
      const highWon = highHome ? winGame(high, low, hca) : !winGame(low, high, hca);
      if (highWon) hw++; else lw++;
    }
    return hw === 4 ? high : low;
  };
  // Higher seed (or better record across conferences) gets home court.
  const better = (a, b) => (wins[a] !== wins[b] ? (wins[a] > wins[b] ? a : b) : a);

  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < n; i++) { strength[i] = rating[i] + spread[i] * gaussian(rand); wins[i] = teams[i].w; }
    for (const [h, a, edge] of games) { if (winGame(h, a, edge)) wins[h]++; else wins[a]++; }
    const champs = [];
    for (const conf of ['East', 'West']) {
      // Random tiebreak: a tiny random amount added to each team's wins.
      const order = [];
      for (let i = 0; i < n; i++) if (confOf[i] === conf) order.push([i, wins[i] + rand() * 0.5]);
      order.sort((x, y) => y[1] - x[1]);
      const seed = order.map(x => x[0]);
      for (let r = 0; r < seed.length; r++) {
        const t = seed[r];
        if (r < 6) { count.top6[t]++; count.playoffs[t]++; }
        else if (r < 10) count.playIn[t]++;
        if (r === 0) count.seed1[t]++;
      }
      // Play-in: 7 hosts 8 for the 7 seed; the loser hosts the 9-10 winner for the 8 seed.
      const [s7, s8, s9, s10] = seed.slice(6, 10);
      const w78 = winGame(s7, s8, hca) ? s7 : s8, l78 = w78 === s7 ? s8 : s7;
      const w910 = winGame(s9, s10, hca) ? s9 : s10;
      const eighth = winGame(l78, w910, hca) ? l78 : w910;
      count.playoffs[w78]++; count.playoffs[eighth]++;
      const bracket = [seed[0], eighth, seed[3], seed[4], seed[2], seed[5], seed[1], w78];
      let round = [series(bracket[0], bracket[1]), series(bracket[2], bracket[3]), series(bracket[4], bracket[5]), series(bracket[6], bracket[7])];
      for (const t of round) count.round2[t]++;
      round = [series(round[0], round[1]), series(round[2], round[3])];
      for (const t of round) count.confFinals[t]++;
      const champ = series(round[0], round[1]);
      count.finals[champ]++;
      champs.push(champ);
    }
    const [e, w] = champs;
    const high = better(e, w);
    count.title[series(high, high === e ? w : e)]++;
    for (let i = 0; i < n; i++) count.wins[i] += wins[i];
  }

  const games82 = t => t.w + t.l + games.filter(g => teams[g[0]] === t || teams[g[1]] === t).length;
  return teams.map((t, i) => ({
    id: t.id, abbr: t.abbr, name: t.name, conf: t.conf, w: t.w, l: t.l, rating: Math.round(rating[i] * 10) / 10,
    projW: Math.round((count.wins[i] / sims) * 10) / 10, games: games82(t),
    ...Object.fromEntries(['playoffs', 'top6', 'playIn', 'seed1', 'round2', 'confFinals', 'finals', 'title'].map(key => [key, count[key][i] / sims])),
  }));
}

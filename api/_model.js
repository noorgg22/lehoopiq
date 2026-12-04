/**
 * LeHoopIQ's game model on the server: the same formulas and settings as
 * src/model.ts and src/pages/GamePage.tsx (checked by comparing outputs).
 * Used by api/lines.js and scripts/record-picks.mjs.
 */
import { readFileSync } from 'node:fs';

export const MODEL = JSON.parse(readFileSync(new URL('../src/data/model.json', import.meta.url), 'utf8'));

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function getJSON(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (res.ok) return await res.json();
    } catch { /* retry */ }
    await sleep(600 * (attempt + 1));
  }
  throw new Error(`Failed: ${url}`);
}

export const nyDate = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

function normalCdf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - t * Math.exp(-(x * x) / 2) * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

export const gameScore = p => {
  const g = Math.max(1, p.gp);
  return p.pts + (0.4 * p.fgm - 0.7 * p.fga - 0.4 * (p.fta - p.ftm)) / g + 0.4 * p.reb + p.stl + 0.7 * p.ast + 0.7 * p.blk - 0.4 * p.pf - p.tov;
};

/** Points a team's rating moves for regulars who are out or back. */
export function lineupChange(abbr, teamGames, league, outIds) {
  const { injury = 0, replacement = 0, minGames = 3, minMinutes = 15 } = MODEL.settings;
  let points = 0;
  const players = [];
  for (const p of league) {
    if (p.team !== abbr || p.gp < minGames || p.min < minMinutes) continue;
    const value = Math.max(0, gameScore(p) - replacement);
    const share = Math.min(1, p.gp / Math.max(1, teamGames));
    const out = outIds.has(p.id);
    const effect = injury * value * ((out ? 0 : 1) - share);
    points += effect;
    if (value > 0 && Math.abs(effect) >= 0.1) players.push({ id: p.id, name: p.name, out, effect: Math.round(effect * 10) / 10 });
  }
  players.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  return { points, players };
}

export function predict(home, away, neutral, all, extras) {
  const { hca, k, sigma, rest: restWeight = 0 } = MODEL.settings;
  const leagueAverage = all.reduce((s, t) => s + t.pf * t.gp, 0) / Math.max(1, all.reduce((s, t) => s + t.gp, 0));
  const shrink = t => t.gp / (t.gp + k);
  const rating = t => (t.pf - t.pa) * shrink(t);
  const lineup = extras.homeLineup - extras.awayLineup;
  const rest = -restWeight * ((extras.homeB2B ? 1 : 0) - (extras.awayB2B ? 1 : 0));
  const margin = rating(home) - rating(away) + (neutral ? 0 : hca) + lineup + rest;
  const homePoints = leagueAverage + shrink(home) * (home.pf - leagueAverage) + shrink(away) * (away.pa - leagueAverage);
  const awayPoints = leagueAverage + shrink(away) * (away.pf - leagueAverage) + shrink(home) * (home.pa - leagueAverage);
  return { margin, total: homePoints + awayPoints, homePoints, awayPoints, homeWinChance: normalCdf(margin / sigma) };
}

export async function teamForm(season) {
  const data = await getJSON(`https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?season=${season}`);
  const teams = new Map();
  for (const conf of data.children ?? []) for (const e of conf.standings?.entries ?? []) {
    const stat = name => e.stats.find(s => s.name === name)?.value ?? 0;
    const gp = stat('wins') + stat('losses');
    if (gp > 0) teams.set(String(e.team.id), { gp, pf: stat('avgPointsFor'), pa: stat('avgPointsAgainst') });
  }
  return teams;
}

export async function leagueStats() {
  const data = await getJSON('https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete?isqualified=false&page=1&limit=1000');
  const names = new Map((data.categories ?? []).map(c => [c.name, c.names]));
  return (data.athletes ?? []).map(({ athlete, categories }) => {
    const v = (cat, stat) => {
      const i = names.get(cat)?.indexOf(stat) ?? -1;
      const value = categories.find(c => c.name === cat)?.values[i];
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    };
    return {
      id: String(athlete.id), name: athlete.displayName, team: athlete.teamShortName ?? '',
      gp: v('general', 'gamesPlayed'), min: v('general', 'avgMinutes'),
      pts: v('offensive', 'avgPoints'), reb: v('general', 'avgRebounds'), ast: v('offensive', 'avgAssists'),
      stl: v('defensive', 'avgSteals'), blk: v('defensive', 'avgBlocks'), tov: v('offensive', 'avgTurnovers'), pf: v('general', 'avgFouls'),
      fgm: v('offensive', 'fieldGoalsMade'), fga: v('offensive', 'fieldGoalsAttempted'),
      ftm: v('offensive', 'freeThrowsMade'), fta: v('offensive', 'freeThrowsAttempted'),
    };
  });
}

/**
 * Our line for one game from its ESPN summary, with what moved it.
 * Returns null when the game has started or team numbers are missing.
 */
export function lineFor(summary, form, league) {
  const comp = summary?.header?.competitions?.[0];
  if (!comp || comp.status.type.state !== 'pre') return null;
  const home = comp.competitors.find(c => c.homeAway === 'home');
  const away = comp.competitors.find(c => c.homeAway === 'away');
  const h = form.get(String(home.team.id)), a = form.get(String(away.team.id));
  if (!h || !a) return null;
  const side = c => {
    const id = String(c.team.id);
    const outIds = new Set((summary.injuries?.find(x => String(x.team.id) === id)?.injuries ?? [])
      .filter(i => ['out', 'suspension'].includes(String(i.status).toLowerCase())).map(i => String(i.athlete.id)));
    const recent = summary.lastFiveGames?.find(x => String(x.team.id) === id)?.events ?? [];
    const day = new Date(`${nyDate(comp.date)}T12:00:00Z`); day.setUTCDate(day.getUTCDate() - 1);
    return {
      lineup: lineupChange(c.team.abbreviation, form.get(id).gp, league, outIds),
      b2b: recent.some(ev => nyDate(ev.gameDate) === day.toISOString().slice(0, 10)),
    };
  };
  const hs = side(home), as = side(away);
  const p = predict(h, a, Boolean(comp.neutralSite), [...form.values()], {
    homeLineup: hs.lineup.points, awayLineup: as.lineup.points, homeB2B: hs.b2b, awayB2B: as.b2b,
  });
  const line = (summary.pickcenter ?? []).find(x => typeof x.spread === 'number');
  return {
    ...p,
    home: { id: String(home.team.id), abbr: home.team.abbreviation, b2b: hs.b2b, lineup: hs.lineup.players.slice(0, 3) },
    away: { id: String(away.team.id), abbr: away.team.abbreviation, b2b: as.b2b, lineup: as.lineup.players.slice(0, 3) },
    vegas: line ? { provider: line.provider?.name ?? 'DraftKings', spread: line.spread, total: line.overUnder ?? null, details: line.details ?? null } : null,
  };
}

export { SITE };

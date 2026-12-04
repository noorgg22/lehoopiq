import type { Stint, TeamGame } from './teamSeason';

/* ---------- Filters ---------- */

export interface GameFilter {
  location: 'all' | 'home' | 'away';
  result: 'all' | 'wins' | 'losses';
  last: number | null;
  opponent: string | null;
}
export const NO_FILTER: GameFilter = { location: 'all', result: 'all', last: null, opponent: null };

export function filterGames(games: TeamGame[], f: GameFilter): TeamGame[] {
  let out = games.filter(g =>
    (f.location === 'all' || (f.location === 'home') === g.home)
    && (f.result === 'all' || (f.result === 'wins') === g.win)
    && (!f.opponent || g.opp.id === f.opponent));
  if (f.last) out = out.slice(-f.last);
  return out;
}

/* ---------- Player totals from box scores (official) ---------- */

export interface PlayerSeason {
  id: string; name: string;
  gp: number; gs: number;
  min: number; pts: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number;
  oreb: number; dreb: number; reb: number; ast: number; stl: number; blk: number; tov: number; pf: number; pm: number;
}

const SUMS = ['min', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf', 'pm'] as const;

export function playerTotals(games: TeamGame[], side: 'team' | 'opp' = 'team'): PlayerSeason[] {
  const map = new Map<string, PlayerSeason>();
  for (const g of games) {
    for (const b of side === 'team' ? g.players : g.oppPlayers) {
      let p = map.get(b.id);
      if (!p) {
        p = { id: b.id, name: b.name, gp: 0, gs: 0, ...Object.fromEntries(SUMS.map(k => [k, 0])) } as PlayerSeason;
        map.set(b.id, p);
      }
      p.name = b.name;
      if (b.min <= 0) continue;
      p.gp++; if (b.starter) p.gs++;
      for (const k of SUMS) p[k] += b[k];
    }
  }
  return [...map.values()].filter(p => p.gp > 0);
}

/** Team totals for a set of games, for the team or its opponents. */
export function teamTotals(games: TeamGame[], side: 'team' | 'opp' = 'team') {
  const t = Object.fromEntries(SUMS.map(k => [k, 0])) as Record<(typeof SUMS)[number], number>;
  for (const g of games) for (const b of side === 'team' ? g.players : g.oppPlayers) for (const k of SUMS) t[k] += b[k];
  return t;
}

/* ---------- Lineup math (verified games only) ---------- */

export interface UnitStats {
  players: string[];
  secs: number;
  games: number;
  pf: number; pa: number;
  poss: number; oppPoss: number;
  fga: number; fgm: number; tpa: number; tpm: number; fta: number;
  oreb: number; dreb: number; oOreb: number; oDreb: number;
}

const possessions = (s: { fga: number; oreb: number; tov: number; fta: number }) => s.fga - s.oreb + s.tov + 0.44 * s.fta;

function emptyUnit(players: string[]): UnitStats {
  return { players, secs: 0, games: 0, pf: 0, pa: 0, poss: 0, oppPoss: 0, fga: 0, fgm: 0, tpa: 0, tpm: 0, fta: 0, oreb: 0, dreb: 0, oOreb: 0, oDreb: 0 };
}

function add(u: UnitStats, s: Stint) {
  u.secs += s.secs; u.pf += s.pf; u.pa += s.pa;
  u.poss += possessions(s);
  u.oppPoss += possessions({ fga: s.oFga, oreb: s.oOreb, tov: s.oTov, fta: s.oFta });
  u.fga += s.fga; u.fgm += s.fgm; u.tpa += s.tpa; u.tpm += s.tpm; u.fta += s.fta;
  u.oreb += s.oreb; u.dreb += s.dreb; u.oOreb += s.oOreb; u.oDreb += s.oDreb;
}

function combos(list: string[], k: number): string[][] {
  if (k === list.length) return [list];
  const out: string[][] = [];
  const pick = (start: number, acc: string[]) => {
    if (acc.length === k) { out.push(acc); return; }
    for (let i = start; i < list.length; i++) pick(i + 1, [...acc, list[i]]);
  };
  pick(0, []);
  return out;
}

/** Every group of `size` players that shared the floor, with its combined numbers. */
export function unitStats(games: TeamGame[], size: 2 | 3 | 4 | 5): UnitStats[] {
  const map = new Map<string, UnitStats>();
  for (const g of games) {
    if (!g.verified) continue;
    const seen = new Set<string>();
    for (const s of g.stints) {
      for (const group of combos([...s.players].sort(), size)) {
        const key = group.join(',');
        let u = map.get(key);
        if (!u) { u = emptyUnit(group); map.set(key, u); }
        add(u, s);
        if (!seen.has(key)) { seen.add(key); u.games++; }
      }
    }
  }
  return [...map.values()];
}

/** Numbers for when every player in `ids` is on the floor, and for the rest of the time. */
export function togetherStats(games: TeamGame[], ids: string[]): { on: UnitStats; off: UnitStats } {
  const on = emptyUnit(ids), off = emptyUnit([]);
  const onGames = new Set<string>(), offGames = new Set<string>();
  for (const g of games) {
    if (!g.verified) continue;
    for (const s of g.stints) {
      if (ids.every(id => s.players.includes(id))) { add(on, s); onGames.add(g.id); }
      else { add(off, s); offGames.add(g.id); }
    }
  }
  on.games = onGames.size; off.games = offGames.size;
  return { on, off };
}

export const rating = {
  minutes: (u: UnitStats) => u.secs / 60,
  off: (u: UnitStats) => (u.poss > 0 ? (u.pf / u.poss) * 100 : null),
  def: (u: UnitStats) => (u.oppPoss > 0 ? (u.pa / u.oppPoss) * 100 : null),
  net: (u: UnitStats) => {
    const o = rating.off(u), d = rating.def(u);
    return o === null || d === null ? null : o - d;
  },
  efg: (u: UnitStats) => (u.fga > 0 ? (u.fgm + 0.5 * u.tpm) / u.fga : null),
  orebPct: (u: UnitStats) => (u.oreb + u.oDreb > 0 ? u.oreb / (u.oreb + u.oDreb) : null),
};

export const verifiedCount = (games: TeamGame[]) => games.filter(g => g.verified).length;


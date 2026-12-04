/**
 * Rebuilds who was on the court for every second of an NBA game from ESPN's
 * play-by-play, then checks the result against ESPN's official box score.
 *
 * Starters come from the box score. Later periods have no listed starters, so
 * a player counts as starting a period if he does something in it before
 * being subbed in, or is subbed out before being subbed in. If that finds
 * fewer than five, players still on the court at the end of the last period
 * (and not subbed in during this one) fill the gaps.
 *
 * The check: every player's minutes (to the second the box score rounds to)
 * and plus-minus must match the box score exactly. Games that don't match are
 * marked `verified: false`, and the site leaves their lineup numbers out.
 *
 * Files starting with "_" are helpers, not routes, on Vercel.
 */

const toSeconds = clock => {
  const v = String(clock ?? '0');
  if (v.includes(':')) { const [m, s] = v.split(':'); return Number(m) * 60 + Number(s); }
  return Number(v);
};
const periodLength = period => (period <= 4 ? 720 : 300);
/** Seconds since tip-off at a period and game clock. */
const elapsed = (period, clock) => {
  let before = 0;
  for (let p = 1; p < period; p++) before += periodLength(p);
  return before + periodLength(period) - toSeconds(clock);
};

// Plays whose named players may be on the bench.
const BENCH_OK = /technical|ejection|delay|coach|timeout|end period|end game|jumpball|jump ball/i;

/**
 * @param summary ESPN summary JSON for a finished game.
 * @returns {{ verified: boolean, problems: string[], teams: Record<string, TeamGame> } | null}
 */
export function buildGame(summary) {
  const comp = summary?.header?.competitions?.[0];
  if (!comp?.status?.type?.completed) return null;
  const plays = summary.plays ?? [];
  const boxTeams = summary.boxscore?.players ?? [];
  if (!plays.length || boxTeams.length !== 2) return null;

  // Box score: rosters, starters and official stats.
  const teamOf = new Map();
  const box = {};
  const starters = {};
  for (const t of boxTeams) {
    const teamId = String(t.team.id);
    const st = t.statistics?.[0];
    const keys = st?.keys ?? [];
    box[teamId] = {};
    starters[teamId] = [];
    for (const a of st?.athletes ?? []) {
      const id = String(a.athlete.id);
      teamOf.set(id, teamId);
      if (!a.stats?.length) continue;
      const stat = Object.fromEntries(keys.map((k, i) => [k, a.stats[i]]));
      const split = (v, i) => Number(String(v ?? '0-0').split('-')[i]) || 0;
      box[teamId][id] = {
        id, name: a.athlete.displayName, starter: Boolean(a.starter),
        min: Number(stat.minutes) || 0, pts: Number(stat.points) || 0,
        fgm: split(stat['fieldGoalsMade-fieldGoalsAttempted'], 0), fga: split(stat['fieldGoalsMade-fieldGoalsAttempted'], 1),
        tpm: split(stat['threePointFieldGoalsMade-threePointFieldGoalsAttempted'], 0), tpa: split(stat['threePointFieldGoalsMade-threePointFieldGoalsAttempted'], 1),
        ftm: split(stat['freeThrowsMade-freeThrowsAttempted'], 0), fta: split(stat['freeThrowsMade-freeThrowsAttempted'], 1),
        oreb: Number(stat.offensiveRebounds) || 0, dreb: Number(stat.defensiveRebounds) || 0, reb: Number(stat.rebounds) || 0,
        ast: Number(stat.assists) || 0, stl: Number(stat.steals) || 0, blk: Number(stat.blocks) || 0,
        tov: Number(stat.turnovers) || 0, pf: Number(stat.fouls) || 0, pm: Number(stat.plusMinus) || 0,
      };
      if (a.starter) starters[teamId].push(id);
    }
  }
  const teamIds = Object.keys(box);
  const home = String(comp.competitors.find(c => c.homeAway === 'home').team.id);
  const problems = [];
  const teamProblems = Object.fromEntries(teamIds.map(t => [t, 0]));
  const flag = (t, text) => { problems.push(text); if (t in teamProblems) teamProblems[t]++; };
  for (const t of teamIds) if (starters[t].length !== 5) flag(t, `${t}: ${starters[t].length} starters listed`);

  // Plays by period, in order.
  const periods = [...new Set(plays.map(p => p.period?.number).filter(Boolean))].sort((a, b) => a - b);
  const subsOf = p => (/enters the game for/i.test(p.text ?? '') || p.type?.text === 'Substitution') && p.participants?.length >= 2;
  const subKey = p => `${p.clock?.displayValue}|${p.participants.map(x => x.athlete.id).join('>')}`;
  /**
   * ESPN sometimes lists a substitution twice, or lists "A for B" and "B for A"
   * at the same second in the wrong order. Duplicates are dropped, and such a
   * pair cancels out (no time passes between them), so both are dropped.
   */
  const clean = list => {
    const seen = new Set();
    const out = list.filter(p => {
      if (!subsOf(p)) return true;
      const k = subKey(p);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const keys = new Set(out.filter(subsOf).map(subKey));
    return out.filter(p => {
      if (!subsOf(p)) return true;
      const [a, b] = p.participants.map(x => x.athlete.id);
      return !keys.has(`${p.clock?.displayValue}|${b}>${a}`);
    });
  };
  const byPeriod = new Map(periods.map(n => [n, clean(plays.filter(p => p.period?.number === n))]));

  const onCourt = Object.fromEntries(teamIds.map(t => [t, new Set()]));
  const lastEnd = Object.fromEntries(teamIds.map(t => [t, new Set(starters[t])]));
  const seconds = Object.fromEntries(teamIds.map(t => [t, {}]));
  const plusMinus = Object.fromEntries(teamIds.map(t => [t, {}]));
  const stints = Object.fromEntries(teamIds.map(t => [t, new Map()]));

  /** Stats for the team and its opponent while one lineup is on the floor. */
  const stintFor = (t, lineup) => {
    const key = [...lineup].sort().join(',');
    let s = stints[t].get(key);
    if (!s) {
      s = { players: key.split(','), secs: 0, pf: 0, pa: 0, fga: 0, fta: 0, oreb: 0, tov: 0, oFga: 0, oFta: 0, oOreb: 0, oTov: 0, fgm: 0, tpm: 0, tpa: 0, dreb: 0, oDreb: 0 };
      stints[t].set(key, s);
    }
    return s;
  };

  for (const n of periods) {
    const list = byPeriod.get(n);
    // Who starts this period.
    for (const t of teamIds) {
      if (n === 1) { onCourt[t] = new Set(starters[t]); continue; }
      const seen = new Set(), subbedIn = new Set();
      for (const p of list) {
        if (subsOf(p)) {
          const [inId, outId] = p.participants.map(x => String(x.athlete.id));
          if (teamOf.get(outId) === t && !subbedIn.has(outId)) seen.add(outId);
          if (teamOf.get(inId) === t) subbedIn.add(inId);
          continue;
        }
        if (BENCH_OK.test(`${p.type?.text} ${p.text}`)) continue;
        for (const x of p.participants ?? []) {
          const id = String(x.athlete.id);
          if (teamOf.get(id) === t && !subbedIn.has(id)) seen.add(id);
        }
      }
      if (seen.size < 5) for (const id of lastEnd[t]) { if (seen.size >= 5) break; if (!subbedIn.has(id)) seen.add(id); }
      if (seen.size !== 5) flag(t, `${t} period ${n}: found ${seen.size} starters`);
      onCourt[t] = seen;
    }

    let clock = elapsed(n, periodLength(n) === 720 ? '12:00' : '5:00');
    // Free throws count for whoever was on the floor at the foul that caused
    // them, even if someone was subbed in before the shots (the NBA's rule).
    const snapshot = () => Object.fromEntries(teamIds.map(t => [t, new Set(onCourt[t])]));
    let atFoul = snapshot();
    for (const p of list) {
      const at = elapsed(n, p.clock?.displayValue);
      if (at > clock) {
        const dt = at - clock;
        for (const t of teamIds) {
          for (const id of onCourt[t]) seconds[t][id] = (seconds[t][id] ?? 0) + dt;
          if (onCourt[t].size === 5) stintFor(t, onCourt[t]).secs += dt;
        }
        clock = at;
      }
      if (/foul|technical/i.test(p.type?.text ?? '')) atFoul = snapshot();
      const freeThrow = /free throw/i.test(p.type?.text ?? '') || p.pointsAttempted === 1;
      const scoring = freeThrow ? atFoul : onCourt;
      // Points come from the scoring play itself (ESPN's running score is
      // sometimes written on a neighbouring row).
      if (p.scoringPlay && Number(p.scoreValue) > 0 && teamIds.includes(String(p.team?.id))) {
        const by = String(p.team.id), value = Number(p.scoreValue);
        for (const t of teamIds) {
          const diff = t === by ? value : -value;
          for (const id of scoring[t]) plusMinus[t][id] = (plusMinus[t][id] ?? 0) + diff;
          if (scoring[t].size === 5) { const st = stintFor(t, scoring[t]); if (t === by) st.pf += value; else st.pa += value; }
        }
      }

      // Box-score style counts for possessions and shooting.
      const team = String(p.team?.id ?? '');
      const type = `${p.type?.text ?? ''}`;
      if (teamIds.includes(team)) {
        const other = teamIds.find(t => t !== team);
        const mine = onCourt[team].size === 5 ? stintFor(team, onCourt[team]) : null;
        const theirs = onCourt[other].size === 5 ? stintFor(other, onCourt[other]) : null;
        const isFg = p.shootingPlay && p.pointsAttempted >= 2 && !/heave/i.test(`${type} ${p.text ?? ''}`);
        const isFt = p.shootingPlay && p.pointsAttempted === 1;
        // Some turnovers (like traveling) aren't labeled as turnovers in the play type.
        const isTov = /turnover|traveling|double dribble|discontinued dribble|palming|backcourt|offensive goaltending/i.test(type);
        const isOreb = /offensive rebound/i.test(type) && p.participants?.length;
        const isDreb = /defensive rebound/i.test(type) && p.participants?.length;
        if (mine) {
          if (isFg) { mine.fga++; if (p.scoringPlay) mine.fgm++; if (p.pointsAttempted === 3) { mine.tpa++; if (p.scoringPlay) mine.tpm++; } }
          if (isFt) mine.fta++;
          if (isTov) mine.tov++;
          if (isOreb) mine.oreb++;
          if (isDreb) mine.dreb++;
        }
        if (theirs) {
          if (isFg) theirs.oFga++;
          if (isFt) theirs.oFta++;
          if (isTov) theirs.oTov++;
          if (isOreb) theirs.oOreb++;
          if (isDreb) theirs.oDreb++;
        }
      }

      if (subsOf(p)) {
        const [inId, outId] = p.participants.map(x => String(x.athlete.id));
        const t = teamOf.get(inId) ?? teamOf.get(outId);
        if (t) {
          if (!onCourt[t].has(outId)) flag(t, `${t} period ${n}: ${outId} subbed out while not on court`);
          onCourt[t].delete(outId); onCourt[t].add(inId);
        }
      }
    }
    const end = elapsed(n, '0.0');
    if (end > clock) for (const t of teamIds) {
      for (const id of onCourt[t]) seconds[t][id] = (seconds[t][id] ?? 0) + end - clock;
      if (onCourt[t].size === 5) stintFor(t, onCourt[t]).secs += end - clock;
    }
    for (const t of teamIds) lastEnd[t] = new Set(onCourt[t]);
  }

  // Check against the official box score.
  for (const t of teamIds) {
    for (const [id, b] of Object.entries(box[t])) {
      const mins = (seconds[t][id] ?? 0) / 60;
      // ESPN rounds minutes; allow anything that rounds to the listed value.
      if (Math.abs(mins - b.min) >= 1) flag(t, `${b.name}: ${mins.toFixed(1)} min vs box ${b.min}`);
      if ((plusMinus[t][id] ?? 0) !== b.pm) flag(t, `${b.name}: +/- ${plusMinus[t][id] ?? 0} vs box ${b.pm}`);
    }
    for (const id of Object.keys(seconds[t])) if (!box[t][id] && seconds[t][id] > 0) flag(t, `${id}: on court but not in box`);
  }

  // Lineups must cover the whole game and add up to the final score.
  const gameSecs = periods.reduce((sum, n) => sum + periodLength(n), 0);
  for (const t of teamIds) {
    const opp = teamIds.find(x => x !== t);
    const final = side => Number(comp.competitors.find(c => String(c.team.id) === side).score);
    const all = [...stints[t].values()];
    const secs = all.reduce((x, st) => x + st.secs, 0);
    const pf = all.reduce((x, st) => x + st.pf, 0), pa = all.reduce((x, st) => x + st.pa, 0);
    if (Math.abs(secs - gameSecs) > 0.5) flag(t, `${t}: lineups cover ${secs}s of ${gameSecs}s`);
    if (pf !== final(t) || pa !== final(opp)) flag(t, `${t}: lineup points ${pf}-${pa} vs final ${final(t)}-${final(opp)}`);
    // The lineup records themselves must give every player his official plus-minus.
    for (const [id, b] of Object.entries(box[t])) {
      const fromLineups = all.filter(st => st.players.includes(id)).reduce((x, st) => x + st.pf - st.pa, 0);
      if (fromLineups !== b.pm) flag(t, `${b.name}: lineup records give +/- ${fromLineups} vs box ${b.pm}`);
    }
  }

  const teams = {};
  for (const t of teamIds) {
    const opp = teamIds.find(x => x !== t);
    const tot = side => comp.competitors.find(c => String(c.team.id) === side);
    teams[t] = {
      home: t === home,
      // Lineup numbers are only used when every player's minutes and +/- match the box score.
      verified: teamProblems[t] === 0,
      opponent: opp,
      pts: Number(tot(t).score), oppPts: Number(tot(opp).score),
      players: Object.values(box[t]),
      // Keep zero-second lineups that were credited points (free throws around a substitution).
      stints: [...stints[t].values()].filter(s => s.secs > 0 || s.pf || s.pa),
    };
  }
  return { verified: problems.length === 0, problems, teams };
}

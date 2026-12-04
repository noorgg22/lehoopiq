/**
 * LeHoopIQ data pipeline. Finds finished NBA games, rebuilds and verifies
 * their lineups, and stores box scores, lineups and shots in the database.
 * Also saves injury reports for games about to start.
 *
 *   node scripts/pipeline/ingest.mjs              recent games (last 3 days)
 *   node scripts/pipeline/ingest.mjs --backfill   the whole season so far
 *   node scripts/pipeline/ingest.mjs --reprocess  also redo games from an older engine
 *
 * Needs DATABASE_URL (or POSTGRES_URL from the Vercel + Supabase setup).
 * Safe to run any number of times: each game is written in one transaction,
 * replacing whatever was stored for it before.
 */
import postgres from 'postgres';
import { buildGame } from '../../api/_lineups.js';
import { extractShots } from '../../api/_shots.js';

export const ENGINE_VERSION = 1; // keep in step with api/lineups/[id].js and src/teamSeason.ts

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const args = new Set(process.argv.slice(2));
const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
if (!url) throw new Error('Set DATABASE_URL (or POSTGRES_URL).');
const local = /localhost|127\.0\.0\.1|host=\//.test(url);
const sql = postgres(url, { ssl: local ? false : 'require', max: 4, onnotice: () => {}, prepare: false });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJSON(u) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch { /* retry */ }
    await sleep(800 * (i + 1));
  }
  throw new Error(`Failed: ${u}`);
}
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');

const run = await sql`insert into pipeline_runs default values returning id`.then(r => r[0].id);
const notes = [];
let added = 0, verified = 0;

try {
  // ---- Which days to look at ----
  const today = await getJSON(`${SITE}/scoreboard`);
  const season = today.leagues?.[0]?.season;
  const start = args.has('--backfill') ? new Date(season.startDate) : new Date(Date.now() - 3 * 864e5);
  const end = new Date(Date.now() + 864e5);
  const events = [];
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const board = await getJSON(`${SITE}/scoreboard?dates=${ymd(d)}`);
    for (const e of board?.events ?? []) if (e.season?.type === 2 || e.season?.type === 3) events.push(e);
  }

  // ---- Teams and the schedule ----
  const teams = new Map();
  for (const e of events) for (const c of e.competitions[0].competitors) {
    teams.set(String(c.team.id), { id: String(c.team.id), abbr: c.team.abbreviation, name: c.team.displayName, short_name: c.team.shortDisplayName ?? c.team.name ?? null });
  }
  if (teams.size) {
    await sql`insert into teams ${sql([...teams.values()])}
      on conflict (id) do update set abbr = excluded.abbr, name = excluded.name, short_name = excluded.short_name, updated_at = now()`;
  }
  const rows = events.map(e => {
    const c = e.competitions[0];
    const home = c.competitors.find(x => x.homeAway === 'home'), away = c.competitors.find(x => x.homeAway === 'away');
    const final = Boolean(c.status.type.completed);
    return {
      id: e.id, season: e.season.year, season_type: e.season.type, start_time: e.date,
      home_id: String(home.team.id), away_id: String(away.team.id),
      home_pts: final ? Number(home.score) : null, away_pts: final ? Number(away.score) : null,
      neutral: Boolean(c.neutralSite), final, state: c.status.type.state,
    };
  });
  for (const r of rows) {
    const { state, ...game } = r;
    void state;
    await sql`insert into games ${sql(game, 'id', 'season', 'season_type', 'start_time', 'home_id', 'away_id', 'home_pts', 'away_pts', 'neutral', 'final')}
      on conflict (id) do update set start_time = excluded.start_time, home_pts = excluded.home_pts, away_pts = excluded.away_pts,
        neutral = excluded.neutral, final = excluded.final`;
  }

  // ---- Finished games that still need processing ----
  const finals = rows.filter(r => r.final).map(r => r.id);
  const done = finals.length
    ? await sql`select id from games where id in ${sql(finals)} and engine_version is not null ${args.has('--reprocess') ? sql`and engine_version >= ${ENGINE_VERSION}` : sql``}`
    : [];
  const doneIds = new Set(done.map(r => r.id));
  const todo = finals.filter(id => !doneIds.has(id));
  console.log(`Games in range: ${rows.length}, final: ${finals.length}, to process: ${todo.length}`);

  const queue = [...todo];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const id = queue.shift();
      try {
        const summary = await getJSON(`${SITE}/summary?event=${id}`);
        const game = summary && buildGame(summary);
        if (!game) { notes.push(`${id}: not ready`); continue; }
        const shots = extractShots(summary);
        await sql.begin(async tx => {
          await tx`delete from team_games where game_id = ${id}`;
          await tx`delete from player_games where game_id = ${id}`;
          await tx`delete from stints where game_id = ${id}`;
          await tx`delete from shots where game_id = ${id}`;
          for (const [teamId, t] of Object.entries(game.teams)) {
            await tx`insert into team_games ${tx({
              game_id: id, team_id: teamId, opponent_id: t.opponent, home: t.home, pts: t.pts, opp_pts: t.oppPts,
              verified: t.verified, problems: t.verified ? [] : game.problems.slice(0, 20),
            })}`;
            if (t.players.length) {
              await tx`insert into player_games ${tx(t.players.map(p => ({
                game_id: id, team_id: teamId, player_id: p.id, name: p.name, starter: p.starter,
                min: p.min, pts: p.pts, fgm: p.fgm, fga: p.fga, tpm: p.tpm, tpa: p.tpa, ftm: p.ftm, fta: p.fta,
                oreb: p.oreb, dreb: p.dreb, reb: p.reb, ast: p.ast, stl: p.stl, blk: p.blk, tov: p.tov, pf: p.pf, pm: p.pm,
              })))}`;
            }
            if (t.stints.length) {
              await tx`insert into stints ${tx(t.stints.map(s => ({
                game_id: id, team_id: teamId, players: [...s.players].sort(), secs: s.secs, pf: s.pf, pa: s.pa,
                fga: s.fga, fgm: s.fgm, tpa: s.tpa, tpm: s.tpm, fta: s.fta, oreb: s.oreb, dreb: s.dreb, tov: s.tov,
                o_fga: s.oFga, o_fta: s.oFta, o_oreb: s.oOreb, o_dreb: s.oDreb, o_tov: s.oTov,
              })))}`;
            }
            if (t.verified) verified++;
          }
          if (shots.length) {
            await tx`insert into shots ${tx(shots.map(([player_id, team_id, x, y, made, three], seq) => ({
              game_id: id, seq, team_id, player_id, x, y, made: made === 1, three: three === 1,
            })))}`;
          }
          const overtime = Math.max(0, (summary.plays?.at(-1)?.period?.number ?? 4) - 4);
          await tx`update games set engine_version = ${ENGINE_VERSION}, processed_at = now(), overtime = ${overtime} where id = ${id}`;
        });
        added++;
      } catch (e) {
        notes.push(`${id}: ${e.message}`);
      }
    }
  }));

  // ---- Injury reports for games starting in the next 12 hours ----
  const soon = rows.filter(r => r.state === 'pre' && Date.parse(r.start_time) - Date.now() < 12 * 36e5);
  const now = new Date();
  for (const g of soon) {
    const s = await getJSON(`${SITE}/summary?event=${g.id}`).catch(() => null);
    const list = (s?.injuries ?? []).flatMap(t => (t.injuries ?? []).map(i => ({
      game_id: g.id, team_id: String(t.team.id), player_id: String(i.athlete.id), name: i.athlete.displayName ?? null,
      status: String(i.status ?? ''), detail: [i.details?.type, i.details?.detail].filter(Boolean).join(', ') || null, captured_at: now,
    })));
    if (list.length) await sql`insert into injury_snapshots ${sql(list)} on conflict do nothing`;
  }

  console.log(`Processed ${added} games (${verified} verified team-games). Injury snapshots for ${soon.length} upcoming games.`);
  await sql`update pipeline_runs set finished_at = now(), ok = ${notes.length === 0}, games_added = ${added}, verified = ${verified}, notes = ${sql.json(notes)} where id = ${run}`;
  if (notes.length) console.warn(notes.join('\n'));
} catch (e) {
  await sql`update pipeline_runs set finished_at = now(), ok = false, notes = ${sql.json([...notes, String(e.stack ?? e)])} where id = ${run}`;
  throw e;
} finally {
  await sql.end();
}

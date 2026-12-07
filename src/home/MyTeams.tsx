import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Pencil, Star } from 'lucide-react';
import { Photo } from '../components/kit';
import { toggleFavoriteTeam } from '../saved';
import type { StandingsRow } from '../parseStandings';
import { fetchOdds, oddsText, type Odds } from '../standings/odds';
import { headshotUrl, logoUrl } from '../team/color';
import { colorForAbbr } from '../team/teamColors';
import { NBA_TEAM_LIST } from '../teams';
import type { OurLine } from './TonightCard';
import { loadMyTeam, type MyTeam, type TeamGame } from './yourTeams';

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** A game's date as the NBA lists it (New York time), so a 7:30 PM tip isn't shown as the next day. */
const gameDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const where = (g: TeamGame) => `${g.neutral ? 'vs' : g.home ? 'vs' : '@'} ${g.opp.abbr}`;

function Tile({ to, label, children, className = '' }: { to: string; label: string; children: React.ReactNode; className?: string }) {
  return (
    <Link to={to} className={`group flex min-w-0 flex-col gap-1 rounded-xl border bg-[color-mix(in_oklch,var(--background)_70%,transparent)] p-3 backdrop-blur-sm transition-colors hover:bg-muted ${className}`}>
      <span className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}<ChevronRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </span>
      {children}
    </Link>
  );
}

function GameTile({ g, line }: { g: TeamGame; line?: OurLine }) {
  if (g.state === 'post' && g.us !== null && g.them !== null) {
    const won = g.us > g.them;
    return (
      <Tile to={`/games/${g.id}`} label="Last game">
        <span className="flex items-center gap-2">
          <span className={`rounded-md px-1.5 py-0.5 text-xs font-bold text-white ${won ? 'bg-[rgb(46_178_116)]' : 'bg-[rgb(239_96_86)]'}`}>{won ? 'W' : 'L'}</span>
          <span className="font-display text-xl font-bold tabular-nums">{g.us}-{g.them}</span>
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <img src={logoUrl(g.opp.abbr)} alt="" className="size-4 object-contain" />{where(g)} · {gameDate(g.date)}
        </span>
      </Tile>
    );
  }
  if (g.state === 'in') {
    return (
      <Tile to={`/games/${g.id}`} label="Live now">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2 rounded-full bg-[rgb(239_96_86)]" style={{ animation: 'pulse 1.4s ease-in-out infinite' }} />
          <span className="font-display text-xl font-bold tabular-nums">{g.us ?? 0}-{g.them ?? 0}</span>
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <img src={logoUrl(g.opp.abbr)} alt="" className="size-4 object-contain" />{where(g)} · {g.detail}
        </span>
      </Tile>
    );
  }
  const chance = line ? (g.home ? line.homeWinChance : 1 - line.homeWinChance) : null;
  return (
    <Tile to={`/games/${g.id}`} label="Next game">
      <span className="flex items-center gap-2">
        <img src={logoUrl(g.opp.abbr)} alt="" className="size-6 object-contain" />
        <span className="font-display text-xl font-bold">{where(g)}</span>
      </span>
      <span className="text-xs text-muted-foreground">
        {g.detail}{g.tv ? ` · ${g.tv}` : ''}
        {chance !== null && <span className="font-semibold text-foreground"> · {Math.round(chance * 100)}% to win</span>}
      </span>
    </Tile>
  );
}

function TeamCard({ team, row, odds, lines }: { team: MyTeam; row?: StandingsRow; odds?: Odds['teams'][number]; lines: Record<string, OurLine> }) {
  const color = colorForAbbr(team.abbr);
  const out = team.injuries.filter(i => i.status === 'Out').length;
  return (
    <article className="relative flex flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-label={team.name}>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-30" style={{ background: `radial-gradient(120% 70% at 0% 0%, ${color} 0%, transparent 70%)` }} />
      <Link to={`/teams/${team.code}`} className="relative flex items-center gap-3">
        <img src={logoUrl(team.code)} alt="" className="size-14 shrink-0 object-contain drop-shadow sm:size-16" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-display text-xl font-bold sm:text-2xl">{team.name}</span>
          <span className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{team.record}</span>
            {row && ` · ${ordinal(row.rank)} in the ${row.conf}`}
            {row?.streak && ` · ${row.streak}`}
          </span>
        </span>
        <ChevronRight className="ml-auto size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>

      <div className="relative grid grid-cols-2 gap-2 sm:grid-cols-3">
        {team.last && <GameTile g={team.last} />}
        {team.next && <GameTile g={team.next} line={lines[team.next.id]} />}
        {odds && (
          <Tile to="/standings?view=odds" label="Playoff odds" className="col-span-2 sm:col-span-1">
            <span className="font-display text-xl font-bold tabular-nums">{oddsText(odds.playoffs)}</span>
            <span className="text-xs text-muted-foreground">Title {oddsText(odds.title)} · proj {Math.round(odds.projW)} wins</span>
          </Tile>
        )}
      </div>

      <div className="relative flex flex-col gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Injury report{team.injuries.length ? ` · ${out} out` : ''}
        </span>
        {team.injuries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody on the injury report.</p>
        ) : (
          <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {team.injuries.map(p => (
              <li key={p.id || p.name} className="shrink-0">
                <Link to={p.id ? `/players/${p.id}` : `/teams/${team.code}`} className="flex w-52 items-center gap-2.5 rounded-xl border bg-card p-2 pr-3 transition-colors hover:bg-muted">
                  <Photo sources={[p.id ? headshotUrl(p.id) : '']} alt="" className="size-10 shrink-0 rounded-full bg-muted object-cover" />
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="truncate text-sm font-semibold">{p.name}</span>
                    <span className="flex items-center gap-1.5 text-xs">
                      <span className={`font-semibold ${p.status === 'Out' ? 'text-[rgb(239_96_86)]' : 'text-[rgb(214_150_30)]'}`}>{p.status === 'Day-To-Day' ? 'Day-to-day' : p.status}</span>
                      <span className="truncate text-muted-foreground">{p.what}</span>
                    </span>
                    {p.returnDate && <span className="text-[11px] text-muted-foreground">Est. return {shortDate(p.returnDate)}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

function Picker({ favorites, onDone }: { favorites: string[]; onDone?: () => void }) {
  const teams = [...NBA_TEAM_LIST].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{favorites.length ? 'Tap a team to add or remove it.' : 'Tap your teams. You\'ll get their next game, last result, injuries and playoff odds right here.'}</p>
        {onDone && <button type="button" onClick={onDone} className="shrink-0 rounded-full bg-foreground px-4 py-1.5 text-sm font-semibold text-background">Done</button>}
      </div>
      <div className="grid grid-cols-5 gap-1 sm:grid-cols-10">
        {teams.map(t => {
          const on = favorites.includes(t.espn);
          return (
            <button key={t.espn} type="button" aria-pressed={on} aria-label={`${on ? 'Unfollow' : 'Follow'} ${t.name}`} onClick={() => toggleFavoriteTeam(t.espn)}
              className={`relative flex flex-col items-center gap-1 rounded-xl p-2 transition-colors ${on ? 'bg-muted ring-2 ring-brand' : 'hover:bg-muted'}`}>
              <img src={logoUrl(t.espn)} alt="" className="size-9 object-contain" />
              <span className="text-[10px] font-semibold text-muted-foreground">{t.abbr}</span>
              {on && <Check className="absolute right-1 top-1 size-3.5 rounded-full bg-brand p-0.5 text-white" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MyTeams({ favorites, standings, lines }: { favorites: string[]; standings: StandingsRow[]; lines: Record<string, OurLine> }) {
  const [teams, setTeams] = useState<Record<string, MyTeam | null>>({});
  const [odds, setOdds] = useState<Odds | null>(null);
  const [editing, setEditing] = useState(false);
  const key = favorites.join();

  useEffect(() => {
    let current = true;
    const load = () => favorites.forEach(code => loadMyTeam(code)
      .then(t => { if (current) setTeams(prev => ({ ...prev, [code]: t })); })
      .catch(() => { if (current) setTeams(prev => ({ ...prev, [code]: prev[code] ?? null })); }));
    load();
    const timer = setInterval(load, 60000);
    return () => { current = false; clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (favorites.length) fetchOdds().then(setOdds).catch(() => {});
  }, [favorites.length]);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="my-teams-title">
      <div className="flex items-end justify-between gap-2">
        <h2 id="my-teams-title" className="flex items-center gap-2 text-xl font-bold">
          <Star className="size-5 fill-brand text-brand" aria-hidden="true" /> Your teams
        </h2>
        {favorites.length > 0 && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors hover:bg-muted">
            <Pencil className="size-3.5" aria-hidden="true" /> Edit
          </button>
        )}
      </div>
      {(editing || favorites.length === 0) && <Picker favorites={favorites} onDone={favorites.length ? () => setEditing(false) : undefined} />}
      {favorites.length > 0 && (
        <div className="grid gap-4">
          {favorites.map(code => {
            const t = teams[code];
            if (t === undefined) return <div key={code} className="h-64 animate-pulse rounded-2xl border bg-card" aria-label="Loading team" />;
            if (t === null) return <p key={code} className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">{code.toUpperCase()} couldn't be loaded. It'll try again in a minute.</p>;
            const abbr = t.abbr.toUpperCase();
            return <TeamCard key={code} team={t} row={standings.find(r => r.abbr === abbr)} odds={odds?.teams.find(o => o.abbr.toUpperCase() === abbr)} lines={lines} />;
          })}
        </div>
      )}
    </section>
  );
}

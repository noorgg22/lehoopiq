import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ShotChart } from './components/ShotChart';
import { PlayerSearch } from './components/PlayerSearch';
import { SeasonForm } from './player/SeasonForm';
import { logoUrl } from './team/color';
import { colorForAbbr } from './team/teamColors';
import { BackButton, Bar, BlurFade, Card, Empty, Loading, PageHeader, Photo, Tabs } from './components/kit';
import honorsData from './data/honors.json';
import {
  fetchAthlete, fetchAwards, fetchCareer, fetchLeague, seasonLabel,
  type Athlete, type Award, type Career, type SeasonLine, type SeasonStats,
} from './espn';
import { MIN_MINUTES, rate, trueShooting, type Rating, type Ratings } from './ratings';
import { getCurrentSeasonYear } from './season';

type PlayerTab = 'season' | 'ratings' | 'shots' | 'career' | 'honors';

const HONORS: Record<string, { allStar: number[]; champion: number[] }> = honorsData.players;

// ---------- Formatting ----------

const dash = '—';
const one = (v: number | null | undefined) => (v === null || v === undefined ? dash : v.toFixed(1));
const whole = (v: number | null | undefined) => (v === null || v === undefined ? dash : String(Math.round(v)));
const percent = (v: number | null | undefined) => (v === null || v === undefined ? dash : `${v.toFixed(1)}%`);

/** Stats the NBA didn't record yet in a given season (year = season end year). */
function untracked(key: keyof SeasonLine, year: number): boolean {
  if (['stl', 'blk', 'oreb', 'dreb'].includes(key)) return year < 1974;
  if (key === 'tov') return year < 1978;
  if (['tpm', 'tpa', 'tpPct'].includes(key)) return year < 1980;
  if (key === 'gs') return year < 1982;
  return false;
}

interface Column {
  key: keyof SeasonLine;
  label: string;
  title: string;
  format: (v: number | null) => string;
}

const COLUMNS: Column[] = [
  { key: 'gp', label: 'GP', title: 'Games played', format: whole },
  { key: 'gs', label: 'GS', title: 'Games started', format: whole },
  { key: 'min', label: 'MIN', title: 'Minutes per game', format: one },
  { key: 'pts', label: 'PTS', title: 'Points per game', format: one },
  { key: 'reb', label: 'REB', title: 'Rebounds per game', format: one },
  { key: 'ast', label: 'AST', title: 'Assists per game', format: one },
  { key: 'stl', label: 'STL', title: 'Steals per game', format: one },
  { key: 'blk', label: 'BLK', title: 'Blocks per game', format: one },
  { key: 'tov', label: 'TOV', title: 'Turnovers per game', format: one },
  { key: 'fgm', label: 'FGM', title: 'Field goals made per game', format: one },
  { key: 'fga', label: 'FGA', title: 'Field goals attempted per game', format: one },
  { key: 'fgPct', label: 'FG%', title: 'Field goal percentage', format: percent },
  { key: 'tpm', label: '3PM', title: 'Three-pointers made per game', format: one },
  { key: 'tpa', label: '3PA', title: 'Three-pointers attempted per game', format: one },
  { key: 'tpPct', label: '3P%', title: 'Three-point percentage', format: percent },
  { key: 'ftm', label: 'FTM', title: 'Free throws made per game', format: one },
  { key: 'fta', label: 'FTA', title: 'Free throws attempted per game', format: one },
  { key: 'ftPct', label: 'FT%', title: 'Free throw percentage', format: percent },
  { key: 'oreb', label: 'OREB', title: 'Offensive rebounds per game', format: one },
  { key: 'dreb', label: 'DREB', title: 'Defensive rebounds per game', format: one },
  { key: 'pf', label: 'PF', title: 'Personal fouls per game', format: one },
];

/** ESPN lists some old seasons' rebounds as 0 when it just doesn't have them. */
const missingRebounds = (row: SeasonLine) => row.year < 1974 && !row.reb && (row.gp ?? 0) > 0;

function cellText(row: SeasonLine, col: Column): string {
  if (untracked(col.key, row.year)) return dash;
  if (col.key === 'reb' && missingRebounds(row)) return dash;
  // A percentage with no attempts isn't 0%.
  if (col.key === 'tpPct' && !row.tpa) return dash;
  if (col.key === 'ftPct' && !row.fta) return dash;
  if (col.key === 'fgPct' && !row.fga) return dash;
  return col.format(row[col.key] as number | null);
}

// ---------- Honors ----------

const HONOR_ORDER = [
  'NBA Champion', 'Finals MVP', 'MVP', 'Defensive Player of the Year', 'Rookie of the Year',
  'Sixth Man of the Year', 'Most Improved Player', 'Clutch Player of the Year', 'All-Star', 'All-Star MVP',
  'All-NBA 1st Team', 'All-NBA 2nd Team', 'All-NBA 3rd Team', 'All-Defensive 1st Team', 'All-Defensive 2nd Team',
  'All-Rookie 1st Team', 'All-Rookie 2nd Team', 'NBA Cup MVP', 'NBA Cup All-Tournament Team',
];
const rank = (name: string) => {
  const i = HONOR_ORDER.indexOf(name);
  return i < 0 ? HONOR_ORDER.length : i;
};

function Honors({ id, awards }: { id: string; awards: Award[] }) {
  const confirmed = HONORS[id];
  const list: Award[] = [...awards];
  if (confirmed?.champion.length) list.push({ name: 'NBA Champion', years: confirmed.champion });
  if (confirmed?.allStar.length) list.push({ name: 'All-Star', years: confirmed.allStar });
  list.sort((a, b) => rank(a.name) - rank(b.name) || b.years.length - a.years.length);

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-xl font-bold">Honors</h2>
      {list.length === 0 ? (
        <Empty>{confirmed ? 'No major NBA honors yet.' : 'No honors were found for this player.'}</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.map(h => (
            <li key={h.name} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
              <span className="flex items-center justify-between gap-3">
                <span className="font-medium">{h.name}</span>
                {h.years.length > 0 && <span className="font-display font-semibold tabular-nums">{h.years.length}×</span>}
              </span>
              {h.years.length > 0 && (
                <span className="text-xs leading-relaxed text-muted-foreground">{h.years.map(seasonLabel).join(', ')}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Awards from ESPN.{' '}
        {confirmed
          ? `All-Star selections and championships through the ${seasonLabel(honorsData.throughFinals)} season, checked against Wikipedia's All-Star and champions lists and ESPN's team records.`
          : "All-Star selections and championships couldn't be confirmed for this player, so they aren't shown."}
      </p>
    </section>
  );
}

// ---------- Career ----------

function CareerTable({ career }: { career: Career }) {
  // A traded season counts once, using its "TOT" row.
  const counts = (r: SeasonLine) => r.isTotal || !career.rows.some(o => o.year === r.year && o.isTotal);
  const best = new Map<keyof SeasonLine, number>();
  for (const key of ['pts', 'reb', 'ast', 'stl', 'blk'] as const) {
    const values = career.rows.filter(r => counts(r) && !untracked(key, r.year) && !(key === 'reb' && missingRebounds(r)) && (r.gp ?? 0) >= 10).map(r => r[key] ?? -1);
    if (values.length > 1) best.set(key, Math.max(...values));
  }
  const firstSeason = Math.min(...career.rows.map(r => r.year));
  const cell = 'whitespace-nowrap px-3 py-2.5 text-right tabular-nums';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-gold" />Best season (10+ games)</span>
        <span>TOT is a season split between teams</span>
        <span className="sm:hidden">Swipe the table to see more</span>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full border-collapse text-xs" tabIndex={0} aria-label="Career per-game averages by season">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="sticky left-0 whitespace-nowrap bg-muted px-3 py-2.5 text-left font-medium">Season</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-left font-medium">Team</th>
              {COLUMNS.map(c => <th key={c.key} scope="col" title={c.title} className={`${cell} font-medium`}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {career.rows.map((row, i) => (
              <tr key={`${row.year}-${row.team}-${i}`} className={`border-t transition-colors hover:bg-muted ${row.isTotal ? 'font-semibold' : ''}`}>
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-card px-3 py-2.5 text-left font-medium">{seasonLabel(row.year)}</th>
                <td className="whitespace-nowrap px-3 py-2.5">{row.team}</td>
                {COLUMNS.map(c => {
                  const isBest = counts(row) && (row.gp ?? 0) >= 10 && best.get(c.key) === row[c.key];
                  return <td key={c.key} className={`${cell} ${isBest ? 'font-bold text-gold' : ''}`}>{cellText(row, c)}</td>;
                })}
              </tr>
            ))}
            {career.career && (
              <tr className="border-t-2 bg-muted font-bold">
                <th scope="row" className="sticky left-0 bg-muted px-3 py-2.5 text-left">Career</th>
                <td className="px-3 py-2.5" />
                {COLUMNS.map(c => (
                  // Leave out career averages that include seasons when the stat wasn't recorded.
                  <td key={c.key} className={cell}>{untracked(c.key, firstSeason) || (c.key === 'reb' && career.rows.some(missingRebounds)) ? dash : cellText({ ...career.career!, year: 9999 }, c)}</td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-muted-foreground">Regular season per-game averages from ESPN. "—" means the stat wasn't recorded that season.</p>
    </div>
  );
}

// ---------- Ratings ----------

function RatingsChart({ ratings, photo }: { ratings: Rating[]; photo: (string | null)[] }) {
  const shown = ratings.filter(r => r.percentile !== null);
  const [active, setActive] = useState(shown[0]?.def.key);
  const selected = shown.find(r => r.def.key === active) ?? shown[0];
  const SIZE = 500, C = SIZE / 2, MAX_R = 155, CENTER_R = 48, GAP = 0.04;
  const point = (angle: number, r: number) => ({ x: C + r * Math.cos(angle), y: C + r * Math.sin(angle) });
  if (!selected) return null;

  return (
    <div className="flex flex-col gap-6">
      <div className="relative mx-auto w-full max-w-[500px]">
        <svg viewBox="5 5 490 490" className="h-auto w-full" role="group" aria-label="Percentile ratings">
          {[25, 50, 75, 100].map(p => (
            <circle key={p} cx={C} cy={C} r={CENTER_R + (p / 100) * (MAX_R - CENTER_R)} fill="none" style={{ stroke: 'var(--border)' }} strokeDasharray="3,3" />
          ))}
          {shown.map((r, i) => {
            const start = (i / shown.length) * 2 * Math.PI - Math.PI / 2 + GAP;
            const end = ((i + 1) / shown.length) * 2 * Math.PI - Math.PI / 2 - GAP;
            const radius = CENTER_R + ((r.percentile ?? 0) / 100) * (MAX_R - CENTER_R);
            const [a, b, c, d] = [point(start, CENTER_R), point(start, radius), point(end, radius), point(end, CENTER_R)];
            const label = point((start + end) / 2, MAX_R + 34);
            const isActive = r.def.key === selected.def.key;
            return (
              <g
                key={r.def.key}
                role="button"
                tabIndex={0}
                aria-pressed={isActive}
                aria-label={`${r.def.label}: ${r.percentile}th percentile`}
                className="cursor-pointer"
                onMouseEnter={() => setActive(r.def.key)}
                onFocus={() => setActive(r.def.key)}
                onClick={() => setActive(r.def.key)}
              >
                <path
                  d={`M${a.x},${a.y} L${b.x},${b.y} A${radius},${radius} 0 0,1 ${c.x},${c.y} L${d.x},${d.y} A${CENTER_R},${CENTER_R} 0 0,0 ${a.x},${a.y}`}
                  style={{ fill: r.def.color, stroke: r.def.color, transition: 'fill-opacity 150ms' }}
                  fillOpacity={isActive ? 0.9 : 0.45}
                  strokeWidth={isActive ? 2 : 0.5}
                />
                <text x={label.x} y={label.y - 5} textAnchor="middle" fontSize={16} fontWeight={isActive ? 700 : 500} style={{ fill: isActive ? 'var(--foreground)' : 'var(--muted-foreground)' }}>
                  {r.def.label}
                </text>
                <text x={label.x} y={label.y + 14} textAnchor="middle" fontSize={17} fontWeight={700} style={{ fill: 'var(--foreground)' }}>
                  {r.percentile}
                </text>
              </g>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute left-1/2 top-1/2 w-[20%] -translate-x-1/2 -translate-y-1/2">
          <Photo sources={photo} alt="" className="aspect-square w-full rounded-full" />
        </div>
      </div>
      <p className="rounded-xl bg-muted p-5 text-sm" aria-live="polite">
        <span className="font-medium">{selected.def.label}: </span>
        {selected.def.format(selected.value)}, ahead of {selected.percentile}% of qualified players.
      </p>
    </div>
  );
}

function RatingsSection({ ratings, photo }: { ratings: Ratings; photo: (string | null)[] }) {
  const season = seasonLabel(getCurrentSeasonYear());
  const rule = `at least ${ratings.minGames} games (half as many as the league leader) and ${MIN_MINUTES}+ minutes a game`;
  if (!ratings.qualified) {
    return <Empty>Ratings need {rule}. This player doesn't qualify yet this season.</Empty>;
  }
  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-6">
        <h2 className="text-xl font-bold">{season} Ratings</h2>
        <Card className="p-4 sm:p-6">
          <RatingsChart ratings={ratings.ratings} photo={photo} />
        </Card>
      </section>
      <section className="flex flex-col gap-6">
        <h2 className="text-xl font-bold">How They Compare</h2>
        <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {ratings.ratings.map(r => (
            <div key={r.def.key} className="flex flex-col gap-2">
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{r.def.label} <span className="text-xs">({r.def.format(r.value)})</span></span>
                <span className="font-medium tabular-nums">{r.percentile ?? dash}</span>
              </div>
              {r.percentile === null ? (
                <span className="text-xs text-muted-foreground">Needs {r.def.enoughText}</span>
              ) : (
                <Bar percent={r.percentile} color={r.def.color} />
              )}
            </div>
          ))}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Each number is a percentile: the share of the other {ratings.pool - 1} qualified players this player is ahead of, using ESPN's {season} stats.
          Qualified means {rule}.
        </p>
      </section>
    </div>
  );
}

// ---------- Page ----------

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

interface Profile {
  athlete: Athlete;
  career: Career | null;
  awards: Award[] | null;
  season: SeasonStats | null;
  ratings: Ratings | null;
}

export default function PlayerProfile() {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [state, setState] = useState<{ id: string; profile: Profile | null; error: boolean } | null>(null);
  // The chosen tab belongs to one player, so a new player starts on the default tab.
  const [chosen, setChosen] = useState<{ id: string; tab: PlayerTab } | null>(null);

  useEffect(() => {
    let current = true;
    window.scrollTo(0, 0);
    (async () => {
      try {
        const athlete = await fetchAthlete(slug);
        if (!athlete) {
          if (current) setState({ id: slug, profile: null, error: false });
          return;
        }
        const [career, awards, league] = await Promise.allSettled([fetchCareer(slug), fetchAwards(slug), fetchLeague()]);
        const all = league.status === 'fulfilled' ? league.value : [];
        const season = all.find(p => p.id === athlete.id) ?? null;
        if (!current) return;
        setState({
          id: slug,
          error: false,
          profile: {
            athlete,
            career: career.status === 'fulfilled' ? career.value : null,
            awards: awards.status === 'fulfilled' ? awards.value : null,
            season,
            ratings: season ? rate(season, all) : null,
          },
        });
      } catch (e) {
        console.error('Profile load error:', e);
        if (current) setState({ id: slug, profile: null, error: true });
      }
    })();
    return () => { current = false; };
  }, [slug]);

  if (!state || state.id !== slug) {
    return (
      <div className="flex flex-col gap-8">
        <BackButton />
        <Loading label="Loading player profile..." />
      </div>
    );
  }

  const { profile } = state;
  if (!profile) {
    return (
      <div className="flex flex-col gap-8">
        <BackButton />
        <PageHeader
          title={state.error ? "Profile couldn't load" : 'Player not found'}
          subtitle={state.error ? 'Please try again in a moment.' : "This link doesn't match a player."}
        />
        <Link to="/league?tab=leaders" className="w-fit rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-hover">See league leaders</Link>
      </div>
    );
  }

  const { athlete, career, awards, season, ratings } = profile;
  const photo = [athlete.headshot];
  const accent = athlete.team ? colorForAbbr(athlete.team.abbr) : '#3A3F47';
  const subtitle = athlete.team
    ? [athlete.team.name, athlete.jersey && `#${athlete.jersey}`].filter(Boolean).join(' · ')
    : 'Not on an active NBA roster';
  const tabs: { value: PlayerTab; label: string }[] = [
    ...(season ? [{ value: 'season' as const, label: 'This Season' }, { value: 'ratings' as const, label: 'Ratings' }, { value: 'shots' as const, label: 'Shot Chart' }] : []),
    { value: 'career', label: 'Career Stats' },
    { value: 'honors', label: 'Honors' },
  ];
  const tab = chosen?.id === slug ? chosen.tab : null;
  const activeTab = tab && tabs.some(t => t.value === tab) ? tab : tabs[0].value;
  const facts = [
    ['Height', athlete.height], ['Weight', athlete.weight],
    ['Age', athlete.age !== null ? String(athlete.age) : null], ['Born', athlete.birthPlace],
    ['Draft', athlete.draft], ['Experience', athlete.experience],
  ].filter((f): f is [string, string] => Boolean(f[1]));
  const shooting = (made: number, att: number) => (att > 0 ? `${((made / att) * 100).toFixed(1)}%` : dash);
  const ts = season ? trueShooting(season) : null;

  return (
    <div className="flex flex-col gap-12">
      <BackButton />

      <div className="flex flex-col gap-8">
        <BlurFade>
          <section
            className="relative overflow-hidden rounded-3xl p-6 text-white shadow-xl sm:p-10"
            style={{ background: `radial-gradient(120% 140% at 100% 0%, ${accent} 0%, color-mix(in srgb, ${accent} 55%, #0b0c0f) 45%, #0b0c0f 100%)` }}
          >
            {athlete.team && <img src={logoUrl(athlete.team.abbr)} alt="" aria-hidden="true" className="pointer-events-none absolute -right-12 -top-12 size-72 object-contain opacity-15 sm:size-96" />}
            <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-8">
              <Photo sources={photo} alt={athlete.name} className="size-28 shrink-0 rounded-full bg-white/10 object-cover shadow-2xl ring-4 ring-white/20 sm:size-40" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="text-xs font-medium uppercase tracking-widest text-white/70">
                  {[athlete.jersey && `#${athlete.jersey}`, athlete.position].filter(Boolean).join(' · ') || 'Player'}
                </span>
                <h1 className="text-balance text-4xl font-bold leading-tight sm:text-5xl">{athlete.name}</h1>
                {athlete.team ? (
                  <Link to={`/teams/${athlete.team.abbr.toLowerCase()}`} className="flex w-fit items-center gap-2 text-sm font-medium text-white/85 hover:text-white">
                    <img src={logoUrl(athlete.team.abbr)} alt="" className="size-5 object-contain" />
                    {athlete.team.name}
                  </Link>
                ) : <span className="text-sm text-white/70">{subtitle}</span>}
              </div>
            </div>
            {season && (
              <dl className="relative mt-6 flex gap-8 border-t border-white/15 pt-5 sm:gap-12">
                {[['PTS', season.pts], ['REB', season.reb], ['AST', season.ast]].map(([label, v]) => (
                  <div key={label as string} className="flex flex-col">
                    <dd className="font-display text-4xl font-bold tabular-nums leading-none sm:text-5xl">{(v as number).toFixed(1)}</dd>
                    <dt className="order-first mb-1 text-[10px] uppercase tracking-wider text-white/65">{label as string}</dt>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </BlurFade>

        {facts.length > 0 && (
          <BlurFade delay={0.08}>
            <Card className="p-6">
              <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                {facts.map(([label, value]) => <Fact key={label} label={label}>{value}</Fact>)}
              </dl>
            </Card>
          </BlurFade>
        )}

        {season && (
          <BlurFade delay={0.12} className="flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">
              {seasonLabel(getCurrentSeasonYear())} per game · {season.gp} {season.gp === 1 ? 'game' : 'games'} · {season.min.toFixed(1)} minutes
            </p>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['TS%', ts !== null ? `${(ts * 100).toFixed(1)}%` : dash],
                ['FG%', shooting(season.fgm, season.fga)], ['3P%', shooting(season.tpm, season.tpa)],
                ['FT%', shooting(season.ftm, season.fta)],
                ['STL', season.stl.toFixed(1)], ['BLK', season.blk.toFixed(1)],
                ['TOV', season.tov.toFixed(1)], ['MIN', season.min.toFixed(1)],
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col-reverse gap-1 rounded-xl border bg-card p-5">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-display text-2xl font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </BlurFade>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:max-w-sm">
        <span className="text-sm font-medium">Compare {athlete.name} with…</span>
        <PlayerSearch label={`Compare ${athlete.name} with another player`} exclude={athlete.id} onPick={p => navigate(`/compare/${athlete.id}-vs-${p.id}`)} />
      </div>

      <div className="flex flex-col gap-8">
        <Tabs label="Player section" tabs={tabs} value={activeTab} onChange={value => setChosen({ id: slug, tab: value })} />

        {activeTab === 'season' && <SeasonForm id={athlete.id} name={athlete.name} color={accent} />}

        {activeTab === 'ratings' && ratings && <RatingsSection ratings={ratings} photo={photo} />}

        {activeTab === 'shots' && <ShotChart source={`player:${athlete.id}`} name={`${athlete.name}'s shot chart`} share={{ title: athlete.name, subtitle: athlete.team?.name ?? 'Shot chart', image: athlete.headshot }} />}

        {activeTab === 'career' && (
          <section className="flex flex-col gap-6">
            <h2 className="text-xl font-bold">Year by Year</h2>
            {!career ? (
              <Empty>Career stats couldn't be loaded. Please try again soon.</Empty>
            ) : career.rows.length === 0 ? (
              <Empty>No NBA regular season stats yet.</Empty>
            ) : career.complete ? (
              <CareerTable career={career} />
            ) : (
              <Empty>
                ESPN's season-by-season records for this player are incomplete ({career.gamesListed} of {career.gamesTotal ?? 'an unknown number of'} games),
                so they aren't shown here.
              </Empty>
            )}
          </section>
        )}

        {activeTab === 'honors' && (awards ? <Honors id={athlete.id} awards={awards} /> : <Empty>Honors couldn't be loaded. Please try again soon.</Empty>)}
      </div>
    </div>
  );
}

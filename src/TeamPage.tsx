import { useState, useEffect, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { ShotChart } from './components/ShotChart';
import { FilterBar, GamesView, LineupsView, PlayersView } from './team/SeasonViews';
import { useTeamSeason } from './team/useTeamSeason';
import { NO_FILTER, type GameFilter } from './teamStats';
import { TEAM_TOOLS } from './tools';
import { teamAccent } from './team/color';
import { Star } from 'lucide-react';
import { toggleFavoriteTeam, useSaved } from './saved';
import { FormDots } from './team/visuals';
import { fetchStandings, type StandingsRow } from './parseStandings';
import { BackButton, BlurFade, Card, Empty, Loading, PageHeader, Photo, Tabs } from './components/kit';
import { TEAM_DATA } from './data/franchises';
import { getCurrentSeasonLabel } from './season';
import { teamByAbbr } from './teams';
import { fetchRoster, fetchTeamSummary, type RosterPlayer, type TeamSummary } from './espn';


type TeamTab = 'games' | 'players' | 'lineups' | 'shots' | 'roster' | 'franchise' | 'legends';

const TABS: { value: TeamTab; label: string }[] = [
  { value: 'games', label: 'Games' },
  { value: 'players', label: 'Players' },
  { value: 'lineups', label: 'Lineups' },
  { value: 'shots', label: 'Shot Chart' },
  { value: 'roster', label: 'Roster' },
  { value: 'franchise', label: 'Franchise History' },
  { value: 'legends', label: 'Legends' },
];


function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function Years({ title, years }: { title: string; years: number[] }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">{title} <span className="text-muted-foreground">({years.length})</span></h2>
      {years.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {years.map(year => (
            <span key={year} className="rounded-lg border px-3 py-1 text-xs font-medium tabular-nums text-muted-foreground">{year}</span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">None listed.</p>
      )}
    </section>
  );
}

/** The team's own shots, or opponents' shots against them. */
function TeamShots({ espnCode, name, fullName }: { espnCode: string; name: string; fullName: string }) {
  const [side, setSide] = useState<'offense' | 'defense'>('offense');
  const controls = (
    <div className="my-2 flex flex-col gap-2">
      <div className="flex w-fit rounded-full border bg-card p-1 text-sm" role="group" aria-label="Offense or defense">
        {([['offense', 'Offense'], ['defense', 'Defense']] as const).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={side === v}
            onClick={() => setSide(v)}
            className={`rounded-full px-3.5 py-1 font-medium transition-colors ${side === v ? 'bg-brand text-white' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {side === 'offense' ? `Where the ${name} shoot, and how well.` : `Where opponents shoot against the ${name}, and how well.`}
      </p>
    </div>
  );
  return (
    <ShotChart
      key={side}
      source={`team:${espnCode}:${side}`}
      name={`${name} ${side === 'offense' ? 'shot chart' : "opponents' shot chart"}`}
      controls={controls}
      share={{
        title: fullName,
        subtitle: side === 'offense' ? 'Team shot chart · offense' : "Defense · opponents' shots",
        image: `https://a.espncdn.com/i/teamlogos/nba/500/${espnCode}.png`,
        imageIsLogo: true,
      }}
    />
  );
}

/** Big team-colored header: logo, record, rank, splits, streak and recent form. */
function TeamHero({ name, conf, espnCode, logo, accent, info }: {
  name: string; conf: 'East' | 'West'; espnCode: string; logo: string; accent: string; info: TeamSummary | null;
}) {
  const { season } = useTeamSeason(espnCode);
  const [standing, setStanding] = useState<{ code: string; row: StandingsRow | null } | null>(null);
  useEffect(() => {
    let current = true;
    fetchStandings()
      .then(rows => { if (current) setStanding({ code: espnCode, row: rows.find(r => r.abbr.toLowerCase() === espnCode || r.logo.includes(`/${espnCode}.png`)) ?? null }); })
      .catch(() => {});
    return () => { current = false; };
  }, [espnCode]);
  const row = standing?.code === espnCode ? standing.row : null;
  const following = useSaved().teams.includes(espnCode);
  const games = season?.games ?? [];
  const margin = games.length ? games.reduce((t, g) => t + g.pts - g.oppPts, 0) / games.length : null;
  const chips: [string, string][] = [
    ...(row ? [[`${ordinal(row.rank)} in the ${conf}`, 'Standing'] as [string, string]] : []),
    ...(info?.homeRecord ? [[info.homeRecord, 'Home'] as [string, string]] : []),
    ...(info?.awayRecord ? [[info.awayRecord, 'Away'] as [string, string]] : []),
    ...(row?.streak ? [[row.streak, 'Streak'] as [string, string]] : []),
    ...(margin !== null ? [[`${margin > 0 ? '+' : margin < 0 ? '−' : ''}${Math.abs(margin).toFixed(1)}`, 'Avg margin'] as [string, string]] : []),
  ];
  return (
    <BlurFade>
      <section
        className="relative overflow-hidden rounded-3xl p-6 text-white shadow-xl sm:p-10"
        style={{ background: `radial-gradient(120% 140% at 100% 0%, ${accent} 0%, color-mix(in srgb, ${accent} 55%, #0b0c0f) 45%, #0b0c0f 100%)` }}
      >
        <img src={logo} alt="" aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 size-72 object-contain opacity-15 blur-[1px] sm:size-96" />
        <button
          type="button"
          aria-pressed={following}
          onClick={() => toggleFavoriteTeam(espnCode)}
          className={`absolute right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold backdrop-blur-sm transition-colors sm:right-6 sm:top-6 ${following ? 'bg-white text-black' : 'bg-white/15 text-white hover:bg-white/25'}`}
        >
          <Star className={`size-4 ${following ? 'fill-current' : ''}`} aria-hidden="true" />
          {following ? 'Following' : 'Follow'}
        </button>
        <div className="relative flex flex-col gap-6">
          <div className="flex items-center gap-4 sm:gap-6">
            <img src={logo} alt="" className="size-20 shrink-0 object-contain drop-shadow-xl sm:size-28" onError={e => { e.currentTarget.style.display = 'none'; }} />
            <div className="flex min-w-0 flex-col gap-1">
              <span className="pr-24 text-xs font-medium uppercase tracking-widest text-white/70 sm:pr-32">{conf}ern Conference · {getCurrentSeasonLabel()}</span>
              <h1 className="text-balance text-3xl font-bold leading-tight sm:text-5xl">{name}</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
            {info?.record && (
              <div className="flex flex-col">
                <span className="font-display text-5xl font-bold tabular-nums leading-none sm:text-6xl">{info.record}</span>
                <span className="mt-1 text-xs text-white/70">Record</span>
              </div>
            )}
            {games.length > 0 && (
              <div className="flex flex-col gap-2">
                <FormDots games={games.slice(-10)} />
                <span className="text-xs text-white/70">Last {Math.min(10, games.length)} games</span>
              </div>
            )}
          </div>
          {chips.length > 0 && (
            <dl className="flex flex-wrap gap-2">
              {chips.map(([value, label]) => (
                <div key={label} className="flex flex-col rounded-xl bg-white/10 px-3 py-2 backdrop-blur-sm">
                  <dd className="font-display text-base font-semibold tabular-nums">{value}</dd>
                  <dt className="order-first text-[10px] uppercase tracking-wider text-white/65">{label}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
      </section>
    </BlurFade>
  );
}

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

/** Games, Players and Lineups share one season load and one set of filters. */
function SeasonSection({ espnCode, abbr, view, filter, onFilter, accent }: {
  espnCode: string; abbr: string; view: 'games' | 'players' | 'lineups'; filter: GameFilter; onFilter: (f: GameFilter) => void; accent: string;
}) {
  const { season, failed, progress } = useTeamSeason(espnCode);
  const title = { games: 'Games and box scores', players: 'Player stats', lineups: 'Lineups and units' }[view];
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="text-sm text-muted-foreground">{getCurrentSeasonLabel()} regular season. Filters apply to every tab here.</p>
      </div>
      {failed ? <Empty>This season couldn't be loaded. Please try again soon.</Empty>
        : !season ? <Loading label={progress ? `Loading games… ${progress[0]} of ${progress[1]}` : 'Loading season…'} />
        : season.games.length === 0 ? <Empty>No games played yet this season.</Empty>
        : (
          <>
            <FilterBar season={season} filter={filter} onChange={onFilter} />
            {view === 'games' && <GamesView season={season} filter={filter} teamAbbr={abbr} accent={accent} />}
            {view === 'players' && <PlayersView season={season} filter={filter} />}
            {view === 'lineups' && <LineupsView season={season} filter={filter} team={espnCode} />}
            {season.missing > 0 && <p className="text-xs text-muted-foreground">{season.missing} finished {season.missing === 1 ? 'game' : 'games'} couldn't be loaded right now and {season.missing === 1 ? 'is' : 'are'} left out. Reload to try again.</p>}
          </>
        )}
    </section>
  );
}

export default function TeamPage() {
  const { abbr: abbrParam } = useParams<{ abbr: string }>();

  const teamEntry = teamByAbbr(abbrParam || '');
  const teamId   = teamEntry?.id   || '';
  const teamName = teamEntry?.name || abbrParam?.toUpperCase() || '';
  const teamAbbr = teamEntry?.abbr || abbrParam?.toUpperCase() || '';

  const [roster, setRoster] = useState<RosterPlayer[] | null>(null);
  const [teamInfo, setTeamInfo] = useState<TeamSummary | null>(null);
  const [loaded, setLoaded] = useState('');
  // The open tab lives in the link (?tab=lineups), so cards elsewhere can open one directly.
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const activeTab: TeamTab = TABS.some(t => t.value === asked) ? (asked as TeamTab) : 'games';
  const setActiveTab = (tab: TeamTab) => setParams(tab === 'games' ? {} : { tab }, { replace: true, preventScrollReset: true });
  // Filters belong to one team, so another team's page starts unfiltered.
  const [filterState, setFilterState] = useState<{ code: string; f: GameFilter }>({ code: '', f: NO_FILTER });

  const teamData = TEAM_DATA[teamId];
  const espnCode = teamEntry?.espn ?? '';
  const filter = filterState.code === espnCode ? filterState.f : NO_FILTER;
  const setFilter = (f: GameFilter) => setFilterState({ code: espnCode, f });
  const logoUrl = `https://a.espncdn.com/i/teamlogos/nba/500/${espnCode}.png`;

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!espnCode) return;
    let current = true;
    Promise.allSettled([fetchRoster(espnCode), fetchTeamSummary(espnCode)]).then(([r, info]) => {
      if (!current) return;
      setRoster(r.status === 'fulfilled' ? r.value : null);
      setTeamInfo(info.status === 'fulfilled' ? info.value : null);
      setLoaded(espnCode);
    });
    return () => { current = false; };
  }, [espnCode]);
  const loading = loaded !== espnCode;

  if (!teamEntry) {
    return (
      <div className="flex flex-col gap-8">
        <BackButton />
        <PageHeader title="Team not found" subtitle="Choose a team from the Teams page." />
        <Link to="/teams" className="w-fit rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-hover">See all teams</Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-12">
      <BackButton />

      <div className="flex flex-col gap-8">
        <TeamHero
          name={teamName}
          conf={teamEntry.conf}
          espnCode={espnCode}
          logo={logoUrl}
          accent={teamAccent(teamData?.primary, teamData?.secondary)}
          info={teamInfo}
        />

        <BlurFade delay={0.06}>
          <section aria-label="Analysis tools" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TEAM_TOOLS.map(({ tab, title, text, icon: Icon }) => (
              <button
                key={tab}
                type="button"
                aria-pressed={activeTab === tab}
                onClick={() => { setActiveTab(tab); document.getElementById('team-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                className={`flex flex-col gap-2 rounded-xl border p-4 text-left transition-colors hover:bg-muted ${activeTab === tab ? 'border-brand-text bg-muted' : 'bg-card'}`}
              >
                <Icon className="size-5 text-brand-text" aria-hidden="true" />
                <span className="text-sm font-semibold">{title}</span>
                <span className="hidden text-xs text-muted-foreground sm:block">{text}</span>
              </button>
            ))}
          </section>
        </BlurFade>

      </div>

      <div id="team-tabs" className="flex scroll-mt-6 flex-col gap-8">
        <Tabs label="Team section" tabs={TABS} value={activeTab} onChange={setActiveTab} />

        {activeTab === 'roster' && (
          <section className="flex flex-col gap-6">
            <h2 className="text-xl font-bold">{getCurrentSeasonLabel()} Roster</h2>
            {loading ? <Loading label="Loading roster..." /> : !roster || roster.length === 0 ? (
              <Empty>The roster couldn't be loaded. Please try again soon.</Empty>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {roster.map(player => {
                  const details = [
                    player.height,
                    player.weight,
                    player.experience !== null && (player.experience === 0 ? 'Rookie' : `${player.experience} yr`),
                  ].filter(Boolean).join(' · ');
                  return (
                    <li key={player.id}>
                      <Link
                        to={`/players/${player.id}`}
                        className="flex h-full items-center gap-4 rounded-xl border bg-card p-4 transition-all duration-200 hover:ring-2 hover:ring-border"
                      >
                        <Photo sources={[player.headshot]} alt="" className="size-16 rounded-full" />
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="truncate font-medium">{player.name}</span>
                          <span className="text-sm text-muted-foreground">
                            {[player.jersey && `#${player.jersey}`, player.position].filter(Boolean).join(' · ')}
                          </span>
                          {details && <span className="text-xs text-muted-foreground">{details}</span>}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {(activeTab === 'games' || activeTab === 'players' || activeTab === 'lineups') && espnCode && (
          <SeasonSection espnCode={espnCode} abbr={teamAbbr} view={activeTab} filter={filter} onFilter={setFilter} accent={teamAccent(teamData?.primary, teamData?.secondary)} />
        )}

        {activeTab === 'shots' && espnCode && <TeamShots espnCode={espnCode} name={teamName.split(' ').slice(-1)[0]} fullName={teamName} />}

        {activeTab === 'franchise' && (teamData ? (
          <div className="flex flex-col gap-12">
            <Years title="NBA Championships" years={teamData.titles} />
            <Years title="Finals Appearances" years={teamData.finals} />
            <section className="flex flex-col gap-4">
              <h2 className="text-xl font-bold">Franchise Records</h2>
              <Card className="p-6">
                <dl className="grid gap-6 sm:grid-cols-2">
                  <Fact label="Founded">{teamData.founded}</Fact>
                  {teamInfo?.arena && <Fact label="Arena">{teamInfo.arena}</Fact>}
                  <Fact label="Best regular season">{teamData.bestRecord}</Fact>
                  <Fact label="Worst regular season">{teamData.worstRecord}</Fact>
                </dl>
              </Card>
            </section>
            {teamData.retiredNumbers.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="text-xl font-bold">Retired Numbers</h2>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {teamData.retiredNumbers.map((r, i) => (
                    <li key={i} className="flex flex-col gap-1 rounded-xl border bg-card p-5">
                      <span className="font-display text-3xl font-semibold tabular-nums">{r.number}</span>
                      <span className="text-sm font-medium">{r.player}</span>
                      <span className="text-xs text-muted-foreground">{r.years}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        ) : (
          <Empty>No franchise history available for this team.</Empty>
        ))}

        {activeTab === 'legends' && (teamData?.legends.length ? (
          <section className="flex flex-col gap-6">
            <h2 className="text-xl font-bold">Franchise Legends</h2>
            <p className="-mt-3 text-sm text-muted-foreground">Players link to a profile when ESPN's records could confirm who they are.</p>
            <ul className="flex flex-col gap-3">
              {teamData.legends.map(legend => {
                const body = (
                  <>
                    <Photo
                      sources={[legend.espnId && `https://a.espncdn.com/i/headshots/nba/players/full/${legend.espnId}.png`]}
                      alt=""
                      className="size-16 rounded-full sm:size-20"
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-2">
                      <span className="font-display text-lg font-semibold leading-tight">{legend.name}</span>
                      <span className="text-xs text-muted-foreground">{legend.position} · {legend.era}</span>
                      <span className="text-sm leading-relaxed text-muted-foreground">{legend.description}</span>
                    </span>
                  </>
                );
                const card = 'flex items-start gap-4 rounded-xl border bg-card p-5 sm:gap-5';
                return (
                  <li key={legend.name}>
                    {legend.espnId ? (
                      <Link to={`/players/${legend.espnId}`} className={`${card} transition-all duration-200 hover:ring-2 hover:ring-border`}>{body}</Link>
                    ) : (
                      <div className={card}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <Empty>No franchise legends available for this team.</Empty>
        ))}
      </div>
    </div>
  );
}

import { Link, useSearchParams } from 'react-router-dom';
import { BlurFade, PageHeader } from '../components/kit';
import { NBA_TEAM_LIST } from '../teams';
import { TEAM_TOOLS } from '../tools';
import { useSaved } from '../saved';

const CONFERENCES = ['East', 'West'] as const;

export default function TeamsPage() {
  // ?tool=lineups (from the home page cards) makes every team open that tab.
  const [params, setParams] = useSearchParams();
  const tool = TEAM_TOOLS.find(t => t.tab === params.get('tool')) ?? null;
  const favorites = useSaved().teams;
  const link = (abbr: string) => `/teams/${abbr.toLowerCase()}${tool ? `?tab=${tool.tab}` : ''}`;

  return (
    <div className="flex flex-col gap-12">
      <PageHeader
        title="Teams"
        subtitle={tool ? `Pick a team to open its ${tool.title.toLowerCase()}.` : 'Every team page has box scores, lineups, player deep dives and shot charts for the whole season.'}
      />

      <BlurFade delay={0.06}>
        <section aria-label="What each team page has" className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TEAM_TOOLS.map(({ tab, title, text, icon: Icon }) => {
              const on = tool?.tab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setParams(on ? {} : { tool: tab }, { replace: true, preventScrollReset: true })}
                  className={`flex flex-col gap-2 rounded-xl border p-4 text-left transition-colors hover:bg-muted ${on ? 'border-brand-text bg-muted' : 'bg-card'}`}
                >
                  <Icon className="size-5 text-brand-text" aria-hidden="true" />
                  <span className="text-sm font-semibold">{title}</span>
                  <span className="hidden text-xs text-muted-foreground sm:block">{text}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {tool ? 'Tap a team below. Tap the card again to go back to all tools.' : 'Choose a tool, then a team, to jump straight to it.'}
          </p>
        </section>
      </BlurFade>

      {favorites.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-bold">★ Your teams</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {NBA_TEAM_LIST.filter(t => favorites.includes(t.espn)).map(team => (
              <Link key={team.id} to={link(team.abbr)} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-all duration-200 hover:ring-2 hover:ring-border">
                <img src={`https://a.espncdn.com/i/teamlogos/nba/500/${team.espn}.png`} alt="" className="size-9 object-contain" />
                <span className="text-sm font-medium leading-snug">{team.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {CONFERENCES.map((conf, i) => (
        <BlurFade key={conf} delay={0.1 + i * 0.08}>
          <section className="flex flex-col gap-6">
            <h2 className="text-xl font-bold">{conf}ern Conference</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {NBA_TEAM_LIST.filter(t => t.conf === conf).map(team => (
                <Link
                  key={team.id}
                  to={link(team.abbr)}
                  className="flex flex-col items-center gap-3 rounded-xl border bg-card px-3 py-6 text-center transition-all duration-200 hover:ring-2 hover:ring-border"
                >
                  <img
                    src={`https://a.espncdn.com/i/teamlogos/nba/500/${team.espn}.png`}
                    alt=""
                    loading="lazy"
                    className="size-14 object-contain"
                    onError={e => { e.currentTarget.style.visibility = 'hidden'; }}
                  />
                  <span className="flex flex-col gap-1">
                    <span className="text-sm font-medium leading-snug">{team.name}</span>
                    <span className="text-xs text-muted-foreground">{tool ? `Open ${tool.short.toLowerCase()} →` : team.abbr}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </BlurFade>
      ))}
    </div>
  );
}

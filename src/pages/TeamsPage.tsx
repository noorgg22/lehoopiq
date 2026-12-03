import { Link } from 'react-router-dom';
import { BlurFade, PageHeader } from '../components/kit';
import { NBA_TEAM_LIST } from '../teams';

const CONFERENCES = ['East', 'West'] as const;

export default function TeamsPage() {
  return (
    <div className="flex flex-col gap-14">
      <PageHeader title="Teams" subtitle="Rosters, franchise history, and legends for all 30 teams" />
      {CONFERENCES.map((conf, i) => (
        <BlurFade key={conf} delay={0.08 + i * 0.08}>
          <section className="flex flex-col gap-6">
            <h2 className="text-xl font-bold">{conf}ern Conference</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {NBA_TEAM_LIST.filter(t => t.conf === conf).map(team => (
                <Link
                  key={team.id}
                  to={`/teams/${team.abbr.toLowerCase()}`}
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
                    <span className="text-xs text-muted-foreground">{team.abbr}</span>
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

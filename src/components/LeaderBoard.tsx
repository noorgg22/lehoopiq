import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchLeaders, LEADER_CATEGORIES, type Leader, type LeaderCategory } from '../leaders';
import { Bar, Card, Empty, Loading, Photo, Tabs } from './kit';

const TABS = LEADER_CATEGORIES.map(c => ({ value: c, label: c }));

/** League leaders with category buttons. Used on Today and Leaders. */
export default function LeaderBoard({ limit = 10 }: { limit?: number }) {
  const [active, setActive] = useState<LeaderCategory>('Points');
  const [leaders, setLeaders] = useState<Partial<Record<LeaderCategory, Leader[]>>>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let current = true;
    fetchLeaders()
      .then(data => {
        if (!current) return;
        setLeaders(data);
        setStatus('ready');
      })
      .catch(e => {
        console.error('Leaders fetch failed', e);
        if (current) setStatus('error');
      });
    return () => { current = false; };
  }, []);

  const list = (leaders[active] ?? []).slice(0, limit);
  const max = parseFloat(list[0]?.value ?? '') || 1;

  return (
    <div className="flex flex-col gap-5">
      <Tabs label="Stat" tabs={TABS} value={active} onChange={setActive} />
      {status === 'loading' ? (
        <Loading label="Loading leaders..." />
      ) : status === 'error' ? (
        <Empty>Leaders couldn't be loaded. Please try again soon.</Empty>
      ) : list.length === 0 ? (
        <Empty>No leaders available yet.</Empty>
      ) : (
        <Card className="overflow-hidden">
          <ol className="divide-y">
            {list.map((p, i) => (
              <li key={`${p.playerId}-${i}`}>
                <Link
                  to={`/players/${p.playerId}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted sm:gap-4 sm:px-6"
                >
                  <span className="w-5 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{i + 1}</span>
                  <Photo sources={[p.headshot]} alt="" className="size-11 rounded-full" />
                  <span className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate font-medium">{p.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{p.team}</span>
                    </span>
                    <Bar percent={(parseFloat(p.value) / max) * 100} strong={i === 0} />
                  </span>
                  <span className={`w-12 shrink-0 text-right font-display text-lg font-semibold tabular-nums ${i === 0 ? 'text-brand-text' : ''}`}>
                    {p.value}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}

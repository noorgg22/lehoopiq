import { useEffect, useState } from 'react';
import { loadTeamSeason, type TeamSeason } from '../teamSeason';

/** Loads a team's season once per visit, with progress while games arrive. */
export function useTeamSeason(espnCode: string) {
  const [state, setState] = useState<{ code: string; season: TeamSeason | null; failed: boolean; progress: [number, number] | null } | null>(null);
  useEffect(() => {
    let current = true;
    loadTeamSeason(espnCode, (done, total) => {
      if (current) setState(s => (s?.code === espnCode && s.season ? s : { code: espnCode, season: null, failed: false, progress: [done, total] }));
    })
      .then(season => { if (current) setState({ code: espnCode, season, failed: false, progress: null }); })
      .catch(() => { if (current) setState({ code: espnCode, season: null, failed: true, progress: null }); });
    return () => { current = false; };
  }, [espnCode]);
  const mine = state?.code === espnCode ? state : null;
  return { season: mine?.season ?? null, failed: mine?.failed ?? false, progress: mine?.progress ?? null };
}

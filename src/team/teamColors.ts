import { TEAM_DATA } from '../data/franchises';
import { teamByAbbr } from '../teams';
import { teamAccent } from './color';

/** A team's display color from its ESPN abbreviation (see teamAccent). */
export function colorForAbbr(abbr: string): string {
  const t = teamByAbbr(abbr);
  const d = t ? TEAM_DATA[t.id] : undefined;
  return teamAccent(d?.primary, d?.secondary);
}

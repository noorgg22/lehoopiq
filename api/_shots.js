/**
 * Field goal attempts with locations from an ESPN game summary. Free throws
 * and end-of-quarter heaves are left out, matching the official box score.
 * Shared by api/shots/[id].js and the pipeline.
 *
 * Returns [[athleteId, teamId, x, y, made, three], ...]. x is 0 to 50 feet
 * across the court; y is feet from the rim's line (negative between the rim
 * and the baseline), with the rim at about (25, 0.8).
 */
export function extractShots(summary) {
  const shots = [];
  for (const p of summary?.plays ?? []) {
    if (!p.shootingPlay || !(p.pointsAttempted >= 2)) continue;
    if (/heave/i.test(`${p.type?.text ?? ''} ${p.text ?? ''}`)) continue;
    const shooter = p.participants?.[0]?.athlete?.id;
    const team = p.team?.id;
    const { x, y } = p.coordinate ?? {};
    // ESPN uses a huge negative number when it has no location.
    if (!shooter || !team || !(x >= 0 && x <= 50 && y >= -6 && y <= 94)) continue;
    shots.push([String(shooter), String(team), x, y, p.scoringPlay ? 1 : 0, p.pointsAttempted === 3 ? 1 : 0]);
  }
  return shots;
}

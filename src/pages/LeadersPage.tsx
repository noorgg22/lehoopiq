import LeaderBoard from '../components/LeaderBoard';
import { BlurFade, PageHeader } from '../components/kit';
import { getCurrentSeasonLabel } from '../season';

export default function LeadersPage() {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="League Leaders" subtitle={`Top 10 per game, ${getCurrentSeasonLabel()} season`} />
      <BlurFade delay={0.08}>
        <LeaderBoard />
      </BlurFade>
    </div>
  );
}

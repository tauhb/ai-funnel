import '../shell2/shell2.css';
import { can, useSession } from '../session';
import { useIndustry, Welcome } from '../shell2/Welcome';

/** The industry step of an empty sub-account (shell v3): the same three steps as shell v2; again from Cài đặt → Doanh nghiệp. */
export function NgocWelcome({ permitted }: { permitted: (route: string) => boolean }) {
  const session = useSession();
  const industry = useIndustry(session.locationId);
  const data = industry.data;
  if (!data || !(industry.open || (data.ask && can(session, 'settings')))) return null;
  return <Welcome session={session} industry={industry} permitted={permitted} />;
}

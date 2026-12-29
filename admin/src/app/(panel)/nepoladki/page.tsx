import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { loadNepoladkiData, parseIssuePeriod } from '@/lib/nepoladki-data';
import { NepoladkiScreen } from './NepoladkiScreen';

export const dynamic = 'force-dynamic';

type Params = { period?: string | string[] };

/** Экран «Технические неполадки» (v2): журнал technical_issues. Только чтение. */
export default async function NepoladkiPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');
  const period = parseIssuePeriod((await searchParams).period);
  const data = await loadNepoladkiData(period);
  return <NepoladkiScreen key={period} data={data} />;
}

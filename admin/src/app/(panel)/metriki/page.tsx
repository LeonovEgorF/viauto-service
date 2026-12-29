import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { loadMetrikiData, metrikiToday, parsePeriodParams } from '@/lib/metriki-data';
import { MetrikiScreen } from './MetrikiScreen';

export const dynamic = 'force-dynamic';

type Params = { period?: string | string[]; from?: string | string[]; to?: string | string[] };

/** Экран «Метрики» (v1): сводка по выручке, машинам, хранению и сменам. Только чтение. */
export default async function MetrikiPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');
  const now = new Date();
  const period = parsePeriodParams(await searchParams, metrikiToday(now));
  const data = await loadMetrikiData(period, now);
  return <MetrikiScreen data={data} />;
}

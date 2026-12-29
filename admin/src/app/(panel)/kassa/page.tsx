import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { loadKassaData } from '@/lib/kassa-data';
import { KassaScreen } from './KassaScreen';

export const dynamic = 'force-dynamic';

/** Экран «Касса» (v2): сверка закрытых смен. */
export default async function KassaPage() {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');
  const data = await loadKassaData();
  return <KassaScreen data={data} />;
}

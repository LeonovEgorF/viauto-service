import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { loadKlientyData, parseClientId } from '@/lib/klienty-data';
import { KlientyScreen } from './KlientyScreen';

export const dynamic = 'force-dynamic';

type Params = { id?: string | string[] };

/** Экран «Клиенты» (v1): база клиентов, история, ограничения и жалобы. */
export default async function KlientyPage({ searchParams }: { searchParams: Promise<Params> }) {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');
  const deepId = parseClientId((await searchParams).id);
  const data = await loadKlientyData();
  const adminName = [me.first_name, me.last_name].filter(Boolean).join(' ');
  return <KlientyScreen data={data} deepId={deepId} adminName={adminName} />;
}

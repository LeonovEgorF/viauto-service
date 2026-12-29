import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/session';
import { loadHranenieData } from '@/lib/hranenie-data';
import { HranenieScreen } from './HranenieScreen';

export const dynamic = 'force-dynamic';

/** Экран «Хранение шин» (v2): склад по ячейкам, продление и выдача. */
export default async function HraneniePage() {
  const me = await currentAdmin();
  if (!me) redirect('/vhod');
  const data = await loadHranenieData();
  return <HranenieScreen data={data} />;
}

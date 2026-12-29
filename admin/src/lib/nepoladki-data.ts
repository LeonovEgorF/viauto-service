/**
 * Серверный слой экрана «Технические неполадки» (v2). Только чтение Supabase REST.
 * Загружает последние 30 дней, переключение периода идёт на клиенте.
 */

import { storeMode } from './store';
import { addCalendarDays } from './smeny-closed';
import {
  buildNepoladki,
  issuePeriodRange,
  minskToday,
  type IssueClientRow,
  type IssuePeriod,
  type IssueRow,
  type IssueRows,
  type NepoladkiData,
} from './nepoladki';

export * from './nepoladki';

const PAGE = 1000;
const MAX_PAGES = 20;
const ISSUE_COLUMNS = 'id,phone,device,event_at,issue_type,context,client_id';

async function get<T>(pathname: string): Promise<T[]> {
  const url = process.env.SUPABASE_URL!.replace(/\/$/, '') + '/rest/v1/' + pathname;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: { apikey: key, Authorization: 'Bearer ' + key },
  });
  if (!res.ok) throw new Error('Supabase: ошибка запроса ' + res.status);
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error('Supabase: неожиданный ответ');
  return rows as T[];
}

const start = (iso: string) => encodeURIComponent(iso + 'T00:00:00+03:00');

export function issuesQuery(todayIso: string): string {
  const { from, to } = issuePeriodRange('30d', todayIso);
  return (
    'technical_issues?select=' +
    ISSUE_COLUMNS +
    '&event_at=gte.' +
    start(from) +
    '&event_at=lt.' +
    start(addCalendarDays(to, 1)) +
    '&order=event_at.desc,id.desc'
  );
}

async function fetchIssues(todayIso: string): Promise<IssueRow[]> {
  const base = issuesQuery(todayIso);
  const out: IssueRow[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await get<IssueRow>(base + '&limit=' + PAGE + '&offset=' + page * PAGE);
    out.push(...batch);
    if (batch.length < PAGE) return out;
  }
  throw new Error('Supabase: слишком много строк');
}

async function fetchClients(ids: number[]): Promise<IssueClientRow[]> {
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const out: IssueClientRow[] = [];
  for (let i = 0; i < chunks.length; i += 4) {
    const parts = await Promise.all(
      chunks
        .slice(i, i + 4)
        .map((c) =>
          get<IssueClientRow>(
            'clients?select=id,name&id=in.' + encodeURIComponent('(' + c.join(',') + ')'),
          ),
        ),
    );
    for (const p of parts) out.push(...p);
  }
  return out;
}

export async function loadIssueRows(todayIso: string): Promise<IssueRows> {
  if (storeMode() !== 'supabase') {
    return { issues: [], clients: [], failed: false, clientsFailed: false, dbConnected: false };
  }
  let issues: IssueRow[];
  try {
    issues = await fetchIssues(todayIso);
  } catch {
    return { issues: [], clients: [], failed: true, clientsFailed: false, dbConnected: true };
  }
  const ids = [
    ...new Set(
      issues
        .map((r) => r.client_id)
        .filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0),
    ),
  ];
  if (!ids.length) {
    return { issues, clients: [], failed: false, clientsFailed: false, dbConnected: true };
  }
  try {
    const clients = await fetchClients(ids);
    return { issues, clients, failed: false, clientsFailed: false, dbConnected: true };
  } catch {
    return { issues, clients: [], failed: false, clientsFailed: true, dbConnected: true };
  }
}

export async function loadNepoladkiData(
  period: IssuePeriod,
  now: Date = new Date(),
): Promise<NepoladkiData> {
  const todayIso = minskToday(now);
  const rows = await loadIssueRows(todayIso).catch((): IssueRows => ({
    issues: [],
    clients: [],
    failed: true,
    clientsFailed: false,
    dbConnected: true,
  }));
  return buildNepoladki(rows, period, todayIso);
}

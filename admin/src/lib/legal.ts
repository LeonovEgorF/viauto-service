/** Юридические данные сервиса. В базе по-прежнему одна колонка legal_info. */

export interface LegalInfo {
  legalName: string;
  unp: string;
}

export function unpDigits(raw: string): string {
  return raw.replace(/\s/g, '');
}

export function unpError(raw: string): string | null {
  const digits = unpDigits(raw);
  if (!digits) return null;
  if (!/^\d{9}$/.test(digits)) return 'УНП должен состоять ровно из 9 цифр.';
  return null;
}

/** Старый простой текст кладём в название, JSON читаем как пару полей. */
export function parseLegalInfo(raw: string | null | undefined): LegalInfo {
  const text = (raw ?? '').trim();
  if (!text) return { legalName: '', unp: '' };
  if (text.startsWith('{')) {
    try {
      const v = JSON.parse(text) as unknown;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const row = v as Record<string, unknown>;
        return {
          legalName: typeof row.legalName === 'string' ? row.legalName : '',
          unp: unpDigits(row.unp == null ? '' : String(row.unp)),
        };
      }
    } catch {
      // не JSON: ниже отдаём исходный текст
    }
  }
  return { legalName: text, unp: '' };
}

export function composeLegalInfo(legalName: string, unp: string): string {
  const name = legalName.trim();
  const digits = unpDigits(unp);
  if (!name && !digits) return '';
  return JSON.stringify({ legalName: name, unp: digits });
}

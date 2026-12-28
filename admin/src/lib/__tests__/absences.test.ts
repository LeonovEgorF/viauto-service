import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  absenceReasonPhrase,
  findOverlappingAbsence,
  formatAbsenceBadge,
  formatAbsencePeriod,
  getActiveAbsenceForDate,
  isAbsenceActiveOnDate,
  isLongOpenSickLeave,
  splitAbsencesByTime,
  validateAbsenceInput,
  type StaffAbsence,
} from '../absences';

function mk(p: Partial<StaffAbsence> & Pick<StaffAbsence, 'id' | 'staff_id' | 'type' | 'start_date'>): StaffAbsence {
  return {
    end_date: null,
    note: null,
    status: 'approved',
    source: 'admin',
    created_at: '',
    updated_at: '',
    ...p,
  };
}

const sickOpen = mk({ id: 's1', staff_id: 4, type: 'sick_leave', start_date: '2026-12-26' });
const vacation = mk({ id: 'v1', staff_id: 9, type: 'vacation', start_date: '2026-12-29', end_date: '2027-01-05' });
const dayOff = mk({ id: 'd1', staff_id: 8, type: 'day_off', start_date: '2026-12-29', end_date: '2026-12-29' });

describe('absences: активность на дату', () => {
  it('открытый больничный активен с даты начала и дальше', () => {
    assert.equal(isAbsenceActiveOnDate(sickOpen, '2026-12-25'), false);
    assert.equal(isAbsenceActiveOnDate(sickOpen, '2026-12-26'), true);
    assert.equal(isAbsenceActiveOnDate(sickOpen, '2027-03-01'), true);
  });

  it('границы включительно', () => {
    assert.equal(isAbsenceActiveOnDate(vacation, '2026-12-29'), true);
    assert.equal(isAbsenceActiveOnDate(vacation, '2027-01-05'), true);
    assert.equal(isAbsenceActiveOnDate(vacation, '2027-01-06'), false);
  });

  it('отклонённая заявка не делает сотрудника отсутствующим', () => {
    assert.equal(isAbsenceActiveOnDate({ ...vacation, status: 'rejected' }, '2026-12-30'), false);
  });

  it('getActiveAbsenceForDate ищет по сотруднику', () => {
    const list = [sickOpen, vacation, dayOff];
    assert.equal(getActiveAbsenceForDate(list, 9, '2026-12-30')?.id, 'v1');
    assert.equal(getActiveAbsenceForDate(list, 9, '2026-12-28'), null);
    assert.equal(getActiveAbsenceForDate(list, 4, '2026-12-28')?.id, 's1');
    assert.equal(getActiveAbsenceForDate(list, 3, '2026-12-29'), null);
  });
});

describe('absences: бейджи', () => {
  it('список персонала', () => {
    assert.equal(formatAbsenceBadge(sickOpen, 'staff'), 'На больничном');
    assert.equal(formatAbsenceBadge(vacation, 'staff'), 'В отпуске до 5 янв');
    assert.equal(formatAbsenceBadge(dayOff, 'staff'), 'Отгул');
  });

  it('пикер мастеров', () => {
    assert.equal(formatAbsenceBadge(vacation, 'picker'), 'Отпуск до 5 янв');
    assert.equal(formatAbsenceBadge(dayOff, 'picker'), 'Отгул 29 дек');
    assert.equal(formatAbsenceBadge(sickOpen, 'picker'), 'На больничном');
    assert.equal(
      formatAbsenceBadge({ type: 'sick_leave', start_date: '2026-12-26', end_date: '2026-12-30' }),
      'Больничный до 30 дек',
    );
  });

  it('причина для накладки', () => {
    assert.equal(absenceReasonPhrase(sickOpen), 'на больничном');
    assert.equal(absenceReasonPhrase(vacation), 'в отпуске до 5 янв');
  });

  it('период в карточке', () => {
    assert.equal(formatAbsencePeriod(sickOpen), 'с 26 дек. · без даты окончания');
    assert.equal(
      formatAbsencePeriod({ start_date: '2027-01-12', end_date: '2027-01-20' }),
      '12 янв. – 20 янв. (9 дн.)',
    );
  });
});

describe('absences: долгий открытый больничный', () => {
  it('подсказка с 14-го дня', () => {
    assert.equal(isLongOpenSickLeave(sickOpen, '2027-01-08'), false);
    assert.equal(isLongOpenSickLeave(sickOpen, '2027-01-09'), true);
    assert.equal(
      isLongOpenSickLeave({ ...sickOpen, end_date: '2027-02-01' }, '2027-01-20'),
      false,
    );
    assert.equal(isLongOpenSickLeave({ ...vacation }, '2027-02-01'), false);
  });
});

describe('absences: разбиение по времени', () => {
  it('текущие, будущие, прошедшие', () => {
    const past = mk({ id: 'p1', staff_id: 4, type: 'vacation', start_date: '2026-11-01', end_date: '2026-11-05' });
    const upcoming = mk({ id: 'u1', staff_id: 4, type: 'vacation', start_date: '2027-01-12', end_date: '2027-01-20' });
    const res = splitAbsencesByTime([past, upcoming, sickOpen], '2026-12-28');
    assert.deepEqual(res.current.map((a) => a.id), ['s1']);
    assert.deepEqual(res.upcoming.map((a) => a.id), ['u1']);
    assert.deepEqual(res.past.map((a) => a.id), ['p1']);
  });
});

describe('absences: валидация', () => {
  it('отпуск требует дату окончания не раньше начала', () => {
    assert.equal(
      validateAbsenceInput({ staffId: 1, type: 'vacation', startDate: '2027-01-12', endDate: null }).ok,
      false,
    );
    assert.equal(
      validateAbsenceInput({ staffId: 1, type: 'vacation', startDate: '2027-01-12', endDate: '2027-01-10' }).ok,
      false,
    );
    const ok = validateAbsenceInput({ staffId: 1, type: 'vacation', startDate: '2027-01-12', endDate: '2027-01-20' });
    assert.equal(ok.ok, true);
  });

  it('отгул по умолчанию один день', () => {
    const res = validateAbsenceInput({ staffId: 1, type: 'day_off', startDate: '2026-12-29', endDate: null });
    assert.equal(res.ok, true);
    if (res.ok) assert.equal(res.value.endDate, '2026-12-29');
  });

  it('больничный может быть без даты окончания', () => {
    const res = validateAbsenceInput({
      staffId: 1,
      type: 'sick_leave',
      startDate: '2026-12-28',
      endDate: '2026-12-30',
      openEnded: true,
    });
    assert.equal(res.ok, true);
    if (res.ok) assert.equal(res.value.endDate, null);
  });

  it('пересечение с другим отсутствием отклоняется', () => {
    const existing = [vacation];
    const res = validateAbsenceInput(
      { staffId: 9, type: 'day_off', startDate: '2027-01-05', endDate: null },
      existing,
    );
    assert.equal(res.ok, false);
    const other = validateAbsenceInput(
      { staffId: 9, type: 'day_off', startDate: '2027-01-06', endDate: null },
      existing,
    );
    assert.equal(other.ok, true);
    const openSick = validateAbsenceInput(
      { staffId: 4, type: 'vacation', startDate: '2027-05-01', endDate: '2027-05-03' },
      [sickOpen],
    );
    assert.equal(openSick.ok, false);
  });

  it('при редактировании своя запись не считается пересечением', () => {
    const res = validateAbsenceInput(
      { staffId: 9, type: 'vacation', startDate: '2026-12-30', endDate: '2027-01-04' },
      [vacation],
      'v1',
    );
    assert.equal(res.ok, true);
    assert.equal(
      findOverlappingAbsence([vacation], { staffId: 9, startDate: '2026-12-01', endDate: '2026-12-29' })?.id,
      'v1',
    );
  });
});

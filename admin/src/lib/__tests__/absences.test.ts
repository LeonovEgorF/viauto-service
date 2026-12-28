import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  absenceReasonPhrase,
  addDaysIso,
  bucketAbsencesForTab,
  defaultEndDateForType,
  formatAbsenceDateTrigger,
  formatAbsenceRowPeriod,
  longOpenSickLeaveReminder,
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

describe('absences: таб «Отсутствия»', () => {
  const today = '2026-12-28';
  const currentSick = mk({ id: 'c1', staff_id: 1, type: 'sick_leave', start_date: '2026-12-12' });
  const currentVac = mk({ id: 'c2', staff_id: 2, type: 'vacation', start_date: '2026-12-24', end_date: '2027-01-05' });
  const planA = mk({ id: 'u1', staff_id: 3, type: 'day_off', start_date: '2027-01-10', end_date: '2027-01-10' });
  const planB = mk({ id: 'u2', staff_id: 4, type: 'vacation', start_date: '2027-01-03', end_date: '2027-01-08' });
  const pastOld = mk({ id: 'p1', staff_id: 5, type: 'vacation', start_date: '2026-10-01', end_date: '2026-10-10' });
  const pastNew = mk({ id: 'p2', staff_id: 6, type: 'sick_leave', start_date: '2026-12-01', end_date: '2026-12-20' });
  const rejected = mk({ id: 'r1', staff_id: 7, type: 'vacation', start_date: '2026-12-27', end_date: '2026-12-30', status: 'rejected' });

  it('делит на «Сейчас», «В планах», «Архив» и сортирует', () => {
    const res = bucketAbsencesForTab([planA, pastOld, currentVac, rejected, pastNew, planB, currentSick], today);
    assert.deepEqual(res.current.map((a) => a.id), ['c1', 'c2']);
    assert.deepEqual(res.upcoming.map((a) => a.id), ['u2', 'u1']);
    assert.deepEqual(res.archive.map((a) => a.id), ['p2', 'p1']);
  });

  it('границы: закончившееся вчера в архиве, начинающееся завтра в планах', () => {
    const endedYesterday = mk({ id: 'e1', staff_id: 1, type: 'day_off', start_date: '2026-12-27', end_date: '2026-12-27' });
    const endsToday = mk({ id: 'e2', staff_id: 2, type: 'day_off', start_date: '2026-12-28', end_date: '2026-12-28' });
    const startsTomorrow = mk({ id: 'e3', staff_id: 3, type: 'day_off', start_date: '2026-12-29', end_date: '2026-12-29' });
    const res = bucketAbsencesForTab([endedYesterday, endsToday, startsTomorrow], today);
    assert.deepEqual(res.archive.map((a) => a.id), ['e1']);
    assert.deepEqual(res.current.map((a) => a.id), ['e2']);
    assert.deepEqual(res.upcoming.map((a) => a.id), ['e3']);
  });

  it('даты в строке списка', () => {
    assert.equal(formatAbsenceRowPeriod(currentSick, today), 'с 12 дек · открыт (16 дн.)');
    assert.equal(formatAbsenceRowPeriod(currentVac, today), '24 дек – 5 янв · 13 дн.');
    assert.equal(formatAbsenceRowPeriod(planA, today), '10 янв · 1 дн.');
  });

  it('первый день открытого больничного: «1-й день», со второго дня счётчик дней', () => {
    const startedToday = mk({ id: 's1', staff_id: 1, type: 'sick_leave', start_date: today });
    const secondDay = mk({ id: 's2', staff_id: 2, type: 'sick_leave', start_date: '2026-12-27' });
    assert.equal(formatAbsenceRowPeriod(startedToday, today), 'с 28 дек · 1-й день');
    assert.equal(formatAbsenceRowPeriod(secondDay, today), 'с 27 дек · открыт (1 дн.)');
    // 14-й день по счётчику строки (daysBetween >= 14) и дальше
    assert.equal(formatAbsenceRowPeriod(currentSick, '2026-12-26'), 'с 12 дек · открыт (14 дн.)');
    assert.equal(formatAbsenceRowPeriod(currentSick, today), 'с 12 дек · открыт (16 дн.)');
    assert.equal(longOpenSickLeaveReminder(startedToday, today), null);
  });

  it('напоминание о долгом открытом больничном с 14-го дня', () => {
    assert.equal(longOpenSickLeaveReminder(currentSick, '2026-12-25'), null);
    assert.equal(longOpenSickLeaveReminder(currentSick, '2026-12-26'), 'открыт 14 дн., не забудьте закрыть');
    assert.equal(longOpenSickLeaveReminder(currentSick, today), 'открыт 16 дн., не забудьте закрыть');
    assert.equal(longOpenSickLeaveReminder({ ...currentSick, end_date: '2026-12-30' }, today), null);
    assert.equal(longOpenSickLeaveReminder(currentVac, today), null);
  });

  it('подпись кнопки дат', () => {
    assert.equal(formatAbsenceDateTrigger('sick_leave', today, null, true), 'С 28 дек · Открытый больничный');
    assert.equal(formatAbsenceDateTrigger('vacation', '2026-12-28', '2027-01-05', false), '28 дек – 5 янв (9 дн.)');
    assert.equal(formatAbsenceDateTrigger('day_off', '2026-12-29', '2026-12-29', false), '29 дек (1 дн.)');
    assert.equal(formatAbsenceDateTrigger('vacation', '', null, false), 'Выберите даты');
  });

  it('даты по умолчанию при смене типа', () => {
    assert.equal(addDaysIso('2026-12-28', 6), '2027-01-03');
    assert.equal(defaultEndDateForType('day_off', '2026-12-29', '2027-01-05'), '2026-12-29');
    assert.equal(defaultEndDateForType('sick_leave', '2026-12-29', '2027-01-05'), null);
    assert.equal(defaultEndDateForType('vacation', '2026-12-28', null), '2027-01-03');
    assert.equal(defaultEndDateForType('vacation', '2026-12-28', '2027-01-05'), '2027-01-05');
    assert.equal(defaultEndDateForType('vacation', '2026-12-28', '2026-12-20'), '2027-01-03');
  });
});

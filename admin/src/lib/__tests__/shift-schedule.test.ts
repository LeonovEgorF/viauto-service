import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

type ScheduleStore = typeof import('../shift-schedule-store');
type BrigadesStore = typeof import('../brigades-store');
type CoreStore = typeof import('../store');
type EmployeesStore = typeof import('../employees-store');
type ShiftsStore = typeof import('../shifts-store');

let scheduleStore: ScheduleStore;
let brigStore: BrigadesStore;
let coreStore: CoreStore;
let empStore: EmployeesStore;
let shiftsStore: ShiftsStore;

let origCwd: string;
let tmpDir: string;
const savedEnv: Record<string, string | undefined> = {};
const ENV_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
];

async function resetLocalStore() {
  const g = globalThis as unknown as Record<string, unknown>;
  delete g.__viautoLocalShiftSchedule;
  delete g.__viautoLocalBrigades;
  delete g.__viautoLocalEmployees;
  await fs.rm(path.join(tmpDir, '.admin-local'), { recursive: true, force: true });
}

before(async () => {
  origCwd = process.cwd();
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }

  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'viauto-schedule-test-'));
  process.chdir(tmpDir);

  coreStore = await import('../store');
  brigStore = await import('../brigades-store');
  scheduleStore = await import('../shift-schedule-store');
  empStore = await import('../employees-store');
  shiftsStore = await import('../shifts-store');

  assert.equal(coreStore.storeMode(), 'local', 'Тесты должны работать строго в local-режиме');
});

after(async () => {
  process.chdir(origCwd);
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

describe('shift-schedule-store', () => {
  beforeEach(resetLocalStore);

  it('upsertScheduleDay / getScheduleForDate / listScheduleRange / deleteScheduleDay (включая выходной и нормализацию brigadierId)', async () => {
    const day1 = await scheduleStore.upsertScheduleDay({
      workDate: '2027-06-23',
      brigadeId: 1,
      brigadierId: 15,
      memberIds: [10, 11, 10],
      note: 'Усиленная смена',
    });

    assert.equal(day1.workDate, '2027-06-23');
    assert.equal(day1.isDayOff, false);
    assert.equal(day1.brigadierId, 15);
    assert.deepEqual(day1.memberIds, [10, 11, 15]);
    assert.equal(day1.note, 'Усиленная смена');

    const dayOff = await scheduleStore.upsertScheduleDay({
      workDate: '2027-06-24',
      brigadeId: 1,
      brigadierId: 15,
      memberIds: [10, 11],
      isDayOff: true,
      note: 'Праздник',
    });
    assert.equal(dayOff.isDayOff, true);
    assert.equal(dayOff.brigadeId, null);
    assert.equal(dayOff.brigadierId, null);
    assert.deepEqual(dayOff.memberIds, []);

    const fetched = await scheduleStore.getScheduleForDate('2027-06-23');
    assert.ok(fetched);
    assert.equal(fetched.brigadierId, 15);

    const range = await scheduleStore.listScheduleRange('2027-06-01', '2027-06-30');
    assert.deepEqual(
      range.map((e) => e.workDate),
      ['2027-06-23', '2027-06-24'],
    );

    await scheduleStore.deleteScheduleDay('2027-06-23');
    assert.equal(await scheduleStore.getScheduleForDate('2027-06-23'), null);

    await assert.rejects(() =>
      scheduleStore.upsertScheduleDay({ workDate: '2026-02-30' }),
    );
  });

  it('applySchedulePattern: 2/2 с двумя бригадами', async () => {
    await brigStore.createBrigade({ name: 'Бригада 1', note: null, brigadierId: null, memberIds: [1, 2] });
    const list = await brigStore.createBrigade({ name: 'Бригада 2', note: null, brigadierId: null, memberIds: [3, 4] });
    const [b1, b2] = list;
    await brigStore.setBrigadeBrigadier(b1.id, 1);
    await brigStore.setBrigadeBrigadier(b2.id, 3);

    const res = await scheduleStore.applySchedulePattern({
      pattern: '2/2',
      startDate: '2027-06-01',
      endDate: '2027-06-06',
      primaryBrigadeId: b1.id,
      secondaryBrigadeId: b2.id,
    });

    assert.equal(res.updatedCount, 6);
    assert.equal(res.skippedCount, 0);
    assert.deepEqual(
      res.entries.map((e) => e.brigadeId),
      [b1.id, b1.id, b2.id, b2.id, b1.id, b1.id],
    );
    assert.equal(res.entries[0].brigadierId, 1);
    assert.equal(res.entries[2].brigadierId, 3);
  });

  it('applySchedulePattern: 2/2 с тремя бригадами в цикле (A A B B C C A A)', async () => {
    await brigStore.createBrigade({
      name: 'CycleA',
      note: null,
      brigadierId: null,
      memberIds: [101, 102],
    });
    await brigStore.createBrigade({
      name: 'CycleB',
      note: null,
      brigadierId: null,
      memberIds: [103, 104],
    });
    const list = await brigStore.createBrigade({
      name: 'CycleC',
      note: null,
      brigadierId: null,
      memberIds: [105, 106],
    });
    const a = list.find((b) => b.name === 'CycleA')!;
    const b = list.find((b) => b.name === 'CycleB')!;
    const c = list.find((b) => b.name === 'CycleC')!;

    const res = await scheduleStore.applySchedulePattern({
      pattern: '2/2',
      startDate: '2027-06-01',
      endDate: '2027-06-08',
      primaryBrigadeId: a.id,
      secondaryBrigadeId: b.id,
      cycleBrigadeIds: [a.id, b.id, c.id],
      overwriteExisting: true,
    });

    assert.equal(res.updatedCount, 8);
    assert.deepEqual(
      res.entries.map((e) => e.brigadeId),
      [a.id, a.id, b.id, b.id, c.id, c.id, a.id, a.id],
    );
  });

  it('applySchedulePattern: 3/3 с одной бригадой (3 рабочих / 3 выходных)', async () => {
    const [b1] = await brigStore.createBrigade({ name: 'Бригада А', note: null, brigadierId: null, memberIds: [5, 6] });
    await brigStore.setBrigadeBrigadier(b1.id, 5);

    const res = await scheduleStore.applySchedulePattern({
      pattern: '3/3',
      startDate: '2027-06-01',
      endDate: '2027-06-06',
      primaryBrigadeId: b1.id,
      secondaryBrigadeId: null,
    });

    assert.equal(res.updatedCount, 6);
    assert.deepEqual(
      res.entries.map((e) => (e.isDayOff ? 'OFF' : e.brigadeId)),
      [b1.id, b1.id, b1.id, 'OFF', 'OFF', 'OFF'],
    );
  });

  it('applySchedulePattern: 5/2 (Пн–Пт рабочие, Сб–Вс выходные)', async () => {
    const [b1] = await brigStore.createBrigade({ name: 'Будни', note: null, brigadierId: null, memberIds: [7, 8] });

    const res = await scheduleStore.applySchedulePattern({
      pattern: '5/2',
      startDate: '2027-06-07',
      endDate: '2027-06-13',
      primaryBrigadeId: b1.id,
    });

    assert.equal(res.updatedCount, 7);
    assert.deepEqual(
      res.entries.map((e) => (e.isDayOff ? 'OFF' : 'WORK')),
      ['WORK', 'WORK', 'WORK', 'WORK', 'WORK', 'OFF', 'OFF'],
    );
  });

  it('applySchedulePattern: overwriteExisting false сохраняет ручные правки, true перезаписывает', async () => {
    await brigStore.createBrigade({ name: 'Б1', note: null, brigadierId: null, memberIds: [1, 2] });
    const [b1, b2] = await brigStore.createBrigade({ name: 'Б2', note: null, brigadierId: null, memberIds: [3, 4] });

    await scheduleStore.upsertScheduleDay({
      workDate: '2027-06-02',
      brigadeId: b2.id,
      brigadierId: 3,
      memberIds: [3, 4],
      note: 'Ручная замена',
    });

    const keep = await scheduleStore.applySchedulePattern({
      pattern: '2/2',
      startDate: '2027-06-01',
      endDate: '2027-06-04',
      primaryBrigadeId: b1.id,
      secondaryBrigadeId: null,
      overwriteExisting: false,
    });

    assert.equal(keep.updatedCount, 3);
    assert.equal(keep.skippedCount, 1);
    const day2Keep = keep.entries.find((e) => e.workDate === '2027-06-02')!;
    assert.equal(day2Keep.brigadeId, b2.id);
    assert.equal(day2Keep.note, 'Ручная замена');

    const overwrite = await scheduleStore.applySchedulePattern({
      pattern: '2/2',
      startDate: '2027-06-01',
      endDate: '2027-06-04',
      primaryBrigadeId: b1.id,
      secondaryBrigadeId: null,
      overwriteExisting: true,
    });

    assert.equal(overwrite.updatedCount, 4);
    assert.equal(overwrite.skippedCount, 0);
    const day2Over = overwrite.entries.find((e) => e.workDate === '2027-06-02')!;
    assert.equal(day2Over.brigadeId, b1.id);
    assert.equal(day2Over.note, null);
  });

  it('applySchedulePattern: 2/2 с skipNonWorkingDays пропускает Сб/Вс и крутит цикл по рабочим', async () => {
    await brigStore.createBrigade({
      name: 'SkipA',
      note: null,
      brigadierId: null,
      memberIds: [21, 22],
    });
    const list = await brigStore.createBrigade({
      name: 'SkipB',
      note: null,
      brigadierId: null,
      memberIds: [23, 24],
    });
    const b1 = list.find((b) => b.name === 'SkipA')!;
    const b2 = list.find((b) => b.name === 'SkipB')!;

    const res = await scheduleStore.applySchedulePattern({
      pattern: '2/2',
      startDate: '2027-06-07',
      endDate: '2027-06-13',
      primaryBrigadeId: b1.id,
      secondaryBrigadeId: b2.id,
      workingDays: [1, 2, 3, 4, 5],
      skipNonWorkingDays: true,
    });

    assert.equal(res.updatedCount, 5);
    assert.equal(res.entries.length, 5);
    assert.deepEqual(
      res.entries.map((e) => e.workDate + ':' + (e.isDayOff ? 'OFF' : e.brigadeId)),
      [
        '2027-06-07:' + b1.id,
        '2027-06-08:' + b1.id,
        '2027-06-09:' + b2.id,
        '2027-06-10:' + b2.id,
        '2027-06-11:' + b1.id,
      ],
    );
  });

  it('clearScheduleRange удаляет только записи в диапазоне', async () => {
    const list = await brigStore.createBrigade({
      name: 'Чистка',
      note: null,
      brigadierId: null,
      memberIds: [55],
    });
    const b1 = list.find((b) => b.name === 'Чистка')!;

    await scheduleStore.upsertScheduleDay({
      workDate: '2027-05-30',
      brigadeId: b1.id,
      memberIds: [55],
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-06-01',
      brigadeId: b1.id,
      memberIds: [55],
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-06-15',
      brigadeId: b1.id,
      memberIds: [55],
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-07-02',
      brigadeId: b1.id,
      memberIds: [55],
    });

    const cleared = await scheduleStore.clearScheduleRange('2027-06-01', '2027-06-30');
    assert.ok(cleared.deletedCount >= 2);

    assert.ok(await scheduleStore.getScheduleForDate('2027-05-30'));
    assert.equal(await scheduleStore.getScheduleForDate('2027-06-01'), null);
    assert.equal(await scheduleStore.getScheduleForDate('2027-06-15'), null);
    assert.ok(await scheduleStore.getScheduleForDate('2027-07-02'));

    const decLeft = await scheduleStore.listScheduleRange('2027-06-01', '2027-06-30');
    assert.equal(decLeft.length, 0);
  });


  it('copyPreviousMonthSchedule копирует по числу месяца с minStartDate и skip', async () => {
    await brigStore.createBrigade({
      name: 'CopyA',
      note: null,
      brigadierId: null,
      memberIds: [71, 72],
    });
    const list = await brigStore.createBrigade({
      name: 'CopyB',
      note: null,
      brigadierId: null,
      memberIds: [73],
    });
    const b1 = list.find((b) => b.name === 'CopyA')!;

    await scheduleStore.upsertScheduleDay({
      workDate: '2027-05-01',
      brigadeId: b1.id,
      memberIds: [71, 72],
      brigadierId: 71,
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-05-02',
      brigadeId: b1.id,
      memberIds: [71],
      brigadierId: 71,
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-05-15',
      brigadeId: b1.id,
      memberIds: [72],
      brigadierId: 72,
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-05-30',
      isDayOff: true,
    });

    await scheduleStore.upsertScheduleDay({
      workDate: '2027-06-15',
      brigadeId: b1.id,
      memberIds: [99],
      brigadierId: 99,
    });

    const res = await scheduleStore.copyPreviousMonthSchedule({
      targetMonth: '2027-06',
      minStartDate: '2027-06-10',
      overwriteExisting: false,
      workingDays: [1, 2, 3, 4, 5],
      skipNonWorkingDays: true,
    });

    assert.equal(await scheduleStore.getScheduleForDate('2027-06-01'), null);
    assert.equal(await scheduleStore.getScheduleForDate('2027-06-02'), null);

    const d15 = await scheduleStore.getScheduleForDate('2027-06-15');
    assert.ok(d15);
    assert.deepEqual(d15!.memberIds, [99]);

    const d30 = await scheduleStore.getScheduleForDate('2027-06-30');
    assert.ok(d30);
    assert.equal(d30!.isDayOff, true);

    assert.ok(res.copied >= 1);
    assert.ok(res.skipped >= 1);
  });

  it('copyPreviousMonthSchedule: пустой прошлый месяц — без ошибки', async () => {
    const res = await scheduleStore.copyPreviousMonthSchedule({
      targetMonth: '2027-03',
      minStartDate: '2027-03-01',
    });
    assert.equal(res.copied, 0);
    assert.equal(res.message, 'В прошлом месяце график пуст');
  });


  it('защита прошлых дат: upsertScheduleDay и deleteScheduleDay отклоняют даты раньше сегодня', async () => {
    const pastDate = '2020-01-10';
    await assert.rejects(
      () => scheduleStore.upsertScheduleDay({ workDate: pastDate, isDayOff: true }),
      /прошлые даты/i,
    );
    await assert.rejects(
      () => scheduleStore.deleteScheduleDay(pastDate),
      /прошлые даты/i,
    );
  });

  it('защита прошлых дат: clearScheduleRange и applySchedulePattern не трогают прошлые дни', async () => {
    const today = shiftsStore.minskWorkDate();
    const pastDate = '2020-05-10';
    // Засеваем прошлую запись напрямую в локальный файл (как исторический план)
    const dir = path.join(tmpDir, '.admin-local');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'shift-schedule.json'),
      JSON.stringify([
        {
          work_date: pastDate,
          brigade_id: null,
          brigadier_id: null,
          member_ids: [1],
          is_day_off: false,
          note: 'Исторический план',
          created_at: '2020-05-01T00:00:00.000Z',
          updated_at: '2020-05-01T00:00:00.000Z',
        },
      ]),
    );

    // Очистка полностью прошлого диапазона ничего не удаляет
    const pastClear = await scheduleStore.clearScheduleRange('2020-05-01', '2020-05-31');
    assert.equal(pastClear.deletedCount, 0);
    assert.ok(await scheduleStore.getScheduleForDate(pastDate));

    // Очистка диапазона, захватывающего сегодня, удаляет только >= today
    await scheduleStore.upsertScheduleDay({ workDate: today, isDayOff: true });
    const mixedClear = await scheduleStore.clearScheduleRange(pastDate, today);
    assert.equal(mixedClear.deletedCount, 1);
    assert.ok(await scheduleStore.getScheduleForDate(pastDate));
    assert.equal(await scheduleStore.getScheduleForDate(today), null);

    // applySchedulePattern пропускает прошлые даты даже при overwriteExisting: true
    const [b1] = await brigStore.createBrigade({
      name: 'PastGuard',
      note: null,
      brigadierId: null,
      memberIds: [1],
    });
    const patRes = await scheduleStore.applySchedulePattern({
      pattern: '5/2',
      startDate: '2020-05-09',
      endDate: '2020-05-12',
      primaryBrigadeId: b1.id,
      overwriteExisting: true,
    });
    assert.equal(patRes.updatedCount, 0);
    const preserved = await scheduleStore.getScheduleForDate(pastDate);
    assert.equal(preserved?.note, 'Исторический план');
  });

  it('copyPreviousMonthSchedule не копирует заметки, фильтрует отключённых и не трогает прошлые месяцы', async () => {
    const r1 = await empStore.createEmployee({
      first_name: 'Активный',
      last_name: 'Мастер',
      phone: '+375291111111',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.equal(r1.ok, true);
    const r2 = await empStore.createEmployee({
      first_name: 'Отключённый',
      last_name: 'Бригадир',
      phone: '+375292222222',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.equal(r2.ok, true);
    const activeId = r1.ok ? r1.employee.id : 0;
    const disabledId = r2.ok ? r2.employee.id : 0;
    await empStore.toggleEmployeeDisabled(disabledId, true, activeId);

    // Создаём записи в 2027-08: одна с заметкой и отключённым бригадиром, вторая только из отключённого
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-08-03',
      brigadeId: null,
      brigadierId: disabledId,
      memberIds: [activeId, disabledId],
      note: 'Старая разовая заметка',
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-08-04',
      brigadeId: null,
      brigadierId: disabledId,
      memberIds: [disabledId],
      note: 'Только отключённый',
    });

    const copied = await scheduleStore.copyPreviousMonthSchedule({
      targetMonth: '2027-09',
      overwriteExisting: true,
    });
    assert.equal(copied.copied, 1);

    const d3 = await scheduleStore.getScheduleForDate('2027-09-03');
    assert.ok(d3);
    assert.equal(d3!.note, null, 'Заметки не должны копироваться');
    assert.deepEqual(d3!.memberIds, [activeId], 'Отключённый сотрудник должен быть отфильтрован');
    assert.equal(d3!.brigadierId, null, 'Отключённый бригадир должен быть сброшен');

    // День, где остались только отключённые сотрудники, пропускается
    assert.equal(await scheduleStore.getScheduleForDate('2027-09-04'), null);

    // Прошлый месяц не копируется
    const pastCopy = await scheduleStore.copyPreviousMonthSchedule({
      targetMonth: '2020-06',
    });
    assert.equal(pastCopy.copied, 0);
  });

});

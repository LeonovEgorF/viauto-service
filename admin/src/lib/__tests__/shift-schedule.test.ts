import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

type ScheduleStore = typeof import('../shift-schedule-store');
type BrigadesStore = typeof import('../brigades-store');
type CoreStore = typeof import('../store');

let scheduleStore: ScheduleStore;
let brigStore: BrigadesStore;
let coreStore: CoreStore;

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
      workDate: '2026-12-23',
      brigadeId: 1,
      brigadierId: 15,
      memberIds: [10, 11, 10],
      note: 'Усиленная смена',
    });

    assert.equal(day1.workDate, '2026-12-23');
    assert.equal(day1.isDayOff, false);
    assert.equal(day1.brigadierId, 15);
    assert.deepEqual(day1.memberIds, [10, 11, 15]);
    assert.equal(day1.note, 'Усиленная смена');

    const dayOff = await scheduleStore.upsertScheduleDay({
      workDate: '2026-12-24',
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

    const fetched = await scheduleStore.getScheduleForDate('2026-12-23');
    assert.ok(fetched);
    assert.equal(fetched.brigadierId, 15);

    const range = await scheduleStore.listScheduleRange('2026-12-01', '2026-12-31');
    assert.deepEqual(
      range.map((e) => e.workDate),
      ['2026-12-23', '2026-12-24'],
    );

    await scheduleStore.deleteScheduleDay('2026-12-23');
    assert.equal(await scheduleStore.getScheduleForDate('2026-12-23'), null);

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
      startDate: '2026-12-01',
      endDate: '2026-12-06',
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

  it('applySchedulePattern: 3/3 с одной бригадой (3 рабочих / 3 выходных)', async () => {
    const [b1] = await brigStore.createBrigade({ name: 'Бригада А', note: null, brigadierId: null, memberIds: [5, 6] });
    await brigStore.setBrigadeBrigadier(b1.id, 5);

    const res = await scheduleStore.applySchedulePattern({
      pattern: '3/3',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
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
      startDate: '2026-12-07',
      endDate: '2026-12-13',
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
      workDate: '2026-12-02',
      brigadeId: b2.id,
      brigadierId: 3,
      memberIds: [3, 4],
      note: 'Ручная замена',
    });

    const keep = await scheduleStore.applySchedulePattern({
      pattern: '2/2',
      startDate: '2026-12-01',
      endDate: '2026-12-04',
      primaryBrigadeId: b1.id,
      secondaryBrigadeId: null,
      overwriteExisting: false,
    });

    assert.equal(keep.updatedCount, 3);
    assert.equal(keep.skippedCount, 1);
    const day2Keep = keep.entries.find((e) => e.workDate === '2026-12-02')!;
    assert.equal(day2Keep.brigadeId, b2.id);
    assert.equal(day2Keep.note, 'Ручная замена');

    const overwrite = await scheduleStore.applySchedulePattern({
      pattern: '2/2',
      startDate: '2026-12-01',
      endDate: '2026-12-04',
      primaryBrigadeId: b1.id,
      secondaryBrigadeId: null,
      overwriteExisting: true,
    });

    assert.equal(overwrite.updatedCount, 4);
    assert.equal(overwrite.skippedCount, 0);
    const day2Over = overwrite.entries.find((e) => e.workDate === '2026-12-02')!;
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
      startDate: '2026-12-07',
      endDate: '2026-12-13',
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
        '2026-12-07:' + b1.id,
        '2026-12-08:' + b1.id,
        '2026-12-09:' + b2.id,
        '2026-12-10:' + b2.id,
        '2026-12-11:' + b1.id,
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
      workDate: '2026-11-30',
      brigadeId: b1.id,
      memberIds: [55],
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2026-12-01',
      brigadeId: b1.id,
      memberIds: [55],
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2026-12-15',
      brigadeId: b1.id,
      memberIds: [55],
    });
    await scheduleStore.upsertScheduleDay({
      workDate: '2027-01-02',
      brigadeId: b1.id,
      memberIds: [55],
    });

    const cleared = await scheduleStore.clearScheduleRange('2026-12-01', '2026-12-31');
    assert.ok(cleared.deletedCount >= 2);

    assert.ok(await scheduleStore.getScheduleForDate('2026-11-30'));
    assert.equal(await scheduleStore.getScheduleForDate('2026-12-01'), null);
    assert.equal(await scheduleStore.getScheduleForDate('2026-12-15'), null);
    assert.ok(await scheduleStore.getScheduleForDate('2027-01-02'));

    const decLeft = await scheduleStore.listScheduleRange('2026-12-01', '2026-12-31');
    assert.equal(decLeft.length, 0);
  });

});

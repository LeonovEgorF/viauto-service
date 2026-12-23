import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

type ShiftsStore = typeof import('../shifts-store');
type EmployeesStore = typeof import('../employees-store');
type BrigadesStore = typeof import('../brigades-store');
type CoreStore = typeof import('../store');

let shiftsStore: ShiftsStore;
let empStore: EmployeesStore;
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
  delete g.__viautoLocalShifts;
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

  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'viauto-shifts-test-'));
  process.chdir(tmpDir);

  coreStore = await import('../store');
  empStore = await import('../employees-store');
  brigStore = await import('../brigades-store');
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

describe('shifts-store', () => {
  beforeEach(resetLocalStore);

  async function seedMasters() {
    const m1 = await empStore.createEmployee({
      first_name: 'Алексей',
      last_name: 'Иванов',
      phone: '+375291010101',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    const m2 = await empStore.createEmployee({
      first_name: 'Виктор',
      last_name: 'Смирнов',
      phone: '+375292020202',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    const m3 = await empStore.createEmployee({
      first_name: 'Роман',
      last_name: 'Козлов',
      phone: '+375293030303',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.ok(m1.ok && m2.ok && m3.ok);
    return [m1.employee.id, m2.employee.id, m3.employee.id] as const;
  }

  it('запрещает открыть смену без бригадира или с бригадиром не из состава', async () => {
    const [m1, m2, m3] = await seedMasters();

    const noBrig = await shiftsStore.openShift({
      brigadierId: null,
      memberIds: [m1, m2],
    });
    assert.equal(noBrig.ok, false);

    const notInTeam = await shiftsStore.openShift({
      brigadierId: m3,
      memberIds: [m1, m2],
    });
    assert.equal(notInTeam.ok, false);

    const emptyTeam = await shiftsStore.openShift({
      brigadierId: m1,
      memberIds: [],
    });
    assert.equal(emptyTeam.ok, false);
  });

  it('открывает смену по бригаде / вручную, создаёт personal_shifts и запрещает вторую активную смену', async () => {
    const [m1, m2, m3] = await seedMasters();
    const brigades = await brigStore.createBrigade({
      name: 'Бригада Север',
      note: null,
      brigadierId: null,
      memberIds: [m1, m2],
    });
    const brigadeId = brigades[0].id;

    const opened = await shiftsStore.openShift({
      brigadeId,
      brigadierId: m1,
      memberIds: [m1, m2],
      note: 'Утренний запуск',
    });
    assert.equal(opened.ok, true);
    if (!opened.ok) return;

    assert.equal(opened.shift.status, 'открыта');
    assert.equal(opened.shift.brigade_id, brigadeId);
    assert.equal(opened.shift.brigadier_id, m1);
    assert.equal(opened.shift.members.length, 2);
    assert.deepEqual(
      opened.shift.members.map((m) => m.employee_id).sort((a, b) => a - b),
      [m1, m2].sort((a, b) => a - b),
    );

    const second = await shiftsStore.openShift({
      brigadierId: m3,
      memberIds: [m3],
    });
    assert.equal(second.ok, false);
  });

  it('ставит мастера на паузу и возвращает с паузы', async () => {
    const [m1, m2] = await seedMasters();
    const opened = await shiftsStore.openShift({
      brigadierId: m1,
      memberIds: [m1, m2],
    });
    assert.equal(opened.ok, true);
    if (!opened.ok) return;

    const psM2 = opened.shift.members.find((m) => m.employee_id === m2)!;
    const paused = await shiftsStore.startPause(psM2.id, 'Обед');
    assert.equal(paused.ok, true);
    if (!paused.ok) return;
    const m2Paused = paused.shift.members.find((m) => m.id === psM2.id)!;
    assert.ok(m2Paused.activePause);
    assert.equal(m2Paused.activePause.reason, 'Обед');

    // Повторная пауза поверх активной запрещена
    const dupPause = await shiftsStore.startPause(psM2.id);
    assert.equal(dupPause.ok, false);

    // Снятие с паузы
    const resumed = await shiftsStore.endPause(psM2.id);
    assert.equal(resumed.ok, true);
    if (!resumed.ok) return;
    const m2Resumed = resumed.shift.members.find((m) => m.id === psM2.id)!;
    assert.equal(m2Resumed.activePause, null);
    assert.equal(m2Resumed.pauses.length, 1);
    assert.ok(m2Resumed.pauses[0].ended_at);
  });

  it('добавляет мастера в уже идущую смену и не допускает дублирования', async () => {
    const [m1, m2, m3] = await seedMasters();
    const opened = await shiftsStore.openShift({
      brigadierId: m1,
      memberIds: [m1, m2],
    });
    assert.equal(opened.ok, true);
    if (!opened.ok) return;

    const added = await shiftsStore.addMemberToActiveShift(opened.shift.id, m3);
    assert.equal(added.ok, true);
    if (!added.ok) return;
    assert.equal(added.shift.members.length, 3);

    const dup = await shiftsStore.addMemberToActiveShift(opened.shift.id, m3);
    assert.equal(dup.ok, false);
  });

  it('меняет бригадира и не даёт закрыть выход текущего бригадира без передачи роли', async () => {
    const [m1, m2] = await seedMasters();
    const opened = await shiftsStore.openShift({
      brigadierId: m1,
      memberIds: [m1, m2],
    });
    assert.equal(opened.ok, true);
    if (!opened.ok) return;

    const psM1 = opened.shift.members.find((m) => m.employee_id === m1)!;
    const psM2 = opened.shift.members.find((m) => m.employee_id === m2)!;

    // Нельзя завершить выход текущего бригадира
    const blocked = await shiftsStore.closePersonalShift(psM1.id);
    assert.equal(blocked.ok, false);

    // Передаём роль бригадира m2
    const changed = await shiftsStore.changeActiveShiftBrigadier(opened.shift.id, m2);
    assert.equal(changed.ok, true);
    if (!changed.ok) return;
    assert.equal(changed.shift.brigadier_id, m2);

    // Теперь выход m1 можно закрыть (включая автозакрытие его открытой паузы)
    await shiftsStore.startPause(psM1.id, 'Перерыв');
    const closedM1 = await shiftsStore.closePersonalShift(psM1.id);
    assert.equal(closedM1.ok, true);
    if (!closedM1.ok) return;
    const m1After = closedM1.shift.members.find((m) => m.id === psM1.id)!;
    assert.ok(m1After.ended_at);
    assert.equal(m1After.activePause, null);

    // А m2 теперь бригадир — его нельзя просто отпустить
    const blockedM2 = await shiftsStore.closePersonalShift(psM2.id);
    assert.equal(blockedM2.ok, false);
  });

  it('закрытие всей смены закрывает все открытые паузы и personal_shifts и переносит смену в историю', async () => {
    const [m1, m2] = await seedMasters();
    const opened = await shiftsStore.openShift({
      brigadierId: m1,
      memberIds: [m1, m2],
    });
    assert.equal(opened.ok, true);
    if (!opened.ok) return;

    const psM2 = opened.shift.members.find((m) => m.employee_id === m2)!;
    await shiftsStore.startPause(psM2.id, 'Обед');

    const closed = await shiftsStore.closeShift(opened.shift.id, 'Смена закрыта штатно', 1);
    assert.equal(closed.ok, true);
    if (!closed.ok) return;

    assert.equal(closed.shift.status, 'закрыта');
    assert.ok(closed.shift.closed_at);
    assert.equal(closed.shift.note, 'Смена закрыта штатно');
    for (const m of closed.shift.members) {
      assert.ok(m.ended_at, 'Все personal_shifts должны быть закрыты');
      assert.equal(m.activePause, null, 'Все паузы должны быть закрыты');
    }

    const activeNow = await shiftsStore.getActiveShift();
    assert.equal(activeNow, null);

    const history = await shiftsStore.listShiftHistory(30);
    assert.equal(history.length, 1);
    assert.equal(history[0].id, closed.shift.id);
  });

  it('shiftDurationHours считает длительность смены, а не человеко-часы', async () => {
    const { shiftDurationHours } = await import('../../app/(panel)/smeny/smeny-helpers');
    const start = '2026-12-23T08:00:00.000Z';
    const end = '2026-12-23T10:24:00.000Z'; // 2.4 ч
    const hours = shiftDurationHours({
      started_at: start,
      closed_at: end,
    });
    assert.equal(hours, 2.4);

    // открытая смена: от start до nowMs
    const openHours = shiftDurationHours(
      { started_at: start, closed_at: null },
      Date.parse('2026-12-23T09:00:00.000Z'),
    );
    assert.equal(openHours, 1);

    // нулевая / битая
    assert.equal(
      shiftDurationHours({ started_at: 'bad', closed_at: end }),
      0,
    );
  });

  it('updateShiftPlanTimes обновляет и сбрасывает плановое время открытой смены и валидирует ввод', async () => {
    const [m1] = await seedMasters();
    const opened = await shiftsStore.openShift({
      brigadierId: m1,
      memberIds: [m1],
    });
    assert.equal(opened.ok, true);
    if (!opened.ok) return;

    const updated = await shiftsStore.updateShiftPlanTimes(opened.shift.id, '08:00', '22:00');
    assert.equal(updated.ok, true);
    if (updated.ok) {
      assert.equal(updated.shift.planned_start_time, '08:00');
      assert.equal(updated.shift.planned_end_time, '22:00');
    }

    const badOrder = await shiftsStore.updateShiftPlanTimes(opened.shift.id, '21:00', '09:00');
    assert.equal(badOrder.ok, false);

    const badFormat = await shiftsStore.updateShiftPlanTimes(opened.shift.id, '25:00', '22:00');
    assert.equal(badFormat.ok, false);

    const halfFilled = await shiftsStore.updateShiftPlanTimes(opened.shift.id, '09:00', null);
    assert.equal(halfFilled.ok, false);

    const reset = await shiftsStore.updateShiftPlanTimes(opened.shift.id, null, null);
    assert.equal(reset.ok, true);
    if (reset.ok) {
      assert.equal(reset.shift.planned_start_time, null);
      assert.equal(reset.shift.planned_end_time, null);
    }

    await shiftsStore.closeShift(opened.shift.id, null, null);
    const onClosed = await shiftsStore.updateShiftPlanTimes(opened.shift.id, '10:00', '20:00');
    assert.equal(onClosed.ok, false);
  });

});

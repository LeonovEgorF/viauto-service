import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

type EmployeesStore = typeof import('../employees-store');
type BrigadesStore = typeof import('../brigades-store');
type CoreStore = typeof import('../store');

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

before(async () => {
  origCwd = process.cwd();
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }

  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'viauto-admin-test-'));
  process.chdir(tmpDir);

  coreStore = await import('../store');
  empStore = await import('../employees-store');
  brigStore = await import('../brigades-store');

  assert.equal(coreStore.storeMode(), 'local', 'Тесты должны работать строго в local-режиме');
});

async function resetLocalStore() {
  const g = globalThis as unknown as Record<string, unknown>;
  delete g.__viautoLocalBrigades;
  delete g.__viautoLocalEmployees;
  await fs.rm(path.join(tmpDir, '.admin-local'), { recursive: true, force: true });
}

after(async () => {
  process.chdir(origCwd);
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

describe('employees-store', () => {
  beforeEach(resetLocalStore);
  it('нормализует белорусские телефоны и @username', () => {
    assert.equal(empStore.normalizePhoneDigits('80 (29) 123-45-67'), '375291234567');
    assert.equal(empStore.normalizePhoneDigits('29 123 45 67'), '375291234567');
    assert.equal(empStore.normalizePhoneDigits('+375 44 765-43-21'), '375447654321');
    assert.match(empStore.formatEmployeePhone('80291234567'), /^\+375/);
    assert.equal(empStore.normalizePhoneDigits(empStore.formatEmployeePhone('80291234567')), '375291234567');

    assert.equal(empStore.normalizeTelegramUsername('  @ivan_master  '), 'ivan_master');
    assert.equal(empStore.normalizeTelegramUsername('https://t.me/ivan_master?start=1'), 'ivan_master');
    assert.equal(empStore.normalizeTelegramUsername('t.me/ivan_master/'), 'ivan_master');
    assert.equal(empStore.normalizeTelegramUsername('@@@'), null);
    assert.equal(empStore.normalizeTelegramUsername('   '), null);
  });

  it('создаёт сотрудника и блокирует дубли по телефону (включая разные форматы)', async () => {
    const created = await empStore.createEmployee({
      first_name: 'Иван',
      last_name: 'Петров',
      phone: '80291112233',
      role: 'мастер',
      email: 'ivan@example.test',
      telegram_username: empStore.normalizeTelegramUsername(' @ivan_p '),
    });

    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.employee.first_name, 'Иван');
    assert.equal(created.employee.telegram_username, 'ivan_p');
    assert.equal(empStore.normalizePhoneDigits(created.employee.phone), '375291112233');

    const dup = await empStore.createEmployee({
      first_name: 'Другой',
      last_name: 'Мастер',
      phone: '+375 (29) 111-22-33',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });

    assert.equal(dup.ok, false);
    if (dup.ok) return;
    assert.ok(dup.fieldErrors?.phone);

    // Проверка дубля при редактировании другого сотрудника
    const second = await empStore.createEmployee({
      first_name: 'Пётр',
      last_name: 'Сидоров',
      phone: '+375449998877',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.equal(second.ok, true);
    if (!second.ok) return;

    const dupUpdate = await empStore.updateEmployeeRecord(
      second.employee.id,
      {
        first_name: 'Пётр',
        last_name: 'Сидоров',
        phone: '29 111 22 33',
        role: 'мастер',
        email: null,
        telegram_username: null,
      },
      1,
    );
    assert.equal(dupUpdate.ok, false);
    if (!dupUpdate.ok) {
      assert.ok(dupUpdate.fieldErrors?.phone);
    }
  });

  it('запрещает отключать или понижать роль самому себе (self-disable / self-demote guard)', async () => {
    const all = await empStore.listEmployees();
    const admin = all.find((e) => e.role === 'администратор' || e.role === 'владелец');
    assert.ok(admin, 'В сидах должен быть администратор или владелец');

    const selfDisable = await empStore.toggleEmployeeDisabled(admin.id, true, admin.id);
    assert.equal(selfDisable.ok, false);

    const selfDemote = await empStore.updateEmployeeRecord(
      admin.id,
      {
        first_name: admin.first_name,
        last_name: admin.last_name,
        phone: admin.phone,
        role: 'мастер',
        email: admin.email,
        telegram_username: admin.telegram_username,
      },
      admin.id,
    );
    assert.equal(selfDemote.ok, false);
    if (!selfDemote.ok) {
      assert.ok(selfDemote.fieldErrors?.role);
    }

    // При этом другого сотрудника можно отключить
    const master = await empStore.createEmployee({
      first_name: 'Олег',
      last_name: null,
      phone: '+375295554433',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.equal(master.ok, true);
    if (!master.ok) return;

    const disableOther = await empStore.toggleEmployeeDisabled(master.employee.id, true, admin.id);
    assert.equal(disableOther.ok, true);
    if (disableOther.ok) {
      assert.equal(disableOther.employee.is_disabled, true);
    }
  });

  it('генерирует и переиспользует invite_token для сотрудника', async () => {
    const created = await empStore.createEmployee({
      first_name: 'Сергей',
      last_name: 'Волков',
      phone: '+375336667788',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const token1 = await empStore.ensureEmployeeInviteToken(created.employee.id);
    assert.match(token1, /^[0-9a-f]{24}$/);

    const token2 = await empStore.ensureEmployeeInviteToken(created.employee.id);
    assert.equal(token2, token1);

    await assert.rejects(() => empStore.ensureEmployeeInviteToken(999999));
  });

  it('загружает, валидирует и удаляет аватар в локальном режиме', async () => {
    const created = await empStore.createEmployee({
      first_name: 'Антон',
      last_name: 'Ким',
      phone: '+375257778899',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    // Неподдерживаемый MIME
    const badMime = await empStore.uploadEmployeeAvatar(
      created.employee.id,
      new Uint8Array([1, 2, 3]),
      'image/gif',
    );
    assert.equal(badMime.ok, false);

    // Пустой файл и > 2 МБ
    const emptyBytes = await empStore.uploadEmployeeAvatar(
      created.employee.id,
      new Uint8Array([]),
      'image/png',
    );
    assert.equal(emptyBytes.ok, false);

    const tooBig = await empStore.uploadEmployeeAvatar(
      created.employee.id,
      new Uint8Array(2 * 1024 * 1024 + 1),
      'image/jpeg',
    );
    assert.equal(tooBig.ok, false);

    // Валидная загрузка
    const sample = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const uploaded = await empStore.uploadEmployeeAvatar(created.employee.id, sample, 'image/png');
    assert.equal(uploaded.ok, true);
    if (!uploaded.ok) return;
    assert.ok(uploaded.employee.avatar_url?.startsWith('data:image/png;base64,'));

    // Удаление аватара
    const removed = await empStore.removeEmployeeAvatar(created.employee.id);
    assert.equal(removed.ok, true);
    if (removed.ok) {
      assert.equal(removed.employee.avatar_url, null);
    }
  });

  it('безопасная проекция EmployeeRecord не содержит чувствительных полей', async () => {
    const created = await empStore.createEmployee({
      first_name: 'Дмитрий',
      last_name: 'Соколов',
      phone: '+375291002030',
      role: 'мастер',
      email: 'dima@example.test',
      telegram_username: 'dima_s',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    await empStore.ensureEmployeeInviteToken(created.employee.id);

    const list = await empStore.listEmployees();
    assert.ok(list.length > 0);
    for (const rec of list) {
      const obj = rec as unknown as Record<string, unknown>;
      assert.equal('password_hash' in obj, false);
      assert.equal('invite_token' in obj, false);
      assert.equal('password_reset_token_hash' in obj, false);
      assert.equal('failed_login_count' in obj, false);
    }
  });
});

describe('brigades-store', () => {
  beforeEach(resetLocalStore);
  it('создание бригады с участниками всегда сохраняет brigadier_id: null (без автоназначения)', async () => {
    const list = await brigStore.createBrigade({
      name: 'Бригада №1',
      note: 'Север',
      brigadierId: 10,
      memberIds: [10, 20, 10, -5, 0],
    });

    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'Бригада №1');
    assert.equal(list[0].brigadier_id, null);
    assert.deepEqual(list[0].member_ids, [10, 20]);
  });

  it('один сотрудник может состоять сразу в нескольких бригадах', async () => {
    await brigStore.createBrigade({ name: 'Бригада А', note: null, brigadierId: null, memberIds: [101] });
    const afterTwo = await brigStore.createBrigade({ name: 'Бригада Б', note: null, brigadierId: null, memberIds: [] });
    const b1 = afterTwo[0];
    const b2 = afterTwo[1];

    const updated = await brigStore.addMemberToBrigade(b2.id, 101);
    const u1 = updated.find((b) => b.id === b1.id)!;
    const u2 = updated.find((b) => b.id === b2.id)!;
    assert.deepEqual(u1.member_ids, [101]);
    assert.deepEqual(u2.member_ids, [101]);

    // Повторное добавление не создаёт дубль
    const again = await brigStore.addMemberToBrigade(b2.id, 101);
    assert.deepEqual(again.find((b) => b.id === b2.id)!.member_ids, [101]);
  });

  it('назначает/снимает бригадира и сбрасывает brigadier_id при удалении бригадира из бригады', async () => {
    const created = await brigStore.createBrigade({
      name: 'Бригада В',
      note: null,
      brigadierId: null,
      memberIds: [11, 12],
    });
    const bid = created[0].id;

    // Назначаем бригадира
    let list = await brigStore.setBrigadeBrigadier(bid, 11);
    assert.equal(list[0].brigadier_id, 11);

    // Снимаем бригадира явно
    list = await brigStore.setBrigadeBrigadier(bid, null);
    assert.equal(list[0].brigadier_id, null);
    assert.deepEqual(list[0].member_ids, [11, 12]);

    // Назначаем снова и удаляем участника из бригады -> brigadier_id должен стать null
    await brigStore.setBrigadeBrigadier(bid, 12);
    list = await brigStore.removeMemberFromBrigade(bid, 12);
    assert.equal(list[0].brigadier_id, null);
    assert.deepEqual(list[0].member_ids, [11]);
  });

  it('переводит участника из одной бригады в другую (сброс бригадира в исходной, другие бригады не тронуты)', async () => {
    await brigStore.createBrigade({ name: 'Бригада 1', note: null, brigadierId: null, memberIds: [5, 6] });
    await brigStore.createBrigade({ name: 'Бригада 2', note: null, brigadierId: null, memberIds: [7] });
    const all = await brigStore.createBrigade({ name: 'Бригада 3', note: null, brigadierId: null, memberIds: [5] });
    const [b1, b2, b3] = all;

    await brigStore.setBrigadeBrigadier(b1.id, 5);
    const moved = await brigStore.moveMemberToBrigade(b1.id, b2.id, 5);

    const m1 = moved.find((b) => b.id === b1.id)!;
    const m2 = moved.find((b) => b.id === b2.id)!;
    const m3 = moved.find((b) => b.id === b3.id)!;

    assert.deepEqual(m1.member_ids, [6]);
    assert.equal(m1.brigadier_id, null);
    assert.deepEqual(m2.member_ids, [7, 5]);
    assert.deepEqual(m3.member_ids, [5]);
  });

  it('удаление бригады очищает связи, сотрудники остаются активными', async () => {
    const emp = await empStore.createEmployee({
      first_name: 'Максим',
      last_name: 'Орлов',
      phone: '+375293332211',
      role: 'мастер',
      email: null,
      telegram_username: null,
    });
    assert.equal(emp.ok, true);
    if (!emp.ok) return;

    const created = await brigStore.createBrigade({
      name: 'Временная',
      note: null,
      brigadierId: null,
      memberIds: [emp.employee.id],
    });
    const bid = created[0].id;

    const afterDelete = await brigStore.deleteBrigade(bid);
    assert.equal(afterDelete.find((b) => b.id === bid), undefined);

    const employees = await empStore.listEmployees();
    const stillActive = employees.find((e) => e.id === emp.employee.id);
    assert.ok(stillActive);
    assert.equal(stillActive.is_disabled, false);
  });
});

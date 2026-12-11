// Этап 2: сквозной сценарий / → /zapis → /cabinet, ошибки консоли, скриншоты.
const { chromium } = require('playwright');
const OUT = '/workspace/viauto-project';
const BASE = 'http://localhost:3010';

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  const r = {};
  const watch = (p, tag) => {
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  };
  const txt = (p, sel) => p.locator(sel).first().textContent().then((t) => t.replace(/\s+/g, ' ').trim());

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page, 'e2e');

  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Кроссовер' }).click();
  await page.getByRole('button', { name: 'Радиус R18' }).click();
  r.homePrice = await txt(page, '[class*="pwrap"]');
  await page.getByRole('link', { name: 'Записаться на время' }).click();
  await page.waitForURL('**/zapis');
  await page.waitForSelector('[class*="sl"]:not([disabled])');
  r.zapisCfg = await txt(page, 'aside [class*="cfg"]');
  r.zapisPrice = await txt(page, 'aside [class*="pwrap"]');

  // пустая отправка -> ошибки валидации
  await page.getByRole('button', { name: 'Подтвердить запись' }).click();
  r.validation = await page.locator('[class*="err"]').allTextContents();

  // второй день, второй свободный слот
  await page.locator('[class*="days"] button').nth(1).click();
  const free = page.locator('[class*="slots"] button:not([disabled])');
  await free.nth(1).click();
  r.slotPicked = await txt(page, 'aside [class*="big"]');
  await page.fill('#b-name', 'Тест');
  await page.click('#b-phone');
  await page.keyboard.type('291234567');
  r.phoneMasked = await page.inputValue('#b-phone');
  await page.getByRole('radio', { name: /SMS/ }).click();
  await page.getByRole('button', { name: 'Подтвердить запись' }).click();
  await page.waitForSelector('[class*="ok-card"]');
  r.okId = await txt(page, '[class*="ok-top"] [class*="id"]');
  r.okTime = await txt(page, '[class*="ok-time"]');
  r.okNote = await txt(page, '[class*="ok-note"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /В календарь/ }).click()]);
  const icsPath = `/tmp/viauto-test.ics`;
  await dl.saveAs(icsPath);
  r.ics = require('fs').readFileSync(icsPath, 'utf8').split('\r\n').filter((l) => /^(DTSTART|SUMMARY|UID)/.test(l));

  // кабинет
  await page.getByRole('link', { name: /Открыть в «Моих записях»/ }).click();
  await page.waitForURL('**/cabinet');
  await page.waitForSelector('[data-booking]');
  r.cabinetBookings = await page.locator('[data-booking]').evaluateAll((els) => els.map((e) => e.getAttribute('data-booking')));
  r.bar = await page.getByText('Ваша запись:').isVisible();

  // добавление авто
  await page.getByRole('button', { name: /Добавить авто/ }).click();
  await page.fill('#car-title', 'Kia Rio');
  await page.selectOption('#car-type', 'sedan');
  await page.selectOption('#car-radius', '15');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  r.carsAfterAdd = await page.locator('[class*="car-top"] h3').allTextContents();

  // перенос: открыть /zapis?reschedule и выбрать другой слот
  const id = r.okId.replace('#', '');
  await page.goto(`${BASE}/zapis?reschedule=${id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[class*="slots"] button:not([disabled])');
  r.rescheduleTitle = await txt(page, 'h1');
  r.rescheduleName = await page.inputValue('#b-name');
  await page.locator('[class*="slots"] button:not([disabled])').nth(3).click();
  await page.getByRole('button', { name: 'Перенести запись' }).click();
  await page.waitForSelector('[class*="ok-card"]');
  r.afterReschedule = await page.evaluate(() => JSON.parse(localStorage.getItem('viauto:bookings')).map((b) => `${b.id} ${b.slotLabel} ${b.status}`));

  // отмена в кабинете
  await page.goto(BASE + '/cabinet', { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-booking]');
  await page.locator('[data-booking]').first().getByRole('button', { name: 'Отменить' }).click();
  await page.getByRole('button', { name: 'Да, отменить' }).click();
  await page.waitForTimeout(300);
  r.afterCancelCount = await page.locator('[data-booking]').count();
  r.barAfterCancel = await page.getByText('Ваша запись:').count();

  // выход и вход по коду
  await page.getByRole('button', { name: 'Выйти' }).click();
  await page.fill('#l-phone', '');
  await page.click('#l-phone');
  await page.keyboard.type('296140082');
  await page.getByRole('button', { name: 'Получить код' }).click();
  await page.fill('#l-code', '1234');
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.waitForSelector('[class*="who"]');
  r.relogin = await txt(page, '[class*="who"] [class*="num"]');

  // query-подстановка со склада
  await page.goto(`${BASE}/zapis?car=sedan&radius=17&storageCell=B-14&carTitle=Geely%20Coolray`, { waitUntil: 'networkidle' });
  await page.waitForSelector('aside [class*="cfg"]');
  r.storageQuery = (await txt(page, 'aside')).slice(0, 400).includes('B-14');
  await ctx.close();

  // скриншоты: запись (дефолт), кабинет (с одной активной записью)
  const seed = {
    id: 'VA-4821', startsAt: '', slotLabel: '', calc: { carType: 'sedan', radius: 17, addons: [], promoCode: null }, total: 80,
    status: 'confirmed', clientName: 'Андрей', phone: '+375296140082', carTitle: 'Geely Coolray', channel: 'telegram', minutes: 30, createdAt: new Date().toISOString(),
  };
  for (const [name, w, h] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    for (const route of ['booking', 'cabinet']) {
      const c = await browser.newContext({ viewport: { width: w, height: h } });
      const p = await c.newPage();
      watch(p, `${route}@${name}`);
      if (route === 'cabinet') {
        await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
        await p.evaluate((b) => {
          const d = new Date(); d.setHours(d.getHours() + 3, 30, 0, 0);
          const pad = (n) => String(n).padStart(2, '0');
          b.startsAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:30:00+03:00`;
          b.slotLabel = `Сегодня, ${pad(d.getHours())}:30`;
          localStorage.setItem('viauto:bookings', JSON.stringify([b]));
          sessionStorage.setItem('viauto:popup-seen', '1');
        }, seed);
      }
      await p.goto(BASE + (route === 'booking' ? '/zapis' : '/cabinet'), { waitUntil: 'networkidle' });
      await p.waitForTimeout(400);
      await p.evaluate(() => document.fonts.ready);
      r[`hScroll_${route}_${name}`] = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await p.screenshot({ path: `${OUT}/verify-${route}-${name}.png` });
      await p.screenshot({ path: `${OUT}/verify-${route}-${name}-full.png`, fullPage: true });
      await c.close();
    }
  }
  await browser.close();
  console.log(JSON.stringify({ errors, r }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });

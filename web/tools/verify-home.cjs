// Проверка главной: ошибки консоли, интерактив калькулятора, скриншоты 3 брейкпоинтов.
const { chromium } = require('playwright');
const OUT = '/workspace/viauto-project';
const URL = 'http://localhost:3010/';

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  const report = {};

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(URL, { waitUntil: 'networkidle' });

  const read = async () => page.evaluate(() => {
    const t = (sel) => document.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
    const q = (cls) => `[class*="${cls}"]`;
    return {
      price: t('[class*="pwrap"]'),
      stamp: t('[class*="stamp"]'),
      cfg: t('[class*="cfg"]'),
      time: t('[class*="sum-k"]'),
      est: [...document.querySelectorAll('[class*="est-row"]')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()),
      tableOn: t('tr[class*="on"] td'),
      hScroll: document.documentElement.scrollWidth > window.innerWidth,
      q,
    };
  });
  report.default = await read();

  await page.getByRole('button', { name: 'Кроссовер' }).click();
  await page.getByRole('button', { name: 'Радиус R19' }).click();
  await page.getByRole('button', { name: /Пакеты для шин/ }).click();
  report.afterClicks = await read();
  await page.fill('#promo', 'ХРАНЕНИЕ5');
  await page.getByRole('button', { name: 'Применить' }).click();
  report.promoWithoutStorage = { ...(await read()), msg: await page.locator('[class*="promo-msg"]').textContent().catch(() => null) };
  await page.getByRole('button', { name: /Хранение шин/ }).first().click();
  report.promoWithStorage = await read();

  // клик по акции СЕТ10 подставляет код и включает правку
  await page.getByRole('button', { name: /Правка и раскатка дисков/ }).click();
  await page.waitForTimeout(600);
  report.promoCard = { ...(await read()), input: await page.inputValue('#promo') };

  // FAQ
  await page.getByRole('button', { name: 'Как можно оплатить?' }).click();
  report.faqOpen = await page.getByText('Наличными или картой').isVisible();

  // CTA сохраняет конфиг и ведёт на /zapis
  await page.getByRole('link', { name: 'Записаться на время' }).click();
  await page.waitForURL('**/zapis');
  report.saved = await page.evaluate(() => localStorage.getItem('viauto:calc'));

  // активная запись -> полоска вернувшегося клиента
  await page.evaluate(() => localStorage.setItem('viauto:bookings', JSON.stringify([{ id: 'VA-4821', startsAt: '2026-12-12T14:30:00+03:00', slotLabel: 'завтра 14:30', calc: { carType: 'sedan', radius: 17, addons: [], promoCode: null }, total: 80, status: 'pending', clientName: 'Тест', phone: '+375291112233', createdAt: '2026-12-11T12:00:00+03:00' }])));
  await page.goto(URL, { waitUntil: 'networkidle' });
  report.returningBar = await page.getByText('Ваша запись:').isVisible();
  await ctx.close();

  // Скриншоты дефолтного состояния (чистый контекст)
  for (const [name, w, h] of [['desktop', 1280, 800], ['tablet', 768, 1024], ['mobile', 390, 844]]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(`pageerror@${name}: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`console@${name}: ${m.text()}`); });
    await p.goto(URL, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    report[`hScroll_${name}`] = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await p.screenshot({ path: `${OUT}/verify-home-${name}.png` });
    await p.screenshot({ path: `${OUT}/verify-home-${name}-full.png`, fullPage: true });
    await c.close();
  }

  await browser.close();
  for (const k of Object.keys(report)) if (report[k] && report[k].q) delete report[k].q;
  console.log(JSON.stringify({ errors, report }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });

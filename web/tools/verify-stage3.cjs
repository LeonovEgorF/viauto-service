// Этап 3: 6 роутов × 2 ширины, HTTP, консоль, скролл, ссылки; интерактив услуг; скриншоты.
const { chromium } = require('playwright');
const OUT = '/workspace/viauto-project';
const BASE = 'http://localhost:3010';
const ROUTES = ['/', '/zapis', '/cabinet', '/hranenie-shin', '/pravka-diskov', '/yurlicam'];

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  const r = { routes: {}, links: {} };
  const txt = (p, sel) => p.locator(sel).first().textContent().then((t) => t.replace(/\s+/g, ' ').trim());
  const watch = (p, tag) => {
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  };

  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    watch(page, `w${w}`);
    for (const route of ROUTES) {
      const res = await page.goto(BASE + route, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      r.routes[`${route}@${w}`] = { status: res.status(), overflow, h1: await txt(page, 'h1') };
      // все внутренние ссылки со страницы
      const hrefs = await page.$$eval('a[href^="/"]', (as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
      for (const href of hrefs) r.links[href] = null;
    }
    await ctx.close();
  }
  // проверка ссылок
  const ctx0 = await browser.newContext();
  for (const href of Object.keys(r.links)) {
    const path = href.split('#')[0] || '/';
    const res = await ctx0.request.get(BASE + path);
    r.links[href] = res.status();
  }
  r.badLinks = Object.entries(r.links).filter(([, s]) => s !== 200);
  await ctx0.close();

  // интерактив
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  watch(p, 'interactive');
  await p.goto(BASE + '/hranenie-shin', { waitUntil: 'networkidle' });
  r.storageDefault = await txt(p, '[class*="req-s"] [class*="price"]');
  await p.getByRole('radio', { name: /Колёса в сборе/ }).click();
  r.storageRims = await txt(p, '[class*="req-s"] [class*="price"]');
  await p.getByRole('button', { name: 'Радиус R19' }).click();
  r.storageR19 = await txt(p, '[class*="req-s"] [class*="price"]');
  await p.getByRole('checkbox', { name: /Добавить сезонную переобувку/ }).click();
  r.storageNoBundle = await txt(p, '[class*="req-s"] [class*="price"]');
  await p.getByRole('checkbox', { name: /Добавить сезонную переобувку/ }).click();
  await p.getByRole('radio', { name: /Помесячно/ }).click();
  r.storageMonthly = await txt(p, '[class*="req-s"] [class*="price"]');
  await p.getByRole('radio', { name: /Сезон, 6 месяцев/ }).click();
  await p.getByRole('button', { name: 'Оставить заявку', exact: true }).click();
  r.storageBadPhone = await p.locator('[class*="err"]').allTextContents();
  await p.click('#st-phone');
  await p.keyboard.type('291234567');
  r.storagePhone = await p.inputValue('#st-phone');
  await p.getByRole('button', { name: 'Оставить заявку', exact: true }).click();
  await p.getByText('Заявка принята').first().waitFor();
  const go = p.getByRole('link', { name: 'Перейти к выбору времени' }).first();
  r.storageHref = decodeURIComponent(await go.getAttribute('href'));
  await go.click();
  await p.waitForURL('**/zapis**');
  await p.waitForSelector('[class*="est-row"]');
  r.zapisFromStorage = { cfg: await txt(p, '[class*="cfg"]'), est: await p.locator('[class*="est-row"]').allTextContents(), promo: await p.inputValue('#b-promo'), price: await txt(p, '[class*="pwrap"]') };
  await p.goto(BASE + '/hranenie-shin', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: /Какая температура и влажность/ }).click();
  r.faq1 = await p.getByText('Склад отапливаемый').count();
  await p.getByRole('button', { name: /Как забрать шины/ }).click();
  r.faq3 = await p.getByText('Выберите время в «Моих записях»').count();
  r.faq1after = await p.getByText('Склад отапливаемый').count();
  r.ld = await p.$$eval('script[type="application/ld+json"]', (s) => s.map((x) => JSON.parse(x.textContent)['@type']));
  r.meta = await p.evaluate(() => ({ title: document.title, ogTitle: document.querySelector('meta[property="og:title"]')?.content, desc: document.querySelector('meta[name="description"]')?.content?.slice(0, 60) }));

  await p.goto(BASE + '/pravka-diskov', { waitUntil: 'networkidle' });
  r.disk0 = await txt(p, '[class*="req-s"] [class*="price"]');
  await p.getByRole('button', { name: 'Радиус R19' }).click();
  await p.getByRole('button', { name: 'Больше' }).click();
  await p.getByRole('button', { name: 'Больше' }).click();
  r.disk1 = await txt(p, '[class*="req-s"] [class*="price"]');
  await p.getByRole('radio', { name: /Стальной/ }).click();
  r.disk2 = await txt(p, '[class*="req-s"] [class*="price"]');
  
  await p.getByRole('link', { name: 'Записаться на правку' }).click();
  await p.waitForURL('**/zapis**');
  await p.waitForSelector('[class*="est-row"]');
  r.zapisFromDisk = { url: decodeURIComponent(p.url()), est: await p.locator('[class*="est-row"]').allTextContents() };

  await p.goto(BASE + '/yurlicam', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: /Запросить КП/ }).click();
  r.b2bErrors = await p.locator('[class*="err"]').allTextContents();
  await p.fill('#b2b-company', 'ООО Тест-Авто');
  await p.getByRole('radio', { name: /больше 20/ }).click();
  await p.click('#b2b-phone');
  await p.keyboard.type('336667788');
  await p.getByRole('button', { name: /Запросить КП/ }).click();
  await p.getByText(/Запрос #KP-\d+ принят/).waitFor();
  r.b2bOk = await txt(p, '[class*="ok-lead"] h3');
  r.leads = await p.evaluate(() => JSON.parse(localStorage.getItem('viauto:leads')).map((l) => l.kind));
  await ctx.close();

  // скриншоты
  const shots = [['/hranenie-shin', 'storage', [['desktop', 1280, 900], ['mobile', 390, 844]]], ['/pravka-diskov', 'disks', [['desktop', 1280, 900], ['mobile', 390, 844]]], ['/yurlicam', 'b2b', [['desktop', 1280, 900], ['mobile', 390, 844]]]];
  for (const [route, name, sizes] of shots) {
    for (const [dev, w, h] of sizes) {
      const c = await browser.newContext({ viewport: { width: w, height: h } });
      const sp = await c.newPage();
      await sp.goto(BASE + route, { waitUntil: 'networkidle' });
      await sp.evaluate(() => document.fonts.ready);
      await sp.screenshot({ path: `${OUT}/verify-${name}-${dev}.png` });
      await sp.screenshot({ path: `${OUT}/verify-${name}-${dev}-full.png`, fullPage: true });
      await c.close();
    }
  }
  await browser.close();
  console.log(JSON.stringify({ errors, r }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });

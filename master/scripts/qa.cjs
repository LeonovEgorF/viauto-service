const { chromium } = require('/workspace/viauto/makety-admin-15-12/node_modules/playwright-core');
const fs = require('fs');
const B = 'http://localhost:3021';
const OUT = process.env.OUT || '/tmp/pwaqa';
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const report = [];
  for (const [w, h] of [[390, 844], [820, 1180]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    const errs = [];
    p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    p.on('pageerror', e => errs.push('pageerror: ' + e.message));
    const go = async (u) => { await p.goto(B + u, { waitUntil: 'networkidle' }); await p.waitForSelector('[data-screen]'); await p.waitForTimeout(250); };
    const check = async (name) => {
      const r = await p.evaluate(() => {
        const d = document.documentElement;
        const btns = [...document.querySelectorAll('[data-screen] button, [data-screen] a[data-btn]')].filter(b => b.offsetParent !== null);
        const small = btns.map(b => ({ t: (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 30), h: Math.round(b.getBoundingClientRect().height) })).filter(x => x.h < 64);
        const pri = [...document.querySelectorAll('[data-btn=pri]')].filter(b => !b.disabled).length;
        const priH = [...document.querySelectorAll('[data-btn=pri]')].map(b => Math.round(b.getBoundingClientRect().height));
        const tiny = [...document.querySelectorAll('[data-screen] *')].filter(e => e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14).map(e => e.textContent.slice(0, 20));
        const over = [...document.querySelectorAll('[data-screen] *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.right > d.clientWidth + 1 || b.left < -1); }).map(e => e.className).slice(0, 5);
        return { sw: d.scrollWidth, cw: d.clientWidth, small, pri, priH, tiny, over, dash: document.body.innerText.includes('\u2014') };
      });
      report.push({ w, name, ...r });
      await p.screenshot({ path: OUT + '/' + w + '-' + name + '.png' });
    };
    const login = async (role) => { await p.request.post(B + '/api/auth', { data: { op: 'demo', role } }); };
    const act = async (type, payload = {}) => (await p.request.post(B + '/api/master', { data: { type, payload } })).json();

    await go('/master/login');
    await p.waitForSelector('[data-testid=demo]');
    await check('login');
    for (const d of '293145271') await p.locator('[data-testid=keypad] button', { hasText: new RegExp('^' + d + '$') }).click();
    await p.getByRole('button', { name: 'Войти' }).click();
    await p.getByText('Подтвердить тестово').waitFor();
    await check('login-tg');
    await p.getByRole('button', { name: 'Ввести другой номер' }).click();

    await p.getByRole('button', { name: 'Новичок' }).click();
    await p.waitForURL(/onboarding/);
    await p.waitForTimeout(400);
    await check('invite');
    await go('/master/onboarding');
    await check('install');
    await p.getByRole('tab', { name: 'iPhone (Safari)' }).click();
    await check('install-ios');
    await p.getByRole('button', { name: 'Готово' }).click();
    await check('onb-hub');
    await go('/master/shift');
    await check('newbie');

    await login('master');
    await go('/master/shift');
    if (await p.locator('[data-testid=test-geo]').count()) { await check('start'); await p.locator('[data-testid=test-geo]').click(); await p.locator('[data-testid=brig]').waitFor(); }
    await p.waitForTimeout(3700);
    await check('myshift');
    await p.getByRole('button', { name: 'Пауза' }).click();
    await p.getByText('По факту (без таймера)').click();
    await check('pause');
    await p.getByRole('button', { name: 'Начать паузу по факту' }).click();
    await p.locator('[data-testid=onpause]').waitFor();
    await p.waitForTimeout(1200);
    await check('onpause');
    await p.locator('[data-testid=test-geo]').click();
    await p.locator('[data-testid=brig]').waitFor();
    await go('/master');
    await check('day-master');
    await go('/master/cards/1');
    await check('card-master');

    await login('brigadier');
    await act('shift.start', { testGeo: true });
    await go('/master');
    await check('day');
    await p.getByRole('tab', { name: /Закрытые/ }).click();
    await check('closed');
    await go('/master/shift');
    await check('crew');
    await p.getByRole('button', { name: 'Закрыть день' }).click();
    await check('batch');
    await go('/master/cards/new');
    await check('new');
    await p.locator('[data-testid=add-extras]').click();
    await p.getByText('Правка литых дисков').click();
    await check('extra-detail');
    await go('/master/cards/1');
    await check('card');
    await p.getByRole('button', { name: 'Принять оплату' }).click();
    await p.getByText('Смешанная').click();
    await p.getByLabel('Терминал').fill('80');
    await check('pay');
    await go('/master/cards/5');
    await check('card-storage');
    await go('/master/storage');
    await check('storage');
    await p.getByRole('button', { name: 'Принять шины' }).click();
    await p.locator('[data-testid=tire-photo]').setInputFiles('/workspace/viauto-master-pwa-v3/public/icon-192.png');
    await p.waitForTimeout(300);
    await check('storage-new');
    await go('/master/profile');
    await check('profile');
    await go('/master/profile?v=schedule');
    await check('schedule');
    await go('/master/cards/new?v=call');
    await check('call');
    const hr = await p.request.get(B + '/api/health');
    report.push({ w, name: 'health', status: hr.status(), body: await hr.json() });
    report.push({ w, name: 'errors', errs });
    await ctx.close();
  }
  for (const r of report) {
    if (r.errs || r.status) { console.log(JSON.stringify(r)); continue; }
    const bad = r.sw > r.cw || r.small.length || r.pri > 1 || r.tiny.length || r.over.length || r.dash || r.priH.some(x => x < 72);
    console.log((bad ? 'BAD ' : 'ok  ') + r.w + ' ' + r.name + (bad ? ' ' + JSON.stringify(r) : ''));
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

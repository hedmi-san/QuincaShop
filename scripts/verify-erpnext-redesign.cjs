const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:3000';
const SHOT_DIR = path.resolve(__dirname, '../docs/ui/shots/after/erpnext');

fs.mkdirSync(SHOT_DIR, { recursive: true });

async function main() {
  const adminRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@store.local', password: 'StrongPassword2026!' }),
  }).then((r) => r.json());

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(`PAGEERROR: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`CONSOLE_ERROR: ${msg.text()}`);
  });

  const routesToShot = [
    { path: '/', name: 'storefront', auth: false },
    { path: '/login', name: 'login', auth: false },
    { path: '/admin/reports', name: 'admin-reports', auth: true },
    { path: '/admin/orders', name: 'admin-orders', auth: true },
    { path: '/admin/factures', name: 'admin-factures', auth: true },
    { path: '/admin/clients/pending', name: 'admin-clients', auth: true },
    { path: '/admin/stock', name: 'admin-stock', auth: true },
    { path: '/admin/expenses', name: 'admin-expenses', auth: true },
    { path: '/admin/hr/employees', name: 'admin-employees', auth: true },
    { path: '/admin/hr/payroll', name: 'admin-payroll', auth: true },
  ];

  // 1. Capture desktop 1440 + mobile 390 for all key routes & run layout checks
  for (const r of routesToShot) {
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(
      (useAuth, adminData) => {
        localStorage.clear();
        if (useAuth && adminData) {
          localStorage.setItem('token', adminData.token);
          localStorage.setItem('user', JSON.stringify(adminData.user));
        }
      },
      r.auth,
      adminRes?.data
    );

    await page.goto(`${BASE_URL}${r.path}`, { waitUntil: 'networkidle2' });
    await new Promise((res) => setTimeout(res, 700));

    const desktopCheck = await page.evaluate(() => ({
      hScroll: document.documentElement.scrollWidth > window.innerWidth,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));

    await page.screenshot({
      path: path.join(SHOT_DIR, `${r.name}-1440.png`),
      fullPage: false,
    });

    await page.setViewport({ width: 390, height: 844 });
    await new Promise((res) => setTimeout(res, 400));

    const mobileCheck = await page.evaluate(() => ({
      hScroll: document.documentElement.scrollWidth > window.innerWidth,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));

    await page.screenshot({
      path: path.join(SHOT_DIR, `${r.name}-390.png`),
      fullPage: false,
    });

    console.log(
      `${r.name.padEnd(18)} | 1440 hScroll=${desktopCheck.hScroll} (${desktopCheck.scrollW}/${desktopCheck.innerW}) | 390 hScroll=${mobileCheck.hScroll} (${mobileCheck.scrollW}/${mobileCheck.innerW})`
    );
  }

  // 2. Full 6-viewport sweep on /admin/reports & /admin/factures & /admin/clients/pending
  const sixWidths = [360, 390, 768, 1024, 1440, 1920];
  console.log('\n--- 6-Viewport Sweep ---');
  for (const routePath of ['/admin/reports', '/admin/factures', '/admin/clients/pending', '/']) {
    const results = [];
    for (const w of sixWidths) {
      await page.setViewport({ width: w, height: 900 });
      await page.goto(`${BASE_URL}${routePath}`, { waitUntil: 'networkidle2' });
      await new Promise((res) => setTimeout(res, 350));
      const hScroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      results.push(`${w}:${hScroll ? 'FAIL' : 'OK'}`);
    }
    console.log(routePath.padEnd(24), results.join('  '));
  }

  console.log(`\nConsole/Page errors: ${consoleErrors.length}`);
  if (consoleErrors.length > 0) {
    console.log(consoleErrors.slice(0, 10).join('\n'));
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

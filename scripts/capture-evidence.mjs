/**
 * Capture the committed README evidence screenshots from the running app.
 * Usage: bun scripts/capture-evidence.mjs [url]
 * Set SOFTWARE=1 to force SwiftShader on machines without a usable GPU.
 */
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'docs/screenshots');
mkdirSync(OUT, { recursive: true });
const BASE = process.argv[2] ?? 'http://127.0.0.1:4175';
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const software = process.env.SOFTWARE === '1';

const browser = await chromium.launch({
  executablePath: existsSync(chromePath) ? chromePath : undefined,
  headless: true,
  args: [
    '--no-sandbox',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    ...(software ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : []),
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
});

const report = { capturedAtUtc: new Date().toISOString(), baseUrl: BASE, softwareWebGL: software, shots: {}, errors: [], externalRequests: [] };

function attach(page, label) {
  page.on('console', (message) => {
    if (message.type() === 'error') report.errors.push(`${label}: ${message.text()}`);
  });
  page.on('pageerror', (error) => report.errors.push(`${label}: ${error.message}`));
  page.on('request', (request) => {
    if (!/^https?:/i.test(request.url())) return;
    const host = new URL(request.url()).hostname;
    if (host !== '127.0.0.1' && host !== 'localhost') report.externalRequests.push(request.url());
  });
}

async function snap(page) {
  return page.evaluate(() => window.__THEATRE__?.getSnapshot?.() ?? {});
}

async function capture(page, name, note) {
  const path = join(OUT, name);
  await page.screenshot({ path });
  const bytes = statSync(path).size;
  const png = PNG.sync.read(await (await import('node:fs/promises')).readFile(path));
  let sum = 0;
  let sum2 = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const lum = 0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2];
    sum += lum;
    sum2 += lum * lum;
  }
  const pixels = png.width * png.height;
  const mean = sum / pixels;
  const stdDev = Math.sqrt(Math.max(0, sum2 / pixels - mean * mean));
  report.shots[name] = { note, width: png.width, height: png.height, bytes, meanLuminance: Number(mean.toFixed(2)), luminanceStdDev: Number(stdDev.toFixed(2)) };
}

async function boot(page, label, query = '?quality=high') {
  attach(page, label);
  await page.goto(`${BASE}/${query}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => window.__THEATRE__?.ready === true, null, { timeout: 60_000 });
  await page.waitForFunction(() => (window.__SCENE_STATE__?.frame ?? 0) >= 3, null, { timeout: 30_000 });
}

try {
  const desktop = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await boot(desktop, 'desktop');
  await desktop.waitForTimeout(1000);
  await capture(desktop, '01-the-thirteenth-hour.png', 'Opening tableau, curtain closed, before any gesture.');
  report.shots['01-the-thirteenth-hour.png'].snapshot = await snap(desktop);

  const windBox = await desktop.getByTestId('wind-button').boundingBox();
  await desktop.mouse.move(windBox.x + windBox.width / 2, windBox.y + windBox.height / 2);
  await desktop.mouse.down();
  for (let i = 0; i < 120; i += 1) {
    if ((await snap(desktop)).energy >= 95) break;
    await desktop.waitForTimeout(100);
  }
  await desktop.mouse.up();
  const wound = await snap(desktop);
  report.shots['01-the-thirteenth-hour.png'].woundTo = { energy: wound.energy, windingAngleDeg: wound.windingAngleDeg };

  await desktop.getByTestId('curtain-button').click();
  await desktop.waitForFunction(() => (window.__THEATRE__?.getSnapshot?.().curtainDraw ?? 0) > 0.985, null, { timeout: 20_000 });
  await desktop.getByTestId('strike-button').click();
  await desktop.waitForFunction(() => (window.__THEATRE__?.getSnapshot?.().performanceTime ?? 0) > 3.6, null, { timeout: 20_000 });
  await capture(desktop, '02-act-i-the-meridian.png', 'Act I, The Meridian: live performance from the Audience vantage.');
  report.shots['02-act-i-the-meridian.png'].snapshot = await snap(desktop);

  await desktop.getByTestId('camera-footlights').click();
  await desktop.waitForTimeout(1500);
  await capture(desktop, '03-the-footlights.png', 'Footlights vantage: frosted globes, velvet and the automata.');
  report.shots['03-the-footlights.png'].snapshot = await snap(desktop);

  await desktop.getByTestId('camera-moth').click();
  await desktop.waitForTimeout(1600);
  await capture(desktop, '04-the-moth-and-the-moon.png', 'Moth macro vantage: silk wings, glass thorax and the Moon.');
  report.shots['04-the-moth-and-the-moon.png'].snapshot = await snap(desktop);

  await desktop.getByTestId('camera-mechanism').click();
  await desktop.waitForTimeout(1500);
  await capture(desktop, '05-the-mechanism.png', 'Mechanism vantage: mainspring, winding key and going train.');
  report.shots['05-the-mechanism.png'].snapshot = await snap(desktop);

  await desktop.getByTestId('camera-audience').click();
  await desktop.waitForTimeout(1400);
  await desktop.getByTestId('act-release').click();
  await desktop.waitForFunction(() => (window.__THEATRE__?.getSnapshot?.().performanceTime ?? 0) > 61, null, { timeout: 30_000 });
  await capture(desktop, '06-act-iii-the-release.png', 'Act III, The Release: Moon risen, hatch open, Rapier star counters spilled.');
  report.shots['06-act-iii-the-release.png'].snapshot = await snap(desktop);

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await boot(mobile, 'mobile');
  await mobile.getByTestId('curtain-button').click();
  await mobile.waitForFunction(() => (window.__THEATRE__?.getSnapshot?.().curtainDraw ?? 0) > 0.9, null, { timeout: 20_000 });
  await mobile.getByTestId('strike-button').click();
  await mobile.waitForFunction(() => (window.__THEATRE__?.getSnapshot?.().performanceTime ?? 0) > 2.5, null, { timeout: 20_000 });
  await capture(mobile, '07-mobile.png', '390x844 portrait: responsive camera and compact control rail.');
  report.shots['07-mobile.png'].snapshot = await snap(mobile);
  report.shots['07-mobile.png'].overflow = await mobile.evaluate(() => ({ innerWidth: window.innerWidth, documentScrollWidth: document.documentElement.scrollWidth }));
  await mobile.close();

  const house = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await boot(house, 'house-lights');
  await house.getByTestId('theme-button').click();
  await house.waitForTimeout(700);
  await capture(house, '08-house-lights.png', 'House-lights theme: warm parchment chrome over the same midnight stage.');
  await house.close();
  await desktop.close();
} finally {
  await browser.close();
}

writeFileSync(join(OUT, 'capture-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.errors.length === 0 && report.externalRequests.length === 0 ? 0 : 1;

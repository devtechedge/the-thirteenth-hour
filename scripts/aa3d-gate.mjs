/**
 * Local approximation of the published AA-3D v2 scene gate.
 *
 * It serves dist-aa3d over localhost, opens it at 1920x1080 in a fresh browser,
 * and checks the conditions published at
 * https://artificialanalysis.ai/methodology/aa-3d on 2026-12-21.
 * This is not the official Artificial Analysis gate.
 */
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, process.argv[2] ?? 'dist-aa3d');
const PORT = 4176;
const TARGET_URL = `http://127.0.0.1:${PORT}/`;
const GATE_URL = `${TARGET_URL}?gate=1`;
const LIMIT_BYTES = 500 * 1024 * 1024;
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const software = process.env.SOFTWARE === '1';

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    out.push(full);
    if (entry.isDirectory()) out.push(...walk(full));
  }
  return out;
}

function analyseCanvas(dataUrl) {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  const png = PNG.sync.read(Buffer.from(base64, 'base64'));
  let sum = 0;
  let sum2 = 0;
  let bright = 0;
  const total = png.width * png.height;
  for (let i = 0; i < total; i += 1) {
    const idx = i * 4;
    const lum = 0.2126 * png.data[idx] + 0.7152 * png.data[idx + 1] + 0.0722 * png.data[idx + 2];
    sum += lum;
    sum2 += lum * lum;
    if (lum > 12) bright += 1;
  }
  const mean = sum / total;
  const variance = Math.max(0, sum2 / total - mean * mean);
  const stdDev = Math.sqrt(variance);
  return {
    width: png.width,
    height: png.height,
    meanLuminance: Number(mean.toFixed(3)),
    luminanceStdDev: Number(stdDev.toFixed(3)),
    nonBlackFraction: Number((bright / total).toFixed(4)),
    nonblank: stdDev > 4 && bright > 100,
  };
}

const files = existsSync(DIST) ? walk(DIST) : [];
const symlinks = files.filter((file) => lstatSync(file).isSymbolicLink());
const totalBytes = files.filter((file) => lstatSync(file).isFile()).reduce((sum, file) => sum + lstatSync(file).size, 0);
const indexExists = existsSync(join(DIST, 'index.html'));

if (!indexExists) {
  console.error(`Missing ${join(DIST, 'index.html')}; run bun node_modules/vite/bin/vite.js build --mode aa3d first.`);
  process.exit(1);
}

const server = spawn(process.execPath, [resolve(ROOT, 'scripts/serve-dist.mjs'), DIST, String(PORT)], { stdio: 'ignore' });

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(TARGET_URL);
      if (res.ok) return true;
    } catch {
      // server is still starting
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 100));
  }
  return false;
}

let browser;
const report = {
  tool: 'local AA-3D v2 gate approximation',
  officialGate: false,
  checkedAtUtc: new Date().toISOString(),
  url: GATE_URL,
  viewport: { width: 1920, height: 1080 },
  softwareWebGL: software,
  browser: chromePath,
  package: {
    dist: DIST,
    indexHtml: indexExists,
    fileCount: files.filter((file) => lstatSync(file).isFile()).length,
    totalBytes,
    totalMiB: Number((totalBytes / 1024 / 1024).toFixed(3)),
    under500MiB: totalBytes <= LIMIT_BYTES,
    symlinks: symlinks.length,
    noSymlinks: symlinks.length === 0,
  },
  checks: {},
  metrics: {},
  errors: {},
  limitations: [
    'This is not the official Artificial Analysis gate and cannot certify benchmark eligibility.',
    'It ran on this Windows ARM64 machine, not an NVIDIA L4 sandbox with a cold shader cache.',
    'Bundled libraries are not compared byte-for-byte against the official baseline.',
    'Frame cadence is measured in one page; canvas readback is measured in a second page so the readback cannot depress the cadence result.',
  ],
};

try {
  if (!(await waitForServer())) throw new Error('local static server did not start');
  const launchOptions = {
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
  };
  if (existsSync(chromePath)) launchOptions.executablePath = chromePath;
  browser = await chromium.launch(launchOptions);

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const externalRequests = [];
  const allRequests = [];
  const attach = (page) => {
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('requestfailed', (request) => failedRequests.push(`${request.url()} ${request.failure()?.errorText ?? ''}`));
    page.on('request', (request) => {
      allRequests.push(request.url());
      if (!/^https?:/i.test(request.url())) return;
      const host = new URL(request.url()).hostname;
      if (host !== '127.0.0.1' && host !== 'localhost') externalRequests.push(request.url());
    });
  };

  // Pass 1: frame cadence, first-frame time, errors, requests.
  const contextA = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const pageA = await contextA.newPage();
  attach(pageA);
  await pageA.addInitScript(() => {
    window.__GATE_GAPS__ = { last: 0, maxGap: 0, first: 0, frames: 0 };
    const tick = (now) => {
      const g = window.__GATE_GAPS__;
      const stageRunning = (window.__SCENE_STATE__?.frame ?? 0) >= 1;
      if (stageRunning) {
        if (!g.first) g.first = now;
        else g.maxGap = Math.max(g.maxGap, now - g.last);
        g.last = now;
        g.frames += 1;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const started = Date.now();
  await pageA.goto(GATE_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await pageA.waitForFunction(() => window.__SCENE_STATE__?.frame >= 1, null, { timeout: 30_000 });
  const firstFrameMs = Date.now() - started;
  await pageA.waitForFunction(() => window.__THEATRE__?.ready === true, null, { timeout: 30_000 });
  const firstFrameSeen = Date.now();
  await pageA.waitForTimeout(3000);
  const at3 = await pageA.evaluate(() => ({
    frame: window.__SCENE_STATE__?.frame ?? 0,
    quality: window.__THEATRE__?.getQuality?.() ?? 'unknown',
  }));
  await pageA.waitForTimeout(Math.max(0, 10_000 - (Date.now() - firstFrameSeen - 3000)));
  const at13 = await pageA.evaluate(() => ({
    frame: window.__SCENE_STATE__?.frame ?? 0,
    sceneT: window.__SCENE_STATE__?.t ?? 0,
    gaps: window.__GATE_GAPS__ ?? { maxGap: 0, frames: 0 },
    snapshot: window.__THEATRE__?.getSnapshot?.() ?? {},
    quality: window.__THEATRE__?.getQuality?.() ?? 'unknown',
  }));
  await contextA.close();

  // Pass 2: independent canvas nonblank readbacks at 3 s and 13 s after first frame.
  const contextB = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const pageB = await contextB.newPage();
  attach(pageB);
  await pageB.goto(GATE_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await pageB.waitForFunction(() => window.__SCENE_STATE__?.frame >= 1, null, { timeout: 30_000 });
  await pageB.waitForFunction(() => window.__THEATRE__?.ready === true, null, { timeout: 30_000 });
  const sampleStart = Date.now();
  await pageB.waitForTimeout(3000);
  const canvasAt3 = analyseCanvas(
    await pageB.evaluate(() => document.querySelector('[data-testid="stage-canvas"]')?.toDataURL('image/png') ?? ''),
  );
  await pageB.waitForTimeout(Math.max(0, 10_000 - (Date.now() - sampleStart - 3000)));
  const canvasAt13 = analyseCanvas(
    await pageB.evaluate(() => document.querySelector('[data-testid="stage-canvas"]')?.toDataURL('image/png') ?? ''),
  );
  await contextB.close();

  const framesBetween3And13 = at13.frame - at3.frame;
  report.metrics = {
    firstFrameMs,
    framesAt3s: at3.frame,
    framesAt13s: at13.frame,
    framesBetween3And13,
    effectiveFpsBetween3And13: Number((framesBetween3And13 / 10).toFixed(2)),
    maxRafGapMs: Number(at13.gaps.maxGap.toFixed(2)),
    rafTicksAfterFirst: at13.gaps.frames,
    sceneTimeAt13s: Number(at13.sceneT.toFixed(3)),
    qualityAt3s: at3.quality,
    qualityAt13s: at13.quality,
    rapier: at13.snapshot.rapier === true,
    fpsReportedByApp: at13.snapshot.fps ?? null,
    canvasAt3s: canvasAt3,
    canvasAt13s: canvasAt13,
    requestCount: allRequests.length,
  };
  report.errors = { consoleErrors, pageErrors, failedRequests, externalRequests };
  report.checks = {
    indexHtml: indexExists,
    noSymlinks: symlinks.length === 0,
    under500MiB: totalBytes <= LIMIT_BYTES,
    firstFrameWithin30s: firstFrameMs <= 30_000,
    noConsoleOrPageErrors: consoleErrors.length === 0 && pageErrors.length === 0,
    noFailedRequests: failedRequests.length === 0,
    noOutsideRequests: externalRequests.length === 0,
    noShaderOrRendererErrors: consoleErrors.every((line) => !/shader|webgl|program/i.test(line)),
    framesBetween3And13AtLeast100: framesBetween3And13 >= 100,
    noPostFirstFramePauseOver5s: at13.gaps.maxGap <= 5000,
    canvasNonblankAt3s: canvasAt3.nonblank,
    canvasNonblankAt13s: canvasAt13.nonblank,
    frameCountRising: at13.frame > at3.frame,
    frameCountAndTimeReported: at13.frame > 0 && at13.sceneT > 0,
    webgpuFallbackNotApplicable: true,
  };
  report.passed = Object.values(report.checks).every(Boolean);
} catch (error) {
  report.passed = false;
  report.errors.fatal = error instanceof Error ? error.stack ?? error.message : String(error);
} finally {
  if (browser) await browser.close();
  server.kill();
}

const outDir = resolve(ROOT, 'docs/qa');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'aa3d-local-gate.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.passed ? 0 : 1;

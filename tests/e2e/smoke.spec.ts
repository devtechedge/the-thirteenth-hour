import { expect, test, type Page } from '@playwright/test';

interface Snapshot {
  energy: number;
  energyRatio: number;
  windingAngleDeg: number;
  playing: boolean;
  paused: boolean;
  frozen: boolean;
  completed: boolean;
  performanceTime: number;
  actIndex: number;
  actTitle: string;
  actorState: string;
  curtainOpen: boolean;
  curtainDraw: number;
  gas: number;
  muted: boolean;
  cameraPreset: string;
  quality: string;
  rapier: boolean;
  starCountersSpilled: boolean;
  frames: number;
  audioUnlocked: boolean;
  fps: number;
  camera: { position: [number, number, number]; target: [number, number, number]; fov: number };
}

const QUALITY = process.env.E2E_QUALITY ?? 'low';

function monitor(page: Page) {
  const errors: string[] = [];
  const external: string[] = [];
  const ownHost = new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4175').hostname;
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => errors.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ''}`));
  page.on('request', (request) => {
    if (!/^https?:/i.test(request.url())) return;
    const host = new URL(request.url()).hostname;
    if (host !== '127.0.0.1' && host !== 'localhost' && host !== ownHost) external.push(request.url());
  });
  return { errors, external };
}

async function boot(page: Page, query = `?quality=${QUALITY}`) {
  const mon = monitor(page);
  await page.goto(`/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { __THEATRE__?: { ready?: boolean } }).__THEATRE__?.ready === true, null, {
    timeout: 60_000,
  });
  return mon;
}

async function snap(page: Page): Promise<Snapshot> {
  return page.evaluate(() => (window as unknown as { __THEATRE__: { getSnapshot: () => Snapshot } }).__THEATRE__.getSnapshot());
}

test('boots into a live, nonblank stage with no console errors or external requests', async ({ page }) => {
  const mon = await boot(page);
  await expect(page.getByTestId('loading-veil')).toHaveCount(0);
  await expect(page.getByTestId('stage-canvas')).toBeVisible();
  const before = await snap(page);
  await page.waitForTimeout(700);
  const after = await snap(page);
  expect(after.frames).toBeGreaterThan(before.frames + 2);
  const state = await page.evaluate(
    () => (window as unknown as { __SCENE_STATE__?: { frame: number; t: number; running: boolean } }).__SCENE_STATE__,
  );
  expect(state?.running).toBe(true);
  expect(state?.frame).toBeGreaterThan(3);
  expect(state?.t).toBeGreaterThanOrEqual(0);
  expect(after.rapier).toBe(true);
  const shot = await page.screenshot({ path: 'test-results/boot.png' });
  expect(shot.length).toBeGreaterThan(20_000);
  expect(mon.errors).toEqual([]);
  expect(mon.external).toEqual([]);
});

test('wind, curtain, strike, pause, act jump, dimmer, camera, mute and restart all work', async ({ page }) => {
  const mon = await boot(page);
  const start = await snap(page);
  expect(start.energy).toBeCloseTo(35, 3);

  const windBox = await page.getByTestId('wind-button').boundingBox();
  expect(windBox).not.toBeNull();
  await page.mouse.move(windBox!.x + windBox!.width / 2, windBox!.y + windBox!.height / 2);
  await page.mouse.down();
  await expect
    .poll(async () => (await snap(page)).energy, { timeout: 30_000, intervals: [150] })
    .toBeGreaterThanOrEqual(45);
  await page.mouse.up();
  const wound = await snap(page);
  expect(wound.windingAngleDeg).toBeGreaterThanOrEqual(360);
  await page.waitForTimeout(250);
  const settled = await snap(page);
  expect(settled.energy).toBeCloseTo(wound.energy, 4);
  expect(settled.windingAngleDeg).toBeCloseTo(wound.windingAngleDeg, 4);

  await page.getByTestId('curtain-button').click();
  await expect.poll(async () => (await snap(page)).curtainDraw, { timeout: 20_000 }).toBeGreaterThan(0.08);
  expect((await snap(page)).curtainOpen).toBe(true);

  const reserveBefore = (await snap(page)).energy;
  await page.getByTestId('strike-button').click();
  await expect.poll(async () => (await snap(page)).playing).toBe(true);
  await expect.poll(async () => (await snap(page)).performanceTime, { timeout: 10_000 }).toBeGreaterThan(0.15);
  const playing = await snap(page);
  expect(playing.energy).toBeLessThan(reserveBefore);
  expect(playing.audioUnlocked).toBe(true);
  expect(playing.curtainOpen).toBe(true);

  await expect(page.getByTestId('status-line')).toContainText('Now playing');
  await page.getByTestId('strike-button').click();
  await expect.poll(async () => (await snap(page)).paused).toBe(true);
  const pausedA = await snap(page);
  await page.waitForTimeout(400);
  const pausedB = await snap(page);
  expect(pausedB.performanceTime).toBeCloseTo(pausedA.performanceTime, 5);
  expect(pausedB.energy).toBeCloseTo(pausedA.energy, 5);
  await page.getByTestId('strike-button').click();
  await expect.poll(async () => (await snap(page)).playing).toBe(true);

  await page.getByTestId('act-capture').click();
  await expect.poll(async () => (await snap(page)).actIndex).toBe(1);
  const act2 = await snap(page);
  expect(act2.performanceTime).toBeGreaterThanOrEqual(22);
  expect(act2.performanceTime).toBeLessThan(23);
  await expect(page.getByTestId('act-capture')).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('gas-slider').evaluate((element, value) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, 35);
  await expect.poll(async () => Math.round((await snap(page)).gas * 100)).toBe(35);
  await expect(page.locator('.atmosphere-block .block-label').first()).toContainText('35%');

  await page.getByTestId('camera-mechanism').click();
  await expect.poll(async () => (await snap(page)).cameraPreset).toBe('mechanism');
  await page.waitForTimeout(1400);
  const mechanism = await snap(page);
  expect(mechanism.camera.position[0]).toBeGreaterThan(1.2);
  expect(mechanism.camera.position[0]).toBeLessThan(2.1);
  expect(mechanism.camera.position[1]).toBeLessThan(1.5);
  await page.locator('[data-testid="stage-canvas"]').focus();
  await page.keyboard.press('v');
  await expect.poll(async () => (await snap(page)).cameraPreset).toBe('moth');

  await page.getByTestId('mute-button').click();
  await expect.poll(async () => (await snap(page)).muted).toBe(true);
  await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('mute-button').click();
  await expect.poll(async () => (await snap(page)).muted).toBe(false);

  await page.getByTestId('restart-button').click();
  await expect.poll(async () => (await snap(page)).performanceTime).toBeLessThan(1);
  await page.getByTestId('curtain-button').click();
  await expect.poll(async () => (await snap(page)).curtainOpen).toBe(false);

  expect(mon.errors).toEqual([]);
  expect(mon.external).toEqual([]);
});

test('raycast inspection, empty-reserve freeze, and winding resume work', async ({ page }) => {
  const mon = await boot(page);
  const point = await page.evaluate(
    () =>
      (
        window as unknown as {
          __THEATRE__: { screenPointForNode: (name: string) => { x: number; y: number } | null };
        }
      ).__THEATRE__.screenPointForNode('GEAR_Great'),
  );
  expect(point).not.toBeNull();
  await page.mouse.click(point!.x, point!.y);
  await expect(page.getByTestId('placard')).toBeVisible();
  await expect(page.getByTestId('placard')).toContainText('The Going Train');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('placard')).toHaveCount(0);

  await page.evaluate(() => {
    (window as unknown as { __THEATRE__: { setEnergy: (amount: number) => void } }).__THEATRE__.setEnergy(1);
  });
  await page.getByTestId('strike-button').click();
  await expect.poll(async () => (await snap(page)).frozen, { timeout: 15_000 }).toBe(true);
  const frozen = await snap(page);
  expect(frozen.energy).toBe(0);
  expect(frozen.actorState).toBe('freeze');
  await expect(page.getByTestId('reserve-note')).toContainText('Wind to continue');
  await page.waitForTimeout(300);
  expect((await snap(page)).performanceTime).toBeCloseTo(frozen.performanceTime, 5);

  const windBox = await page.getByTestId('wind-button').boundingBox();
  await page.mouse.move(windBox!.x + windBox!.width / 2, windBox!.y + windBox!.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await snap(page)).frozen, { timeout: 20_000, intervals: [100] }).toBe(false);
  await page.mouse.up();
  const resumed = await snap(page);
  expect(resumed.energy).toBeGreaterThanOrEqual(9);
  await expect.poll(async () => (await snap(page)).performanceTime, { timeout: 10_000 }).toBeGreaterThan(frozen.performanceTime + 0.05);
  expect(mon.errors).toEqual([]);
  expect(mon.external).toEqual([]);
});

test('Act III raises the Moon, opens the hatch and spills the Rapier counters', async ({ page }) => {
  const mon = await boot(page);
  await page.getByTestId('strike-button').click();
  await expect.poll(async () => (await snap(page)).playing).toBe(true);
  await page.getByTestId('act-release').click();
  await expect.poll(async () => (await snap(page)).actIndex).toBe(2);
  await expect.poll(async () => (await snap(page)).starCountersSpilled, { timeout: 15_000 }).toBe(true);
  const s = await snap(page);
  expect(s.rapier).toBe(true);
  expect(s.playing).toBe(true);
  expect(s.performanceTime).toBeGreaterThanOrEqual(48);
  expect(mon.errors).toEqual([]);
  expect(mon.external).toEqual([]);
});

test('mobile 390x844 keeps all controls reachable with no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const mon = await boot(page);
  const metrics = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
  for (const id of ['wind-button', 'strike-button', 'curtain-button', 'gas-slider', 'camera-audience', 'mute-button']) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await page.getByTestId('curtain-button').click();
  await expect.poll(async () => (await snap(page)).curtainOpen).toBe(true);
  await page.getByTestId('strike-button').click();
  await expect.poll(async () => (await snap(page)).playing).toBe(true);
  const shot = await page.screenshot({ path: 'test-results/mobile.png' });
  expect(shot.length).toBeGreaterThan(20_000);
  expect(mon.errors).toEqual([]);
  expect(mon.external).toEqual([]);
});

test('keyboard shortcuts wind, toggle the curtain, start, pause, mute, and change cameras', async ({ page }) => {
  const mon = await boot(page);
  const canvas = page.locator('[data-testid="stage-canvas"]');
  await canvas.focus();
  const before = await snap(page);
  await page.keyboard.down('Space');
  await expect
    .poll(async () => (await snap(page)).energy, { timeout: 30_000, intervals: [100] })
    .toBeGreaterThanOrEqual(before.energy + 10);
  await page.keyboard.up('Space');
  await page.keyboard.press('c');
  await expect.poll(async () => (await snap(page)).curtainOpen).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await snap(page)).playing).toBe(true);
  await expect.poll(async () => (await snap(page)).performanceTime).toBeGreaterThan(0.05);
  await page.keyboard.press('p');
  await expect.poll(async () => (await snap(page)).paused).toBe(true);
  await page.keyboard.press('p');
  await expect.poll(async () => (await snap(page)).playing).toBe(true);
  await page.keyboard.press('m');
  await expect.poll(async () => (await snap(page)).muted).toBe(true);
  await page.keyboard.press('m');
  await expect.poll(async () => (await snap(page)).muted).toBe(false);
  await page.keyboard.press('2');
  await expect.poll(async () => (await snap(page)).cameraPreset).toBe('footlights');
  await page.keyboard.press('v');
  await expect.poll(async () => (await snap(page)).cameraPreset).toBe('mechanism');
  await page.keyboard.press('1');
  await expect.poll(async () => (await snap(page)).cameraPreset).toBe('audience');
  await page.keyboard.press('r');
  await expect.poll(async () => (await snap(page)).performanceTime).toBeLessThan(1);
  expect(mon.errors).toEqual([]);
  expect(mon.external).toEqual([]);
});

test('house lights theme toggles before paint, persists across reload and returns to midnight', async ({ page }) => {
  const mon = await boot(page);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'midnight');
  await page.getByTestId('theme-button').click();
  await expect(html).toHaveAttribute('data-theme', 'house');
  await expect(page.getByTestId('theme-button')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.localStorage.getItem('thirteenth-theme'))).toBe('house');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { __THEATRE__?: { ready?: boolean } }).__THEATRE__?.ready === true, null, {
    timeout: 60_000,
  });
  await expect(html).toHaveAttribute('data-theme', 'house');
  await page.getByTestId('theme-button').click();
  await expect(html).toHaveAttribute('data-theme', 'midnight');
  expect(await page.evaluate(() => window.localStorage.getItem('thirteenth-theme'))).toBe('midnight');
  expect(mon.errors).toEqual([]);
  expect(mon.external).toEqual([]);
});

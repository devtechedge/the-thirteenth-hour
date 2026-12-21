# Verification and QA

All checks below were run on 2026-12-21 on the Windows ARM64 authoring machine. Only results from commands that actually ran are reported.

## 1. Environment

- Windows ARM64, Snapdragon X X1-26-100, 8 logical CPUs, Qualcomm Adreno X1-45 graphics.
- Blender 5.3.1 at `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`, build hash `6dba84d904e6`.
- Google Chrome 159.0.8154.113, hardware WebGL used for the browser runs.
- Bun 1.4.4 for dependency install, builds, Vitest and Playwright.
- Python 3.12.10 with Pillow 12.3.0 and NumPy 2.4.6 for original texture generation.
- Standalone `node.exe` on this box crashed with `0xC0000005` when launched from the agent shell. The same JavaScript entrypoints were therefore run with Bun (and Vercel CLI with the bundled Electron Node runtime). This is an authoring-machine quirk, not an application dependency.

## 2. Blender capability probes

Command:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-expr "import bpy; ..."
```

Observed output (abridged to the measured facts):

```text
BLENDER_VERSION 5.3.1
ENGINES ['BLENDER_EEVEE']
ENGINE_SET_OK CYCLES
ENGINE_SET_OK BLENDER_EEVEE
ENGINE_SET_FAIL BLENDER_EEVEE_NEXT TypeError: bpy_struct: item.attr = val: enum "BLENDER_EEVEE_NEXT" not found in ('BLENDER_EEVEE', 'BLENDER_WORKBENCH', 'CYCLES')
ENGINE_SET_OK BLENDER_WORKBENCH
CYCLES_COMPUTE_TYPES ['NONE', 'CUDA', 'OPTIX']
DEVICES NONE [('Snapdragon(R) X - X126100 - Qualcomm(R) Oryon(TM) CPU', 'CPU', False)]
DEVICES CUDA [('Snapdragon(R) X - X126100 - Qualcomm(R) Oryon(TM) CPU', 'CPU', False)]
DEVICES OPTIX [('Snapdragon(R) X - X126100 - Qualcomm(R) Oryon(TM) CPU', 'CPU', False)]
```

A trivial 64x64, one-sample background render measured:

```text
RENDER_OK CYCLES seconds=0.279 exists= True bytes= 5184
RENDER_OK BLENDER_EEVEE seconds=6.371 exists= True bytes= 3540
```

These are capability probes, not production benchmark results. Cycles had no GPU device on this machine.

## 3. Asset generation

Surface maps:

```powershell
python scripts\textures\generate_textures.py
```

Exit code 0. It wrote 23 PNG files: mahogany, brass, velvet, porcelain, backdrop, stage floor, brocade, moth wing, Moon, lacquer, and parchment families. Example final lines:

```text
WROTE stage_floor_basecolor.png 288701
WROTE stage_floor_normal.png 270573
WROTE stage_floor_orm.png 63917
WROTE velvet_basecolor.png 326279
WROTE velvet_height.png 132261
WROTE velvet_normal.png 362843
WROTE velvet_orm.png 122558
```

Blender authoring and final offline render:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python scripts/blender/build_thirteenth_hour.py -- --render
```

Exit code 0. Key output:

```text
MATERIALS_READY 22
ARCHITECTURE_BUILT 1.0
AUTOMATA_BUILT 1.25
EXPORTED theatre.glb 5728788 bytes
EXPORTED automata.glb 2116840 bytes
SAVED_BLEND ...\blender\the_thirteenth_hour.blend
RENDERED 01_hero_audience.png in 48.7s
RENDERED 02_footlights_velvet.png in 112.2s
RENDERED 03_backstage_mechanism.png in 78.6s
RENDERED 04_cast_plate.png in 54.7s
DONE 296.87
```

The four Cycles PNGs are 1600x1000 and were inspected. They are offline references, not live runtime frames. The packed editable `.blend` is 5,752,600 bytes, and `blender/manifest.json` records every exported node and material.

## 4. Static checks and unit tests

```powershell
bun node_modules\typescript\bin\tsc --noEmit
```

Exit code 0, no diagnostics.

```powershell
bun node_modules\vitest\vitest.mjs run
```

Exit code 0:

```text
✓ tests/assets.test.ts (4 tests)
✓ tests/quality.test.ts (7 tests)
✓ tests/theatreClock.test.ts (12 tests)
✓ tests/masque.test.ts (5 tests)
✓ tests/curtain.test.ts (3 tests)
Test Files  5 passed (5)
Tests  31 passed (31)
```

Coverage includes winding arithmetic and caps, energy drain and exact freeze/resume, 14.4:1 ratio, act boundaries, pause, completion and encore, actor FSM, Verlet curtain pinning and 4.5 s draw, Moth envelope, Moon/hatch timing, quality-governor hysteresis, GLB texture/manifest integrity, and named exported nodes.

## 5. Production and AA-3D builds

```powershell
bun node_modules\vite\bin\vite.js build
bun node_modules\vite\bin\vite.js build --mode aa3d
```

Both exited 0. The normal build writes `dist/`; the AA-3D offline build writes `dist-aa3d/` with relative asset URLs. Vite only printed its standard chunk-size advisory for the Three.js and Rapier vendor chunks. That advisory is not a failure.

## 6. Browser interaction suite

```powershell
bun node_modules\@playwright\test\cli.js test
```

Exit code 0:

```text
Running 7 tests using 1 worker
ok 1 ... boots into a live, nonblank stage with no console errors or external requests (9.2s)
ok 2 ... wind, curtain, strike, pause, act jump, dimmer, camera, mute and restart all work (5.8s)
ok 3 ... raycast inspection, empty-reserve freeze, and winding resume work (4.8s)
ok 4 ... Act III raises the Moon, opens the hatch and spills the Rapier counters (1.8s)
ok 5 ... mobile 390x844 keeps all controls reachable with no horizontal overflow (1.4s)
ok 6 ... keyboard shortcuts wind, toggle the curtain, start, pause, mute, and change cameras (2.5s)
ok 7 ... house lights theme toggles before paint, persists across reload and returns to midnight (2.4s)
7 passed (28.8s)
```

The suite verifies:

- live frames rise, `__SCENE_STATE__` reports running and time, Rapier initialises, and a non-trivial screenshot exists;
- holding the visible WIND button adds energy only through full turns, then stops draining when released;
- Raise curtain moves `curtainDraw`, STRIKE XIII starts the masque, drains reserve, unlocks audio, and switches status;
- Pause holds performance time and energy; Resume continues;
- Act II jumps to 22 s, Gas sets 35%, camera buttons move the actual camera, V cycles, Mute toggles, Restart resets, curtain lowers;
- raycast click on GEAR_Great opens the correct "The Going Train" placard and Escape closes it;
- forcing reserve low freezes the cast at zero with "Wind to continue"; holding WIND resumes the same cue;
- Act III spills the Rapier counters and keeps playing;
- the 390x844 layout has no horizontal overflow and keeps WIND, STRIKE XIII, curtain, gas, camera, and mute controls visible;
- keyboard Space, Enter, P, R, M, 1, 2, V, and C drive the same systems;
- House Lights switches to the parchment chrome, stores `house`, survives a reload, and returns to `midnight`.

The same seven-test suite was also run against the live production alias, with the monitor treating that deployment's own host as first-party:

```powershell
$env:E2E_BASE_URL='https://the-thirteenth-hour-khaki.vercel.app'
$env:E2E_NO_SERVER='1'
$env:E2E_QUALITY='low'
bun node_modules\@playwright\test\cli.js test
```

Exit code 0: `7 passed (32.4s)`, with zero console errors, zero page errors, and zero third-party requests.

## 7. Local AA-3D v2 gate approximation

```powershell
bun scripts\aa3d-gate.mjs
```

Exit code 0. Report: `docs/qa/aa3d-local-gate.json`.

```text
"officialGate": false,
"package": { "indexHtml": true, "fileCount": 96, "totalMiB": 13.147, "under500MiB": true, "symlinks": 0 },
"checks": {
  "indexHtml": true,
  "noSymlinks": true,
  "under500MiB": true,
  "firstFrameWithin30s": true,
  "noConsoleOrPageErrors": true,
  "noFailedRequests": true,
  "noOutsideRequests": true,
  "noShaderOrRendererErrors": true,
  "framesBetween3And13AtLeast100": true,
  "noPostFirstFramePauseOver5s": true,
  "canvasNonblankAt3s": true,
  "canvasNonblankAt13s": true,
  "frameCountRising": true,
  "frameCountAndTimeReported": true,
  "webgpuFallbackNotApplicable": true
},
"metrics": {
  "firstFrameMs": 4724,
  "framesAt3s": 137,
  "framesAt13s": 580,
  "framesBetween3And13": 443,
  "effectiveFpsBetween3And13": 44.3,
  "maxRafGapMs": 33.5,
  "qualityAt3s": "high",
  "qualityAt13s": "high",
  "rapier": true,
  "canvasAt3s": { "luminanceStdDev": 29.589, "nonblank": true },
  "canvasAt13s": { "luminanceStdDev": 29.591, "nonblank": true }
},
"errors": { "consoleErrors": [], "pageErrors": [], "failedRequests": [], "externalRequests": [] },
"passed": true
```

This is a local approximation of the published AA-3D v2 gate, not the official gate. It ran on Windows ARM64 hardware, not an NVIDIA L4 with a cold shader cache. It does not certify benchmark eligibility or an official benchmark score.

## 8. Visual evidence

```powershell
bun scripts\capture-evidence.mjs
```

Exit code 0. It wrote seven PNGs and `docs/screenshots/capture-report.json`. All had zero console errors and zero external requests. Desktop shots are 1600x1000 at High detail; mobile is 390x844.

| File | Size | Reported live fps | Mean / std-dev luminance |
| --- | --- | --- | --- |
| `01-the-thirteenth-hour.png` | 1,585,685 B | warm-up, not yet reported | 27.65 / 33.85 |
| `02-act-i-the-meridian.png` | 1,621,087 B | 48.4 | 30.34 / 38.21 |
| `03-the-footlights.png` | 1,686,751 B | 42.6 | 63.46 / 48.30 |
| `04-the-moth-and-the-moon.png` | 1,506,128 B | 54.2 | 70.22 / 48.86 |
| `05-the-mechanism.png` | 1,801,995 B | 42.6 | 38.67 / 33.42 |
| `06-act-iii-the-release.png` | 1,611,301 B | 44.5 | 29.59 / 37.03 |
| `07-mobile.png` | 296,876 B | warm-up, not yet reported | 35.37 / 41.60 |
| `08-house-lights.png` | 1,584,978 B | theme capture | 55.08 / 73.30 |
| `social-preview.png` | 884,313 B | static crop | n/a (1280x640) |

The screenshots were visually inspected for the title lockup, stage readability, curtain colour, Moon exposure, footlight blooms, panel layout, and portrait framing. Early captures exposed an over-bright Moon and overly strong grain; both were reduced before these final captures.

## 9. Deployment

- Vercel project: `devtechedge1/the-thirteenth-hour`, linked to `https://github.com/devtechedge/the-thirteenth-hour`.
- Production alias: **https://the-thirteenth-hour-khaki.vercel.app**.
- Verified with HTTP 200 on `/`, `/assets/theatre.glb`, and `/og-image.png`; page title `THE THIRTEENTH HOUR · A Clockwork Masque in Miniature`.
- Vercel project settings were patched and read back: `ssoProtection: null`, `gitProviderOptions.createDeployments: enabled`.
- The full seven-test Playwright suite passed against the production alias (`7 passed (32.4s)`), including the House Lights persistence test under the live CSP.
- The deployed app is static and has no server-side dependencies.

## 10. Known limits and deviations

- The official Artificial Analysis gate was not available here. The local approximation only approximates its published checks.
- Surface maps were procedurally generated with Pillow/NumPy and loaded into Blender; they were not produced by a Cycles bake operator. Stage map resolution is not uniformly 2048 px. See `docs/ARCHITECTURE.md` section 2.
- Geometry Nodes were not used; the generator uses `bpy`, `bmesh`, curves, and standard modifiers.
- Only Blender 5.3.1 was executed. The benchmark sandbox's Blender 4.5 was not available for a rebuild test; the runtime does not need Blender.
- Browser QA ran in Chrome 159 on Windows ARM64 with hardware WebGL. No physical phone test or Lighthouse audit was run.
- CI is defined in `.github/workflows/ci.yml`. It runs typecheck, unit tests, both builds, and the three core browser tests (live boot, Act III/Rapier, mobile layout). The full seven-test browser suite is run against the local build and the production alias. The software-WebGL GitHub runner is much slower than hardware WebGL, which is why the CI browser subset is narrower.

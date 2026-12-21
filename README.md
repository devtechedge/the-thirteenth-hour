# THE THIRTEENTH HOUR
### A Clockwork Masque in Miniature

_A gaslit antique clockwork puppet theatre performs one forbidden extra act at midnight._

[![Live Demo](https://img.shields.io/badge/Live-Demo-c8964a?style=for-the-badge&logo=vercel&logoColor=white)](https://the-thirteenth-hour-khaki.vercel.app)
[![CI](https://github.com/devtechedge/the-thirteenth-hour/actions/workflows/ci.yml/badge.svg)](https://github.com/devtechedge/the-thirteenth-hour/actions/workflows/ci.yml)
[![Three.js](https://img.shields.io/badge/Three.js-0.186.0-07121A?style=flat-square)](https://threejs.org/)
[![Blender](https://img.shields.io/badge/Blender-5.3.1-E87D0D?style=flat-square&logo=blender&logoColor=white)](https://www.blender.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-c8964a?style=flat-square)](LICENSE)

## Live Demo

**https://the-thirteenth-hour-khaki.vercel.app**

> The production build is a static browser experience. It has no accounts, backend, or runtime network requests. On load the theatre is visible with the curtain closed. Tap or click the stage to give it focus, then hold **Wind**, raise the curtain, and **Strike XIII**. Use `?quality=high`, `?quality=medium`, or `?quality=low` to lock a detail tier; otherwise the device tier and frame-rate governor choose one.

![The Thirteenth Hour opening tableau](docs/screenshots/01-the-thirteenth-hour.png)

![Act I, The Meridian, live](docs/screenshots/02-act-i-the-meridian.png)

![The footlights vantage](docs/screenshots/03-the-footlights.png)

![The Moth and the Moon macro vantage](docs/screenshots/04-the-moth-and-the-moon.png)

![The mechanism vantage](docs/screenshots/05-the-mechanism.png)

More evidence: [Act III, The Release](docs/screenshots/06-act-iii-the-release.png), [390x844 mobile](docs/screenshots/07-mobile.png), and the [house-lights chrome theme](docs/screenshots/08-house-lights.png).

## What it is

The Thirteenth Hour is a single intricate mechanical puppet theatre, not a viewer. You are the stage machinist.

- **The Astronomer**, 38 cm, porcelain and brass in a midnight-blue brocade coat, charts an 80-second masque with a telescoping telescope.
- **The Moth**, 26 cm wingspan, has lavender silk wings, brass filigree antennae, and a glass thorax with a visible escapement.
- **The Moon**, a 22 cm alabaster-glass disc on a brass arm, hangs above the painted observatory backcloth.
- **The proscenium** has carved acanthus scrolls, verdigris recesses, oxblood velvet, six frosted-glass gas footlights, a thirteen-hour medallion, and an exposed mainspring, winding key, and going train.
- **Three acts** run from *The Meridian* through *The Capture* to *The Release*, followed by bows and a repeatable tableau.

### Three acts

| Act | Window | What happens |
| --- | --- | --- |
| I. The Meridian | 0-22 s | The Astronomer charts the heavens; the Moth appears on the right wing. |
| II. The Capture | 22-48 s | He turns the telescope toward her; she circles the gas footlights. |
| III. The Release | 48-74 s | The hatch slides open, the Moon rises, the Moth ascends, and three Rapier-driven brass star counters spill from the Moon hopper. |
| Finale | 74-80 s | The cast bows; the tableau repeats. |

## Controls

| Input | Action |
| --- | --- |
| Hold **Wind**, or hold `Space` with the canvas focused | Rotate the winding key and tighten the mainspring. Each complete revolution adds 10 reserve, up to 100. The masque spends 1.1 reserve per second. At zero the cast freezes; winding resumes the same cue. |
| **Raise curtain / Lower curtain**, or `C` | Draws the two simulated velvet curtains in 4.5 seconds. |
| **Strike XIII / Pause / Resume**, or `Enter` with the canvas focused or `P` | Starts, pauses, or resumes the masque. `R` restarts. |
| **I / II / III** act tabs | Jump to an act and synchronise clock, actors, curtains, and stage effects. |
| **Gas footlights** slider | Changes lamp emission, warm stage light, and the Moth's attraction to the light. |
| **Audience / Footlights / Mechanism / Moth**, or `1`-`4`, or `V` | Eased camera vantages. Drag to orbit, wheel or pinch to zoom, right-drag to pan. |
| Click an actor, Moon, mainspring, gear, or the footlights | Opens a field note. `Escape` closes it. |
| **Sound on / off**, or `M` | Mutes or restores the Web Audio score and mechanical sounds. Audio begins only after a gesture. |
| **House lights / Midnight** | Switches the interface chrome between the midnight palette and warm parchment, saved in local storage and applied before first paint. The miniature stage keeps its midnight art direction. |

Every listed control is wired to live scene state. The mobile rail keeps the same controls at 390 px with no horizontal overflow.

## Architecture

| Layer | Choice | Role |
| --- | --- | --- |
| Offline authoring | Blender 5.3.1, Python `bpy`, `bmesh`, bevelled curves, modifiers | Builds the theatre, mechanisms, and automata; renders four Cycles references. |
| Original surface maps | Python, NumPy, Pillow in `scripts/textures/generate_textures.py` | Deterministic BaseColor, OpenGL normal, and packed ORM maps for wood, brass, velvet, porcelain, stage floor, painted backdrop, brocade, Moth wings, and Moon. |
| Runtime renderer | Three.js 0.186.0 with `THREE.WebGLRenderer` | Live geometry, materials, lights, shadows, cloth, cameras, particles, post-processing. |
| Rigid bodies | `@dimforge/rapier3d-compat` 0.20.0 | Only the three loose brass star counters in Act III. |
| UI | React 19, Zustand 5, Vite 7, strict TypeScript 5.9 | Instrument rail, field notes, status, loading and retry states. |
| Audio | Web Audio API | Synthesised 3/4 music-box masque, ratchet, curtain rustle, chimes. Silent until input. |
| Hosting | Vercel static deployment | Serves the Vite `dist/` output. The AA-3D package is `dist-aa3d/`. |

The offline and live paths are deliberately distinct. The four Cycles images under `blender/renders/` are offline art-direction references, labelled "OFFLINE CYCLES REFERENCE - NOT THE LIVE EXPERIENCE" in the authoring pipeline. They are never loaded or displayed by the runtime. The live page renders every visible element in the browser with Three.js.

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), including coordinates, node names, simulation constants, quality tiers, and the AA-3D package layout.

## Blender production pipeline

The source of truth is [scripts/blender/build_thirteenth_hour.py](scripts/blender/build_thirteenth_hour.py). It starts from an empty scene, uses seed 1313, creates the complete theatre deterministically, exports runtime GLBs, saves [blender/the_thirteenth_hour.blend](blender/the_thirteenth_hour.blend), and can render four references.

```powershell
# Surface maps (already committed; this regenerates them)
python scripts/textures/generate_textures.py

# Build editable .blend + public/assets/theatre.glb + public/assets/automata.glb
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python scripts/blender/build_thirteenth_hour.py

# Also render the four offline 1600x1000 Cycles references
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python scripts/blender/build_thirteenth_hour.py -- --render
```

Verified locally on 2026-12-21: Blender 5.3.1, Windows ARM64, build `6dba84d904e6`. Cycles accepted `CYCLES` on CPU; `BLENDER_EEVEE` and `BLENDER_WORKBENCH` were also accepted. The machine exposes only the Snapdragon CPU to Cycles, so the pipeline does not claim GPU path tracing.

Outputs:

- `blender/the_thirteenth_hour.blend` - editable source, packed textures.
- `blender/manifest.json` - generator version, seed, exported node names and materials.
- `blender/renders/01_hero_audience.png` - offline Cycles reference.
- `blender/renders/02_footlights_velvet.png` - offline Cycles reference.
- `blender/renders/03_backstage_mechanism.png` - offline Cycles reference.
- `blender/renders/04_cast_plate.png` - offline Cycles reference.
- `public/assets/theatre.glb` and `public/assets/automata.glb` - runtime meshes, image textures, PBR materials, named pivots.

The benchmark sandbox's Blender is version 4.5, while this machine has 5.3.1. The committed GLBs make Blender unnecessary at runtime, and the authoring script uses a conservative `bpy` subset; only 5.3.1 was executed here.

## Quick start

Requires Node 22+ and npm (or Bun).

```powershell
npm install
npm run dev
# open http://127.0.0.1:5173
```

Production builds:

```powershell
npm run build        # dist/ for Vercel
npm run build:aa3d  # dist-aa3d/ self-contained offline package
npm run preview      # serves dist/ on 4173
```

Verification:

```powershell
npm run typecheck
npm run test
npm run test:e2e
node scripts/aa3d-gate.mjs
```

On the Windows ARM64 authoring machine, standalone `node.exe` was unstable, so the same scripts were executed through Bun or the bundled Electron Node runtime. Exact executed commands and outputs are recorded in [docs/QA.md](docs/QA.md).

## AA-3D v2

The published AA-3D v2 methodology ([Artificial Analysis](https://artificialanalysis.ai/methodology/aa-3d)) requires a live Three.js webpage and an automated gate before human voting. `npm run build:aa3d` writes a self-contained `dist-aa3d/` with relative asset URLs, local fonts, local GLBs, local Rapier WASM, and no external runtime requests.

Local approximate gate result, recorded in [docs/qa/aa3d-local-gate.json](docs/qa/aa3d-local-gate.json):

- Package: **13.147 MiB**, 96 files, zero symlinks, under the 500 MiB limit.
- First frame: **4.724 s** on this machine.
- Frames between 3 and 13 seconds after first frame: **443** (44.3 fps average), exceeding the 100-frame requirement.
- Maximum gap after first frame: **33.5 ms**, below 5 seconds.
- Canvas nonblank at 3 s and 13 s: both checked with real PNG pixel analysis.
- Console errors, page errors, failed requests, outside requests: **0**.
- Quality stayed at **High** throughout the measured window on this machine.

This is a local approximation of the published rules, not the official Artificial Analysis gate, and it ran on Windows ARM64 hardware rather than an NVIDIA L4 with a cold shader cache. No official benchmark score is claimed.

## Visual QA evidence

The committed screenshots were captured from the live production build in Chrome 159 at 1600x1000 (desktop) and 390x844 (mobile) at High detail. They were inspected for composition, material response, legibility, and layout. The capture report is [docs/screenshots/capture-report.json](docs/screenshots/capture-report.json); full QA results are in [docs/QA.md](docs/QA.md).

## Licence and provenance

Code and all original authored assets are MIT licensed, see [LICENSE](LICENSE). All 3D geometry and surface maps were generated for this repository. No downloaded models or textures are used. Fonts are self-hosted from `@fontsource/cormorant-garamond` and `@fontsource/ibm-plex-mono` under the SIL Open Font License. Details are in [docs/PROVENANCE.md](docs/PROVENANCE.md).

# THE THIRTEENTH HOUR: A Clockwork Masque in Miniature

Build **THE THIRTEENTH HOUR**, a flagship live 3D experience, not a viewer. A gaslit antique clockwork puppet theatre performs one forbidden extra act at midnight. Wind the mainspring, set the gas footlights, raise the velvet curtain, and cue three porcelain-and-brass automata through *The Astronomer and the Moth*. Meet AA-3D v2 runtime rules and look photographed, not primitive.

**Creative direction.** The stage is the protagonist: a worn 2.8 m wide, 3.2 m high black-walnut and brass toy theatre on a lacquered atelier bench in one warm pool of light. Its proscenium has carved acanthus scrolls, verdigris recesses, oxblood velvet curtains with bullion fringe, six frosted-glass gas footlights, and a thirteen-hour porcelain clock medallion. The 1.9 m by 1.6 m opening frames a mahogany floor with compass-rose inlay, a painted observatory backcloth with a circular hatch, and a brass fly gallery. Near-black shadows, a blurred bell jar, brass offcuts, and drifting dust add depth.

Three articulated automata perform an 80-second masque. The 38 cm Astronomer has a porcelain face, brass limbs, a midnight-blue brocade coat, and telescope. The 26 cm Moth has lavender silk wings with eyespots, brass filigree antennae, and a glass thorax with visible escapement. The 22 cm Moon is a translucent alabaster-glass disc with gilded craters on a brass arm. Acts: *The Meridian* (he charts, she appears); *The Capture* (he turns the telescope, she circles the lamp); *The Release* (he dims the gas, opens the hatch, and she rises toward the Moon). End with bows; the tableau repeats.

Palette: midnight `#07121A`, oxblood `#5C1623`, aged brass `#C8964A`, verdigris `#4C7A6B`, gaslight `#FFB45C`, moon `#A7C8FF`, porcelain `#F4E8D6`. Self-host OFL serif and monospace fonts.

## Architecture and rendering

Build a static Vite + React 19 + strict TypeScript app with **three 0.186.0**, `@dimforge/rapier3d-compat` 0.20.0, and Zustand. Use `THREE.WebGLRenderer` only. No backend, accounts, or external runtime requests. Engine modules live in `src/engine/` (`Stage`, `TheatreClock`, `Automata`, `CurtainCloth`, `Lighting`, `CameraDirector`, `Audio`); acts in `src/content/masque.ts`. Use a fixed 1/120 s simulation step. Expose `window.__SCENE_STATE__ = { frame, t, running }` every frame.

Offline Cycles stills are references, not runtime content. Blender authors geometry, bakes maps, and renders references; Three.js renders live geometry, lighting, simulation, and input. Commit exports so runtime needs no Blender.

## Blender production

Author with `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (verified Blender 5.3.1, Windows ARM64). Cycles and EEVEE are present; Cycles lists only the Snapdragon CPU as a compute device, so never claim GPU path tracing. Use Cycles CPU for references and bakes, and record real timings instead of promising speeds.

Write `scripts/blender/build_thirteenth_hour.py` to rebuild from an empty scene deterministically (seed 1313) using `bpy`, `bmesh`, curves, modifiers, and Geometry Nodes for repeated rivets, beads, and marquee elements. Download no models or textures. Produce editable `blender/the_thirteenth_hour.blend` and an exported-node manifest.

Model named assemblies: `PRO_Proscenium`, `STAGE_Floor`, `CUR_CurtainL`, `CUR_CurtainR`, `LAMP_Footlights` (six glass globes and burners), `BACK_Observatory`, `BACK_Hatch`, `MECH_Mainspring`, `MECH_GearTrain`, `MECH_FlyGallery`, `ACT_Astronomer`, `ACT_Moth`, `PROP_Moon`. Build layered detail: carved relief, individual rivets and beads, thick glass rims, fringe, hinges, screw heads, gear teeth, linkages. Keep animated pivots as separate named objects.

Use Principled BSDF for mahogany, brass, verdigris bronze, oxblood velvet, porcelain, glass, alabaster, silk, and painted canvas. Bake 2048 px stage maps and 1024 px actor maps: BaseColor, OpenGL Normal, ORM (R AO, G roughness, B metallic), and Emission where needed. Put micro-normal, roughness breakup, grime, scratches, and edge wear in textures. Export `public/assets/theatre.glb` and `automata.glb` with node names and pivots intact; optimise with gltf-transform/gltfpack only if normal maps survive, and self-host decoders.

Render four denoised 1600x1000 Cycles references to `blender/renders/`: three-quarter hero, footlight/velvet detail, backstage mechanism, cast plate. Label each "OFFLINE CYCLES REFERENCE - NOT THE LIVE EXPERIENCE" and match their composition and palette live.

## Mechanism, simulation, and behaviour

The winding key is the core interaction. Dragging it around its axis (or holding WIND) rotates the key and tightens the mainspring. Energy `E` is 0-100; each full revolution adds 10, capped at 100. Performance drains 1.1 per second. At zero the mechanism freezes mid-gesture, lamps dip, and "Wind to continue" appears; winding resumes the same cue. One shaft drives a 48:12 and 36:10 gear train (14.4:1 overall) to the camshaft, ticking at 4 Hz and governed to 3 rpm during performance.

Drive actors from that shaft through cams for telescope lift, torso turn, arm raise, Moth wire height, and Moon-arm elevation. Moth wings flap at 6-9 Hz with amplitude tied to stored energy. She is drawn toward brighter footlights; the Astronomer's telescope tracks her; the Moon rises only in Act III. Actor FSM: `dormant -> alert -> perform -> freeze -> perform -> finale -> bow -> dormant`.

Each velvet curtain is a 24 by 12 pinned Verlet cloth with distance constraints and damping. Raising or lowering takes 4.5 seconds and gathers the panels sideways; it must drape and sway, not slide as a rigid mesh. Use Rapier only for three brass star counters that spill from the Moon hopper in Act III and collide with the floor and each other, never for the clock train.

## Interaction, cameras, and audio

First load shows without a click: curtain closed, lamp breathing, dust drifting, a quiet invitation. Audio stays silent until clicked or keyed. Every visible control works.

Controls: brass winding key (pointer drag, or hold Space with 3D focus); curtain lever (`C`); STRIKE XIII to start, PAUSE/RESTART (`Enter`, `P`, `R`); act buttons that jump to Acts I-III and synchronise mechanism and actors; gas dimmer 0-100 changing warm light intensity and Moth attraction; camera presets Audience, Footlights, Backstage, Moth macro (buttons, `1`-`4`, `V`); mute (`M`). Clicking an actor, Moon, mainspring, or gear train opens a compact museum placard; Escape closes it.

Damped orbit, wheel/pinch zoom, and clamped pan use eased transitions; touch targets stay at least 44 px and the phone rail compacts. Synthesize audio after a gesture with Web Audio: a wistful 3/4 music-box masque, winding ratchet, pulley creaks, fabric hush, and gas hiss.

## Look and performance

Use AgX tone mapping, warm 2200 K gaslight key, cool 7000 K moon rim, soft cast shadows, volumetric cones under the proscenium, and restrained bloom, vignette, and grain. Brass uses roughness and metallic maps, velvet uses sheen, glass uses transmission or a tested alpha fallback, porcelain gets soft clearcoat. Every material responds to moving lights.

Use quality tiers. High: at most 750k triangles, 120 draw calls, 2048 shadow maps, DPR cap 2, full post. Medium: at most 400k triangles, 80 draw calls, DPR cap 1.5, simplified glass and lighter post. Low: at most 250k triangles, DPR cap 1, no bloom or depth of field, all actors visible. Adapt on a rolling frame-rate window: step down after 2 s below 40 fps; step up only after 12 s above 55 fps. Never hide an interactive element in a lower tier.

Use an art-directed loading progress panel and a readable retry state for missing WebGL2 or asset failure. Handle resize/orientation change; keep the largest canvas nonblank and the loop continuous.

## AA-3D v2 delivery requirements

AA-3D v2's published gate requires: `index.html`, no symlinks, at most 500 MiB excluding unchanged bundled libraries; first frame within 30 s on an NVIDIA L4 at 1920x1080 with cold shader cache; no page, console, failed-request, or outside-request errors; no failed shader compile/link; at least 100 frames drawn between 3 and 13 s after first frame with no pause over 5 s; largest 3D canvas nonblank at 3 and 13 s; frame count and running time reported and rising. The page must show without a click, survive resize, open no fullscreen request or dialog, stay silent until input, and make no outside runtime request.

Add `npm run build:aa3d` producing a self-contained `dist-aa3d/` with all fonts, decoders, models, and textures local. Add a Playwright gate that checks these conditions, fails on any console error or non-local request, and writes a machine-readable report. Do not claim the official gate passed unless it ran; call an approximation "local check only".

## Milestones

M1: lock art direction, camera plan, asset names, acceptance checklist. M2: Blender theatre and first Cycles hero. M3: actors, mechanisms, bakes, GLBs, manifest test. M4: runtime stage, camera, lighting, loading, `__SCENE_STATE__`. M5: clock train, cams, Verlet curtains, Rapier counters, actor FSM. M6: interactions, act cues, placards, audio, mobile, accessibility. M7: compare browser screenshots with Cycles references, fix weaknesses, finish quality tiers. M8: tests, offline/performance checks, README, architecture, provenance, deployment. Use small named commits; never squash.

## Acceptance criteria and QA

1. The 1920x1080 hero screenshot unmistakably reads as a detailed clockwork theatre with three automata, velvet curtains, glowing gas footlights, and patina. No placeholders, flat colours, missing textures, or unlit regions.
2. Winding raises energy and tightens the spring; curtains use cloth simulation; STRIKE XIII completes all acts; zero energy freezes the cast; rewinding resumes the same cue. Every listed mouse, keyboard, and touch control works with feedback.
3. The build includes the `.blend`, deterministic rebuild script, baked maps, GLBs, Cycles references, and an asset/provenance manifest. Original assets are licensed; OFL fonts are attributed.
4. `npm run typecheck`, `npm run test`, `npm run test:e2e`, and `npm run build:aa3d` pass. Unit tests cover winding arithmetic, energy drain/resume, gear ratios, actor FSM, cloth constraints, and cue timing. Playwright at 1920x1080 and 390x844 asserts zero console errors, zero external requests, nonblank pixels, working controls, and no horizontal overflow.
5. Record 13 s frame count, first-frame time, draw calls, triangles, and memory in the README. Never invent scores or claim the official gate passed without running it.
6. Publish on Vercel. Confirm the production alias is READY and returns HTTP 200, and put that exact URL in the repo. Keep credentials out.

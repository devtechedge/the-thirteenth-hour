# THE THIRTEENTH HOUR

_A Clockwork Masque in Miniature_

A gaslit antique clockwork puppet theatre performs one forbidden extra act at midnight. You are the stage machinist: wind the mainspring, set the gas footlights, raise the velvet curtain, and cue three porcelain-and-brass automata through an original fable, _The Astronomer and the Moth_.

## Creative direction

The stage is the protagonist. A worn black-walnut and brass toy theatre sits on a lacquered atelier workbench in one warm pool of light. Its proscenium carries carved acanthus scrolls, verdigris recesses, oxblood velvet curtains with bullion fringe, six frosted-glass gas footlights, and a thirteen-hour porcelain clock medallion. Inside, a mahogany stage floor, a hand-painted observatory backcloth, a brass fly gallery, and an exposed clock train set the scene for three articulated automata.

Palette: midnight `#07121A`, oxblood `#5C1623`, aged brass `#C8964A`, verdigris `#4C7A6B`, gaslight `#FFB45C`, moon `#A7C8FF`, porcelain `#F4E8D6`.

## Production

- Blender 5.3.1 procedural authoring in `scripts/blender/build_thirteenth_hour.py`, with source in `blender/the_thirteenth_hour.blend`.
- Offline Cycles references live in `blender/renders/` and are labelled as offline art-direction references, never as the live experience.
- Live runtime: Vite, React 19, strict TypeScript, Three.js 0.186.0 (`THREE.WebGLRenderer`), Rapier 0.20.0 for loose brass counters, and Zustand.
- Static deployment on Vercel; self-contained AA-3D offline package under `dist-aa3d/`.

Full build, architecture, verification, and licence notes are added as the implementation lands. The implementation brief is in [docs/IMPLEMENTATION_BRIEF.md](docs/IMPLEMENTATION_BRIEF.md).

## Licence

Code and original authored assets: MIT, see [LICENSE](LICENSE). Fonts are self-hosted open-source OFL packages.

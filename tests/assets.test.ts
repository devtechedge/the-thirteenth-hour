import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

interface GltfJson {
  nodes?: Array<{ name?: string }>;
  materials?: Array<{ name?: string }>;
  images?: unknown[];
  textures?: unknown[];
  extensionsUsed?: string[];
}

function readGlbJson(path: string): GltfJson {
  const buffer = readFileSync(path);
  expect(buffer.toString('ascii', 0, 4)).toBe('glTF');
  const jsonLength = buffer.readUInt32LE(12);
  return JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength)) as GltfJson;
}

const theatre = readGlbJson(resolve(ROOT, 'public/assets/theatre.glb'));
const automata = readGlbJson(resolve(ROOT, 'public/assets/automata.glb'));
const theatreNames = new Set((theatre.nodes ?? []).map((n) => n.name));
const automataNames = new Set((automata.nodes ?? []).map((n) => n.name));

describe('Blender asset deliverables', () => {
  it('ships the editable Blender source and manifest', () => {
    expect(existsSync(resolve(ROOT, 'blender/the_thirteenth_hour.blend'))).toBe(true);
    expect(statSync(resolve(ROOT, 'blender/the_thirteenth_hour.blend')).size).toBeGreaterThan(1_000_000);
    expect(existsSync(resolve(ROOT, 'blender/manifest.json'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'scripts/blender/build_thirteenth_hour.py'))).toBe(true);
  });

  it('embeds image-based PBR materials in the theatre GLB', () => {
    expect((theatre.materials ?? []).length).toBeGreaterThanOrEqual(15);
    expect((theatre.images ?? []).length).toBeGreaterThanOrEqual(10);
    expect((theatre.textures ?? []).length).toBeGreaterThanOrEqual(10);
    expect(theatre.extensionsUsed).toContain('KHR_materials_clearcoat');
  });

  it('exports all required theatre assemblies', () => {
    for (const name of [
      'PRO_Proscenium',
      'STAGE_Floor',
      'STAGE_Plinth',
      'CUR_CurtainL',
      'CUR_CurtainR',
      'CUR_Valance',
      'BACK_Observatory',
      'BACK_Hatch',
      'MECH_Mainspring',
      'MECH_FlyGallery',
      'SPRING_Coils',
      'LAMP_Footlights',
      'KEY_Winding',
      'GEAR_Great',
      'GEAR_Second',
      'GEAR_Pinion',
      'ENV_Bench',
      'ENV_Atelier',
    ]) {
      expect(theatreNames.has(name), `missing theatre node ${name}`).toBe(true);
    }
  });

  it('exports the three automata with separate movable parts', () => {
    for (const name of ['ACT_Astronomer', 'AST_AstronomerBody', 'AST_Telescope', 'ACT_Moth', 'MOTH_Body', 'MOTH_WingL', 'MOTH_WingR', 'PROP_Moon', 'MOON_Disc']) {
      expect(automataNames.has(name), `missing automata node ${name}`).toBe(true);
    }
    expect((automata.materials ?? []).some((m) => m.name === 'MAT_MothWing')).toBe(true);
    expect((automata.materials ?? []).some((m) => m.name === 'MAT_AlabasterMoon')).toBe(true);
  });
});

export type InspectId = 'astronomer' | 'moth' | 'moon' | 'mainspring' | 'gears' | 'footlights';

export interface Placard {
  readonly id: InspectId;
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly body: string;
  readonly detail: string;
}

export const PLACARDS: Record<InspectId, Placard> = {
  astronomer: {
    id: 'astronomer',
    eyebrow: 'From the cast',
    title: 'The Astronomer',
    subtitle: 'Keeper of the Meridian',
    body: 'Porcelain, brass, and a midnight-blue brocade sewn with small constellations. He charts a sky that keeps changing its mind.',
    detail: 'He carries the telescope, and the telescope carries the question.',
  },
  moth: {
    id: 'moth',
    eyebrow: 'From the cast',
    title: 'The Moth',
    subtitle: 'The Uninvited Guest',
    body: 'Lavender silk, filigree antennae, and a glass thorax with an escapement small enough to keep its own hours.',
    detail: 'She is drawn to the gaslight. She is not drawn to the glass.',
  },
  moon: {
    id: 'moon',
    eyebrow: 'From the cast',
    title: 'The Moon',
    subtitle: 'Borrowed Light',
    body: 'Alabaster glass, gilded craters, and a brass yoke. It has been hanging backstage for eleven hours, waiting for the thirteenth.',
    detail: 'Act III raises it. The hatch does the rest.',
  },
  mainspring: {
    id: 'mainspring',
    eyebrow: 'From the mechanism',
    title: 'The Mainspring',
    subtitle: 'XIII Turns',
    body: 'A hand-wound coil in a brass barrel. Each full revolution of the key stores ten units of reserve; the masque spends 1.1 every second.',
    detail: 'At zero reserve the cast freezes in place. Wind to continue from the same cue.',
  },
  gears: {
    id: 'gears',
    eyebrow: 'From the mechanism',
    title: 'The Going Train',
    subtitle: '48 : 12 and 36 : 10',
    body: 'A 14.4-to-1 train carries the mainspring’s patience to the camshaft. The great wheel, second wheel, and pinion are cut from aged brass.',
    detail: 'Governed to three camshaft revolutions per minute while the masque performs.',
  },
  footlights: {
    id: 'footlights',
    eyebrow: 'From the mechanism',
    title: 'The Gas Footlights',
    subtitle: 'Six Globes, One Dimmer',
    body: 'Frosted glass on brass burners, with a safety rail polished thin by years of stagehands. The dimmer changes the warmth and the Moth’s attraction.',
    detail: 'The lamps breathe when the mechanism is idle.',
  },
};


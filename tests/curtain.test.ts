import { describe, expect, it } from 'vitest';
import { ClothModel } from '../src/engine/CurtainCloth';

function finite(model: ClothModel): boolean {
  return Array.from(model.pos).every((value) => Number.isFinite(value));
}

describe('ClothModel', () => {
  it('builds a 24 by 12 pinned cloth on each side', () => {
    const left = new ClothModel({ side: -1 });
    expect(left.cols).toBe(24);
    expect(left.rows).toBe(12);
    expect(left.count).toBe(25 * 13);
    expect(finite(left)).toBe(true);
    expect(left.pos[0]).toBeLessThan(0);
  });

  it('takes 4.5 seconds to draw open and keeps the top row pinned', () => {
    const cloth = new ClothModel({ side: -1 });
    cloth.setOpen(true);
    for (let i = 0; i < 540; i += 1) cloth.step(1 / 120, i / 120);
    expect(cloth.draw).toBeCloseTo(1, 3);
    expect(finite(cloth)).toBe(true);
    const topLeft = (cloth.rows * (cloth.cols + 1)) * 3;
    expect(cloth.pos[topLeft]).toBeCloseTo(cloth.xOuter, 4);
    expect(cloth.pos[topLeft + 1]).toBeCloseTo(cloth.topY, 4);
  });

  it('draws closed again and stays stable over a long run', () => {
    const cloth = new ClothModel({ side: 1 });
    cloth.setOpen(true);
    for (let i = 0; i < 600; i += 1) cloth.step(1 / 120, i / 120);
    cloth.setOpen(false);
    for (let i = 0; i < 600; i += 1) cloth.step(1 / 120, i / 120);
    expect(cloth.draw).toBeCloseTo(0, 3);
    expect(finite(cloth)).toBe(true);
    const topRight = (cloth.rows * (cloth.cols + 1) + cloth.cols) * 3;
    expect(cloth.pos[topRight]).toBeCloseTo(cloth.xInnerClosed, 3);
  });
});


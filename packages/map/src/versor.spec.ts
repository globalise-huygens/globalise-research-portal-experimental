import { describe, expect, it } from 'vitest';
import { geoOrthographic } from 'd3-geo';
import versor from 'versor';

// A check of the library, not of handleDrag.ts: what that file asks of versor (1.0 since December
// 2026) is the rotation that keeps the place under the pointer under the pointer while the globe
// is dragged. The drag itself, with its pointers and its pinch, has its tests in the browser
// (`facets.e2e.ts`, `phone.e2e.ts`)
describe('versor, as the drag of the globe uses it', () => {
  const dragged = (start: [number, number, number], from: [number, number], to: [number, number]) => {
    const projection = geoOrthographic().rotate(start);
    const grabbed = versor.cartesian(projection.invert!(from)!);
    const now = versor.cartesian(projection.invert!(to)!);
    const rotation = versor.rotation(versor.multiply(versor(start), versor.delta(grabbed, now)));
    return { place: projection.invert!(from)!, projection: projection.rotate(rotation), rotation };
  };

  it('keeps the place that was grabbed under the pointer', () => {
    const { place, projection } = dragged([-100, -10, 0], [480, 250], [560, 280]);
    const [x, y] = projection(place)!;

    expect(x).toBeCloseTo(560, 3);
    expect(y).toBeCloseTo(280, 3);
  });

  it('turns over a pole without a jump: three finite angles, and the place still under the pointer', () => {
    // From the equator straight up over the north pole
    const { place, projection, rotation } = dragged([0, -80, 0], [480, 250], [480, 330]);
    const [x, y] = projection(place)!;

    expect(rotation).toHaveLength(3);
    expect(rotation.every(Number.isFinite)).toBe(true);
    expect(x).toBeCloseTo(480, 3);
    expect(y).toBeCloseTo(330, 3);
  });

  it('gives back the angles it was made from', () => {
    const angles = versor.rotation(versor([-106, -6, 12]));

    expect(angles[0]).toBeCloseTo(-106, 6);
    expect(angles[1]).toBeCloseTo(-6, 6);
    expect(angles[2]).toBeCloseTo(12, 6);
  });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { extractContour } from '../src/contour-core.ts';
import { createCloth, drawCloth, stepCloth } from '../src/cloth.ts';

function scene(pixel) {
  const width = 96, height = 128;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = pixel(x, y);
    data.set([value, value, value, 255], (y * width + x) * 4);
  }
  return { data, width, height };
}

test('a uniform wall does not acquire an object overlay', () => {
  const image = scene(() => 180);
  assert.equal(extractContour(image.data, image.width, image.height), null);
});

test('holes stay transparent and mesh edges do not bridge them', () => {
  const image = scene((x, y) => x > 20 && x < 75 && y > 22 && y < 103
    && !(x > 38 && x < 60 && y > 48 && y < 79) ? 50 : 225);
  const contour = extractContour(image.data, image.width, image.height, { x: 0.3, y: 0.5 });
  assert.ok(contour);
  assert.equal(contour.mask[64 * 96 + 48], 0);
  for (const edge of contour.lines) {
    for (let t = 0; t <= 1; t += 0.1) {
      const x = Math.round(edge.from.x + (edge.to.x - edge.from.x) * t);
      const y = Math.round(edge.from.y + (edge.to.y - edge.from.y) * t);
      assert.equal(contour.mask[y * 96 + x], 1);
    }
  }
});

test('clutter reaching the image border is rejected', () => {
  const image = scene((x, y) => x < 70 && y > 5 ? 45 : 225);
  assert.equal(extractContour(image.data, image.width, image.height, { x: 0.3, y: 0.5 }), null);
});

test('cloth falls, transfers tension, stays above the surface, and settles', () => {
  const image = scene((x, y) => x > 20 && x < 75 && y > 22 && y < 103 ? 50 : 225);
  const contour = extractContour(image.data, image.width, image.height);
  assert.ok(contour);
  const cloth = createCloth(contour);
  const initialHeight = cloth.particles.reduce((sum, p) => sum + p.z, 0);
  for (let i = 0; i < 120; i++) stepCloth(cloth, 1 / 30);
  assert.ok(cloth.particles.reduce((sum, p) => sum + p.z, 0) < initialHeight / 2);
  assert.ok(cloth.particles.every(p => Number.isFinite(p.z) && p.z >= p.floor));
  assert.ok(cloth.particles.filter(p => p.z - p.floor < 1).length > cloth.particles.length * 0.8);
  const frame = drawCloth(cloth);
  assert.ok(frame.shades.some(Boolean));
  assert.ok(!frame.lines.includes('NaN'));
});

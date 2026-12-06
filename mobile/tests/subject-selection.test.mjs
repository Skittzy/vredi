import assert from 'node:assert/strict';
import test from 'node:test';
import {
  containedImage,
  moveSelection,
  previewToPhoto,
  resizeSelection,
  selectionAround,
  selectionCentered,
} from '../src/subject-selection.ts';

test('portrait camera preview maps into the visible portion of the full photo', () => {
  const photo = { width: 1200, height: 1600 };
  const preview = { width: 300, height: 600 };
  assert.deepEqual(previewToPhoto({ x: 0.5, y: 0.5 }, preview, photo), { x: 0.5, y: 0.5 });
  const edge = previewToPhoto({ x: 0, y: 0 }, preview, photo);
  assert.ok(Math.abs(edge.x - 1 / 6) < 1e-10);
  assert.equal(edge.y, 0);
});

test('landscape previews and missing layout do not produce out-of-bounds points', () => {
  assert.deepEqual(previewToPhoto({ x: 0, y: 0 }, { width: 600, height: 300 }, { width: 1600, height: 1200 }), { x: 0, y: 1 / 6 });
  assert.deepEqual(previewToPhoto({ x: 1, y: 1 }, { width: 0, height: 0 }, { width: 100, height: 200 }), { x: 0.5, y: 0.5 });
});

test('selection stays inside every edge and is square in image pixels', () => {
  for (const image of [{ width: 1200, height: 1600 }, { width: 1600, height: 1200 }]) {
    for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) {
      const box = selectionAround({ x, y }, 0.5, image);
      assert.ok(box.x >= 0 && box.y >= 0);
      assert.ok(box.x + box.width <= 1 && box.y + box.height <= 1);
      assert.equal(box.width * image.width, box.height * image.height);
    }
  }
});

test('still-photo selection excludes letterboxing, including landscape photos', () => {
  assert.deepEqual(containedImage({ width: 1600, height: 800 }, { width: 300, height: 500 }), {
    width: 300, height: 150, left: 0, top: 175,
  });
});

test('direct-manipulation selection recenters and moves without leaving the photograph', () => {
  assert.deepEqual(selectionCentered({ x: 0.1, y: 0.9 }, 0.4, 0.6), {
    x: 0, y: 0.4, width: 0.4, height: 0.6,
  });
  assert.deepEqual(moveSelection({ x: 0.2, y: 0.3, width: 0.4, height: 0.5 }, 1, -1), {
    x: 0.6, y: 0, width: 0.4, height: 0.5,
  });
});

test('each corner resizes independently and keeps the opposite corner anchored', () => {
  const box = { x: 0.2, y: 0.3, width: 0.4, height: 0.5 };
  const topLeft = resizeSelection(box, 'top-left', 0.1, 0.1);
  assert.ok(Math.abs(topLeft.x - 0.3) < 1e-10);
  assert.ok(Math.abs(topLeft.y - 0.4) < 1e-10);
  assert.ok(Math.abs(topLeft.width - 0.3) < 1e-10);
  assert.ok(Math.abs(topLeft.height - 0.4) < 1e-10);
  const bottomRight = resizeSelection(box, 'bottom-right', 0.2, 0.2);
  assert.ok(Math.abs(bottomRight.x - 0.2) < 1e-10);
  assert.ok(Math.abs(bottomRight.y - 0.3) < 1e-10);
  assert.ok(Math.abs(bottomRight.width - 0.6) < 1e-10);
  assert.ok(Math.abs(bottomRight.height - 0.7) < 1e-10);
  const minimum = resizeSelection(box, 'top-left', 1, 1, 0.2, 0.2);
  assert.ok(Math.abs(minimum.width - 0.2) < 1e-10);
  assert.ok(Math.abs(minimum.height - 0.2) < 1e-10);
});

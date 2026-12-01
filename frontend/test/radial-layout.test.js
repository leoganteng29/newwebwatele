import test from 'node:test';
import assert from 'node:assert/strict';
import { getRadialOffsets, RADIAL_PAGES } from '../src/radialLayout.js';

test('radial navigation keeps all eight dashboard destinations in order', () => {
  assert.deepEqual(RADIAL_PAGES, [
    'Overview', 'My bots', 'Menu Editor', 'Command Manager',
    'License', 'Templates', 'Activity logs', 'Settings',
  ]);
  assert.equal(new Set(RADIAL_PAGES).size, 8);
});

test('eight radial positions are evenly spaced and share the requested radius', () => {
  const radius = 74;
  const offsets = getRadialOffsets(radius);
  assert.equal(offsets.length, 8);
  offsets.forEach(({ x, y }, index) => {
    assert.ok(Math.abs(Math.hypot(x, y) - radius) < 1e-9, `point ${index} should lie on the orbit`);
  });
  assert.deepEqual(offsets.map(point => point.angle), [270, 315, 0, 45, 90, 135, 180, 225]);
});

test('responsive radial positions scale with the available orbit radius', () => {
  for (const radius of [66, 72, 78]) {
    const offsets = getRadialOffsets(radius);
    assert.ok(offsets.every(({ x, y }) => Math.abs(Math.hypot(x, y) - radius) < 1e-9));
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorName, palette } from '../src/lib/color.js';

test('names common colours', () => {
  assert.equal(colorName(220, 30, 30), 'red');
  assert.equal(colorName(30, 80, 220), 'blue');
  assert.equal(colorName(40, 160, 60), 'green');
  assert.equal(colorName(250, 250, 250), 'white');
  assert.equal(colorName(10, 10, 10), 'black');
  assert.equal(colorName(128, 128, 128), 'gray');
  assert.equal(colorName(120, 70, 30), 'brown');
});

test('palette returns the dominant colours first', () => {
  const px = [];
  for (let i = 0; i < 300; i++) px.push(30, 80, 220, 255);
  for (let i = 0; i < 100; i++) px.push(220, 30, 30, 255);
  const p = palette(new Uint8ClampedArray(px));
  assert.deepEqual(p.map((c) => c.name), ['blue', 'red']);
  assert.match(p[0].hex, /^#[0-9a-f]{6}$/);
});

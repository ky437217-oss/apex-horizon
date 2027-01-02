import test from 'node:test';
import assert from 'node:assert/strict';
import { clampPbrSettings, PBR_PRESETS, PBR_SURFACES } from './pbr';

test('all viewer surfaces have physically sensible defaults', () => {
  assert.deepEqual(PBR_SURFACES.map((surface) => surface.id), ['paint', 'carbon', 'alloy', 'tyre']);
  assert.ok(PBR_PRESETS.paint.clearcoat > PBR_PRESETS.tyre.clearcoat);
  assert.ok(PBR_PRESETS.alloy.metalness > PBR_PRESETS.tyre.metalness);
  assert.ok(PBR_PRESETS.tyre.roughness > PBR_PRESETS.paint.roughness);
});

test('PBR controls clamp values to the normalized 0..1 range', () => {
  assert.deepEqual(
    clampPbrSettings({ metalness: -2, roughness: 3, clearcoat: 0.5 }),
    { metalness: 0, roughness: 1, clearcoat: 0.5 },
  );
});

test('invalid PBR control values are safely normalized', () => {
  assert.deepEqual(
    clampPbrSettings({ metalness: Number.NaN, roughness: Number.POSITIVE_INFINITY, clearcoat: 0.2 }),
    { metalness: 0, roughness: 0, clearcoat: 0.2 },
  );
});

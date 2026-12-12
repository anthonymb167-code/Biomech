import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GLB_CHARACTER_OPTIONS,
  resolveGlbUrlForOption,
} from './glbModelOptions';

test('GLB_CHARACTER_OPTIONS maps muscle_hero to /models/muscle.glb and shirt_shorts_hero to /models/mesh.glb', () => {
  const muscleOpt = GLB_CHARACTER_OPTIONS.find((opt) => opt.id === 'muscle_hero');
  assert.ok(muscleOpt);
  assert.equal(muscleOpt.glbUrl, '/models/muscle.glb');

  const meshOpt = GLB_CHARACTER_OPTIONS.find((opt) => opt.id === 'shirt_shorts_hero');
  assert.ok(meshOpt);
  assert.equal(meshOpt.glbUrl, '/models/mesh.glb');

  const autoOpt = GLB_CHARACTER_OPTIONS.find((opt) => opt.id === 'auto');
  assert.ok(autoOpt);
  assert.equal(autoOpt.glbUrl, undefined);
});

test('resolveGlbUrlForOption resolves correct paths and respects explicit overrides', () => {
  assert.equal(resolveGlbUrlForOption('muscle_hero'), '/models/muscle.glb');
  assert.equal(resolveGlbUrlForOption('shirt_shorts_hero'), '/models/mesh.glb');
  assert.equal(resolveGlbUrlForOption('auto'), undefined);

  assert.equal(
    resolveGlbUrlForOption('muscle_hero', '/models/custom.glb'),
    '/models/muscle.glb'
  );
  assert.equal(
    resolveGlbUrlForOption('auto', '/models/custom.glb'),
    '/models/custom.glb'
  );
});

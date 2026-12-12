import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CYBER_MUSCLE_GLB_PATHS,
  buildGlbCandidateUrls,
} from './glbAssetConfig';

test('buildGlbCandidateUrls returns default paths when custom path is empty', () => {
  assert.deepEqual(buildGlbCandidateUrls(), DEFAULT_CYBER_MUSCLE_GLB_PATHS);
  assert.deepEqual(buildGlbCandidateUrls('   '), DEFAULT_CYBER_MUSCLE_GLB_PATHS);
  assert.deepEqual(buildGlbCandidateUrls(null), DEFAULT_CYBER_MUSCLE_GLB_PATHS);
});

test('buildGlbCandidateUrls prioritizes custom relative path and deduplicates normalized forms', () => {
  const urls = buildGlbCandidateUrls('models/cyber_muscle_hero.glb');
  assert.equal(urls[0], 'models/cyber_muscle_hero.glb');
  assert.ok(urls.includes('./models/cyber_muscle_hero.glb'));
  assert.ok(urls.includes('/models/cyber_muscle_hero.glb'));
  assert.ok(urls.includes('/models/muscle_athlete.glb'));
});

test('buildGlbCandidateUrls keeps http/blob/data URLs verbatim without prefixing ./ or /', () => {
  const remote = buildGlbCandidateUrls('https://cdn.example.com/hero.glb');
  assert.equal(remote[0], 'https://cdn.example.com/hero.glb');
  assert.ok(!remote.includes('./https://cdn.example.com/hero.glb'));

  const blob = buildGlbCandidateUrls('blob:https://localhost:3000/1234');
  assert.equal(blob[0], 'blob:https://localhost:3000/1234');
});

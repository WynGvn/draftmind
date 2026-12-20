import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cannotPlay } from '../src/lib/availability.ts';

test('designations that rule a man out', () => {
  for (const s of ['Out', 'IR', 'PUP', 'Sus', 'Doubtful', 'NA', 'injured reserve', '  out  ']) {
    assert.equal(cannotPlay(s), true, `${s} should mean he does not play`);
  }
});

test('questionable is not out, and neither is nothing at all', () => {
  // Most questionable players start. Treating the tag as an absence would empty
  // half the lineup every Sunday.
  assert.equal(cannotPlay('Questionable'), false);
  assert.equal(cannotPlay(null), false);
  assert.equal(cannotPlay(undefined), false);
  assert.equal(cannotPlay(''), false);
});

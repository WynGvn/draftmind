import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { normalizeName } from '../src/lib/names.ts';

test('two sources spelling the same man agree once normalised', () => {
  assert.equal(normalizeName('Marvin Harrison Jr.'), normalizeName('Marvin Harrison'));
  assert.equal(normalizeName("De'Von Achane"), normalizeName('DeVon Achane'));
  assert.equal(normalizeName('Amon-Ra St. Brown'), normalizeName('AmonRa St Brown'));
});

test('accents do not make a different player', () => {
  assert.equal(normalizeName('Lamine Yamal'), normalizeName('Lamine Yamál'));
  assert.equal(normalizeName('Álex Baena'), 'alex baena');
});

test('different people stay different', () => {
  assert.notEqual(normalizeName('Josh Allen'), normalizeName('Josh Jacobs'));
});

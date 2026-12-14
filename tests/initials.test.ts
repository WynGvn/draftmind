import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { initialsOf } from '../src/lib/initials.ts';

test('takes the first and last name', () => {
  assert.equal(initialsOf('Rocco Becht'), 'RB');
  assert.equal(initialsOf('LaNorris Sellers'), 'LS');
});

test('a suffix is not a surname', () => {
  // "James Cook III" is JC. JI would be a different man entirely.
  assert.equal(initialsOf('James Cook III'), 'JC');
  assert.equal(initialsOf('Travis Hunter Jr.'), 'TH');
  assert.equal(initialsOf('Odell Beckham Jr'), 'OB');
});

test('a three-part name uses the ends, not the middle', () => {
  assert.equal(initialsOf('Amon Ra StBrown'), 'AS');
});

test('one name gives two letters rather than one', () => {
  assert.equal(initialsOf('Ollie'), 'OL');
});

test('an empty name does not crash the row it is drawn in', () => {
  assert.equal(initialsOf(''), '?');
  assert.equal(initialsOf('   '), '?');
});
